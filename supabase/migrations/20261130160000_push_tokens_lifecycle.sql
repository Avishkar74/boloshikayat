-- Push token lifecycle: a token belongs to one user at a time (the latest to register it), is refreshed
-- on every registration, can be disabled, and the worker can drop tokens the push services say are dead.

alter table public.push_tokens
  add column if not exists updated_at timestamptz not null default now(),
  add column if not exists last_seen timestamptz not null default now(),
  add column if not exists disabled boolean not null default false;

-- Registers (or re-registers) this device's token for the caller. If the token was bound to another user
-- (shared device, sign-out then anonymous sign-in), it moves to the caller.
create or replace function public.register_push_token(p_token text, p_platform text)
returns void language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid();
begin
  if uid is null then raise exception 'not signed in' using errcode = '42501'; end if;
  if coalesce(length(p_token), 0) = 0 or length(p_token) > 4096 then raise exception 'bad token' using errcode = '22023'; end if;
  delete from public.push_tokens where token = p_token and user_id <> uid;
  insert into public.push_tokens (user_id, token, platform, updated_at, last_seen, disabled)
    values (uid, p_token, coalesce(nullif(p_platform, ''), 'android'), now(), now(), false)
  on conflict (user_id, token) do update
    set platform = excluded.platform, updated_at = now(), last_seen = now(), disabled = false;
end $$;

revoke execute on function public.register_push_token from public, anon;
grant execute on function public.register_push_token to authenticated;

-- Removes this device's token for the caller (sign-out, delete my data).
create or replace function public.unregister_push_token(p_token text)
returns void language sql security definer set search_path = '' as $$
  delete from public.push_tokens where token = p_token and user_id = auth.uid();
$$;
revoke execute on function public.unregister_push_token from public, anon;
grant execute on function public.unregister_push_token to authenticated;

-- The worker drops tokens that Expo (DeviceNotRegistered) or a web push endpoint (404/410) reported dead.
create or replace function public.worker_drop_push_tokens(p_tokens text[])
returns int language plpgsql security definer set search_path = '' as $$
declare n int;
begin
  delete from public.push_tokens where token = any (p_tokens);
  get diagnostics n = row_count;
  return n;
end $$;
revoke execute on function public.worker_drop_push_tokens from public, anon, authenticated;
grant execute on function public.worker_drop_push_tokens to filing_worker, service_role;

-- The claim only carries tokens that are not disabled (copy of the previous definition, one filter added).
create or replace function public.claim_filing_job(p_worker_id text, p_lease_seconds int default 600)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare j public.filing_jobs; c public.complaints;
begin
  select * into j from public.filing_jobs
    where (status = 'queued' or (status in ('running', 'waiting') and lease_until < now()))
      and attempts < max_attempts
    order by created_at
    for update skip locked
    limit 1;
  if not found then return null; end if;
  update public.filing_jobs
    set status = 'running', attempts = attempts + 1, worker_id = p_worker_id,
        lease_until = now() + make_interval(secs => p_lease_seconds)
    where id = j.id returning * into j;
  select * into c from public.complaints where id = j.complaint_id;
  return jsonb_build_object(
    'job', to_jsonb(j),
    'complaint', to_jsonb(c),
    'profile', (select to_jsonb(p) from public.profiles p where p.id = c.user_id),
    'answers', coalesce((select jsonb_object_agg(a.field, a.answer) from (
        select distinct on (r.field) r.field, r.answer from public.info_requests r
        where r.user_id = c.user_id and r.status = 'answered' and r.answer is not null
        order by r.field, r.answered_at desc) a), '{}'),
    'push_tokens', coalesce((select jsonb_agg(jsonb_build_object('token', t.token, 'platform', t.platform))
        from public.push_tokens t where t.user_id = c.user_id and not t.disabled), '[]'));
end $$;
