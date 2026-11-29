-- LOCAL DEVELOPMENT ONLY (supabase db reset). Never pushed to the hosted project.
-- A test admin for the dashboard at /admin: admin@bolo.test / bolo-admin-local.
-- For the hosted project, create the user in the dashboard instead (docs/DEVELOPMENT.md).

insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
  confirmation_token, email_change, email_change_token_new, recovery_token)
values ('00000000-0000-0000-0000-000000000000', 'ad000000-0000-0000-0000-000000000001', 'authenticated', 'authenticated',
  'admin@bolo.test', extensions.crypt('bolo-admin-local', extensions.gen_salt('bf')), now(),
  '{"provider":"email","providers":["email"]}', '{}', now(), now(), '', '', '', '')
on conflict (id) do nothing;

insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
values (gen_random_uuid(), 'ad000000-0000-0000-0000-000000000001', 'ad000000-0000-0000-0000-000000000001',
  '{"sub":"ad000000-0000-0000-0000-000000000001","email":"admin@bolo.test","email_verified":true}', 'email', now(), now(), now())
on conflict do nothing;

insert into public.admins (user_id) values ('ad000000-0000-0000-0000-000000000001') on conflict do nothing;
