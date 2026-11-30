begin;
select plan(13);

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

-- editing a verified number as the user clears the flag
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"61111111-1111-1111-1111-111111111111","role":"authenticated"}', true);
update public.profiles set mobile = '9000000000' where id = '61111111-1111-1111-1111-111111111111';
reset role;
select is((select mobile_verified from public.profiles where id = '61111111-1111-1111-1111-111111111111'), false, 'editing the number clears verification');

-- a verified number belongs to one account
update public.profiles set mobile = '9876543210', mobile_verified = true where id = '61111111-1111-1111-1111-111111111111';
set local role service_role;
select throws_ok($$ select public.finalize_phone_link('62222222-2222-2222-2222-222222222222', '9876543210') $$,
  '23505', null, 'a second account cannot verify the same number');
reset role;

-- rate limit counter
set local role service_role;
select is(public.consume_phone_link_attempt('62222222-2222-2222-2222-222222222222', 1), true, 'first attempt counted');
select is(public.consume_phone_link_attempt('62222222-2222-2222-2222-222222222222', 1), false, 'over the limit is blocked');
reset role;

select * from finish();
rollback;
