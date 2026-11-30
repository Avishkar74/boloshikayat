begin;
select plan(9);

delete from public.filing_jobs; -- isolate from dev rows (rolled back)
insert into auth.users (id, email) values ('44444444-4444-4444-4444-444444444444', 'r@test.local');
update public.profiles set onboarded_at = now() where id in (select id from auth.users where email like '%@test.local'); -- only onboarded users file (decision 32)

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"44444444-4444-4444-4444-444444444444","role":"authenticated"}', true);
insert into public.complaints (id, category, summary, description, severity, city, portal_id) values
  ('cccccccc-0000-0000-0000-000000000001', 'pothole', 'Lost', 'Big pothole', 'high', 'Bengaluru', 'karnataka_ipgrs'),
  ('cccccccc-0000-0000-0000-000000000002', 'pothole', 'Alive', 'Big pothole', 'high', 'Bengaluru', 'karnataka_ipgrs'),
  ('cccccccc-0000-0000-0000-000000000003', 'pothole', 'Retry', 'Big pothole', 'high', 'Bengaluru', 'karnataka_ipgrs');
select set_config('t.lost', public.confirm_complaint('cccccccc-0000-0000-0000-000000000001')::text, true);
select set_config('t.alive', public.confirm_complaint('cccccccc-0000-0000-0000-000000000002')::text, true);
select set_config('t.retry', public.confirm_complaint('cccccccc-0000-0000-0000-000000000003')::text, true);
reset role;

-- lost: expired lease, last attempt used. alive: lease still valid. retry: expired but attempts remain.
update public.filing_jobs set status = 'running', attempts = max_attempts, lease_until = now() - interval '1 minute'
  where id = current_setting('t.lost')::bigint;
update public.filing_jobs set status = 'running', attempts = max_attempts, lease_until = now() + interval '5 minutes'
  where id = current_setting('t.alive')::bigint;
update public.filing_jobs set status = 'running', attempts = 1, lease_until = now() - interval '1 minute'
  where id = current_setting('t.retry')::bigint;

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"44444444-4444-4444-4444-444444444444","role":"authenticated"}', true);
select throws_ok($$ select public.worker_reap_jobs() $$, '42501', null, 'users cannot run the reaper');
reset role;

-- filing_worker has no access to schema extensions (pgTAP): it only runs the calls, results are checked as the owner.
set local role filing_worker;
select set_config('t.reaped1', public.worker_reap_jobs()::text, true);
reset role;
select is(current_setting('t.reaped1')::int, 1, 'the reaper fails exactly the lost job');
select is((select status::text from public.filing_jobs where id = current_setting('t.lost')::bigint), 'failed', 'lost job is failed');
select is((select state::text || '/' || failure_reason from public.complaints where id = 'cccccccc-0000-0000-0000-000000000001'),
  'failed/worker_lost', 'its complaint failed with worker_lost');
select is((select status::text from public.filing_jobs where id = current_setting('t.alive')::bigint), 'running', 'a live lease is left alone');
select is((select status::text from public.filing_jobs where id = current_setting('t.retry')::bigint), 'running', 'a job with attempts left is left for claim_filing_job');
set local role filing_worker;
select set_config('t.reaped2', public.worker_reap_jobs()::text, true);
reset role;
select is(current_setting('t.reaped2')::int, 0, 'reaping again does nothing');

-- release guard: a failed job cannot be requeued; a running one can
set local role filing_worker;
select public.worker_release_job(current_setting('t.lost')::bigint, 'late'); -- no-op on a failed job
select public.worker_release_job(current_setting('t.retry')::bigint, 'crash');
reset role;
select is((select status::text from public.filing_jobs where id = current_setting('t.lost')::bigint), 'failed', 'a failed job stays failed after release');
select is((select status::text from public.filing_jobs where id = current_setting('t.retry')::bigint), 'queued', 'a running job is requeued by release');

select * from finish();
rollback;
