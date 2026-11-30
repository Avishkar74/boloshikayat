-- A job requeued by worker_release_job (crashed worker) can have a complaint still in needs_you. The claim moves it back to
-- filing (needs_you -> filing is a worker transition) so the re-run can ask again or finish: needs_you -> filed is illegal.
-- Otherwise a copy of the previous definition (still filters disabled push tokens).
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
  if c.state = 'needs_you' then
    perform set_config('bolo.actor', 'worker', true);
    update public.complaints set state = 'filing', needs_you_reason = null where id = c.id returning * into c;
    perform set_config('bolo.actor', '', true);
  end if;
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
