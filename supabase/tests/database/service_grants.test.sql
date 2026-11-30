begin;
select plan(13);

-- service role (Edge Functions) can use the guard tables and functions; clients cannot. has_*_privilege, not *_privs_are:
-- images that auto-expose tables give service_role extra privileges (TRUNCATE, ...) and an exact match would break.

select ok(has_table_privilege('service_role', 'public.usage_daily', 'SELECT, INSERT, UPDATE, DELETE'), 'service_role has full DML on usage_daily');
select ok(has_table_privilege('service_role', 'public.geocode_cache', 'SELECT, INSERT, UPDATE, DELETE'), 'service_role has full DML on geocode_cache');
select ok(has_table_privilege('service_role', 'public.phone_link_daily', 'SELECT, INSERT, UPDATE, DELETE'), 'service_role has full DML on phone_link_daily');
select ok(not has_table_privilege('anon', 'public.usage_daily', 'SELECT') and not has_table_privilege('anon', 'public.usage_daily', 'INSERT') and not has_table_privilege('anon', 'public.usage_daily', 'UPDATE'), 'anon has no access to usage_daily');
select ok(not has_table_privilege('authenticated', 'public.usage_daily', 'SELECT') and not has_table_privilege('authenticated', 'public.usage_daily', 'INSERT') and not has_table_privilege('authenticated', 'public.usage_daily', 'UPDATE'), 'authenticated has no access to usage_daily');
select ok(not has_table_privilege('anon', 'public.geocode_cache', 'SELECT') and not has_table_privilege('anon', 'public.geocode_cache', 'INSERT') and not has_table_privilege('anon', 'public.geocode_cache', 'UPDATE'), 'anon has no access to geocode_cache');
select ok(not has_table_privilege('authenticated', 'public.geocode_cache', 'SELECT') and not has_table_privilege('authenticated', 'public.geocode_cache', 'INSERT') and not has_table_privilege('authenticated', 'public.geocode_cache', 'UPDATE'), 'authenticated has no access to geocode_cache');
select ok(not has_table_privilege('anon', 'public.phone_link_daily', 'SELECT') and not has_table_privilege('anon', 'public.phone_link_daily', 'INSERT') and not has_table_privilege('anon', 'public.phone_link_daily', 'UPDATE'), 'anon has no access to phone_link_daily');
select ok(not has_table_privilege('authenticated', 'public.phone_link_daily', 'SELECT') and not has_table_privilege('authenticated', 'public.phone_link_daily', 'INSERT') and not has_table_privilege('authenticated', 'public.phone_link_daily', 'UPDATE'), 'authenticated has no access to phone_link_daily');

select ok(has_function_privilege('service_role', 'public.consume_geocode_usage(uuid, integer)', 'EXECUTE'), 'service_role can run consume_geocode_usage');
select ok(has_function_privilege('service_role', 'public.consume_usage(uuid, boolean, integer, integer)', 'EXECUTE'), 'service_role can run consume_usage');
select ok(has_function_privilege('service_role', 'public.consume_phone_link_attempt(uuid, integer)', 'EXECUTE'), 'service_role can run consume_phone_link_attempt');
select ok(not has_function_privilege('anon', 'public.consume_geocode_usage(uuid, integer)', 'EXECUTE') and not has_function_privilege('authenticated', 'public.consume_geocode_usage(uuid, integer)', 'EXECUTE'), 'clients cannot run consume_geocode_usage');

select * from finish();
rollback;
