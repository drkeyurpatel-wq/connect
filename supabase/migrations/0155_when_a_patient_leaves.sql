-- 0155: what is still open when a patient leaves, and what stops when a patient has died.
-- 1. A patient who went home before the booked operation was lost: the theatre kept the time and nobody called. Now the time is free again at once and the counsellor has the
--    patient on the list with the same doctor and operation.
-- 2. Tests that were asked for during the stay and not done go back to the list of tests without a plan. Requests and opinions that are still open end with the stay.
-- 3. When a patient has died, everything that was still to come stops: visits, tests, operations, follow-up calls and messages. The family gets no automatic message, and nothing
--    can be booked by mistake. It is written down when the stay ends with "Death", when a desk gives "The patient has died" as the reason, or from the call and the patient's page.
--    A manager can correct a wrong entry.
-- Works with the screens of before: only new columns, new reasons, and more work done inside the same steps.
-- Rollback: put back event_loops (0153), event_family_update (0097), create_task and stay_page (0154); disable the triggers no_booking_after_death. The columns may stay.

alter table crm.person add column if not exists died_on date;
comment on column crm.person.died_on is 'The day the patient died, as told by the ward or the family. Nobody calls or books for this patient any more.';
alter table crm.admission_case add column if not exists from_admission_id uuid references crm.admission (id);
comment on column crm.admission_case.from_admission_id is 'The stay the patient left before the operation was done. The counsellor asks for a new date.';
create index if not exists admission_case_from_admission_idx on crm.admission_case (from_admission_id) where from_admission_id is not null;

alter table crm.task_type add column if not exists stops_at_death boolean not null default false;
comment on column crm.task_type.stops_at_death is 'This work makes no sense any more when the patient has died: open tasks are cancelled and no new one is made.';
update crm.task_type set stops_at_death = true where not stops_at_death and ((with_patient and code <> 'INSURANCE_TELL')
  or code in ('FAMILY_DAILY', 'FOLLOWUP_CONCERN', 'HOMECARE_ACCEPT', 'HOMECARE_VISIT', 'SO_ASSIGN', 'SO_OPINION', 'EXIT_PLAN', 'CHECKLIST_ITEM', 'DISCOUNT_DECIDE', 'ADMIT_TO_BED', 'WARD_ACCEPT', 'CROSS_CONSULT'));

insert into crm.ot_reason (code, name, display_order) select x.code, x.name, x.ord from (values ('WENT_HOME', 'The patient went home before the operation', 8), ('DIED', 'The patient has died', 9)) x(code, name, ord)
where not exists (select 1 from crm.ot_reason r where r.code = x.code);
insert into crm.lost_reason (code, name, applies_to, display_order) select x.code, 'The patient has died', x.about, 95 from (values ('DIED', 'lead'), ('CASE_DIED', 'admission_case'), ('APPT_DIED', 'appointment')) x(code, about)
where not exists (select 1 from crm.lost_reason r where r.code = x.code);
insert into crm.decline_reason (code, name, for_tests, for_visits, display_order) select 'DIED', 'The patient has died', true, true, 95 where not exists (select 1 from crm.decline_reason r where r.code = 'DIED');

