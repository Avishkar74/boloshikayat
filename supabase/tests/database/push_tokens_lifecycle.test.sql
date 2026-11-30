begin;
select plan(7);

insert into auth.users (id, email) values
  ('51111111-1111-1111-1111-111111111111', 'p1@test.local'),
  ('52222222-2222-2222-2222-222222222222', 'p2@test.local');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"51111111-1111-1111-1111-111111111111","role":"authenticated"}', true);
select public.register_push_token('tok-1', 'android');
select is((select count(*)::int from public.push_tokens where token = 'tok-1'), 1, 'registered for user 1');
select public.register_push_token('tok-1', 'android');
select is((select count(*)::int from public.push_tokens where token = 'tok-1'), 1, 're-registering keeps one row');

select set_config('request.jwt.claims', '{"sub":"52222222-2222-2222-2222-222222222222","role":"authenticated"}', true);
select public.register_push_token('tok-1', 'android');
reset role;
select is((select user_id::text from public.push_tokens where token = 'tok-1'), '52222222-2222-2222-2222-222222222222', 'the token moves to the latest user');
select is((select count(*)::int from public.push_tokens where token = 'tok-1'), 1, 'and exists once');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"52222222-2222-2222-2222-222222222222","role":"authenticated"}', true);
select public.unregister_push_token('tok-1');
select is((select count(*)::int from public.push_tokens where token = 'tok-1'), 0, 'unregister removes it');
select throws_ok($$ select public.worker_drop_push_tokens(array['x']) $$, '42501', null, 'users cannot drop tokens');
reset role;

insert into public.push_tokens (user_id, token) values ('51111111-1111-1111-1111-111111111111', 'dead-1');
select is(public.worker_drop_push_tokens(array['dead-1']), 1, 'the worker drops a dead token');

select * from finish();
rollback;
