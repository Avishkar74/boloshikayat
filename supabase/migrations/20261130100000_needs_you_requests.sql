-- "Needs you" requests (TRD decision 24, TRD 7.3). While filling a portal form the worker asks the user
-- for a detail it does not have, or for an OTP; the user is notified, answers in the app, and the worker
-- (which keeps the form open) continues. Text answers are stored here. An OTP never is: the app sends it
-- to the send-otp Edge Function, which forwards it to the waiting worker over a Realtime broadcast on the
-- job's unguessable otp_channel.

alter type public.needs_you_reason add value if not exists 'missing_info';

alter table public.filing_jobs add column otp_channel text;

create table public.info_requests (
  id bigint generated always as identity primary key,
  job_id bigint not null references public.filing_jobs (id) on delete cascade,
  complaint_id uuid not null references public.complaints (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  field text not null check (field ~ '^[a-z_]{1,40}$'),
  kind text not null check (kind in ('text', 'choice', 'otp')),
  label text not null check (char_length(label) <= 120),
  reason text not null check (char_length(reason) <= 400),
  pattern text check (char_length(pattern) <= 200),
  options jsonb,
  answer text check (char_length(answer) <= 400),
  status text not null default 'open' check (status in ('open', 'answered', 'expired')),
  created_at timestamptz not null default now(),
  answered_at timestamptz,
  constraint info_requests_otp_never_stored check (kind <> 'otp' or answer is null)
);
create index info_requests_job on public.info_requests (job_id);
create index info_requests_user_open on public.info_requests (user_id) where status = 'open';

alter table public.info_requests enable row level security;
create policy "own requests" on public.info_requests for select to authenticated using (user_id = (select auth.uid()));
create policy "admins read requests" on public.info_requests for select to authenticated using ((select public.is_admin()));
grant select on public.info_requests to authenticated;
alter publication supabase_realtime add table public.info_requests;

-- ---------------------------------------------------------------- app RPC
create or replace function public.answer_info_request(p_request_id bigint, p_answer text) returns void
language plpgsql security definer set search_path = '' as $$
declare r public.info_requests; a text := btrim(coalesce(p_answer, ''));
begin
  select * into r from public.info_requests where id = p_request_id and user_id = auth.uid() for update;
  if not found then raise exception 'request not found' using errcode = 'no_data_found'; end if;
  if r.kind = 'otp' then raise exception 'otp_goes_to_send_otp' using errcode = 'check_violation'; end if;
  if r.status <> 'open' then raise exception 'request_closed' using errcode = 'check_violation'; end if;
  if char_length(a) not between 1 and 400
     or (r.pattern is not null and a !~ r.pattern)
     or (r.kind = 'choice' and not exists (select 1 from jsonb_array_elements(r.options) o where o ->> 'value' = a)) then
    raise exception 'invalid_answer' using errcode = 'check_violation';
  end if;
  update public.info_requests set answer = a, status = 'answered', answered_at = now() where id = r.id;
end $$;
revoke execute on function public.answer_info_request from public, anon;
grant execute on function public.answer_info_request to authenticated;

-- ---------------------------------------------------------------- worker RPCs
-- Opens requests for a running job and moves the complaint to Needs you. p_requests is an array of
-- {field, kind, label, reason, pattern?, options?} (InfoRequestSpec in shared/src/requests.ts).
create or replace function public.worker_request_info(p_job_id bigint, p_requests jsonb, p_otp_channel text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare j public.filing_jobs; c public.complaints; is_otp boolean;
begin
  select * into j from public.filing_jobs where id = p_job_id for update;
  if not found then raise exception 'job not found' using errcode = 'no_data_found'; end if;
  select * into c from public.complaints where id = j.complaint_id;
  insert into public.info_requests (job_id, complaint_id, user_id, field, kind, label, reason, pattern, options)
    select j.id, c.id, c.user_id, x.field, x.kind, x.label, x.reason, x.pattern, x.options
    from jsonb_to_recordset(p_requests) as x(field text, kind text, label text, reason text, pattern text, options jsonb);
  is_otp := exists (select 1 from jsonb_array_elements(p_requests) e where e ->> 'kind' = 'otp');
  update public.filing_jobs set otp_channel = coalesce(p_otp_channel, otp_channel) where id = j.id;
  perform public.worker_set_state(j.id, 'needs_you',
    case when is_otp then 'otp' else 'missing_info' end::public.needs_you_reason);
  insert into public.complaint_steps (complaint_id, user_id, code, params)
    values (c.id, c.user_id, 'needs_you', jsonb_build_object(
      'reason', case when is_otp then 'otp' else 'missing_info' end,
      'fields', (select jsonb_agg(e ->> 'field') from jsonb_array_elements(p_requests) e)));
end $$;

-- Called every few seconds while the worker waits: keeps its lease and returns the job's requests and
-- whether the user cancelled meanwhile (complaint back in drafted).
create or replace function public.worker_poll_info(p_job_id bigint, p_lease_seconds int default 600)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare j public.filing_jobs;
begin
  update public.filing_jobs set lease_until = now() + make_interval(secs => p_lease_seconds)
    where id = p_job_id returning * into j;
  if not found then raise exception 'job not found' using errcode = 'no_data_found'; end if;
  return jsonb_build_object(
    'state', (select state from public.complaints where id = j.complaint_id),
    'requests', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'field', r.field, 'kind', r.kind,
      'status', r.status, 'answer', r.answer) order by r.id) from public.info_requests r where r.job_id = j.id), '[]'));