-- Everything that was still to come stops. Tells whether something changed.
create or replace function crm_private.person_died(p_person uuid, p_on date) returns boolean language plpgsql security definer set search_path = '' as $fn$
declare p crm.person; a crm.appointment; c crm.admission_case; l crm.lead; b crm.ot_booking; t record; v_note constant text := 'The patient has died';
begin
  select * into p from crm.person where id = p_person and deleted_at is null for update;
  if p.id is null or p.died_on is not null then return false; end if;
  update crm.person set died_on = least(coalesce(p_on, crm_private.today_ist()), crm_private.today_ist()) where id = p.id;
  for a in select * from crm.appointment x where x.person_id = p.id and x.status = 'booked' and x.deleted_at is null loop
    update crm.appointment set status = 'cancelled', cancel_reason_id = (select r.id from crm.lost_reason r where r.code = 'APPT_DIED' limit 1), cancelled_at = now() where id = a.id;
    perform crm_private.appointment_cancel_messages(a.id);
    perform crm_private.write_event('appointment.cancelled', a.centre_id, 'appointment', a.id, jsonb_build_object('appointment_id', a.id, 'lead_id', a.lead_id, 'reason_code', 'APPT_DIED', 'cancelled_by', 'engine'),
      p.id, p.health1_id, null, null, null, 'screen', null, null, a.speciality_id, a.consultant_id);
  end loop;
  for c in select * from crm.admission_case x where x.person_id = p.id and x.closed_at is null and x.deleted_at is null loop
    update crm.admission_case set closed_at = now(), lost_reason_id = (select r.id from crm.lost_reason r where r.code = 'CASE_DIED' limit 1) where id = c.id;
    update crm.discount_request set status = 'rejected', decided_at = now(), decision_note = v_note where admission_case_id = c.id and status = 'pending';
    perform crm_private.write_event('admission.case.lost', c.centre_id, 'admission_case', c.id, jsonb_build_object('admission_case_id', c.id, 'reason_code', 'CASE_DIED'),
      p.id, p.health1_id, null, null, null, 'screen', null, null, c.speciality_id, c.consultant_id);
    perform crm_private.case_let_go(c.id);
  end loop;
  for b in select * from crm.ot_booking x where x.person_id = p.id and x.status in ('booked', 'sent_for') and x.deleted_at is null loop
    update crm.ot_booking set status = 'cancelled', cancel_reason_id = (select r.id from crm.ot_reason r where r.code = 'DIED' limit 1), cancelled_at = now() where id = b.id;
    perform crm_private.write_event('ot.slot.cancelled', b.centre_id, 'ot_booking', b.id, jsonb_build_object('ot_booking_id', b.id, 'reason_code', 'DIED', 'by_system', true), p.id, p.health1_id, null, null, null, 'engine', 'engine');
  end loop;
  for l in select * from crm.lead x where x.person_id = p.id and x.closed_at is null and x.deleted_at is null loop
    update crm.lead set closed_at = now(), lost_reason_id = (select r.id from crm.lost_reason r where r.code = 'DIED' limit 1), callback_at = null where id = l.id;
    perform crm_private.write_event('lead.closed', l.centre_id, 'lead', l.id, jsonb_build_object('lead_id', l.id, 'reason_code', 'DIED'), p.id, p.health1_id);
  end loop;
  update crm.lead set deferred_until = null where person_id = p.id and deferred_until is not null;
  update crm.daycare_session set status = 'cancelled', note = coalesce(note, v_note) where person_id = p.id and status = 'booked' and deleted_at is null;
  update crm.health_check set status = 'cancelled', note = coalesce(note, v_note) where person_id = p.id and status = 'booked' and deleted_at is null;
  update crm.followup_task set status = 'cancelled', note = coalesce(note, v_note) where person_id = p.id and status = 'due' and deleted_at is null;
  update crm.home_care_visit set status = 'cancelled', note = coalesce(note, v_note) where person_id = p.id and status = 'planned' and deleted_at is null;
  update crm.home_care_request set status = 'cancelled', cancel_reason = v_note where person_id = p.id and status in ('requested', 'active') and deleted_at is null;
  update crm.second_opinion set status = 'cancelled', cancel_note = v_note where person_id = p.id and status in ('received', 'with_doctor', 'opinion_given') and deleted_at is null;
  -- A test that is not done is off; a result nobody has told yet needs no call. A sample that is taken still gets its report.
  update crm.care_order set status = 'cancelled', closed_at = now() where person_id = p.id and status in ('advised', 'ordered') and deleted_at is null;
  update crm.care_order set status = 'closed', closed_at = now() where person_id = p.id and status = 'seen' and deleted_at is null;
  update crm.notification set status = 'cancelled' where person_id = p.id and status = 'queued' and to_staff_id is null and to_role_id is null;
  update crm.family_link set revoked_at = now() where revoked_at is null and admission_id in (select x.id from crm.admission x where x.person_id = p.id);
  for t in select k.id from crm.task k join crm.task_type y on y.id = k.task_type_id where k.person_id = p.id and k.status = 'open' and k.deleted_at is null
      and (y.stops_at_death or (y.code = 'DIAGNOSTIC_ORDER' and exists (select 1 from crm.care_order x where x.id = k.subject_id and x.status = 'cancelled'))) loop
    perform crm_private.finish_task(t.id, 'cancelled', v_note, 'engine', null, null);
  end loop;
  perform crm_private.write_event('person.died', p.centre_id, 'person', p.id, jsonb_build_object('died_on', (select x.died_on from crm.person x where x.id = p.id)), p.id, p.health1_id, null, null, null, 'screen');
  return true;
