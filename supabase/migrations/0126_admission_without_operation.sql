-- 0126: a patient can come in for treatment without an operation.
-- The doctor already picks "Operation or procedure" or "Admission for treatment"; until now that choice was lost after the OPD visit,
-- so a patient with fever or a stroke was asked for a theatre, an anaesthetist and an implant like everybody else.
-- * crm.admission_case.needs_theatre keeps the choice. Booking a theatre turns it on.
-- * crm.checklist_item_template.only_operation marks papers that are asked for only when an operation is planned.
-- * Papers for the operation are followed in bed too: a patient who needs an operation during the stay gets them then.
-- * Theatre and insurance see patients who are already in bed among the ones they still have to start.
-- Rollback: set only_operation = false on every template and needs_theatre = true on every case; the functions then behave as before.

alter table crm.admission_case add column if not exists needs_theatre boolean not null default true;
comment on column crm.admission_case.needs_theatre is 'True when the patient comes in for an operation or procedure, false for an admission for treatment only. The doctor picks it with the advice; booking a theatre turns it on.';
alter table crm.checklist_item_template add column if not exists only_operation boolean not null default false;
comment on column crm.checklist_item_template.only_operation is 'Asked for only when an operation or procedure is planned.';

update crm.checklist_item_template set only_operation = true
where deleted_at is null and (group_code = 'theatre' or name in ('Tests before the procedure ordered and reported', 'Fitness from the physician (and heart doctor where needed)', 'Pre-anaesthesia check-up done', 'Blood arranged, where needed',
  'Medicines to stop (such as blood thinners) told with dates', 'Procedure and anaesthesia consent signed', 'High-risk consent and implant choice signed, where needed'));

update crm.task_type set name = 'Papers to get ready' where code = 'CHECKLIST_ITEM';

