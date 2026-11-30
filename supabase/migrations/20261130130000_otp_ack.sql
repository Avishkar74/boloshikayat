-- OTP relay with acknowledgement. send-otp flips a request open -> answered atomically BEFORE it broadcasts,
-- and only reports success after the worker acks receipt ('consumed'). No ack in time: send-otp reopens the
-- request (answered -> open) so the user can retry. The OTP itself is still never stored.

alter table public.info_requests drop constraint info_requests_status_check;
alter table public.info_requests add constraint info_requests_status_check
  check (status in ('open', 'answered', 'consumed', 'expired'));

-- Worker side: called when the OTP broadcast arrives. True only if the request was claimed by send-otp
-- ('answered') and belongs to a job on this channel; false means it was reopened/expired, so the worker must
-- ignore the code it just received.
create or replace function public.worker_ack_otp(p_request_id bigint, p_channel text)
returns boolean language plpgsql security definer set search_path = '' as $$
declare n int;
begin
  update public.info_requests r set status = 'consumed'
    from public.filing_jobs j
    where r.id = p_request_id and r.kind = 'otp' and r.status = 'answered'
      and j.id = r.job_id and j.otp_channel = p_channel;
  get diagnostics n = row_count;
  return n > 0;
end $$;
revoke execute on function public.worker_ack_otp from public, anon, authenticated;
grant execute on function public.worker_ack_otp to filing_worker, service_role;

-- A request for a field replaces any still-open one for the same job and field (a retry or a re-claimed job
-- never leaves duplicates).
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

-- The worker stopped waiting: open requests can no longer be answered and the channel is stale.
create or replace function public.worker_close_requests(p_job_id bigint)
returns void language sql security definer set search_path = '' as $$
  -- Open requests can no longer be answered; an OTP answer nobody consumed is void. Answered text/choice
  -- answers are kept: claim_filing_job reuses them for the citizen's next complaint.
  update public.info_requests set status = 'expired'
    where job_id = p_job_id and (status = 'open' or (status = 'answered' and kind = 'otp'));
  update public.filing_jobs set otp_channel = null where id = p_job_id;
$$;

-- A re-claimed job (crashed worker, lease expired) starts clean: stale requests and channel are dropped.
create or replace function public.expire_stale_otp_on_claim() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.status = 'running' and new.attempts is distinct from old.attempts then
    update public.info_requests set status = 'expired'
      where job_id = new.id and (status = 'open' or (status = 'answered' and kind = 'otp'));
    new.otp_channel := null;
  end if;
  return new;
end $$;
create trigger filing_jobs_expire_stale_otp before update on public.filing_jobs
  for each row execute function public.expire_stale_otp_on_claim();

-- send-otp (service role): claim (open -> answered), then reopen on timeout (answered -> open).
grant update (status, answered_at) on public.info_requests to service_role;
