-- 0199: papers after the patient has come in.
-- 1. Giving the kept bed to the patient took the tick from the paper "bed kept" (the bed was let go a moment before the stay had it), so the theatre saw "Bed: under way" and "Papers 95%" for a patient who lay in bed. The stay gets
--    its bed first now, and the paper is ticked with the bed the patient really has, also when another bed or none was kept before.
-- 2. When a planned patient was in bed, the open papers of the groups identity and money lost their work, and in theatre all of them did: a missing photo ID, insurance card, deposit or pre-authorisation was asked for by nobody until
--    the patient went home. Now only the room and the instructions are past when the patient is in bed (they are closed as not needed any more), and in theatre fitness, consent and theatre. Identity and money stay with their desk until
--    the patient leaves. The papers that tick themselves (payer, approval asked for and received, cost accepted) are followed in bed, too; a new way of paying asks for its papers and lets go of the others.
-- 3. A patient who came in before the planned day and is operated before it: the papers about the theatre opened again ("the operation is before the admission"). That rule is only for a patient who is not here yet.
-- 4. The call of the day before stands in the short list "What happened before" and on the chart (it was only on the page of the case).
-- Touches nothing in public. Safe to run twice; run it again after any file that writes admission_put_in_bed (0036), event_tidy (0112), papers_auto, paper_fact, case_ticks, chart_log (0132), case_log or paper_of_the_bed (0179) anew.
-- Rollback: run the older files of these functions again.

create or replace function crm_private.paper_of_the_bed(p_case uuid, p_admission uuid)
returns void language plpgsql security definer set search_path to ''
as $$
declare r record; v_bed text := (select 'In bed ' || b.code from crm.admission a join crm.bed b on b.id = a.current_bed_id where a.id = p_admission);
begin
  if v_bed is null or p_case is null then return; end if;
  for r in select ci.id, ci.task_id, ci.status from crm.checklist_item ci join crm.checklist_instance n on n.id = ci.checklist_instance_id and n.deleted_at is null join crm.checklist_item_template x on x.id = ci.item_template_id
      where n.admission_case_id = p_case and x.auto_code = 'BED_HELD' and ci.deleted_at is null and (ci.status in ('pending', 'blocked') or (ci.status = 'done' and ci.by_app and ci.note is distinct from v_bed)) loop
    update crm.checklist_item set status = 'done', by_app = true, note = v_bed, done_at = now(), done_by = null where id = r.id;
    if r.task_id is not null and r.status <> 'done' then perform crm_private.finish_task(r.task_id, 'done', v_bed, 'engine', null, null); end if;
  end loop;
end $$;

-- The papers that make no sense any more once the patient lies in a bed: the room and the instructions for the way here.
create or replace function crm_private.papers_past(p_case uuid)
returns int language plpgsql security definer set search_path to ''
as $$
declare r record; n int := 0;
begin
  for r in select ci.id, ci.task_id from crm.checklist_instance i join crm.checklist_item ci on ci.checklist_instance_id = i.id and ci.deleted_at is null where i.admission_case_id = p_case and i.deleted_at is null and ci.group_code in ('room', 'instructions') and ci.status in ('pending', 'blocked') loop
    update crm.checklist_item set status = 'waived', by_app = true, note = 'The patient is already in bed', done_at = now(), done_by = null where id = r.id;
    if r.task_id is not null then perform crm_private.finish_task(r.task_id, 'cancelled', 'The patient is already in bed', 'engine', null, null); end if;
    n := n + 1;
  end loop;
  return n;
end $$;
comment on function crm_private.papers_past(uuid) is 'Closes the papers about the room and the way here once the patient lies in a bed. Papers about identity and money stay open.';
revoke execute on function crm_private.papers_past(uuid) from public, anon, authenticated;

select crm_private.put_in('crm_private.admission_put_in_bed(crm.admission,uuid,text)', 'paper_of_the_bed', array[
  $a$  update crm.bed set reserved_case_id = null where id = b.id;
$a$, $b$  -- The stay first: letting go of the kept bed must find the patient in it already.
  update crm.admission set current_bed_id = b.id, status = 'admitted', admitted_at = coalesce(admitted_at, now()), ward_accepted_at = null, ward_accepted_by = null where id = a.id;
  perform crm_private.paper_of_the_bed(a.admission_case_id, a.id);
  update crm.bed set reserved_case_id = null where id = b.id;
$b$,
  $a$  update crm.admission set current_bed_id = b.id, status = 'admitted', admitted_at = coalesce(admitted_at, now()),
    ward_accepted_at = null, ward_accepted_by = null
  where id = a.id;
$a$, '']);

