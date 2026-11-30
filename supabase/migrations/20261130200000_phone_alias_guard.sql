-- link-phone finds a phone account by its alias e-mail, so nothing else may create one: a stranger could otherwise
-- sign up as 91<number>@phone.bolo.invalid with their own password and be handed the real owner on verification.
-- link-phone marks its accounts with app_metadata.phone_alias, which only the admin API can write. The check runs
-- at commit because GoTrue writes the e-mail and the metadata in separate statements.

create function public.guard_phone_alias() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from auth.users u where u.id = new.id and u.email ilike '%@phone.bolo.invalid'
             and u.raw_app_meta_data ->> 'phone_alias' is distinct from lower(u.email)) then
    raise exception 'this e-mail address is reserved' using errcode = '42501';
  end if;
  return null;
end $$;
revoke execute on function public.guard_phone_alias from public, anon, authenticated;

create constraint trigger guard_phone_alias after insert or update on auth.users
  deferrable initially deferred for each row execute function public.guard_phone_alias();

-- An alias account that predates this migration carries no mark and is not trusted.
create or replace function public.find_user_by_alias(p_email text) returns uuid
language sql stable security definer set search_path = '' as $$
  select id from auth.users where email = p_email and raw_app_meta_data ->> 'phone_alias' = p_email limit 1
$$;
