-- Worker reliability: reclaim jobs whose worker died on the last attempt, and stop a late release
-- from reviving a job that was cancelled or already failed.

-- Fails jobs that are still running/waiting with an expired lease and no attempts left (claim_filing_job
-- only reclaims jobs with attempts < max_attempts, so these would stay in Filing forever). Their complaint
-- goes to failed with failure_reason 'worker_lost' through worker_set_state (actor = worker).
-- Returns the number of jobs failed.
create or replace function public.worker_reap_jobs()
returns int language plpgsql security definer set search_path = '' as $$
declare j public.filing_jobs; n int := 0;
begin
  for j in
    select * from public.filing_jobs
    where status in ('running', 'waiting') and lease_until < now() and attempts >= max_attempts
    order by id
    for update skip locked
  loop
    if exists (select 1 from public.complaints c where c.id = j.complaint_id and c.state in ('filing', 'needs_you')) then
      insert into public.complaint_steps (complaint_id, user_id, code, params)
        select c.id, c.user_id, 'failed', jsonb_build_object('reason', 'worker_lost')
        from public.complaints c where c.id = j.complaint_id;
      perform public.worker_set_state(j.id, 'failed', p_error => 'worker_lost');
    else -- the complaint already moved on (e.g. cancelled): only close the job
      update public.filing_jobs set status = 'failed', lease_until = null, last_error = 'worker_lost' where id = j.id;
    end if;
    update public.info_requests set status = 'expired' where job_id = j.id and status = 'open';
    n := n + 1;
  end loop;
  return n;
end $$;

-- A released job goes back to the queue only while it is still active; a cancelled/failed/done job stays so.
create or replace function public.worker_release_job(p_job_id bigint, p_error text)
returns void language sql security definer set search_path = '' as $$
  update public.filing_jobs set status = 'queued', lease_until = null, last_error = p_error
  where id = p_job_id and status in ('running', 'waiting');
$$;

revoke execute on function public.worker_reap_jobs from public, anon, authenticated;
grant execute on function public.worker_reap_jobs to filing_worker, service_role;
