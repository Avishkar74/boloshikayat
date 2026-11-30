-- Cost guard for the `converse` Edge Function: a per-user daily call counter. Only the service role
-- (the Edge Function) can touch it; clients get no grants and no policies.

create table public.usage_daily (
  user_id uuid not null references auth.users on delete cascade,
  day date not null default (now() at time zone 'utc')::date,
  converse_calls int not null default 0,
  audio_calls int not null default 0,
  primary key (user_id, day)
);
alter table public.usage_daily enable row level security;
revoke all on public.usage_daily from anon, authenticated;

-- Counts one turn and says whether it was under the limits. A blocked turn is not counted.
-- One statement, so concurrent requests cannot both slip past the limit.
create function public.consume_usage(p_user uuid, p_audio boolean, p_limit int, p_audio_limit int)
returns table (allowed boolean, converse_calls int, audio_calls int)
language plpgsql security definer set search_path = '' as $$
declare
  today date := (now() at time zone 'utc')::date;
  row_ public.usage_daily;
begin
  -- A zero (or negative) limit blocks outright; the insert below would otherwise let a user's first call through.
  if p_limit <= 0 or (p_audio and p_audio_limit <= 0) then
    return query select false, coalesce(max(u.converse_calls), 0), coalesce(max(u.audio_calls), 0)
      from public.usage_daily u where u.user_id = p_user and u.day = today;
    return;
  end if;

  insert into public.usage_daily as u (user_id, day, converse_calls, audio_calls)
    values (p_user, today, 1, case when p_audio then 1 else 0 end)
  on conflict (user_id, day) do update
    set converse_calls = u.converse_calls + 1,
        audio_calls = u.audio_calls + case when p_audio then 1 else 0 end
    where u.converse_calls < p_limit and (not p_audio or u.audio_calls < p_audio_limit)
  returning u.* into row_;

  if found then
    return query select true, row_.converse_calls, row_.audio_calls;
  else
    return query select false, u.converse_calls, u.audio_calls from public.usage_daily u where u.user_id = p_user and u.day = today;
  end if;
end $$;

revoke execute on function public.consume_usage from public, anon, authenticated;
grant execute on function public.consume_usage to service_role;
