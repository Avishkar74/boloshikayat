begin;
select plan(9);

insert into auth.users (id, email) values ('11111111-1111-1111-1111-111111111111', 'a@test.local');

set local role service_role;
select is((select allowed from public.consume_geocode_usage('11111111-1111-1111-1111-111111111111', 2)), true, 'first call allowed');
select is((select allowed from public.consume_geocode_usage('11111111-1111-1111-1111-111111111111', 2)), true, 'second call allowed');
select is((select allowed from public.consume_geocode_usage('11111111-1111-1111-1111-111111111111', 2)), false, 'limit blocks the third');
select is((select geocode_calls from public.usage_daily where user_id = '11111111-1111-1111-1111-111111111111'), 2, 'blocked call is not counted');

insert into public.geocode_cache (lat_e4, lng_e4, result) values (129716, 775946, '{"address":"x"}');
select is((select count(*)::int from public.geocode_cache where expires_at > now() + interval '29 days'), 1, 'cache rows live about 30 days');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}', true);
select throws_ok($$ select * from public.geocode_cache $$, '42501', null, 'users cannot read the cache');
select throws_ok($$ insert into public.geocode_cache (lat_e4, lng_e4, result) values (1, 1, '{}') $$, '42501', null, 'users cannot write the cache');
select throws_ok($$ select * from public.consume_geocode_usage('11111111-1111-1111-1111-111111111111', 99) $$, '42501', null, 'users cannot call consume_geocode_usage');
select has_column('public', 'complaints', 'ward', 'complaints store the ward');

select * from finish();
rollback;