end $$;

-- The worker stopped waiting (timeout or cancel): open requests can no longer be answered.
create or replace function public.worker_close_requests(p_job_id bigint)
returns void language sql security definer set search_path = '' as $$
  update public.info_requests set status = 'expired' where job_id = p_job_id and status = 'open';
$$;

-- The claim now also carries the user's latest answer per field from any complaint (a detail is asked
-- for once, not per complaint) and their push tokens (TRD 8.1).
create or replace function public.claim_filing_job(p_worker_id text, p_lease_seconds int default 600)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare j public.filing_jobs; c public.complaints;
begin
  select * into j from public.filing_jobs
    where (status = 'queued' or (status in ('running', 'waiting') and lease_until < now()))
      and attempts < max_attempts
    order by created_at
    for update skip locked
    limit 1;
  if not found then return null; end if;
  update public.filing_jobs
    set status = 'running', attempts = attempts + 1, worker_id = p_worker_id,
        lease_until = now() + make_interval(secs => p_lease_seconds)
    where id = j.id returning * into j;
  select * into c from public.complaints where id = j.complaint_id;
  return jsonb_build_object(
    'job', to_jsonb(j),
    'complaint', to_jsonb(c),
    'profile', (select to_jsonb(p) from public.profiles p where p.id = c.user_id),
    'answers', coalesce((select jsonb_object_agg(a.field, a.answer) from (
        select distinct on (r.field) r.field, r.answer from public.info_requests r
        where r.user_id = c.user_id and r.status = 'answered' and r.answer is not null
        order by r.field, r.answered_at desc) a), '{}'),
    'push_tokens', coalesce((select jsonb_agg(jsonb_build_object('token', t.token, 'platform', t.platform))
        from public.push_tokens t where t.user_id = c.user_id), '[]'));
end $$;

revoke execute on function public.worker_request_info, public.worker_poll_info, public.worker_close_requests
  from public, anon, authenticated;
grant execute on function public.worker_request_info, public.worker_poll_info, public.worker_close_requests
  to filing_worker, service_role;

-- A cancel while the worker waits also closes the open requests.
create or replace function public.cancel_complaint(p_complaint_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare c public.complaints;
begin
  select * into c from public.complaints where id = p_complaint_id and user_id = auth.uid() for update;
  if not found then raise exception 'complaint not found' using errcode = 'no_data_found'; end if;
  perform set_config('bolo.actor', 'app', true);
  update public.complaints set state = 'drafted', needs_you_reason = null where id = c.id;
  perform set_config('bolo.actor', '', true);
  update public.filing_jobs set status = 'failed', last_error = 'cancelled', lease_until = null
    where complaint_id = c.id and status in ('queued', 'running', 'waiting');
  update public.info_requests set status = 'expired' where complaint_id = c.id and status = 'open';
  insert into public.complaint_steps (complaint_id, user_id, code) values (c.id, c.user_id, 'cancelled');
end $$;

-- send-otp (Edge Function, service role) reads the request and its job's channel and marks it answered.
grant select on public.info_requests, public.filing_jobs to service_role;
grant update (status, answered_at) on public.info_requests to service_role;