end $fn$;

-- What a desk writes down: the family told on the phone or at the counter that the patient has died.
create or replace function crm_private.person_died_save(p_person uuid, p_on date) returns void language plpgsql security definer set search_path = '' as $fn$
declare p crm.person;
begin
  select * into p from crm.person where id = p_person and deleted_at is null;
  if p.id is null or not crm_private.is_own_patient(p_person) then raise exception 'Patient not found'; end if;
  if not (crm_private.can_any('person.edit') or crm_private.can_any('discharge.mark') or crm_private.can_any('opd.outcome')) then
    raise exception 'You are not allowed to change patient records' using errcode = 'insufficient_privilege';
  end if;
  if p.died_on is not null then return; end if;
  if p_on is null or p_on > crm_private.today_ist() or p_on < crm_private.today_ist() - 3660 then raise exception 'Check the day' using errcode = 'check_violation'; end if;
  if exists (select 1 from crm.admission a where a.person_id = p.id and a.status = 'admitted' and a.deleted_at is null) then
    raise exception 'This patient is in a bed. The ward writes it down with the last step of the stay.' using errcode = 'check_violation';
  end if;
  perform crm_private.person_died(p.id, p_on);
end $fn$;

-- A wrong entry is corrected by a manager. What was cancelled is booked again by hand; a stay that was ending goes on.
create or replace function crm_private.person_alive(p_person uuid) returns void language plpgsql security definer set search_path = '' as $fn$
declare p crm.person; d crm.discharge_case; t record;
begin
  if not crm_private.can_any('person.merge') then raise exception 'Only a manager can correct this' using errcode = 'insufficient_privilege'; end if;
  update crm.person set died_on = null where id = p_person and died_on is not null and deleted_at is null returning * into p;
  if p.id is null then raise exception 'Nothing to correct here' using errcode = 'check_violation'; end if;
  for d in select * from crm.discharge_case x where x.person_id = p.id and x.discharge_type = 'death' and x.status = 'in_progress' and x.deleted_at is null loop
    for t in select k.id from crm.task k join crm.discharge_step s on s.id = k.subject_id and k.subject_type = 'discharge_step' where s.discharge_case_id = d.id and k.status = 'open' loop
      perform crm_private.finish_task(t.id, 'cancelled', 'Corrected: the patient is alive', 'screen', null, null);
    end loop;
    perform crm_private.close_tasks('DISCHARGE_LEAVE', 'discharge_case', d.id, 'cancelled', 'Corrected: the patient is alive');
    update crm.discharge_step set deleted_at = now() where discharge_case_id = d.id and deleted_at is null;
    update crm.discharge_case set status = 'planned', discharge_type = 'routine', fit_at = null, marked_by = null where id = d.id;
  end loop;
  perform crm_private.write_event('person.updated', p.centre_id, 'person', p.id, jsonb_build_object('fields_changed', jsonb_build_array('died_on')), p.id, p.health1_id);
end $fn$;

-- Nothing is booked for a patient who has died, and no follow-up or message is prepared.
create or replace function crm_private.not_after_death() returns trigger language plpgsql security definer set search_path = '' as $fn$
begin
  if new.person_id is null or not exists (select 1 from crm.person p where p.id = new.person_id and p.died_on is not null) then return new; end if;
  if tg_table_name = 'notification' then
    if (to_jsonb(new) ->> 'to_staff_id') is null and (to_jsonb(new) ->> 'to_role_id') is null then return null; end if;
    return new;
  end if;
  if tg_table_name = 'followup_task' then return null; end if;
  raise exception 'This patient is written down as having died. A manager can correct it on the patient''s page.' using errcode = 'check_violation';
