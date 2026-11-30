begin;
select plan(12);

insert into auth.users (id, email) values
  ('81111111-1111-1111-1111-111111111111', 'one@test.local'),
  ('82222222-2222-2222-2222-222222222222', 'two@test.local'),
  ('83333333-3333-3333-3333-333333333333', null);

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"81111111-1111-1111-1111-111111111111","role":"authenticated"}', true);

select throws_ok($$ insert into public.complaints (category, summary, description, severity) values ('pothole', 'Pothole', 'Big pothole', 'high') $$,
  '42501', null, 'before onboarding a user cannot start a complaint');
select throws_ok($$ update public.profiles set onboarded_at = now() where id = '81111111-1111-1111-1111-111111111111' $$,
  '42501', null, 'a user cannot mark themself onboarded');
select throws_ok($$ select public.complete_onboarding('Asha Rao', '12345') $$, '23514', 'invalid_mobile', 'a bad number is refused');
select throws_ok($$ select public.complete_onboarding(' ', '9876500001') $$, '23514', 'invalid_name', 'a missing name is refused');
select lives_ok($$ select public.complete_onboarding('Asha Rao', '9876500001', 'Ravi Rao', '', 'Bengaluru') $$, 'onboarding with the required details works');
select results_eq($$ select email, father_name, address, onboarded_at is not null from public.profiles where id = '81111111-1111-1111-1111-111111111111' $$,
  $$ values ('one@test.local', 'Ravi Rao', null::text, true) $$, 'the e-mail comes from the sign-in; empty optional details stay empty');
select lives_ok($$ insert into public.complaints (category, summary, description, severity) values ('pothole', 'Pothole', 'Big pothole', 'high') $$,
  'an onboarded user can start a complaint');
select throws_ok($$ update public.profiles set mobile = null where id = '81111111-1111-1111-1111-111111111111' $$,
  '23514', null, 'a required detail cannot be emptied');

select set_config('request.jwt.claims', '{"sub":"82222222-2222-2222-2222-222222222222","role":"authenticated"}', true);
select throws_ok($$ select public.complete_onboarding('Someone Else', '9876500001') $$, '23505', 'mobile_taken', 'one mobile number, one account');

select set_config('request.jwt.claims', '{"sub":"83333333-3333-3333-3333-333333333333","role":"authenticated"}', true);
select throws_ok($$ select public.complete_onboarding('No Email', '9876500002') $$, '42501', 'account_required', 'a guest without a sign-in cannot onboard');

select set_config('request.jwt.claims', '{"sub":"81111111-1111-1111-1111-111111111111","role":"authenticated"}', true);
select public.delete_my_data();
select is(public.is_onboarded(), false, 'after delete my data the user onboards again');
select set_config('request.jwt.claims', '{"sub":"82222222-2222-2222-2222-222222222222","role":"authenticated"}', true);
select lives_ok($$ select public.complete_onboarding('Someone Else', '9876500001') $$, 'the freed number can be used');

select * from finish();
rollback;
