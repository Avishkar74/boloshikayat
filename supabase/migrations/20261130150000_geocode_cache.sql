-- Free maps backend (Nominatim reverse + Photon search behind the `geocode` Edge Function):
-- a reverse-geocode cache (Nominatim's usage policy asks for caching and max 1 request/second),
-- a per-user daily geocode counter, and the location columns the app now stores on a complaint.
-- Only the service role (the Edge Function) touches the cache and the counter.

create table public.geocode_cache (
  lat_e4 int not null,                    -- latitude * 10000, rounded (about 11 m)
  lng_e4 int not null,                    -- longitude * 10000, rounded
  result jsonb not null,                  -- the function's reverse response minus the portal, which is recomputed
  fetched_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '30 days'),
  primary key (lat_e4, lng_e4)
);
create index geocode_cache_expires on public.geocode_cache (expires_at);
alter table public.geocode_cache enable row level security;
revoke all on public.geocode_cache from anon, authenticated;
grant select, insert, update, delete on public.geocode_cache to service_role;

alter table public.usage_daily add column geocode_calls int not null default 0;

-- Counts one geocode call and says whether it was under the limit. A blocked call is not counted.
create function public.consume_geocode_usage(p_user uuid, p_limit int)
returns table (allowed boolean, geocode_calls int)
language plpgsql security definer set search_path = '' as $$
declare
  today date := (now() at time zone 'utc')::date;
  row_ public.usage_daily;
begin
  insert into public.usage_daily as u (user_id, day, geocode_calls)
    values (p_user, today, 1)
  on conflict (user_id, day) do update
    set geocode_calls = u.geocode_calls + 1
    where u.geocode_calls < p_limit
  returning u.* into row_;

  if found then
    return query select true, row_.geocode_calls;
  else
    return query select false, u.geocode_calls from public.usage_daily u where u.user_id = p_user and u.day = today;
  end if;
end $$;

revoke execute on function public.consume_geocode_usage from public, anon, authenticated;
grant execute on function public.consume_geocode_usage to service_role;

-- Location detail the geocoder returns; nullable so old drafts and text-only complaints stay valid.
alter table public.complaints
  add column pincode text check (pincode ~ '^[0-9]{6}$'),
  add column ward text check (char_length(ward) <= 100),
  add column accuracy_m double precision check (accuracy_m >= 0);