create or replace function crm_private.papers_auto(p_case uuid)
 returns integer
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare c crm.admission_case; i crm.checklist_instance; it record; v_say text; n int := 0; v_tt uuid; v_item uuid; v_task uuid; v_due timestamptz; v_total int; v_left int; v_h1 text; v_stay text; v_in_bed boolean; v_day date; v_why text;
begin
  select * into c from crm.admission_case where id = p_case and deleted_at is null;
  if c.id is null or c.lost_reason_id is not null then return 0; end if;
  select a.status into v_stay from crm.admission a where a.admission_case_id = c.id and a.deleted_at is null and a.status <> 'cancelled' order by a.created_at desc limit 1;
  if v_stay = 'discharged' or (v_stay is null and c.closed_at is not null) then return 0; end if;
  -- In bed, only the papers for the operation are still followed; the ones for the admission itself are past.
  v_in_bed := coalesce(v_stay = 'admitted', false);
  select * into i from crm.checklist_instance where admission_case_id = c.id and deleted_at is null for update;
  if i.id is null then return 0; end if;
  v_day := c.planned_admission_on;
  if v_in_bed then
    v_day := coalesce((select min((o.slot_start at time zone 'Asia/Kolkata')::date) from crm.ot_booking o where o.admission_case_id = c.id and o.status not in ('cancelled', 'out') and o.deleted_at is null), v_day);
  end if;
  select id into v_tt from crm.task_type where code = 'CHECKLIST_ITEM' and active and deleted_at is null;

  -- Papers that are needed now and were not before: another way of paying, or an operation after all.
  for it in select x.* from crm.checklist_item_template x where x.checklist_template_id = i.checklist_template_id and x.active and x.deleted_at is null and (x.only_payer_types is not null or x.only_operation) and (x.only_operation or not v_in_bed)
              and (x.only_payer_types is null or coalesce(c.payer_type = any (x.only_payer_types), false)) and (c.needs_theatre or not x.only_operation)
              and not exists (select 1 from crm.checklist_item ci where ci.checklist_instance_id = i.id and ci.item_template_id = x.id and ci.deleted_at is null) order by x.display_order loop
    v_due := crm_private.checklist_due(v_day, it.due_hours_before);
    insert into crm.checklist_item (centre_id, checklist_instance_id, item_template_id, group_code, name, owner_role_id, due_hours_before, due_at, display_order)
    values (c.centre_id, i.id, it.id, it.group_code, it.name, it.owner_role_id, it.due_hours_before, v_due, it.display_order) returning id into v_item;
    if v_tt is not null then
      v_task := crm_private.create_task(v_tt, c.centre_id, c.person_id, null, 'checklist_item', v_item, null, null);
      update crm.task set title = it.name, owner_role_id = it.owner_role_id, due_at = v_due, warn_at = v_due - interval '4 hours',
        owner_staff_id = case when it.owner_role_id = (select id from crm.role where code = 'counsellor') then c.counsellor_staff_id end where id = v_task;
      update crm.checklist_item set task_id = v_task where id = v_item;
    end if;
    n := n + 1;
  end loop;
  -- Papers that are no longer needed.
  for it in select ci.id, ci.task_id, (x.only_operation and not c.needs_theatre) as no_operation from crm.checklist_item ci join crm.checklist_item_template x on x.id = ci.item_template_id
            where ci.checklist_instance_id = i.id and ci.deleted_at is null and ci.status in ('pending', 'blocked')
              and ((x.only_operation and not c.needs_theatre) or (not v_in_bed and c.payer_type is not null and x.only_payer_types is not null and not c.payer_type = any (x.only_payer_types))) loop
    v_why := case when it.no_operation then 'Not needed: no operation is planned' else 'Not needed for the way this patient pays' end;
    update crm.checklist_item set status = 'waived', by_app = true, note = v_why, done_at = now(), done_by = null where id = it.id;
    if it.task_id is not null then perform crm_private.finish_task(it.task_id, 'cancelled', v_why, 'engine', null, null); end if;
    n := n + 1;
  end loop;

  for it in select ci.id, ci.status, ci.by_app, ci.note, ci.task_id, ci.due_at, x.auto_code, (x.only_payer_types is null or coalesce(c.payer_type = any (x.only_payer_types), false)) and (c.needs_theatre or not x.only_operation) as applies
            from crm.checklist_item ci join crm.checklist_item_template x on x.id = ci.item_template_id
            where ci.checklist_instance_id = i.id and ci.deleted_at is null and (x.auto_code is not null or (ci.by_app and ci.status = 'waived')) and (x.only_operation or not v_in_bed) loop
    v_say := case when it.applies and it.auto_code is not null then crm_private.paper_fact(it.auto_code, c.id) end;
    if v_say is not null and it.status in ('pending', 'blocked', 'waived') and (it.status <> 'waived' or it.by_app) then
      update crm.checklist_item set status = 'done', by_app = true, note = v_say, done_at = now(), done_by = null where id = it.id;
      if it.task_id is not null then perform crm_private.finish_task(it.task_id, 'done', v_say, 'engine', null, null); end if;
      n := n + 1;
    elsif v_say is not null and it.status = 'done' and it.by_app and it.note is distinct from v_say then
      update crm.checklist_item set note = v_say where id = it.id;
    elsif v_say is null and it.by_app and it.applies and it.status in ('done', 'waived') then
      update crm.checklist_item set status = 'pending', by_app = false, note = null, done_at = null, done_by = null where id = it.id;
      update crm.task set status = 'open', completed_at = null, completed_by = null, in_time = null, cancel_reason = null, note = null, warned_at = null, missed_at = null, due_at = greatest(it.due_at, now() + interval '2 hours'), warn_at = greatest(it.due_at, now() + interval '2 hours') - interval '1 hour'
      where id = it.task_id and status <> 'open';
      n := n + 1;
    end if;
  end loop;

  if n > 0 and not v_in_bed then
    select count(*), count(*) filter (where status in ('pending', 'blocked')) into v_total, v_left from crm.checklist_item where checklist_instance_id = i.id and deleted_at is null;
    if v_left = 0 and v_total > 0 and i.cleared_at is null then
      update crm.checklist_instance set cleared_at = now() where id = i.id;
      select health1_id into v_h1 from crm.person where id = c.person_id;
      perform crm_private.write_event('preadmission.cleared', c.centre_id, 'admission_case', c.id, jsonb_build_object('admission_case_id', c.id, 'checklist_instance_id', i.id, 'readiness_score', 100), c.person_id, v_h1, null, null, null, 'engine', 'engine');
    elsif v_left > 0 and i.cleared_at is not null then
      update crm.checklist_instance set cleared_at = null where id = i.id;
    end if;
  end if;
  return n;
