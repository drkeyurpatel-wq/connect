-- 0169: nobody who booked and did not come is forgotten, also for a health check and for day-care.
--   * A missed health check was only marked "did not come"; no desk was told. Now the call centre gets the call, as after every other missed visit.
--   * A day-care session that a desk cancels (fever, no bed, wrong day) has to be booked again: the front desk is asked to fix another day, unless the rest of the
--     course was cancelled too. Until now this happened only when the patient said no on the phone.
--   * A visit marked as missed by mistake and put back no longer leaves the call behind.
-- Rollback: set the task type HC_MISSED inactive; apply the function texts of 0092, 0100, 0110, 0145 and the view of 0166 again.

insert into crm.task_type (code, name, owner_role_id, sla_policy_id, active, display_order, stop_code, needs_outcome, show_at_once, with_patient, stops_at_death)
select 'HC_MISSED', 'Missed health check: call', c.owner_role_id, m.sla_policy_id, true, m.display_order, 'appointment', true, false, true, true
from crm.task_type c, crm.task_type m where c.code = 'HC_CONFIRM' and m.code = 'DAYCARE_MISSED' and not exists (select 1 from crm.task_type x where x.code = 'HC_MISSED');
update crm.kb_article set task_codes = array_append(task_codes, 'HC_MISSED') where 'DAYCARE_MISSED' = any (task_codes) and not 'HC_MISSED' = any (task_codes);

select crm_private.put_in('crm_private.event_loops()', 'health_check.no_show', array['elsif new.name = ''followup.missed'' then', 'elsif new.name = ''health_check.no_show'' then
      perform crm_private.new_task(''HC_MISSED'', hc.centre_id, hc.person_id, ''health_check'', hc.id, ''Did not come for the health check: '' || hc.plan_name) from crm.health_check hc where hc.id = new.subject_id;
    elsif new.name = ''followup.missed'' then']);
do $$ declare v text := (select pg_get_triggerdef(t.oid) from pg_trigger t where t.tgrelid = 'crm.event'::regclass and t.tgname = 'event_loops'); begin
  if position('health_check.no_show' in v) > 0 then return; end if;
  if position('''daycare.no_show''::text' in v) = 0 then raise exception 'event_loops is not what this migration expects'; end if;
  execute regexp_replace(replace(v, '''daycare.no_show''::text', '''daycare.no_show''::text, ''health_check.no_show''::text'), '^CREATE TRIGGER', 'CREATE OR REPLACE TRIGGER');
end $$;

select crm_private.put_in('crm_private.health_check_book(jsonb)', 'HC_MISSED', array['perform crm_private.hc_close_tasks(h.id, ''HC_REPEAT'', ''done'', ''Booked again'') from crm.health_check h where h.person_id = pe.id and h.id <> v_id;',
  'perform crm_private.hc_close_tasks(h.id, x.code, ''done'', ''Booked again'') from crm.health_check h, unnest(array[''HC_REPEAT'', ''HC_MISSED'']) x(code) where h.person_id = pe.id and h.id <> v_id;']);
select crm_private.put_in('crm_private.health_check_step(uuid, text, text)', 'HC_MISSED', array['if v_next in (''arrived'', ''no_show'', ''cancelled'') then', 'if p_step = ''undo'' then perform crm_private.hc_close_tasks(h.id, ''HC_MISSED'', ''cancelled'', ''Marked by mistake''); end if;
  if v_next in (''arrived'', ''no_show'', ''cancelled'') then']);
select crm_private.put_in('crm_private.daycare_step(uuid, text, text)', 'DAYCARE_MISSED', array['if p_step = ''cancel_rest'' then', 'if p_step = ''undo'' then perform crm_private.close_tasks(''DAYCARE_MISSED'', ''daycare_session'', s.id, ''cancelled'', ''Marked by mistake''); end if;
  if p_step = ''cancel'' then perform crm_private.new_task(''DAYCARE_MISSED'', s.centre_id, s.person_id, ''daycare_session'', s.id, ''Session cancelled, fix another day: '' || s.purpose || case when s.cycles_total > 1 then '', '' || s.cycle_no || '' of '' || s.cycles_total else '''' end, null, null, 1440); end if;
  if p_step = ''cancel_rest'' then']);
select crm_private.put_in('crm_private.call_save(uuid, text, jsonb)', 'HC_MISSED', array['elsif v_code in (''HC_REPEAT'', ''DAYCARE_MISSED'', ''FOLLOWUP_UNREACHED'') then', 'elsif v_code in (''HC_REPEAT'', ''HC_MISSED'', ''DAYCARE_MISSED'', ''FOLLOWUP_UNREACHED'') then']);
select crm_private.put_in('crm_private.task_answer(uuid, text, text, timestamptz, text)', 'HC_MISSED', array['v_code in (''NO_SHOW_CALLBACK'', ''HC_REPEAT'') then', 'v_code in (''NO_SHOW_CALLBACK'', ''HC_REPEAT'', ''HC_MISSED'') then']);

-- The patient stands under "Appointments: missed" on the line, like everybody else who did not come.
do $$
declare v text := pg_get_viewdef('crm_private.open_item'::regclass); a text[] := array[
    'WHEN ''DAYCARE_MISSED''::text THEN ''missed_daycare''::text', 'WHEN ''DAYCARE_MISSED''::text THEN ''missed_daycare''::text WHEN ''HC_MISSED''::text THEN ''missed_daycare''::text',
    'ARRAY[''NO_SHOW_CALLBACK''::text, ''DAYCARE_MISSED''::text]', 'ARRAY[''NO_SHOW_CALLBACK''::text, ''DAYCARE_MISSED''::text, ''HC_MISSED''::text]',
    'WHEN ''DAYCARE_MISSED''::text THEN ''Missed a day-care session''::text', 'WHEN ''DAYCARE_MISSED''::text THEN ''Missed a day-care session''::text WHEN ''HC_MISSED''::text THEN ''Did not come for the health check''::text',
    'ARRAY[''NO_SHOW_CALLBACK''::text, ''DAYCARE_MISSED''::text, ''FOLLOWUP_UNREACHED''::text', 'ARRAY[''NO_SHOW_CALLBACK''::text, ''DAYCARE_MISSED''::text, ''HC_MISSED''::text, ''FOLLOWUP_UNREACHED''::text']; i int := 1;
begin
  if position('HC_MISSED' in v) > 0 then return; end if;
  while i < array_length(a, 1) loop
    if (length(v) - length(replace(v, a[i], ''))) / length(a[i]) <> 1 then raise exception 'open_item is not what this migration expects: %', a[i]; end if;
    v := replace(v, a[i], a[i + 1]); i := i + 2;
  end loop;
  execute 'create or replace view crm_private.open_item as ' || v;
end $$;
select crm_private.line_refresh(null);
