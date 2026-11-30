-- Explicit service_role grants for tables the Edge Functions (and the pgTAP tests) read directly. New CLI images no
-- longer auto-expose tables created by postgres, so usage_daily (20261130120000, 20261130150000) had none:
-- "permission denied for table usage_daily". Idempotent; all other tables got theirs in their own migration.
grant select, insert, update, delete on public.usage_daily to service_role;
grant select, update on public.profiles to service_role;
grant select, insert on public.conversation_messages, public.complaint_steps to service_role;
