-- "Delete my data" from Settings (PRD privacy, DPDP deletion on request). Removes every complaint (with its
-- steps, messages and jobs by cascade), portal accounts and push tokens, and clears the profile. Storage
-- files are removed by the app through the Storage API, which these policies allow.

create or replace function public.delete_my_data() returns void
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid();
begin
  if uid is null then raise exception 'not signed in' using errcode = 'insufficient_privilege'; end if;
  delete from public.complaints where user_id = uid;
  delete from public.portal_accounts where user_id = uid;
  delete from public.push_tokens where user_id = uid;
  update public.profiles
    set full_name = null, mobile = null, mobile_verified = false, email = null, city = null, consent_at = null
    where id = uid;
end $$;

revoke execute on function public.delete_my_data from public, anon;
grant execute on function public.delete_my_data to authenticated;

create policy "own screenshots delete" on storage.objects for delete to authenticated
  using (bucket_id = 'dry-run-screenshots' and (storage.foldername(name))[1] = (select auth.uid())::text);
