-- One audit write for a list of patients. The home work list wrote one crm.audit_log row per patient with a separate call
-- each (up to 100 calls per screen), which made the home screen slow. crm.log_reads writes the same rows in one call.
-- Rollback: revoke execute on function crm.log_reads(text, uuid[], uuid) from authenticated (the function can stay).

create or replace function crm.log_reads(p_table text, p_person_ids uuid[], p_centre_id uuid, p_action text default 'read')
returns void language sql set search_path = '' as $$
  insert into crm.audit_log (centre_id, actor_staff_id, actor_auth_uid, action, table_name, row_id, person_id)
  select p_centre_id, crm_private.current_staff_id(), (select auth.uid()), p_action, p_table, x.id, x.id
  from (select distinct unnest(p_person_ids) as id) x
  where x.id is not null
$$;

revoke execute on function crm.log_reads(text, uuid[], uuid, text) from public, anon;
grant execute on function crm.log_reads(text, uuid[], uuid, text) to authenticated, service_role;