end $fn$;
do $do$
declare v text;
begin
  foreach v in array array['appointment', 'opd_visit', 'admission_case', 'admission', 'ot_booking', 'care_order', 'daycare_session', 'health_check', 'home_care_request', 'second_opinion', 'followup_task', 'notification'] loop
    execute format('create or replace trigger no_booking_after_death before insert on crm.%I for each row execute function crm_private.not_after_death()', v);
  end loop;
end $do$;
select crm_private.put_in('crm_private.create_task(uuid,uuid,uuid,uuid,text,uuid,uuid,uuid)', 'stops_at_death', array[
$a$    raise exception 'Task type not found';
  end if;$a$, $b$    raise exception 'Task type not found';
  end if;
  -- Nobody calls for a patient who has died.
  if p_person is not null and exists (select 1 from crm.person p where p.id = p_person and p.died_on is not null)
     and exists (select 1 from crm.task_type y where y.id = p_task_type and y.stops_at_death) then return null; end if;$b$]);

-- What is still open when a patient leaves the bed.
create or replace function crm_private.stay_over(p_stay uuid) returns void language plpgsql security definer set search_path = '' as $fn$
declare a crm.admission; d crm.discharge_case; k crm.admission_case; b crm.ot_booking; o crm.care_order; t record; v_h1 text; v_what text; v_doctor uuid; v_case uuid; v_who uuid; v_note constant text := 'The patient has gone home';
begin
  select * into a from crm.admission where id = p_stay and deleted_at is null;
  if a.id is null or a.status <> 'discharged' then return; end if;
  select * into d from crm.discharge_case where admission_id = a.id and deleted_at is null order by created_at desc limit 1;
  select * into k from crm.admission_case where id = a.admission_case_id;
  select health1_id into v_h1 from crm.person where id = a.person_id;

  -- The theatre gets its time back.
  for b in select * from crm.ot_booking y where (y.admission_id = a.id or (y.admission_id is null and y.admission_case_id = a.admission_case_id)) and y.status in ('booked', 'sent_for') and y.deleted_at is null loop
    update crm.ot_booking set status = 'cancelled', cancel_reason_id = (select r.id from crm.ot_reason r where r.code = 'WENT_HOME' limit 1), cancelled_at = now() where id = b.id;
    perform crm_private.write_event('ot.slot.cancelled', b.centre_id, 'ot_booking', b.id, jsonb_build_object('ot_booking_id', b.id, 'reason_code', 'WENT_HOME', 'by_system', true), b.person_id, v_h1, null, null, null, 'engine', 'engine');
    v_what := coalesce(v_what, b.procedure_text); v_doctor := coalesce(v_doctor, b.consultant_id);
  end loop;

  -- The operation is still to come: the counsellor who knows the family asks for a new date. Not after a death or a transfer, and not when this stay had its operation.
  v_doctor := coalesce(a.consultant_id, k.consultant_id, v_doctor);
  if coalesce(d.discharge_type, 'routine') in ('routine', 'against_advice') and v_doctor is not null and (v_what is not null or (k.id is not null and k.needs_theatre))
     and not exists (select 1 from crm.ot_booking y where (y.admission_id = a.id or y.admission_case_id = a.admission_case_id) and y.status in ('started', 'ended', 'out') and y.deleted_at is null) then
    v_case := crm_private.case_open(a.centre_id, a.person_id, v_doctor, coalesce(nullif(k.procedure_text, ''), v_what), 'planned', null);
    select s.id into v_who from crm.staff s where s.id = k.counsellor_staff_id and s.active and s.deleted_at is null and s.exited_at is null;
    update crm.admission_case x set from_admission_id = a.id, procedure_id = coalesce(x.procedure_id, k.procedure_id), expected_stay_days = coalesce(x.expected_stay_days, k.expected_stay_days), room_type = coalesce(x.room_type, k.room_type),
      payer_type = coalesce(x.payer_type, k.payer_type, a.payer_type), payer_id = coalesce(x.payer_id, k.payer_id), special_items = coalesce(x.special_items, k.special_items), counsellor_staff_id = coalesce(v_who, x.counsellor_staff_id)
    where x.id = v_case;
    update crm.task x set title = 'Went home before the operation: ask about a new date', owner_staff_id = coalesce(v_who, x.owner_staff_id)
    where x.subject_type = 'admission_case' and x.subject_id = v_case and x.status = 'open' and x.task_type_id = (select y.id from crm.task_type y where y.code = 'CASE_ESTIMATE' limit 1);
  end if;

  -- Tests that were not done: the desk plans them or takes them off, nothing is dropped in silence.
  for o in select * from crm.care_order y where y.admission_id = a.id and y.status = 'ordered' and y.deleted_at is null for update loop
    if o.task_id is not null then perform crm_private.finish_task(o.task_id, 'cancelled', 'The patient went home before the test', 'engine', null, null); end if;
    update crm.care_order set status = 'advised', planned_on = null, started_at = null, task_id = null where id = o.id;
  end loop;

  -- What only makes sense at the bedside.
  update crm.cross_consult set status = 'cancelled' where admission_id = a.id and status = 'open' and deleted_at is null;
  update crm.service_request set status = 'closed', closed_at = coalesce(closed_at, now()), close_note = coalesce(close_note, v_note) where admission_id = a.id and status = 'open' and deleted_at is null;
  for t in select x.id from crm.task x join crm.task_type y on y.id = x.task_type_id where x.person_id = a.person_id and x.status = 'open' and x.deleted_at is null
      and ((y.code in ('WARD_ACCEPT', 'ADMIT_TO_BED', 'FAMILY_DAILY') and x.subject_id = a.id)
        or (y.code = 'CROSS_CONSULT' and x.subject_id in (select z.id from crm.cross_consult z where z.admission_id = a.id))
        or (y.code = 'SERVICE_REQUEST' and x.subject_id in (select z.id from crm.service_request z where z.admission_id = a.id))) loop
    perform crm_private.finish_task(t.id, 'cancelled', v_note, 'engine', null, null);
  end loop;
