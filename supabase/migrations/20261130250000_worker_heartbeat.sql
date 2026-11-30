-- Worker heartbeat: the filing worker says "I am alive" every ~15 seconds so the app can tell a citizen whose
-- complaint is queued whether anything is there to pick it up (TRD decision 35). Before this, a queued job with
-- no worker showed only a spinner, indistinguishable from a healthy queue.
--
-- The table holds no worker details beyond an opaque id and is closed to every API role (RLS on, no policy, no
-- grant). Writers use worker_beat (filing_worker); readers use filing_agent_age_seconds, which returns only how
-- many seconds ago any worker was last seen (null when none ever was), so a citizen learns nothing else.

create table public.worker_heartbeat (
  worker_id text primary key check (char_length(worker_id) between 1 and 64),
  last_seen timestamptz not null default now()
);
alter table public.worker_heartbeat enable row level security;
revoke all on table public.worker_heartbeat from public, anon, authenticated;

create or replace function public.worker_beat(p_worker_id text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  insert into public.worker_heartbeat (worker_id, last_seen) values (left(p_worker_id, 64), now())
    on conflict (worker_id) do update set last_seen = excluded.last_seen;
  -- workers that were renamed or retired do not pile up
  delete from public.worker_heartbeat where last_seen < now() - interval '1 day';
end $$;
revoke execute on function public.worker_beat(text) from public, anon, authenticated;
grant execute on function public.worker_beat(text) to filing_worker, service_role;

create or replace function public.filing_agent_age_seconds()
returns integer language sql stable security definer set search_path = '' as $$
  select case when count(*) = 0 then null else greatest(0, floor(extract(epoch from now() - max(last_seen)))::int) end
  from public.worker_heartbeat; -- greatest() skips nulls, so an empty table needs its own branch
$$;
revoke execute on function public.filing_agent_age_seconds() from public, anon;
grant execute on function public.filing_agent_age_seconds() to authenticated, service_role;
