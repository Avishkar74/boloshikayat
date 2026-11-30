begin;
select plan(8);

insert into auth.users (id, email) values
  ('11111111-1111-1111-1111-111111111111', 'a@test.local'),
  ('22222222-2222-2222-2222-222222222222', 'b@test.local');

-- as the service role (the Edge Function)
set local role service_role;
select is((select allowed from public.consume_usage('11111111-1111-1111-1111-111111111111', false, 2, 1)), true, 'first turn allowed');
select is((select allowed from public.consume_usage('11111111-1111-1111-1111-111111111111', true, 2, 1)), true, 'voice turn allowed under audio limit');
select is((select allowed from public.consume_usage('11111111-1111-1111-1111-111111111111', false, 2, 1)), false, 'daily limit blocks the third turn');
select is((select converse_calls from public.usage_daily where user_id = '11111111-1111-1111-1111-111111111111'), 2, 'blocked turn is not counted');
select is((select allowed from public.consume_usage('22222222-2222-2222-2222-222222222222', true, 5, 0)), false, 'audio limit blocks voice');
select is((select allowed from public.consume_usage('22222222-2222-2222-2222-222222222222', false, 5, 0)), true, 'text still allowed when audio is exhausted');

-- as a signed-in user
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}', true);
select throws_ok($$ select * from public.usage_daily $$, '42501', null, 'users cannot read the counters');
select throws_ok($$ select * from public.consume_usage('11111111-1111-1111-1111-111111111111', false, 99, 99) $$, '42501', null, 'users cannot call consume_usage');

select * from finish();
rollback;