end $function$;

create trigger admission_case_papers_operation after update of needs_theatre on crm.admission_case for each row when (old.needs_theatre is distinct from new.needs_theatre) execute function crm_private.papers_follow('id');

create or replace function crm_private.case_ticks(p_case uuid)
 returns jsonb
 language sql
 stable security definer
 set search_path to ''
as $function$
  with c as (select k.payer_type, k.planned_admission_on, k.needs_theatre from crm.admission_case k where k.id = p_case),
  i as (select ci.group_code, ci.status, x.auto_code, coalesce(x.only_operation, false) as only_operation from crm.checklist_instance n join crm.checklist_item ci on ci.checklist_instance_id = n.id and ci.deleted_at is null left join crm.checklist_item_template x on x.id = ci.item_template_id
        where n.admission_case_id = p_case and n.deleted_at is null),
  f as (select count(*) as total, count(*) filter (where i.status in ('done', 'waived')) as ok, count(*) filter (where i.status = 'blocked') as stuck from i, c where i.group_code = 'clinical' and (c.needs_theatre or not i.only_operation)),
  o as (select b.slot_start from crm.ot_booking b where b.admission_case_id = p_case and b.status <> 'cancelled' and b.deleted_at is null order by b.slot_start desc limit 1),
  q as (select r.status from crm.insurance_request r where r.admission_case_id = p_case and r.kind = 'preauth' and r.status <> 'withdrawn' and r.deleted_at is null order by r.created_at desc limit 1),
  e as (select t.latest_version_no, t.accepted_version_no from crm.estimate t where t.admission_case_id = p_case and t.deleted_at is null limit 1),
  hand as (select auto_code, status from i where auto_code in ('THEATRE_BOOKED', 'BED_HELD', 'PATIENT_TOLD', 'APPROVAL_RECEIVED', 'COST_ACCEPTED') and status in ('done', 'waived'))
  select jsonb_build_object(
    'estimate', case when (select e.latest_version_no > 0 and e.accepted_version_no = e.latest_version_no from e) or exists (select 1 from hand where auto_code = 'COST_ACCEPTED') then 'done' when (select e.latest_version_no > 0 from e) then 'doing' else 'open' end,
    'insurance', case when (select payer_type from c) = 'cash' then 'na' when (select status from q) in ('approved', 'partly_approved') then 'done' when (select status from q) = 'refused' then 'stop' when (select status from q) in ('sent', 'query') then 'doing'
                      when exists (select 1 from hand where auto_code = 'APPROVAL_RECEIVED' and status = 'done') then 'done' when exists (select 1 from hand where auto_code = 'APPROVAL_RECEIVED') then 'na' else 'open' end,
    'fitness', (select case when total = 0 then case when (select needs_theatre from c) then 'open' else 'na' end when stuck > 0 then 'stop' when ok = total then 'done' when ok > 0 then 'doing' else 'open' end from f),
    'theatre', case when exists (select 1 from o) then case when (select o.slot_start from o) < (select c.planned_admission_on::timestamp at time zone 'Asia/Kolkata' from c) then 'doing' else 'done' end
                    when not (select needs_theatre from c) then 'na'
                    when exists (select 1 from hand where auto_code = 'THEATRE_BOOKED' and status = 'done') then 'done' when exists (select 1 from hand where auto_code = 'THEATRE_BOOKED') then 'na' else 'open' end,
    'room', case when exists (select 1 from crm.bed b where b.reserved_case_id = p_case) or exists (select 1 from crm.admission a where a.admission_case_id = p_case and a.deleted_at is null and a.current_bed_id is not null) then 'done'
                 when exists (select 1 from hand where auto_code = 'BED_HELD' and status = 'done') then 'done' when exists (select 1 from hand where auto_code = 'BED_HELD') then 'na' else 'open' end,
    'told', case when crm_private.case_told(p_case) or exists (select 1 from hand where auto_code = 'PATIENT_TOLD') then 'done' else 'open' end);
$function$;

