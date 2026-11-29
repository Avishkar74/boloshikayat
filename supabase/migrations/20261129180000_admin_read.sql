-- Admin dashboard (TRD decision 22): read-only access to every row for listed admins.
-- An admin is an email/password Supabase user whose id is in public.admins. Nobody can make themself an
-- admin: the table has no grants, so rows are added only with SQL by the project owner (DEVELOPMENT.md).

create table public.admins (
  user_id uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.admins enable row level security;
revoke all on public.admins from anon, authenticated;

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.admins where user_id = auth.uid())
$$;
revoke execute on function public.is_admin from public, anon;
grant execute on function public.is_admin to authenticated;

-- These add to the "own ..." select policies. Admins get no insert, update or delete policy anywhere,
-- and the state machine still only moves through the RPCs, so the dashboard cannot change anything.
create policy "admins read profiles" on public.profiles for select to authenticated using ((select public.is_admin()));
create policy "admins read complaints" on public.complaints for select to authenticated using ((select public.is_admin()));
create policy "admins read steps" on public.complaint_steps for select to authenticated using ((select public.is_admin()));
create policy "admins read messages" on public.conversation_messages for select to authenticated using ((select public.is_admin()));
create policy "admins read filing jobs" on public.filing_jobs for select to authenticated using ((select public.is_admin()));
create policy "admins read files" on storage.objects for select to authenticated
  using (bucket_id in ('complaint-photos', 'dry-run-screenshots') and (select public.is_admin()));
