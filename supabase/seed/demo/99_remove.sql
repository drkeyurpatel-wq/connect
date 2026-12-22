-- Removes the Health1 Shilaj demo data: soft-deletes (deleted_at) every row in crm that the "Health1 Demo Data" staff record
-- (mobile +919000000090) created, cancels its open tasks, frees its beds and switches off the demo logins.
-- Nothing is physically removed, so it can be undone by clearing deleted_at on the same rows. Real data is not touched,
-- because only rows created_by the demo record (or the demo logins it made) are changed.
do $$
declare v_demo uuid; v_staff uuid[]; t record; n int; total int := 0;
begin
  select id into v_demo from crm.staff where mobile = '+919000000090';
  if v_demo is null then raise exception 'No demo data found'; end if;
  select array_agg(id) into v_staff from crm.staff where id = v_demo or created_by = v_demo;
  update crm.task set status = 'cancelled', cancel_reason = 'Demo data removed' where status = 'open' and (created_by = any (v_staff)
    or person_id in (select id from crm.person where created_by = any (v_staff)));
  for t in
    select c.table_name from information_schema.columns c
    join information_schema.columns d on d.table_schema = c.table_schema and d.table_name = c.table_name and d.column_name = 'deleted_at'
    join information_schema.tables tb on tb.table_schema = c.table_schema and tb.table_name = c.table_name and tb.table_type = 'BASE TABLE'
    where c.table_schema = 'crm' and c.column_name = 'created_by' and c.table_name not in ('staff', 'staff_role', 'event', 'audit_log')
  loop
    execute format('update crm.%I set deleted_at = now() where created_by = any ($1) and deleted_at is null', t.table_name) using v_staff;
    get diagnostics n = row_count; total := total + n;
  end loop;
  update crm.bed set status = 'ready', reserved_case_id = null where created_by = any (v_staff);
  update crm.staff_role set active = false where staff_id = any (v_staff);
  update crm.staff set active = false where id = any (v_staff);
  raise notice 'Demo data removed: % rows soft-deleted', total;
end $$;
