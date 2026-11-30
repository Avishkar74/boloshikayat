begin;
select plan(18);

-- no is_anonymous here: a db-only image may not have gotrue's column set
insert into auth.users (id, email) values
  ('61111111-1111-1111-1111-111111111111', 'pl1@test.local'),
  ('62222222-2222-2222-2222-222222222222', 'pl2@test.local');

-- a signed-in user cannot mark their own number verified, and editing the number clears the flag
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"61111111-1111-1111-1111-111111111111","role":"authenticated"}', true);
select lives_ok($$ update public.profiles set mobile = '9876543210', full_name = 'A' where id = '61111111-1111-1111-1111-111111111111' $$,
  'a user can edit their own number');
select throws_ok($$ update public.profiles set mobile_verified = true where id = '61111111-1111-1111-1111-111111111111' $$,
  '42501', null, 'a user cannot set mobile_verified');
select throws_ok($$ select public.finalize_phone_link('61111111-1111-1111-1111-111111111111', '9876543210') $$,
  '42501', null, 'users cannot call finalize_phone_link');
select throws_ok($$ select public.find_user_by_alias('x@phone.bolo.invalid') $$, '42501', null, 'users cannot call find_user_by_alias');
select throws_ok($$ select public.consume_phone_link_attempt('61111111-1111-1111-1111-111111111111', 5) $$,
  '42501', null, 'users cannot call consume_phone_link_attempt');
select throws_ok($$ select * from public.phone_link_daily $$, '42501', null, 'users cannot read the attempt counter');
reset role;

-- link-phone (service role): finalize marks the number verified and the user permanent
set local role service_role;
select lives_ok($$ select public.finalize_phone_link('61111111-1111-1111-1111-111111111111', '9876543210') $$, 'finalize_phone_link works for the service role');
reset role;
select is((select mobile_verified from public.profiles where id = '61111111-1111-1111-1111-111111111111'), true, 'the profile carries the verified number');
select isnt((select to_jsonb(u) ->> 'is_anonymous' from auth.users u where id = '61111111-1111-1111-1111-111111111111'), 'true', 'the user is no longer anonymous');

-- a verified number is the account: its owner cannot change it, other details stay editable
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"61111111-1111-1111-1111-111111111111","role":"authenticated"}', true);
select throws_ok($$ update public.profiles set mobile = '9000000000' where id = '61111111-1111-1111-1111-111111111111' $$,
  '23514', null, 'a verified number cannot be changed by its owner');
select lives_ok($$ update public.profiles set full_name = 'B', mobile = '9876543210' where id = '61111111-1111-1111-1111-111111111111' $$,
  'saving the same number with other details still works');
reset role;

-- a verified number belongs to one account
set local role service_role;
select throws_ok($$ select public.finalize_phone_link('62222222-2222-2222-2222-222222222222', '9876543210') $$,
  '23505', null, 'a second account cannot verify the same number');
reset role;

-- rate limit counter
set local role service_role;
select is(public.consume_phone_link_attempt('62222222-2222-2222-2222-222222222222', 1), true, 'first attempt counted');
select is(public.consume_phone_link_attempt('62222222-2222-2222-2222-222222222222', 1), false, 'over the limit is blocked');
reset role;

-- only link-phone's mark lets an account hold a phone alias (the check is deferred to commit; run it now)
set constraints all immediate;
select throws_ok($$ insert into auth.users (id, email) values ('63333333-3333-3333-3333-333333333333', '919000000001@phone.bolo.invalid') $$,
  '42501', null, 'a sign-up cannot take a phone alias');
select lives_ok($$ insert into auth.users (id, email, raw_app_meta_data) values ('64444444-4444-4444-4444-444444444444',
  '919000000002@phone.bolo.invalid', '{"phone_alias":"919000000002@phone.bolo.invalid"}') $$, 'a marked account holds its alias');
select throws_ok($$ update auth.users set email = '919000000001@phone.bolo.invalid' where id = '64444444-4444-4444-4444-444444444444' $$,
  '42501', null, 'a phone account cannot move to another number''s alias');
select is(public.find_user_by_alias('919000000002@phone.bolo.invalid'), '64444444-4444-4444-4444-444444444444'::uuid,
  'the marked account is found by its alias');

select * from finish();
rollback;
