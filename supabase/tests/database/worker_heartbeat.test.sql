begin;
select plan(11);

delete from public.worker_heartbeat;
insert into auth.users (id, email) values ('11111111-1111-1111-1111-111111111111', 'hb@test.local');

-- nobody has ever beaten: the age is unknown (null), not "0" and not an error
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}', true);
select is(public.filing_agent_age_seconds(), null, 'no heartbeat yet: age is null');
reset role;

-- the worker beats
set local role filing_worker;
select public.worker_beat('w1');
reset role;
select is((select count(*)::int from public.worker_heartbeat), 1, 'one row after the first beat');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}', true);
select ok(public.filing_agent_age_seconds() between 0 and 2, 'a citizen reads a fresh age');
reset role;

-- a second beat from the same worker updates the row, it does not add one
update public.worker_heartbeat set last_seen = now() - interval '90 seconds' where worker_id = 'w1';
set local role filing_worker;
select public.worker_beat('w1');
reset role;
select is((select count(*)::int from public.worker_heartbeat), 1, 'same worker keeps one row');
select ok((select last_seen from public.worker_heartbeat where worker_id = 'w1') > now() - interval '5 seconds', 'the beat refreshed last_seen');

-- the age is that of the freshest worker
update public.worker_heartbeat set last_seen = now() - interval '300 seconds';
insert into public.worker_heartbeat (worker_id, last_seen) values ('w2', now() - interval '20 seconds');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}', true);
select ok(public.filing_agent_age_seconds() between 19 and 22, 'age is that of the freshest worker');
reset role;

-- retired workers are pruned on the next beat
update public.worker_heartbeat set last_seen = now() - interval '2 days' where worker_id = 'w1';
set local role filing_worker;
select public.worker_beat('w2');
reset role;
select is((select count(*)::int from public.worker_heartbeat where worker_id = 'w1'), 0, 'a worker unseen for a day is pruned');

-- clients cannot read or write the table, nor beat on the worker's behalf
select ok(not has_table_privilege('authenticated', 'public.worker_heartbeat', 'SELECT')
  and not has_table_privilege('anon', 'public.worker_heartbeat', 'SELECT')
  and not has_table_privilege('authenticated', 'public.worker_heartbeat', 'INSERT'), 'the table is closed to clients');
select ok(not has_function_privilege('authenticated', 'public.worker_beat(text)', 'EXECUTE')
  and not has_function_privilege('anon', 'public.worker_beat(text)', 'EXECUTE'), 'clients cannot beat');
select ok(has_function_privilege('filing_worker', 'public.worker_beat(text)', 'EXECUTE'), 'the worker can beat');
select ok(has_function_privilege('authenticated', 'public.filing_agent_age_seconds()', 'EXECUTE')
  and not has_function_privilege('anon', 'public.filing_agent_age_seconds()', 'EXECUTE'), 'signed-in users read the age, anonymous callers do not');

select * from finish();
rollback;
