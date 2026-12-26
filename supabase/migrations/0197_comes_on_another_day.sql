-- 0197: a patient who comes on another day than the booked one.
-- Until now such a patient was checked in as a walk-in and the booking stayed open: the call centre called to confirm it, on its day the patient was counted as "did not come" and called back, and a return visit the doctor had
-- asked for stayed open. The front desk now sees the booking at the check-in and says whether it is this visit. Then the booking moves to now: its messages stop, the call to confirm it is done, the old time is free again.
--   crm_private.appointment_comes_now   the booking becomes this visit
--   crm.check_in                        takes "instead_of" (the booking); without it everything is as before
--   crm.check_in_undo                   puts such a booking back at its old time, with its old doctor and its messages
-- Touches nothing in public. Changes no table. Safe to run twice. Rollback: run check_in and check_in_undo of 0151 again.

create or replace function crm_private.appointment_comes_now(p_appointment uuid, p_centre uuid, p_person uuid, p_consultant uuid)
returns uuid language plpgsql security definer set search_path to ''
as $$
declare a crm.appointment; v_doc uuid; v_spec uuid; v_now timestamptz := date_trunc('minute', now()); v_id uuid;
begin
  select * into a from crm.appointment where id = p_appointment and deleted_at is null for update;
  if a.id is null then raise exception 'Appointment not found'; end if;
  if not crm_private.can('opd.manage', p_centre) then raise exception 'You are not allowed to check in patients at this centre' using errcode = 'insufficient_privilege'; end if;
  if a.centre_id <> p_centre then raise exception 'That appointment is at another hospital' using errcode = 'check_violation'; end if;
  if a.person_id is distinct from p_person then raise exception 'That appointment belongs to another patient' using errcode = 'check_violation'; end if;
  if a.status <> 'booked' then raise exception 'This appointment is already checked in, cancelled or closed' using errcode = 'check_violation'; end if;
  select c.id, c.speciality_id into v_doc, v_spec from crm.consultant c where c.id = coalesce(p_consultant, a.consultant_id) and c.active and c.deleted_at is null;
  if v_doc is null then raise exception 'Pick the patient and the doctor' using errcode = 'check_violation'; end if;
  update crm.appointment set slot_start = v_now, slot_end = v_now + (a.slot_end - a.slot_start), consultant_id = v_doc, speciality_id = v_spec, rescheduled_count = a.rescheduled_count + 1 where id = a.id;
  perform crm_private.appointment_cancel_messages(a.id);
  perform crm_private.write_event('appointment.rescheduled', a.centre_id, 'appointment', a.id,
    jsonb_strip_nulls(jsonb_build_object('appointment_id', a.id, 'lead_id', a.lead_id, 'from_slot_start', a.slot_start, 'to_slot_start', v_now, 'came', true, 'from_consultant_id', nullif(a.consultant_id, v_doc))),
    a.person_id, (select health1_id from crm.person where id = a.person_id), null, null, null, 'screen', null, null, v_spec, v_doc);
  v_id := crm_private.opd_new_visit(a.centre_id, a.person_id, a.id, a.lead_id, v_doc, false, null);
  update crm.appointment set status = 'arrived' where id = a.id;
  return v_id;
end $$;

create or replace function crm_private.check_in(p jsonb)
returns jsonb language plpgsql security definer set search_path to ''
as $$
declare v_app uuid := nullif(p ->> 'appointment_id', '')::uuid; v_instead uuid := nullif(p ->> 'instead_of', '')::uuid; v_id uuid; v_person uuid; v_reason text := left(nullif(btrim(coalesce(p ->> 'reason', '')), ''), 200);
begin
  if v_app is not null or v_instead is not null then
    if v_app is not null then v_id := crm_private.opd_check_in(v_app);
    else v_id := crm_private.appointment_comes_now(v_instead, nullif(p ->> 'centre_id', '')::uuid, nullif(p ->> 'person_id', '')::uuid, nullif(p ->> 'consultant_id', '')::uuid); end if;
    select v.person_id into v_person from crm.opd_visit v where v.id = v_id;
    if nullif(p ->> 'age', '') is not null or nullif(p ->> 'gender', '') is not null then perform crm_private.person_basics(v_person, nullif(p ->> 'age', '')::int, p ->> 'gender'); end if;
    if v_reason is not null then update crm.opd_visit set reason = v_reason where id = v_id; end if;
  else
    v_id := (crm_private.opd_walk_in(p) ->> 'visit_id')::uuid;
  end if;
  return crm_private.token_card(v_id);
end $$;

create or replace function crm_private.check_in_undo(p_visit uuid)
returns void language plpgsql security definer set search_path to ''
as $$
declare v crm.opd_visit; t record; m record;
begin
  select * into v from crm.opd_visit where id = p_visit and deleted_at is null for update;
  if v.id is null then raise exception 'Visit not found'; end if;
  if not crm_private.can('opd.manage', v.centre_id) then raise exception 'You are not allowed to do this at this centre' using errcode = 'insufficient_privilege'; end if;
  if v.status not in ('waiting', 'vitals_done') then raise exception 'The doctor has already seen this patient' using errcode = 'check_violation'; end if;
  if v.arrived_at < now() - interval '30 minutes' then raise exception 'It is too late to take that back' using errcode = 'check_violation'; end if;
  -- The cancelled visit lets go of the appointment, so that the right check-in can take it. Which one it was stays in the event.
  update crm.opd_visit set status = 'cancelled', appointment_id = null where id = v.id;
  -- A booking that was moved to now because the patient came on another day goes back to where it was.
  select (e.payload ->> 'from_slot_start')::timestamptz as slot, (e.payload ->> 'from_consultant_id')::uuid as doc into m from crm.event e
    where e.subject_type = 'appointment' and e.subject_id = v.appointment_id and e.name = 'appointment.rescheduled' and e.payload ->> 'came' = 'true' and e.occurred_at >= v.arrived_at - interval '1 minute' order by e.occurred_at desc limit 1;
  update crm.appointment a set status = 'booked', slot_start = coalesce(m.slot, a.slot_start), slot_end = coalesce(m.slot, a.slot_start) + (a.slot_end - a.slot_start), consultant_id = coalesce(m.doc, a.consultant_id),
    speciality_id = coalesce((select c.speciality_id from crm.consultant c where c.id = m.doc), a.speciality_id), rescheduled_count = greatest(a.rescheduled_count - (m.slot is not null)::int, 0)
    where a.id = v.appointment_id and a.status = 'arrived';
  if m.slot is not null then
    update crm.notification set status = 'queued' where payload ->> 'appointment_id' = v.appointment_id::text and status = 'cancelled' and next_attempt_at > now() and updated_at >= v.arrived_at - interval '1 minute';
  end if;
  for t in select k.id from crm.task k where k.subject_type = 'opd_visit' and k.subject_id = v.id and k.status = 'open' and k.deleted_at is null loop perform crm_private.finish_task(t.id, 'cancelled', 'The check-in was taken back', 'screen', null, null); end loop;
  perform crm_private.write_event('opd.visit.check_in_undone', v.centre_id, 'opd_visit', v.id, jsonb_build_object('visit_id', v.id, 'appointment_id', v.appointment_id, 'token_no', v.token_no), v.person_id, (select health1_id from crm.person where id = v.person_id), null, null, null, 'screen');
end $$;

revoke execute on function crm_private.appointment_comes_now(uuid, uuid, uuid, uuid) from public, anon, authenticated;