-- Small changes to larger functions, made on their own text so that nothing else in them moves.
do $do$
declare r record; v text; v_new text;
begin
  for r in select * from (values
    ('crm_private.checklist_sync(uuid)', 'and (x.only_payer_types is null or c.payer_type = any (x.only_payer_types))', 'and (x.only_payer_types is null or c.payer_type = any (x.only_payer_types)) and (c.needs_theatre or not x.only_operation)'),
    ('crm_private.case_set_advice(uuid,jsonb)', 'payer_type = nullif(p ->> ''payer_type'', ''''), payer_id', 'needs_theatre = coalesce((p ->> ''needs_theatre'')::boolean, needs_theatre), payer_type = nullif(p ->> ''payer_type'', ''''), payer_id'),
    ('crm_private.opd_advise(uuid,jsonb)', 'v_sur ->> ''text'', v_sur ->> ''urgency'', v.id);', 'v_sur ->> ''text'', v_sur ->> ''urgency'', v.id);
    update crm.admission_case set needs_theatre = coalesce((v_sur ->> ''is_procedure'')::boolean, true) where id = v_case and needs_theatre is distinct from coalesce((v_sur ->> ''is_procedure'')::boolean, true);'),
    ('crm_private.ot_book(jsonb)', 'select health1_id, is_training into v_h1, v_training from crm.person where id = v_person;', 'select health1_id, is_training into v_h1, v_training from crm.person where id = v_person;
  -- Whatever was advised first: an operation is planned now, with everything that has to be ready for it.
  update crm.admission_case set needs_theatre = true where id = v_case.id and not needs_theatre;'),
    ('crm_private.admission_direct(jsonb)', 'urgency, procedure_text, is_training, created_by)', 'urgency, procedure_text, needs_theatre, is_training, created_by)'),
    ('crm_private.admission_direct(jsonb)', 'else ''Direct admission'' end,', 'else ''Direct admission'' end, false,'),
    ('crm_private.surgery_needs(text,uuid)', 'where x.centre_id = any (v_centres) and x.closed_at is null and x.deleted_at is null', 'where x.centre_id = any (v_centres) and x.lost_reason_id is null and x.deleted_at is null and (x.closed_at is null or exists (select 1 from crm.admission y where y.admission_case_id = x.id and y.deleted_at is null and y.status in (''arrived'', ''admitted'')))'),
    ('crm_private.surgery_needs(text,uuid)', 'and case p_what when ''theatre'' then not exists', 'and case p_what when ''theatre'' then k.needs_theatre and not exists'),
    ('crm_private.surgery_needs_count(text,uuid[])', 'where k.centre_id = any (p_centres) and k.closed_at is null and k.deleted_at is null', 'where k.centre_id = any (p_centres) and k.lost_reason_id is null and k.deleted_at is null and (k.closed_at is null or exists (select 1 from crm.admission y where y.admission_case_id = k.id and y.deleted_at is null and y.status in (''arrived'', ''admitted'')))'),
    ('crm_private.surgery_needs_count(text,uuid[])', 'and case p_what when ''theatre'' then not exists', 'and case p_what when ''theatre'' then k.needs_theatre and not exists'),
    ('crm_private.case_page(uuid)', '''urgency'', c.urgency,', '''urgency'', c.urgency, ''needs_theatre'', c.needs_theatre,'),
    ('crm_private.papers_page(uuid)', '''planned_on'', c.planned_admission_on,', '''planned_on'', c.planned_admission_on, ''needs_theatre'', c.needs_theatre,'),
    ('crm_private.call_card(uuid)', '''decision'', c.decision, ''urgency'', c.urgency,', '''decision'', c.decision, ''urgency'', c.urgency, ''needs_theatre'', c.needs_theatre,')
  ) x(f, a, b) loop
    v := pg_get_functiondef(r.f::regprocedure);
    if position(r.a in v) = 0 then raise exception 'Text not found in %: %', r.f, left(r.a, 80); end if;
    v_new := replace(v, r.a, r.b);
    execute v_new;
  end loop;
end $do$;

revoke execute on function crm_private.papers_auto(uuid), crm_private.case_ticks(uuid) from public, anon, authenticated;