end $fn$;

select crm_private.put_in('crm_private.event_loops()', 'stay_over', array[
$a$  begin
    if new.name = 'discharge.step.completed' then$a$, $b$  begin
    -- A death: told by the ward at the end of the stay, or given as the reason by any desk.
    if (new.name = 'discharge.marked' and new.payload ->> 'discharge_type' = 'death') or new.payload ->> 'reason_code' in ('DIED', 'CASE_DIED', 'APPT_DIED') then
      perform crm_private.person_died(new.person_id, crm_private.today_ist());
    end if;
    if new.name = 'discharge.step.completed' then$b$,
$a$perform crm_private.new_task('DISCHARGE_LEAVE', new.centre_id, new.person_id, 'discharge_case', new.subject_id);$a$,
$b$perform crm_private.new_task('DISCHARGE_LEAVE', new.centre_id, new.person_id, 'discharge_case', new.subject_id,
          case when exists (select 1 from crm.discharge_case dc where dc.id = new.subject_id and dc.discharge_type = 'death') then 'Everything is done: the family can leave' end);$b$,
$a$perform crm_private.close_tasks('DISCHARGE_LEAVE', 'discharge_case', new.subject_id, 'done', 'The patient has left');$a$,
$b$perform crm_private.close_tasks('DISCHARGE_LEAVE', 'discharge_case', new.subject_id, 'done', 'The patient has left');
      perform crm_private.stay_over(nullif(new.payload ->> 'admission_id', '')::uuid);$b$]);
create or replace trigger event_loops after insert on crm.event for each row when (new.name = any (array['ot.slot.cancelled', 'ot.slot.booked', 'admission.date.booked', 'patient.arrived', 'insurance.request.decided', 'daycare.no_show',
  'followup.missed', 'second_opinion.shared', 'appointment.booked', 'appointment.cancelled', 'appointment.rescheduled', 'opd.visit.arrived', 'estimate.accepted', 'estimate.shared', 'estimate.revised', 'discharge.step.completed', 'patient.left',
  'discharge.marked']) or (new.payload ->> 'reason_code') = any (array['DIED', 'CASE_DIED', 'APPT_DIED'])) execute function crm_private.event_loops();

