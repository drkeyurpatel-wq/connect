-- Keeps the audit trigger off crm.webhook_inbox for good: raw webhook bodies must not be copied into the audit log,
-- and attach_audit() is run again after every new table.
-- Rollback: re-create the function from 0004.
create or replace function crm_private.attach_audit() returns void
language plpgsql security definer set search_path = '' as $$
declare r record;
begin
  for r in
    select c.oid, c.relname from pg_catalog.pg_class c
    join pg_catalog.pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'crm' and c.relkind = 'r' and not c.relispartition
      and c.relname not in ('audit_log', 'webhook_inbox')
      and not exists (select 1 from pg_catalog.pg_trigger t where t.tgrelid = c.oid and t.tgname = c.relname || '_audit')
  loop
    execute format('create trigger %I after insert or update on crm.%I for each row execute function crm_private.audit_row()',
                   r.relname || '_audit', r.relname);
  end loop;
end $$;
revoke execute on function crm_private.attach_audit() from public, anon;
