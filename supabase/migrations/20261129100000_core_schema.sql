-- Bolo Shikayat core schema (TRD 5.1, 7.2). Lists below must match shared/src;
-- shared/test/migration-sync.test.ts checks that they do.

-- ---------------------------------------------------------------- types
create type public.complaint_state as enum ('drafted', 'filing', 'needs_you', 'filed', 'failed');
create type public.needs_you_reason as enum ('otp', 'captcha', 'email_verification', 'anonymity_decision', 'other');
create type public.input_mode as enum ('voice', 'text');
create type public.filing_mode as enum ('dry_run', 'submit');
create type public.job_status as enum ('queued', 'running', 'waiting', 'done', 'failed');

create or replace function public.touch_updated_at() returns trigger
language plpgsql as $$ begin new.updated_at := now(); return new; end $$;

-- ---------------------------------------------------------------- profiles
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text,
  mobile text,
  mobile_verified boolean not null default false,
  email text,
  city text,
  language text not null default 'en' constraint profiles_language_check check (language in ('en', 'hi')),
  consent_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger profiles_touch before update on public.profiles
  for each row execute function public.touch_updated_at();

-- Every auth user (including the anonymous MVP user) gets a profile row.
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id) values (new.id) on conflict do nothing;
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------- portals
create table public.portals (
  id text primary key,
  name text not null,
  script_version text,
  test_status text not null default 'untested' check (test_status in ('untested', 'dry_run_ok', 'verified')),
  anonymous_allowed boolean not null default false,
  needs_account boolean not null default false
);
insert into public.portals (id, name, needs_account) values
  ('karnataka_ipgrs', 'Karnataka iPGRS', false),
  ('pune_pmc', 'Pune PMC', true);

