-- Phone sign-in / recovery (Firebase Phone Auth + the `link-phone` Edge Function). An anonymous user is upgraded in
-- place to a permanent account whose alias e-mail is `91<10 digits>@phone.bolo.invalid`, so complaints stay.

-- ---------------------------------------------------------------- verified phone on profiles
-- Clients may no longer set mobile_verified, and editing the number clears it; only link-phone (service role,
-- through finalize_phone_link) marks a number verified.
revoke update on public.profiles from authenticated;
grant update (full_name, mobile, email, city, language, consent_at) on public.profiles to authenticated;

create function public.profiles_unverify_changed_mobile() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.mobile is distinct from old.mobile and current_user in ('authenticated', 'anon') then
    new.mobile_verified := false;
  end if;
  return new;
end $$;
create trigger profiles_unverify_mobile before update on public.profiles
  for each row execute function public.profiles_unverify_changed_mobile();

-- A verified number belongs to one account.
create unique index profiles_verified_mobile_key on public.profiles (mobile) where mobile_verified;

-- ---------------------------------------------------------------- helpers for the Edge Function (service role only)
create function public.find_user_by_alias(p_email text) returns uuid
language sql stable security definer set search_path = '' as $$
  select id from auth.users where email = p_email limit 1
$$;

-- After the admin API set the alias e-mail and phone: make sure the user is no longer flagged anonymous and the
-- profile carries the verified number. Raises unique_violation if another account already verified it.
create function public.finalize_phone_link(p_user uuid, p_mobile text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update auth.users set is_anonymous = false where id = p_user;
  update public.profiles set mobile = p_mobile, mobile_verified = true where id = p_user;
end $$;

-- ---------------------------------------------------------------- rate limit: small separate counter
create table public.phone_link_daily (
  user_id uuid not null references auth.users on delete cascade,
  day date not null default (now() at time zone 'utc')::date,
  attempts int not null default 0,
  primary key (user_id, day)
);
alter table public.phone_link_daily enable row level security;
revoke all on public.phone_link_daily from anon, authenticated;
grant select, insert, update, delete on public.phone_link_daily to service_role;
-- link-phone (service role) checks whether the anonymous caller already has complaints.
grant select on public.complaints to service_role;

-- Counts one attempt and says whether it was under the limit; a blocked attempt is not counted.
create function public.consume_phone_link_attempt(p_user uuid, p_limit int) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  today date := (now() at time zone 'utc')::date;
  counted int;
begin
  insert into public.phone_link_daily as u (user_id, day, attempts) values (p_user, today, 1)
  on conflict (user_id, day) do update set attempts = u.attempts + 1 where u.attempts < p_limit
  returning u.attempts into counted;
  return counted is not null;
end $$;

revoke execute on function public.find_user_by_alias, public.finalize_phone_link, public.consume_phone_link_attempt
  from public, anon, authenticated;
grant execute on function public.find_user_by_alias, public.finalize_phone_link, public.consume_phone_link_attempt to service_role;

-- delete_my_data (20261129170000) already works for a permanent user: it clears mobile and mobile_verified, which
-- frees the unique index, and leaves the auth user (and its alias) in place.
