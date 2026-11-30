begin;
select plan(8);
delete from public.filing_jobs;

insert into auth.users (id, email) values ('11111111-1111-1111-1111-111111111111', 'a@test.local');
update public.profiles set onboarded_at = now() where id in (select id from auth.users where email like '%@test.local'); -- only onboarded users file (decision 32)
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}', true);
insert into public.complaints (id, category, summary, description, severity, city, portal_id)
  values ('aaaaaaaa-0000-0000-0000-000000000001', 'pothole', 's', 'd', 'high', 'Bengaluru', 'karnataka_ipgrs');
select set_config('t.job', public.confirm_complaint('aaaaaaaa-0000-0000-0000-000000000001')::text, true);
reset role;
-- the job is being worked on, so the complaint is in 'filing' (worker_request_info needs that)
update public.filing_jobs set status = 'running', attempts = 1 where id = current_setting('t.job')::bigint;
set local role filing_worker;
select public.claim_filing_job('w1');
reset role;

select public.worker_request_info(current_setting('t.job')::bigint, '[{"field":"otp","kind":"otp","label":"OTP","reason":"r"}]'::jsonb, 'otp-chan');
select is((select count(*)::int from public.info_requests where job_id = current_setting('t.job')::bigint and status = 'open'), 1, 'one open otp request');

-- retry replaces the open request instead of duplicating it
select public.worker_request_info(current_setting('t.job')::bigint, '[{"field":"otp","kind":"otp","label":"OTP","reason":"r"}]'::jsonb, 'otp-chan');
select is((select count(*)::int from public.info_requests where job_id = current_setting('t.job')::bigint and status = 'open'), 1, 'retry leaves exactly one open request');

-- atomic claim: second claimer gets nothing
create temp table claimed as
  with c as (update public.info_requests set status = 'answered', answered_at = now()
    where job_id = current_setting('t.job')::bigint and status = 'open' returning id) select id from c;
select is((select count(*)::int from claimed), 1, 'first claim wins');
with c2 as (update public.info_requests set status = 'answered' where job_id = current_setting('t.job')::bigint and status = 'open' returning id)
select is((select count(*)::int from c2), 0, 'second claim finds nothing');

select is(public.worker_ack_otp((select id from claimed), 'wrong-chan'), false, 'ack on a wrong channel is refused');
select is(public.worker_ack_otp((select id from claimed), 'otp-chan'), true, 'ack on the right channel consumes');
select is((select status from public.info_requests where id = (select id from claimed)), 'consumed', 'status is consumed');

-- a reopened (not acked) request cannot be acked late
update public.info_requests set status = 'open' where job_id = current_setting('t.job')::bigint and status = 'consumed';
select is(public.worker_ack_otp((select id from claimed), 'otp-chan'), false, 'late ack after reopen is ignored');

select * from finish();
rollback;