-- ---------------------------------------------------------------- complaints
create table public.complaints (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  state public.complaint_state not null default 'drafted',
  needs_you_reason public.needs_you_reason,
  language text not null default 'en' check (language in ('en', 'hi')),
  category text constraint complaints_category_check check (category in
    ('pothole', 'garbage', 'streetlight', 'drainage', 'sewage', 'water_supply', 'illegal_dumping', 'other')),
  summary text check (char_length(summary) <= 120),
  description text check (char_length(description) <= 2000),
  severity text constraint complaints_severity_check check (severity in ('low', 'medium', 'high')),
  location_text text,
  user_words text,
  anonymous_requested boolean not null default false,
  lat double precision check (lat between -90 and 90),
  lng double precision check (lng between -180 and 180),
  address text,
  city text,
  photo_paths text[] not null default '{}',
  department text,
  portal_id text references public.portals (id),
  ticket_number text,
  failure_reason text,
  confirmed_at timestamptz,
  filed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index complaints_user_created on public.complaints (user_id, created_at desc);
create trigger complaints_touch before update on public.complaints
  for each row execute function public.touch_updated_at();

-- State machine: the same table as shared/src/stateMachine.ts. State only changes through the
-- RPCs below, which set bolo.actor for the transaction.
create or replace function public.allowed_transition(f public.complaint_state, t public.complaint_state)
returns text language sql immutable as $$
  select case
    when f = 'drafted'   and t = 'filing'    then 'app'
    when f = 'filing'    and t in ('needs_you', 'filed', 'failed') then 'worker'
    when f = 'needs_you' and t in ('filing', 'failed') then 'worker'
    when f = 'needs_you' and t = 'drafted'   then 'app'
    when f = 'failed'    and t in ('filing', 'drafted') then 'app'
  end
$$;

create or replace function public.enforce_complaint_state() returns trigger
language plpgsql as $$
declare actor text := nullif(current_setting('bolo.actor', true), '');
begin
  if new.state is distinct from old.state then
    if actor is null or public.allowed_transition(old.state, new.state) is distinct from actor then
      raise exception 'illegal complaint transition % -> % by %', old.state, new.state, coalesce(actor, 'direct update')
        using errcode = 'check_violation';
    end if;
  elsif old.state <> 'drafted' and actor is null then
    raise exception 'complaint can only be edited while drafted' using errcode = 'check_violation';
  end if;
  return new;
end $$;
create trigger complaints_state_guard before update on public.complaints
  for each row execute function public.enforce_complaint_state();

create or replace function public.enforce_complaint_insert() returns trigger
language plpgsql as $$
begin
  if new.state <> 'drafted' then
    raise exception 'complaints start as drafted' using errcode = 'check_violation';
  end if;
  return new;
end $$;
create trigger complaints_insert_guard before insert on public.complaints
  for each row execute function public.enforce_complaint_insert();

-- ---------------------------------------------------------------- complaint_steps
create table public.complaint_steps (
  id bigint generated always as identity primary key,
  complaint_id uuid not null references public.complaints (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  code text not null constraint complaint_steps_code_check check (code in (
    'confirmed', 'opening_portal', 'account_created', 'logging_in', 'filling_details', 'uploading_photo',
    'needs_you', 'resumed', 'dry_run_complete', 'submitted', 'filed', 'failed', 'cancelled', 'retry_requested')),
  params jsonb not null default '{}',
  created_at timestamptz not null default now()
);
create index complaint_steps_complaint on public.complaint_steps (complaint_id, id);

-- ---------------------------------------------------------------- conversation_messages
create table public.conversation_messages (
  id bigint generated always as identity primary key,
  complaint_id uuid not null references public.complaints (id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  role text not null check (role in ('user', 'agent')),
  mode public.input_mode not null,
  language text not null check (language in ('en', 'hi')),
  text text not null check (char_length(text) between 1 and 4000),
  created_at timestamptz not null default now()
);
create index conversation_messages_complaint on public.conversation_messages (complaint_id, id);

-- ---------------------------------------------------------------- push_tokens
create table public.push_tokens (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  token text not null,
  platform text not null default 'android',
  created_at timestamptz not null default now(),
  primary key (user_id, token)
);

-- ---------------------------------------------------------------- portal_accounts
-- One per user per portal. The password lives in Supabase Vault (Phase 2); only its secret id is here.
create table public.portal_accounts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  portal_id text not null references public.portals (id),
  username text not null,
  password_secret_id uuid,
  created_at timestamptz not null default now(),
  unique (user_id, portal_id)
);

-- ---------------------------------------------------------------- filing_jobs
create table public.filing_jobs (
  id bigint generated always as identity primary key,
  complaint_id uuid not null references public.complaints (id) on delete cascade,
  mode public.filing_mode not null default 'dry_run',
  status public.job_status not null default 'queued',
  attempts int not null default 0,
  max_attempts int not null default 3, -- first try plus two retries (PRD filing rules)
  lease_until timestamptz,
  worker_id text,
  last_error text,
  screenshot_path text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index filing_jobs_claimable on public.filing_jobs (created_at) where status = 'queued';
create unique index filing_jobs_one_active on public.filing_jobs (complaint_id)
  where status in ('queued', 'running', 'waiting');
create trigger filing_jobs_touch before update on public.filing_jobs
  for each row execute function public.touch_updated_at();

-- ---------------------------------------------------------------- row-level security
alter table public.profiles enable row level security;
alter table public.portals enable row level security;
alter table public.complaints enable row level security;
alter table public.complaint_steps enable row level security;
alter table public.conversation_messages enable row level security;
alter table public.push_tokens enable row level security;
alter table public.portal_accounts enable row level security;
alter table public.filing_jobs enable row level security;

create policy "own profile" on public.profiles for select to authenticated using (id = (select auth.uid()));
create policy "update own profile" on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));
create policy "delete own profile" on public.profiles for delete to authenticated using (id = (select auth.uid()));

create policy "portals readable" on public.portals for select to authenticated using (true);

create policy "own complaints" on public.complaints for select to authenticated using (user_id = (select auth.uid()));
create policy "create own drafts" on public.complaints for insert to authenticated
  with check (user_id = (select auth.uid()));
create policy "edit own drafts" on public.complaints for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "delete own drafts" on public.complaints for delete to authenticated
  using (user_id = (select auth.uid()) and state = 'drafted');

create policy "own steps" on public.complaint_steps for select to authenticated using (user_id = (select auth.uid()));

create policy "own messages" on public.conversation_messages for select to authenticated
  using (user_id = (select auth.uid()));
create policy "add own messages" on public.conversation_messages for insert to authenticated
  with check (user_id = (select auth.uid())
    and exists (select 1 from public.complaints c where c.id = complaint_id and c.user_id = (select auth.uid())));

create policy "own push tokens" on public.push_tokens for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

create policy "own portal accounts" on public.portal_accounts for select to authenticated
  using (user_id = (select auth.uid()));

create policy "own filing jobs" on public.filing_jobs for select to authenticated
  using (exists (select 1 from public.complaints c where c.id = complaint_id and c.user_id = (select auth.uid())));

-- Explicit least-privilege grants. anon gets nothing; users never write steps, jobs or
-- accounts directly, only through the RPCs below.
revoke all on all tables in schema public from anon, authenticated;
grant select, update, delete on public.profiles to authenticated;
grant select on public.portals, public.complaint_steps, public.portal_accounts, public.filing_jobs to authenticated;
grant select, insert, update, delete on public.complaints to authenticated;
grant select, insert on public.conversation_messages to authenticated;
grant select, insert, delete on public.push_tokens to authenticated;

-- ---------------------------------------------------------------- app RPCs (actor = app)
create or replace function public.confirm_complaint(p_complaint_id uuid) returns bigint
language plpgsql security definer set search_path = '' as $$
declare c public.complaints; job_id bigint;
begin
  select * into c from public.complaints where id = p_complaint_id and user_id = auth.uid() for update;
  if not found then raise exception 'complaint not found' using errcode = 'no_data_found'; end if;
  if c.portal_id is null then raise exception 'unsupported_location' using errcode = 'check_violation'; end if;
  if c.category is null or c.summary is null or c.description is null then
    raise exception 'complaint_incomplete' using errcode = 'check_violation';
  end if;
  perform set_config('bolo.actor', 'app', true);
  update public.complaints set state = 'filing', confirmed_at = now(), failure_reason = null where id = c.id;
  perform set_config('bolo.actor', '', true);
  insert into public.complaint_steps (complaint_id, user_id, code, params)
    values (c.id, c.user_id, 'confirmed', jsonb_build_object('portal', c.portal_id));
  insert into public.filing_jobs (complaint_id) values (c.id) returning id into job_id;
  return job_id;
end $$;

create or replace function public.cancel_complaint(p_complaint_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare c public.complaints;
begin
  select * into c from public.complaints where id = p_complaint_id and user_id = auth.uid() for update;
  if not found then raise exception 'complaint not found' using errcode = 'no_data_found'; end if;
  perform set_config('bolo.actor', 'app', true);
  update public.complaints set state = 'drafted', needs_you_reason = null where id = c.id;
  perform set_config('bolo.actor', '', true);
  update public.filing_jobs set status = 'failed', last_error = 'cancelled', lease_until = null
    where complaint_id = c.id and status in ('queued', 'running', 'waiting');
  insert into public.complaint_steps (complaint_id, user_id, code) values (c.id, c.user_id, 'cancelled');
end $$;

create or replace function public.retry_complaint(p_complaint_id uuid) returns bigint
language plpgsql security definer set search_path = '' as $$
declare c public.complaints; job_id bigint;
begin
  select * into c from public.complaints where id = p_complaint_id and user_id = auth.uid() for update;
  if not found then raise exception 'complaint not found' using errcode = 'no_data_found'; end if;
  perform set_config('bolo.actor', 'app', true);
  update public.complaints set state = 'filing', failure_reason = null where id = c.id;
  perform set_config('bolo.actor', '', true);
  insert into public.complaint_steps (complaint_id, user_id, code) values (c.id, c.user_id, 'retry_requested');
  insert into public.filing_jobs (complaint_id) values (c.id) returning id into job_id;
  return job_id;
end $$;

revoke execute on function public.confirm_complaint, public.cancel_complaint, public.retry_complaint from public, anon;
grant execute on function public.confirm_complaint, public.cancel_complaint, public.retry_complaint to authenticated;

-- ---------------------------------------------------------------- worker role and RPCs (actor = worker)
-- The worker calls PostgREST with a JWT whose role claim is filing_worker. It has no table
-- grants: it can only call the functions below.
create role filing_worker nologin;
grant filing_worker to authenticator;
-- PG16+: the creator only gets ADMIN on a new role; take SET too so `set role filing_worker` works for the migration user (tests).
grant filing_worker to current_user;
grant usage on schema public to filing_worker;

create or replace function public.claim_filing_job(p_worker_id text, p_lease_seconds int default 600)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare j public.filing_jobs;
begin
  select * into j from public.filing_jobs
    where (status = 'queued' or (status in ('running', 'waiting') and lease_until < now()))
      and attempts < max_attempts
    order by created_at
    for update skip locked
    limit 1;
  if not found then return null; end if;
  update public.filing_jobs
    set status = 'running', attempts = attempts + 1, worker_id = p_worker_id,
        lease_until = now() + make_interval(secs => p_lease_seconds)
    where id = j.id returning * into j;
  return jsonb_build_object(
    'job', to_jsonb(j),
    'complaint', (select to_jsonb(c) from public.complaints c where c.id = j.complaint_id),
    'profile', (select to_jsonb(p) from public.profiles p
                join public.complaints c on c.user_id = p.id where c.id = j.complaint_id));
end $$;

create or replace function public.worker_add_step(p_job_id bigint, p_code text, p_params jsonb default '{}')
returns void language plpgsql security definer set search_path = '' as $$
begin
  insert into public.complaint_steps (complaint_id, user_id, code, params)
    select c.id, c.user_id, p_code, coalesce(p_params, '{}')
    from public.filing_jobs j join public.complaints c on c.id = j.complaint_id where j.id = p_job_id;
end $$;

-- Moves the complaint and its job together. p_state: needs_you | filing | filed | failed.
create or replace function public.worker_set_state(
  p_job_id bigint, p_state public.complaint_state,
  p_reason public.needs_you_reason default null, p_error text default null,
  p_ticket text default null, p_screenshot_path text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare j public.filing_jobs;
begin
  select * into j from public.filing_jobs where id = p_job_id for update;
  if not found then raise exception 'job not found' using errcode = 'no_data_found'; end if;
  perform set_config('bolo.actor', 'worker', true);
  update public.complaints set
    state = p_state,
    needs_you_reason = case when p_state = 'needs_you' then p_reason end,
    failure_reason = case when p_state = 'failed' then p_error end,
    ticket_number = coalesce(p_ticket, ticket_number),
    filed_at = case when p_state = 'filed' then now() else filed_at end
  where id = j.complaint_id;
  perform set_config('bolo.actor', '', true);
  update public.filing_jobs set
    status = case p_state when 'needs_you' then 'waiting' when 'filing' then 'running'
                          when 'filed' then 'done' else 'failed' end::public.job_status,
    last_error = coalesce(p_error, last_error),
    screenshot_path = coalesce(p_screenshot_path, screenshot_path),
    lease_until = case when p_state in ('filed', 'failed') then null else lease_until end
  where id = j.id;
end $$;

-- A failed attempt that may still be retried goes back to the queue without changing the complaint.
create or replace function public.worker_release_job(p_job_id bigint, p_error text)
returns void language sql security definer set search_path = '' as $$
  update public.filing_jobs set status = 'queued', lease_until = null, last_error = p_error where id = p_job_id;
$$;

revoke execute on function public.claim_filing_job, public.worker_add_step, public.worker_set_state,
  public.worker_release_job from public, anon, authenticated;
grant execute on function public.claim_filing_job, public.worker_add_step, public.worker_set_state,
  public.worker_release_job to filing_worker, service_role;

-- ---------------------------------------------------------------- realtime
alter publication supabase_realtime add table public.complaints, public.complaint_steps;

-- ---------------------------------------------------------------- storage
insert into storage.buckets (id, name, public) values
  ('complaint-photos', 'complaint-photos', false),
  ('dry-run-screenshots', 'dry-run-screenshots', false);

-- Objects live under "<user id>/...".
create policy "own photos read" on storage.objects for select to authenticated
  using (bucket_id in ('complaint-photos', 'dry-run-screenshots')
         and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "own photos write" on storage.objects for insert to authenticated
  with check (bucket_id = 'complaint-photos' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "own photos delete" on storage.objects for delete to authenticated
  using (bucket_id = 'complaint-photos' and (storage.foldername(name))[1] = (select auth.uid())::text);