select crm_private.put_in('crm_private.event_tidy()', 'papers_past', array[
  $a$    -- In bed: papers, money, room and instructions are past. In theatre, or gone home: everything is.
    perform crm_private.checklist_tasks_off(v_case, case when new.name = 'admission.completed' then array['identity', 'money', 'room', 'instructions'] end,
      case new.name when 'admission.completed' then 'The patient is already admitted' when 'ot.case.in' then 'The patient is already in theatre' else 'The patient has gone home' end);$a$,
  $b$    -- In bed: the room and the instructions are past; in theatre also fitness, consent and theatre. Identity and money stay with their desk until the patient leaves.
    if new.name = 'admission.completed' then
      perform crm_private.papers_past(v_case);
    else
      perform crm_private.checklist_tasks_off(v_case, case when new.name = 'ot.case.in' then array['room', 'instructions', 'clinical', 'consent', 'theatre'] end, case when new.name = 'ot.case.in' then 'The patient is already in theatre' else 'The patient has gone home' end);
    end if;$b$]);

select crm_private.put_in('crm_private.papers_auto(uuid)', $m$x.group_code in ('identity', 'money')$m$, array[
  $a$(x.only_payer_types is not null or x.only_operation) and (x.only_operation or not v_in_bed)$a$, $b$(x.only_payer_types is not null or x.only_operation) and (x.only_operation or not v_in_bed or x.group_code in ('identity', 'money'))$b$,
  $a$(not v_in_bed and c.payer_type is not null and x.only_payer_types is not null$a$, $b$(c.payer_type is not null and x.only_payer_types is not null$b$,
  $a$(ci.by_app and ci.status = 'waived')) and (x.only_operation or not v_in_bed) loop$a$, $b$(ci.by_app and ci.status = 'waived')) and (x.only_operation or not v_in_bed or x.group_code in ('identity', 'money')) loop$b$,
  $a$-- In bed, only the papers for the operation are still followed; the ones for the admission itself are past.$a$, $b$-- In bed, the papers for the operation, for identity and for money are still followed; the room and the instructions are past.$b$]);

select crm_private.put_in('crm_private.paper_fact(text,uuid)', 'not here yet', array[
  $a$if o.id is null or (c.planned_admission_on is not null and (o.slot_start at time zone 'Asia/Kolkata')::date < c.planned_admission_on) then return null; end if;$a$,
  $b$if o.id is null or (c.planned_admission_on is not null and (o.slot_start at time zone 'Asia/Kolkata')::date < c.planned_admission_on /* and the patient is not here yet */
      and not exists (select 1 from crm.admission a where a.admission_case_id = p_case and a.deleted_at is null and a.status in ('arrived', 'admitted', 'discharged'))) then return null; end if;$b$]);
select crm_private.put_in('crm_private.case_ticks(uuid)', 'not here yet', array[
  $a$case when (select o.slot_start from o) < (select c.planned_admission_on::timestamp at time zone 'Asia/Kolkata' from c) then 'doing' else 'done' end$a$,
  $b$case when (select o.slot_start from o) < (select c.planned_admission_on::timestamp at time zone 'Asia/Kolkata' from c) /* and the patient is not here yet */
                        and not exists (select 1 from crm.admission a where a.admission_case_id = p_case and a.deleted_at is null and a.status in ('arrived', 'admitted', 'discharged')) then 'doing' else 'done' end$b$]);

select crm_private.put_in('crm_private.chart_log(uuid,integer)', 'admission_case.preop_call', array[
  $a$    union all select e.created_at, 'emergency', 'stay', e.what$a$,
  $b$    union all select e.occurred_at, 'told', 'calls', e.payload ->> 'outcome', nullif(e.payload ->> 'note', ''), st.full_name, '/cases/' || e.subject_id, case when e.payload ->> 'outcome' <> 'ready' then 'warn' end from crm.event e left join crm.staff st on e.actor_type = 'staff' and st.id = e.actor_id where e.person_id = p_person and e.name = 'admission_case.preop_call' and e.centre_id = any (v_case)
    union all select e.created_at, 'emergency', 'stay', e.what$b$]);
select crm_private.put_in('crm_private.case_log(crm.admission_case)', $m$<> 'told'$m$, array[
  $a$from jsonb_array_elements(crm_private.chart_log(c.person_id, 80)) x where $a$, $b$from jsonb_array_elements(crm_private.chart_log(c.person_id, 80)) x where x ->> 'kind' <> 'told' and $b$]);

-- Patients who lie in a bed now.
do $$ declare r record; begin
  for r in select a.id, a.admission_case_id from crm.admission a where a.admission_case_id is not null and a.current_bed_id is not null and a.deleted_at is null and a.status in ('admitted', 'discharged') loop
    perform crm_private.paper_of_the_bed(r.admission_case_id, r.id); perform crm_private.papers_past(r.admission_case_id); perform crm_private.papers_auto(r.admission_case_id);
  end loop;
end $$;
