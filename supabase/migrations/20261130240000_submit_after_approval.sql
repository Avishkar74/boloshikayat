-- The agent submits a complaint only after the user has seen what it filled and approved it (TRD decision 33).
-- Once a submit has started nothing may run it again by itself: a second run could file a second grievance.

alter table public.info_requests add column preview jsonb; -- what the user is asked to approve
alter table public.filing_jobs add column submit_started_at timestamptz;

alter table public.complaint_steps drop constraint complaint_steps_code_check;
alter table public.complaint_steps add constraint complaint_steps_code_check check (code in (
  'confirmed', 'opening_portal', 'account_created', 'logging_in', 'filling_details', 'uploading_photo',
  'needs_you', 'resumed', 'dry_run_complete', 'approved', 'submitting', 'submit_simulated',
  'submitted', 'filed', 'failed', 'cancelled', 'retry_requested'));

-- As in 20261130130000_otp_ack, now carrying the preview.
create or replace function public.worker_request_info(p_job_id bigint, p_requests jsonb, p_otp_channel text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare j public.filing_jobs; c public.complaints; is_otp boolean;
begin
  select * into j from public.filing_jobs where id = p_job_id for update;
  if not found then raise exception 'job not found' using errcode = 'no_data_found'; end if;
  select * into c from public.complaints where id = j.complaint_id;
  update public.info_requests set status = 'expired'
    where job_id = j.id and status in ('open', 'answered')
      and field in (select e ->> 'field' from jsonb_array_elements(p_requests) e);
  insert into public.info_requests (job_id, complaint_id, user_id, field, kind, label, reason, pattern, options, preview)
    select j.id, c.id, c.user_id, x.field, x.kind, x.label, x.reason, x.pattern, x.options, x.preview
    from jsonb_to_recordset(p_requests) as x(field text, kind text, label text, reason text, pattern text, options jsonb, preview jsonb);
  is_otp := exists (select 1 from jsonb_array_elements(p_requests) e where e ->> 'kind' = 'otp');
  update public.filing_jobs set otp_channel = coalesce(p_otp_channel, otp_channel) where id = j.id;
  perform public.worker_set_state(j.id, 'needs_you',
    case when is_otp then 'otp' else 'missing_info' end::public.needs_you_reason);
  insert into public.complaint_steps (complaint_id, user_id, code, params)
    values (c.id, c.user_id, 'needs_you', jsonb_build_object(
      'reason', case when is_otp then 'otp' else 'missing_info' end,
      'fields', (select jsonb_agg(e ->> 'field') from jsonb_array_elements(p_requests) e)));
end $$;

-- The worker calls this before it presses Submit. It refuses without the user's permission, a second time, and
-- for a job that was cancelled.
create function public.worker_mark_submitting(p_job_id bigint) returns void
language plpgsql security definer set search_path = '' as $$
declare j public.filing_jobs;
begin
  update public.filing_jobs f set submit_started_at = now(), mode = 'submit'
    from public.complaints c
    where f.id = p_job_id and f.status = 'running' and f.submit_started_at is null
      and c.id = f.complaint_id and c.state = 'filing'
      and exists (select 1 from public.info_requests r where r.job_id = f.id and r.field = 'submit_approval'
        and r.status = 'answered' and r.answer = 'submit')
    returning f.* into j;
  if not found then raise exception 'cannot_submit' using errcode = 'check_violation'; end if;
  insert into public.complaint_steps (complaint_id, user_id, code)
    select c.id, c.user_id, 'submitting' from public.complaints c where c.id = j.complaint_id;
end $$;
revoke execute on function public.worker_mark_submitting from public, anon, authenticated;
grant execute on function public.worker_mark_submitting to filing_worker, service_role;

-- As in 20261130190000, but a job whose submit started is never handed out again, and an approval or a code
-- is never reused for another complaint.
create or replace function public.claim_filing_job(p_worker_id text, p_lease_seconds int default 600)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare j public.filing_jobs; c public.complaints;
begin
  select * into j from public.filing_jobs
    where (status = 'queued' or (status in ('running', 'waiting') and lease_until < now()))
      and attempts < max_attempts and submit_started_at is null
    order by created_at
    for update skip locked
    limit 1;
  if not found then return null; end if;
  update public.filing_jobs
    set status = 'running', attempts = attempts + 1, worker_id = p_worker_id,
        lease_until = now() + make_interval(secs => p_lease_seconds)
    where id = j.id returning * into j;
  -- permission was for the form of one attempt: a new attempt asks again
  update public.info_requests set status = 'expired' where job_id = j.id and field = 'submit_approval';
  select * into c from public.complaints where id = j.complaint_id;
  if c.state = 'needs_you' then
    perform set_config('bolo.actor', 'worker', true);
    update public.complaints set state = 'filing', needs_you_reason = null where id = c.id returning * into c;
    perform set_config('bolo.actor', '', true);
  end if;
  return jsonb_build_object(
    'job', to_jsonb(j),
    'complaint', to_jsonb(c),
    'profile', (select to_jsonb(p) from public.profiles p where p.id = c.user_id),
    'answers', coalesce((select jsonb_object_agg(a.field, a.answer) from (
        select distinct on (r.field) r.field, r.answer from public.info_requests r
        where r.user_id = c.user_id and r.status = 'answered' and r.answer is not null and r.field <> 'submit_approval'
        order by r.field, r.answered_at desc) a), '{}'),
    'push_tokens', coalesce((select jsonb_agg(jsonb_build_object('token', t.token, 'platform', t.platform))
        from public.push_tokens t where t.user_id = c.user_id and not t.disabled), '[]'));
end $$;

create or replace function public.worker_release_job(p_job_id bigint, p_error text)
returns void language sql security definer set search_path = '' as $$
  update public.filing_jobs set status = 'queued', lease_until = null, last_error = p_error
  where id = p_job_id and status in ('running', 'waiting') and submit_started_at is null;
$$;

-- As in 20261130140000; a worker lost after starting to submit leaves an unknown outcome, whatever the attempts.
create or replace function public.worker_reap_jobs()
returns int language plpgsql security definer set search_path = '' as $$
declare j public.filing_jobs; n int := 0; why text;
begin
  for j in
    select * from public.filing_jobs
    where status in ('running', 'waiting') and lease_until < now()
      and (attempts >= max_attempts or submit_started_at is not null)
    order by id
    for update skip locked
  loop
    why := case when j.submit_started_at is null then 'worker_lost' else 'submit_outcome_unknown' end;
    if exists (select 1 from public.complaints c where c.id = j.complaint_id and c.state in ('filing', 'needs_you')) then
      insert into public.complaint_steps (complaint_id, user_id, code, params)
        select c.id, c.user_id, 'failed', jsonb_build_object('reason', why)
        from public.complaints c where c.id = j.complaint_id;
      perform public.worker_set_state(j.id, 'failed', p_error => why);
    else -- the complaint already moved on (e.g. cancelled): only close the job
      update public.filing_jobs set status = 'failed', lease_until = null, last_error = why where id = j.id;
    end if;
    update public.info_requests set status = 'expired' where job_id = j.id and status = 'open';
    n := n + 1;
  end loop;
  return n;
end $$;

-- When nobody knows whether the portal accepted it, "Try again" is refused: the user checks their SMS first.
create or replace function public.retry_complaint(p_complaint_id uuid) returns bigint
language plpgsql security definer set search_path = '' as $$
declare c public.complaints; job_id bigint;
begin
  select * into c from public.complaints where id = p_complaint_id and user_id = auth.uid() for update;
  if not found then raise exception 'complaint not found' using errcode = 'no_data_found'; end if;
  if c.failure_reason = 'submit_outcome_unknown' then
    raise exception 'submit_outcome_unknown' using errcode = 'check_violation';
  end if;
  perform set_config('bolo.actor', 'app', true);
  update public.complaints set state = 'filing', failure_reason = null where id = c.id;
  perform set_config('bolo.actor', '', true);
  insert into public.complaint_steps (complaint_id, user_id, code) values (c.id, c.user_id, 'retry_requested');
  insert into public.filing_jobs (complaint_id) values (c.id) returning id into job_id;
  return job_id;
end $$;

-- The app cannot move a complaint away while its submit is running, or after nobody knows how it ended (cancelling
-- it into a draft would allow filing it a second time).
create function public.keep_unknown_outcome() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.state is distinct from old.state and old.failure_reason = 'submit_outcome_unknown' then
    raise exception 'submit_outcome_unknown' using errcode = 'check_violation';
  end if;
  if new.state = 'drafted' and exists (select 1 from public.filing_jobs j
      where j.complaint_id = old.id and j.submit_started_at is not null and j.status in ('running', 'waiting')) then
    raise exception 'submit_in_progress' using errcode = 'check_violation';
  end if;
  return new;
end $$;
revoke execute on function public.keep_unknown_outcome from public, anon, authenticated;
create trigger keep_unknown_outcome before update on public.complaints
  for each row execute function public.keep_unknown_outcome();
