begin;
select plan(13);

delete from public.filing_jobs; -- isolate from dev rows (rolled back)
insert into auth.users (id, email) values ('91111111-1111-1111-1111-111111111111', 'sa@test.local');
update public.profiles set onboarded_at = now() where id = '91111111-1111-1111-1111-111111111111';

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"91111111-1111-1111-1111-111111111111","role":"authenticated"}', true);
insert into public.complaints (id, category, summary, description, severity, city, portal_id) values
  ('dddddddd-0000-0000-0000-000000000001', 'pothole', 'One', 'Big pothole', 'high', 'Bengaluru', 'karnataka_ipgrs');
select set_config('t.job', public.confirm_complaint('dddddddd-0000-0000-0000-000000000001')::text, true);
select throws_ok(format('select public.worker_mark_submitting(%s)', current_setting('t.job')), '42501', null, 'users cannot start a submit');
reset role;

set local role filing_worker;
select public.claim_filing_job('w1');
select public.worker_request_info(current_setting('t.job')::bigint,
  '[{"field":"submit_approval","kind":"choice","label":"Submit?","reason":"Check it.","options":[{"value":"submit","label":"Submit"}],"preview":{"mode":"rehearsal"}}]'::jsonb);
reset role;
select throws_ok(format('select public.worker_mark_submitting(%s)', current_setting('t.job')), '23514', 'cannot_submit', 'nothing is submitted while the user has not answered');

set local role authenticated;
select is((select preview ->> 'mode' from public.info_requests where field = 'submit_approval'), 'rehearsal', 'the user sees what they are asked to approve');
select lives_ok($$ select public.answer_info_request((select id from public.info_requests where field = 'submit_approval'), 'submit') $$, 'the user approves');
reset role;

set local role filing_worker;
select public.worker_set_state(current_setting('t.job')::bigint, 'filing');
select public.worker_mark_submitting(current_setting('t.job')::bigint);
reset role;
select is((select mode::text from public.filing_jobs where id = current_setting('t.job')::bigint and submit_started_at is not null), 'submit', 'then the worker can start the submit');
select throws_ok(format('select public.worker_mark_submitting(%s)', current_setting('t.job')), '23514', 'cannot_submit', 'but only once');
set local role filing_worker;
select public.worker_release_job(current_setting('t.job')::bigint, 'crash');
reset role;
select is((select status::text from public.filing_jobs where id = current_setting('t.job')::bigint), 'running', 'a started submit is not put back in the queue');

-- the worker dies: the lease runs out
update public.filing_jobs set lease_until = now() - interval '1 minute' where id = current_setting('t.job')::bigint;
select is(public.claim_filing_job('w2'), null, 'nobody takes the job over');
set local role filing_worker;
select public.worker_reap_jobs();
reset role;
select is((select state::text || '/' || failure_reason from public.complaints where id = 'dddddddd-0000-0000-0000-000000000001'),
  'failed/submit_outcome_unknown', 'it ends as an unknown outcome');

set local role authenticated;
select throws_ok($$ select public.retry_complaint('dddddddd-0000-0000-0000-000000000001') $$, '23514', 'submit_outcome_unknown', 'it cannot be retried');
select throws_ok($$ select public.cancel_complaint('dddddddd-0000-0000-0000-000000000001') $$, '23514', 'submit_outcome_unknown', 'nor cancelled into a draft to file again');

-- a worker that never asked, or whose permission belonged to an earlier attempt, cannot submit
set local role authenticated;
insert into public.complaints (id, category, summary, description, severity, city, portal_id) values
  ('dddddddd-0000-0000-0000-000000000002', 'pothole', 'Two', 'Big pothole', 'high', 'Bengaluru', 'karnataka_ipgrs');
select set_config('t.job2', public.confirm_complaint('dddddddd-0000-0000-0000-000000000002')::text, true);
reset role;
select public.claim_filing_job('w3');
select throws_ok(format('select public.worker_mark_submitting(%s)', current_setting('t.job2')), '23514', 'cannot_submit', 'no permission, no submit');
select public.worker_request_info(current_setting('t.job2')::bigint,
  '[{"field":"submit_approval","kind":"choice","label":"Submit?","reason":"Check it.","options":[{"value":"submit","label":"Submit"}]}]'::jsonb);
set local role authenticated;
select public.answer_info_request((select id from public.info_requests where field = 'submit_approval' and status = 'open'), 'submit');
reset role;
select public.worker_release_job(current_setting('t.job2')::bigint, 'crash');
select public.claim_filing_job('w4');
select throws_ok(format('select public.worker_mark_submitting(%s)', current_setting('t.job2')), '23514', 'cannot_submit', 'an earlier attempt''s permission does not carry over');

select * from finish();
rollback;
