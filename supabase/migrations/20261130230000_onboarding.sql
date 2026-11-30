-- Accounts are Google or e-mail sign-ins that finish onboarding (TRD decision 32). Only an onboarded user can
-- start a complaint. The mobile number is not yet verified by code (on hold for the demo), but it is still one
-- number per account.

alter table public.profiles
  add column father_name text check (char_length(father_name) <= 100),
  add column address text check (char_length(address) <= 400),
  add column onboarded_at timestamptz;

create unique index profiles_onboarded_mobile_key on public.profiles (mobile) where onboarded_at is not null;

-- onboarded_at is set only by complete_onboarding; the e-mail is the one signed in with.
revoke update on public.profiles from authenticated;
grant update (full_name, mobile, city, language, consent_at, father_name, address) on public.profiles to authenticated;

-- An onboarded user can edit their details but not empty the required ones.
create function public.profiles_keep_required() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.onboarded_at is not null and current_user in ('authenticated', 'anon')
     and (char_length(btrim(coalesce(new.full_name, ''))) < 2 or coalesce(new.mobile, '') !~ '^[6-9][0-9]{9}$') then
    raise exception 'required_detail_missing' using errcode = 'check_violation';
  end if;
  return new;
end $$;
create trigger profiles_keep_required before update on public.profiles
  for each row execute function public.profiles_keep_required();

create function public.complete_onboarding(
  p_full_name text, p_mobile text, p_father_name text default null, p_address text default null, p_city text default null
) returns void language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); who jsonb;
begin
  -- to_jsonb: a database-only image may not have every column GoTrue adds to auth.users
  select to_jsonb(u) into who from auth.users u where u.id = uid;
  if who is null or coalesce((who ->> 'is_anonymous')::boolean, false) or coalesce(who ->> 'email', '') = '' then
    raise exception 'account_required' using errcode = 'insufficient_privilege';
  end if;
  if char_length(btrim(coalesce(p_full_name, ''))) not between 2 and 100 then
    raise exception 'invalid_name' using errcode = 'check_violation';
  end if;
  if coalesce(p_mobile, '') !~ '^[6-9][0-9]{9}$' then
    raise exception 'invalid_mobile' using errcode = 'check_violation';
  end if;
  update public.profiles set
    full_name = btrim(p_full_name), mobile = p_mobile, email = who ->> 'email',
    father_name = nullif(btrim(p_father_name), ''), address = nullif(btrim(p_address), ''), city = nullif(btrim(p_city), ''),
    -- a number proven earlier with a code stays proven only if it is the same one
    mobile_verified = mobile_verified and mobile is not distinct from p_mobile,
    consent_at = coalesce(consent_at, now()), onboarded_at = coalesce(onboarded_at, now())
  where id = uid;
exception when unique_violation then
  raise exception 'mobile_taken' using errcode = 'unique_violation';
end $$;
revoke execute on function public.complete_onboarding from public, anon;
grant execute on function public.complete_onboarding to authenticated;

create function public.is_onboarded() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles where id = auth.uid() and onboarded_at is not null)
$$;
revoke execute on function public.is_onboarded from public, anon;
grant execute on function public.is_onboarded to authenticated;

-- Restrictive: on top of "create own drafts", never instead of it.
create policy "only onboarded users start complaints" on public.complaints as restrictive for insert to authenticated
  with check ((select public.is_onboarded()));

-- "Delete my data" also forgets the new details, so the user onboards again.
create or replace function public.delete_my_data() returns void
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid();
begin
  if uid is null then raise exception 'not signed in' using errcode = 'insufficient_privilege'; end if;
  delete from public.complaints where user_id = uid;
  delete from public.portal_accounts where user_id = uid;
  delete from public.push_tokens where user_id = uid;
  update public.profiles
    set full_name = null, mobile = null, mobile_verified = false, email = null, city = null, consent_at = null,
        father_name = null, address = null, onboarded_at = null
    where id = uid;
end $$;
