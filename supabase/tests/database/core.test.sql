begin;
select plan(28);

-- isolate from rows left in a local dev database (rolled back at the end)
delete from public.filing_jobs;

insert into auth.users (id, email) values
  ('11111111-1111-1111-1111-111111111111', 'a@test.local'),
  ('22222222-2222-2222-2222-222222222222', 'b@test.local');
update public.profiles set onboarded_at = now() where id in (select id from auth.users where email like '%@test.local'); -- only onboarded users file (decision 32)

select is((select count(*)::int from public.profiles where id in
  ('11111111-1111-1111-1111-111111111111', '22222222-2222-2222-2222-222222222222')), 2,
  'signup creates a profile');

-- act as user A
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}', true);

insert into public.complaints (id, category, summary, description, severity, city, portal_id)
  values ('aaaaaaaa-0000-0000-0000-000000000001', 'pothole', 'Pothole near bus stop', 'Big pothole', 'high', 'Bengaluru', 'karnataka_ipgrs');
insert into public.complaints (id, category, summary, description, severity, city, portal_id)
  values ('aaaaaaaa-0000-0000-0000-000000000003', 'pothole', 'Pothole', 'Big pothole', 'high', 'Pimpri-Chinchwad', 'pimpri_chinchwad_pcmc_whatsapp');
insert into public.complaints (id, category, summary, description, severity, city)
  values ('aaaaaaaa-0000-0000-0000-000000000002', 'garbage', 'Garbage', 'Not collected', 'medium', 'Mumbai');

select throws_ok($$ update public.complaints set state = 'filed' where id = 'aaaaaaaa-0000-0000-0000-000000000001' $$,
  '23514', null, 'direct state change is rejected');
select throws_ok($$ select public.confirm_complaint('aaaaaaaa-0000-0000-0000-000000000002') $$,
  '23514', 'unsupported_location', 'confirm without a portal is rejected');
select throws_ok($$ select public.confirm_complaint('aaaaaaaa-0000-0000-0000-000000000003') $$,
  '23514', 'unsupported_location', 'confirm on a chat-only channel, which the user files, is rejected');
select isnt(public.confirm_complaint('aaaaaaaa-0000-0000-0000-000000000001'), null, 'confirm returns a job id');
select is((select state::text from public.complaints where id = 'aaaaaaaa-0000-0000-0000-000000000001'), 'filing',
  'confirm moves the complaint to filing');
select is((select count(*)::int from public.filing_jobs), 1, 'user sees their own filing job');
select throws_ok($$ update public.complaints set summary = 'x' where id = 'aaaaaaaa-0000-0000-0000-000000000001' $$,
  '23514', null, 'a confirmed complaint can no longer be edited');
select throws_ok($$ select public.claim_filing_job('w1') $$, '42501', null, 'users cannot claim jobs');

-- act as user B
select set_config('request.jwt.claims', '{"sub":"22222222-2222-2222-2222-222222222222","role":"authenticated"}', true);
select is((select count(*)::int from public.complaints), 0, 'user B cannot see user A complaints');
select is((select count(*)::int from public.filing_jobs), 0, 'user B cannot see user A jobs');

-- act as the worker
reset role;
select set_config('t.job', (select id::text from public.filing_jobs limit 1), true);
-- filing_worker has no access to schema extensions (pgTAP), so it only runs the calls; results are checked as the owner.
set local role filing_worker;
select set_config('t.claim1', public.claim_filing_job('w1')::text, true);
select set_config('t.claim2', coalesce(public.claim_filing_job('w2')::text, 'null'), true);
select public.worker_set_state(current_setting('t.job')::bigint, 'filed', p_screenshot_path => 'u/1.png');
reset role;
select is(current_setting('t.claim1')::jsonb -> 'complaint' ->> 'id', 'aaaaaaaa-0000-0000-0000-000000000001',
  'worker claims the queued job with its complaint');
select is(current_setting('t.claim2'), 'null', 'a claimed job is not handed out twice');
select is((select status::text from public.filing_jobs where id = current_setting('t.job')::bigint), 'done',
  'worker can finish the job');

