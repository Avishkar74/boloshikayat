-- One mobile number, one account (TRD decision 31). A verified number is what the account is signed into with, so
-- its owner can no longer edit it: before this, an edit only dropped the verified mark and left the account's
-- sign-in alias and its profile number apart. Unverified numbers stay editable.
create or replace function public.profiles_unverify_changed_mobile() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.mobile is distinct from old.mobile and current_user in ('authenticated', 'anon') then
    if old.mobile_verified then
      raise exception 'mobile_is_account_identity' using errcode = 'check_violation';
    end if;
    new.mobile_verified := false;
  end if;
  return new;
end $$;
