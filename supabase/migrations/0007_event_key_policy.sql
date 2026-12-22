-- Security advisor: crm_private.event_key had row-level security on but no policy.
-- The table is only written by crm_private.write_event; nobody reads it directly.
-- An explicit "no rows" policy states that. Touches nothing in public.
-- Rollback: drop policy event_key_no_direct_access on crm_private.event_key;
create policy event_key_no_direct_access on crm_private.event_key
  for all to authenticated, anon using (false) with check (false);
