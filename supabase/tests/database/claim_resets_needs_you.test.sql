begin;
select plan(5);
delete from public.filing_jobs;

insert into auth.users (id, email) values ('71111111-1111-1111-1111-111111111111', 'cn@test.local');
update public.profiles set onboarded_at = now() where id in (select id from auth.users where email like '%@test.local'); -- only onboarded users file (decision 32)
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"71111111-1111-1111-1111-111111111111","role":"authenticated"}', true);
insert into public.complaints (id, category, summary, description, severity, city, portal_id)
  values ('dddddddd-0000-0000-0000-000000000001', 'pothole', 's', 'd', 'high', 'Bengaluru', 'karnataka_ipgrs');
select set_config('t.job', public.confirm_complaint('dddddddd-0000-0000-0000-000000000001')::text, true);
reset role;

-- the worker asked the user (needs_you / waiting), then crashed and its job was released back to the queue
select public.worker_set_state(current_setting('t.job')::bigint, 'needs_you', 'otp');
select public.worker_release_job(current_setting('t.job')::bigint, 'crash');
select is((select state::text from public.complaints where id = 'dddddddd-0000-0000-0000-000000000001'), 'needs_you', 'precondition: complaint still needs you');
select is((select status::text from public.filing_jobs where id = current_setting('t.job')::bigint), 'queued', 'precondition: job requeued');

set local role filing_worker;
select set_config('t.claim', public.claim_filing_job('w9')::text, true);
reset role;
select is((select state::text || '/' || coalesce(needs_you_reason::text, '-') from public.complaints where id = 'dddddddd-0000-0000-0000-000000000001'),
  'filing/-', 'the claim moves the complaint back to filing');
select is(current_setting('t.claim')::jsonb -> 'complaint' ->> 'state', 'filing', 'the claim carries the reset complaint');

select public.worker_set_state(current_setting('t.job')::bigint, 'filed');
select is((select state::text from public.complaints where id = 'dddddddd-0000-0000-0000-000000000001'), 'filed', 'the re-run can file it');

select * from finish();
rollback;