-- needs-you requests: the worker asks, the user answers, an OTP is never stored
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}', true);
insert into public.complaints (id, category, summary, description, severity, city, portal_id)
  values ('bbbbbbbb-0000-0000-0000-000000000001', 'pothole', 'Pothole two', 'Big pothole', 'high', 'Bengaluru', 'karnataka_ipgrs');
select set_config('t.job2', public.confirm_complaint('bbbbbbbb-0000-0000-0000-000000000001')::text, true);
reset role;
set local role filing_worker;
select public.worker_request_info(current_setting('t.job2')::bigint,
  '[{"field":"father_spouse_name","kind":"text","label":"Father or spouse name","reason":"The portal requires it.","pattern":"^[A-Za-z .-]{2,50}$"},
    {"field":"otp","kind":"otp","label":"OTP","reason":"The portal sent it to your mobile."}]'::jsonb, 'otp-test');
reset role;
select is((select count(*)::int from public.info_requests where job_id = current_setting('t.job2')::bigint), 2,
  'worker can ask the user for details');
select is((select state::text || '/' || needs_you_reason::text from public.complaints where id = 'bbbbbbbb-0000-0000-0000-000000000001'),
  'needs_you/otp', 'asking moves the complaint to needs you');
select set_config('t.text', (select id::text from public.info_requests where job_id = current_setting('t.job2')::bigint and kind = 'text'), true);
select set_config('t.otp', (select id::text from public.info_requests where job_id = current_setting('t.job2')::bigint and kind = 'otp'), true);
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"22222222-2222-2222-2222-222222222222","role":"authenticated"}', true);
select throws_ok($$ select public.answer_info_request(current_setting('t.text')::bigint, 'Ravi Kumar') $$,
  'P0002', null, 'another user cannot answer');
select set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}', true);
select is((select count(*)::int from public.info_requests where job_id = current_setting('t.job2')::bigint), 2, 'the user sees their requests');
select throws_ok($$ select public.answer_info_request(current_setting('t.text')::bigint, 'R@vi') $$,
  '23514', 'invalid_answer', 'an answer that breaks the pattern is rejected');
select lives_ok($$ select public.answer_info_request(current_setting('t.text')::bigint, ' Ravi Kumar ') $$, 'a valid answer is saved');
select throws_ok($$ select public.answer_info_request(current_setting('t.otp')::bigint, '12345') $$,
  '23514', 'otp_goes_to_send_otp', 'an OTP is never written to the database');
reset role;
update public.filing_jobs set status = 'queued', lease_until = null where id = current_setting('t.job2')::bigint;
set local role filing_worker;
select set_config('t.claim3', public.claim_filing_job('w3')::text, true);
reset role;
select is(current_setting('t.claim3')::jsonb -> 'answers' ->> 'father_spouse_name', 'Ravi Kumar', 'the next claim carries the answer');

-- admins: read everything, change nothing, and cannot be self-appointed
reset role;
insert into auth.users (id, email) values ('33333333-3333-3333-3333-333333333333', 'admin@test.local');
insert into public.admins (user_id) values ('33333333-3333-3333-3333-333333333333');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"22222222-2222-2222-2222-222222222222","role":"authenticated"}', true);
select is(public.is_admin(), false, 'a normal user is not an admin');
select throws_ok($$ insert into public.admins (user_id) values ('22222222-2222-2222-2222-222222222222') $$,
  '42501', null, 'users cannot make themselves admin');
select set_config('request.jwt.claims', '{"sub":"33333333-3333-3333-3333-333333333333","role":"authenticated"}', true);
select is(public.is_admin(), true, 'a listed admin is an admin');
select is((select count(*)::int from public.complaints where id::text like 'aaaaaaaa-%'), 3, 'admin sees every complaint');
select is((select count(*)::int from public.filing_jobs), 2, 'admin sees every filing job');
update public.complaints set summary = 'changed by admin' where id = 'aaaaaaaa-0000-0000-0000-000000000002';
select is((select summary from public.complaints where id = 'aaaaaaaa-0000-0000-0000-000000000002'), 'Garbage',
  'admin cannot edit other users complaints');

select * from finish();
rollback;
