-- Phase 3, slice 1 follow-up: a case is also closed when the patient is admitted, and its checklist must stay workable
-- then (emergency admissions fill the short list after the patient is in a bed). Only a case closed as lost stops
-- checklist work. Touches nothing in public.
-- Rollback: restore both functions from 0035.

create or replace function crm_private.admission_case_checklist() returns trigger
language plpgsql security definer set search_path = '' as $$
declare t record;
begin
  if new.planned_admission_on is not null and new.planned_admission_on is distinct from old.planned_admission_on then
    perform crm_private.checklist_sync(new.id);
  end if;
  if new.closed_at is not null and old.closed_at is null and new.lost_reason_id is not null then
    -- A case closed as lost needs no more checklist work. An admitted patient's open items stay.
    for t in select ci.task_id from crm.checklist_item ci join crm.checklist_instance i on i.id = ci.checklist_instance_id
             join crm.task k on k.id = ci.task_id and k.status = 'open' where i.admission_case_id = new.id loop
      perform crm_private.finish_task(t.task_id, 'cancelled', 'Case closed', 'engine', null, null);
    end loop;
  end if;
  return null;
end $$;

create or replace function crm_private.checklist_item_set(p_item uuid, p_status text, p_note text) returns void
language plpgsql security definer set search_path = '' as $$
declare ci crm.checklist_item; i crm.checklist_instance; c crm.admission_case; v_h1 text; v_note text := nullif(btrim(coalesce(p_note, '')), ''); v_left int; v_total int; v_ok int;
begin
  select * into ci from crm.checklist_item where id = p_item and deleted_at is null for update;
  if ci.id is null then
    raise exception 'Item not found';
  end if;
  if not crm_private.can('checklist.work', ci.centre_id) then
    raise exception 'You are not allowed to change checklist items at this centre' using errcode = 'insufficient_privilege';
  end if;
  select * into i from crm.checklist_instance where id = ci.checklist_instance_id;
  select * into c from crm.admission_case where id = i.admission_case_id;
  if c.lost_reason_id is not null then
    raise exception 'This case is closed';
  end if;
  if p_status not in ('done', 'waived', 'blocked', 'pending') then
    raise exception 'Pick what happened with this item' using errcode = 'check_violation';
  end if;
  if p_status in ('waived', 'blocked') and v_note is null then
    raise exception 'Write the reason' using errcode = 'check_violation';
  end if;
  if p_status = ci.status then
    return;
  end if;
  update crm.checklist_item set status = p_status, note = case when p_status = 'pending' then null else coalesce(left(v_note, 300), note) end,
    done_by = case when p_status in ('done', 'waived') then crm_private.current_staff_id() end,
    done_at = case when p_status in ('done', 'waived') then now() end
  where id = ci.id;
  if p_status in ('done', 'waived') then
    perform crm_private.finish_task(ci.task_id, case when p_status = 'done' then 'done' else 'cancelled' end, coalesce(v_note, 'Done'), 'screen', null, null);
  elsif ci.status in ('done', 'waived') then
    update crm.task set status = 'open', completed_at = null, completed_by = null, in_time = null, cancel_reason = null where id = ci.task_id;
  end if;
  select health1_id into v_h1 from crm.person where id = c.person_id;
  if p_status <> 'pending' then
    perform crm_private.write_event('checklist.item.' || p_status, ci.centre_id, 'admission_case', c.id,
      jsonb_build_object('checklist_instance_id', i.id, 'item_id', ci.id, 'group_code', ci.group_code, 'reason', case when p_status <> 'done' then v_note end),
      c.person_id, v_h1, null, null, null, 'screen');
  end if;
  select count(*), count(*) filter (where status in ('done', 'waived')), count(*) filter (where status in ('pending', 'blocked'))
  into v_total, v_ok, v_left from crm.checklist_item where checklist_instance_id = i.id and deleted_at is null;
  if v_left = 0 and i.cleared_at is null then
    update crm.checklist_instance set cleared_at = now() where id = i.id;
    perform crm_private.write_event('preadmission.cleared', ci.centre_id, 'admission_case', c.id,
      jsonb_build_object('admission_case_id', c.id, 'checklist_instance_id', i.id, 'readiness_score', 100), c.person_id, v_h1, null, null, null, 'engine', 'engine');
  elsif v_left > 0 and i.cleared_at is not null then
    update crm.checklist_instance set cleared_at = null where id = i.id;
  end if;
end $$;