-- The family of a patient who has died gets no "fit to go home" from the app, and a patient who goes to another hospital has not "gone home".
select crm_private.put_in('crm_private.event_family_update()', 'discharge_type', array[
$a$  if v_kind is null then return null; end if;$a$, $b$  if v_kind is null then return null; end if;
  if new.subject_type = 'discharge_case' then
    case (select x.discharge_type from crm.discharge_case x where x.id = new.subject_id)
      when 'death' then return null;
      when 'referred_out' then if v_kind = 'fit_to_go' then return null; end if; v_kind := 'general'; v_note := 'Moved to another hospital';
      else null;
    end case;
  end if;$b$]);

-- The screens show it: the patient's page, the search and the page of the stay.
select crm_private.put_in('crm_private.patient_page(uuid)', 'died_on', array[$a$'is_training', pe.is_training, 'merged_into_id', pe.merged_into_id,$a$, $b$'is_training', pe.is_training, 'died_on', pe.died_on, 'merged_into_id', pe.merged_into_id,$b$]);
select crm_private.put_in('crm_private.patient_find(text,uuid)', 'died_on', array[$a$'practice', p.is_training, 'ticket',$a$, $b$'practice', p.is_training, 'died_on', p.died_on, 'ticket',$b$]);
select crm_private.put_in('crm_private.side(text,uuid)', 'died_on', array[$a$'ticket', crm_private.ticket_of(pe.id), 'here',$a$, $b$'ticket', crm_private.ticket_of(pe.id), 'died_on', pe.died_on, 'here',$b$]);
select crm_private.put_in('crm_private.side_more(crm.line_row)', 'd.discharge_type', array[$a$'admission', d.admission_id, 'status', d.status, 'planned_on', d.planned_on,$a$, $b$'admission', d.admission_id, 'status', d.status, 'type', d.discharge_type, 'planned_on', d.planned_on,$b$]);
-- What happened: a patient who died, or went to another hospital, did not "go home".
select crm_private.put_in('crm_private.chart_log(uuid,integer)', 'moved_on', array[
$a$    union all select x.left_at, 'went_home', 'stay', null, null, null,$a$,
$b$    union all select coalesce((select max(y.fit_at) from crm.discharge_case y where y.person_id = p.id and y.discharge_type = 'death' and y.deleted_at is null), p.died_on::timestamp at time zone 'Asia/Kolkata'), 'died', 'stay', null, null, null, null, null from crm.person p where p.id = p_person and p.died_on is not null
    union all select x.left_at, case x.discharge_type when 'death' then 'left' when 'referred_out' then 'moved_on' else 'went_home' end, 'stay', null, null, null,$b$]);
select crm_private.put_in('crm_private.api_family_page(text)', 'referred_out', array[$a$'home', d.discharged_at is not null,$a$,
  $b$'home', d.discharged_at is not null and not exists (select 1 from crm.discharge_case x where x.admission_id = d.id and x.discharge_type in ('death', 'referred_out') and x.deleted_at is null),$b$]);
select crm_private.put_in('crm_private.stay_page(uuid)', 'died_on', array[
$a$'practice', a.is_training,$a$, $b$'practice', a.is_training, 'died_on', pe.died_on,$b$,
$a$    'care', (select jsonb_build_object($a$, $b$    -- The patient went home before the operation: who asks for the new date.
    'again', (select jsonb_build_object('id', n.id, 'open', n.closed_at is null, 'who', s.full_name, 'date', n.planned_admission_on) from crm.admission_case n left join crm.staff s on s.id = n.counsellor_staff_id where n.from_admission_id = a.id and n.deleted_at is null order by n.advised_at desc limit 1),
    'care', (select jsonb_build_object($b$]);

create or replace function crm.person_died(p_person uuid, p_on date) returns void language sql set search_path = '' as $$ select crm_private.person_died_save(p_person, p_on) $$;
create or replace function crm.person_alive(p_person uuid) returns void language sql set search_path = '' as $$ select crm_private.person_alive(p_person) $$;
revoke all on function crm_private.person_died(uuid, date), crm_private.stay_over(uuid), crm_private.not_after_death() from public, anon, authenticated;
revoke all on function crm_private.person_died_save(uuid, date), crm_private.person_alive(uuid), crm.person_died(uuid, date), crm.person_alive(uuid) from public, anon;
grant execute on function crm_private.person_died_save(uuid, date), crm_private.person_alive(uuid), crm.person_died(uuid, date), crm.person_alive(uuid) to authenticated, service_role;
