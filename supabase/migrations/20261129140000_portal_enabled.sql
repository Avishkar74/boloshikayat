-- iPGRS-only demo (TRD decision log, 29 Nov 2026): PMC CARE is unreachable, so Pune PMC stays in the
-- registry but is disabled. Mirrors `enabled` in shared/src/portals.ts.

alter table public.portals add column enabled boolean not null default false;
update public.portals set enabled = (id = 'karnataka_ipgrs');

create or replace function public.confirm_complaint(p_complaint_id uuid) returns bigint
language plpgsql security definer set search_path = '' as $$
declare c public.complaints; job_id bigint;
begin
  select * into c from public.complaints where id = p_complaint_id and user_id = auth.uid() for update;
  if not found then raise exception 'complaint not found' using errcode = 'no_data_found'; end if;
  if c.portal_id is null or not exists (select 1 from public.portals p where p.id = c.portal_id and p.enabled) then
    raise exception 'unsupported_location' using errcode = 'check_violation';
  end if;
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

-- iPGRS offers its own anonymous option in step 3 (verified against the live form, 29 Nov 2026).
update public.portals set anonymous_allowed = true where id = 'karnataka_ipgrs';
