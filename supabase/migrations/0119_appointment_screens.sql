-- The appointment screens in one call each: a day of appointments, one appointment, and what the booking screen needs.
-- Touches nothing in public. Rollback: revoke execute on the new functions; the screens then need their earlier version. opd_page: put back from 0116 (create or replace).
-- The doctors a patient can be booked with at a centre: active, with OPD timings there.
create or replace function crm_private.doctors_at(p_centre uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', d.id, 'name', d.full_name, 'speciality', sp.name, 'speciality_id', d.speciality_id) order by d.full_name), '[]'::jsonb)
  from crm.consultant d left join crm.speciality sp on sp.id = d.speciality_id
  where d.active and d.deleted_at is null and exists (select 1 from crm.consultant_session cs where cs.consultant_id = d.id and cs.centre_id = p_centre and cs.active and cs.deleted_at is null)
$$;

-- One day of appointments in one call, with how many are booked on the days around it and the call that is still to be made for each.
create or replace function crm_private.appointments_day(p_centre uuid, p_day date, p_consultant uuid default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_centres uuid[] := crm_private.my_centres('appointment.view', p_centre); v_today date := crm_private.today_ist(); v_day date := coalesce(p_day, crm_private.today_ist());
  t0 timestamptz := v_day::timestamp at time zone 'Asia/Kolkata'; v_from date := case when v_day between v_today - 1 and v_today + 6 then v_today - 1 else v_day - 3 end; v_doc uuid := coalesce(crm_private.own_consultant_id(), p_consultant); v jsonb; v_people uuid[];
begin
  if array_length(v_centres, 1) is null then raise exception 'You are not allowed to see appointments' using errcode = 'insufficient_privilege'; end if;
  with a as materialized (
    select x.id, x.centre_id, x.person_id, x.consultant_id, x.slot_start, x.status, x.confirmed_at, x.is_training, p.full_name, p.health1_id, p.date_of_birth, p.gender, co.full_name as doctor, ty.name as type_name, ty.code as type_code, ce.name as centre
    from crm.appointment x join crm.person p on p.id = x.person_id and p.deleted_at is null left join crm.consultant co on co.id = x.consultant_id left join crm.appointment_type ty on ty.id = x.appointment_type_id join crm.centre ce on ce.id = x.centre_id
    where x.centre_id = any (v_centres) and x.deleted_at is null and x.slot_start >= t0 and x.slot_start < t0 + interval '1 day'
  ), r as materialized (select * from a where v_doc is null or a.consultant_id = v_doc)
  select jsonb_build_object('day', v_day, 'today', v_today,
    'rows', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'person_id', r.person_id, 'name', r.full_name, 'h1', r.health1_id, 'age', crm_private.age_of(r.date_of_birth), 'sex', r.gender, 'at', r.slot_start, 'doctor', r.doctor, 'type', r.type_name, 'type_code', r.type_code, 'status', r.status,
        'confirmed', r.confirmed_at is not null, 'practice', r.is_training, 'centre', case when array_length(v_centres, 1) > 1 then r.centre end, 'visit_id', vi.id, 'visit_status', vi.status, 'call_id', k.id, 'call_code', k.code, 'tried', k.attempts) order by r.slot_start, r.full_name)
      from r left join lateral (select v2.id, v2.status from crm.opd_visit v2 where v2.appointment_id = r.id and v2.deleted_at is null order by v2.created_at desc limit 1) vi on true
        left join lateral (select t.id, tt.code, t.attempts from crm.task t join crm.task_type tt on tt.id = t.task_type_id where t.subject_type = 'appointment' and t.subject_id = r.id and t.status = 'open' and t.deleted_at is null and crm_private.can_work_task(t.id) limit 1) k on true), '[]'::jsonb),
    'doctors', coalesce((select jsonb_agg(jsonb_build_object('id', d.id, 'name', d.name, 'n', d.n) order by d.name) from (select a.consultant_id as id, max(a.doctor) as name, count(*) filter (where a.status <> 'cancelled') as n from a group by 1) d), '[]'::jsonb),
    'days', (select jsonb_agg(jsonb_build_object('day', g.d, 'n', (select count(*) from crm.appointment x where x.centre_id = any (v_centres) and x.deleted_at is null and x.status <> 'cancelled' and x.slot_start >= g.d::timestamp at time zone 'Asia/Kolkata' and x.slot_start < (g.d + 1)::timestamp at time zone 'Asia/Kolkata' and (v_doc is null or x.consultant_id = v_doc))) order by g.d)
      from (select v_from + n as d from generate_series(0, 7) n) g))
  into v;
  select array_agg(distinct (e ->> 'person_id')::uuid) into v_people from jsonb_array_elements(v -> 'rows') e;
  perform crm_private.log_list('appointments', v_people, p_centre);
  return v;
end $$;

-- One appointment in one call: who, with whom, when, the open call, what happened to it, and what may still be done.
create or replace function crm_private.appointment_page(p_appointment uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare a crm.appointment; pe crm.person; v_own uuid := crm_private.own_consultant_id(); v_manage boolean; v_type crm.appointment_type;
begin
  select * into a from crm.appointment where id = p_appointment and deleted_at is null;
  if a.id is null or not crm_private.can('appointment.view', a.centre_id) or (v_own is not null and a.consultant_id is distinct from v_own) then return null; end if;
  select * into pe from crm.person where id = a.person_id;
  select * into v_type from crm.appointment_type where id = a.appointment_type_id;
  v_manage := crm_private.can('appointment.manage', a.centre_id) and a.status = 'booked';
  perform crm_private.log_list('appointment', array[a.person_id], a.centre_id);
  return jsonb_build_object(
    'appt', jsonb_build_object('id', a.id, 'centre_id', a.centre_id, 'centre', (select c.name from crm.centre c where c.id = a.centre_id), 'person_id', pe.id, 'name', pe.full_name, 'h1', pe.health1_id, 'age', crm_private.age_of(pe.date_of_birth), 'sex', pe.gender, 'language', pe.preferred_language,
      'mobile', case when crm_private.can('contact.view', a.centre_id) then crm_private.mobiles_of(pe.id) ->> 0 end, 'practice', a.is_training, 'lead_id', a.lead_id, 'consultant_id', a.consultant_id, 'doctor', (select c.full_name from crm.consultant c where c.id = a.consultant_id), 'speciality', (select s.name from crm.speciality s where s.id = a.speciality_id),
      'type', v_type.name, 'type_code', v_type.code, 'at', a.slot_start, 'today', (a.slot_start at time zone 'Asia/Kolkata')::date = crm_private.today_ist(), 'past', a.slot_start < now(), 'status', a.status, 'note', a.note, 'cancel_reason', (select l.name from crm.lost_reason l where l.id = a.cancel_reason_id), 'cancel_note', a.cancel_note,
      'moved', a.rescheduled_count, 'booked_at', a.created_at, 'booked_by', (select s.full_name from crm.staff s where s.id = a.created_by), 'confirmed_at', a.confirmed_at, 'confirmed_by', (select s.full_name from crm.staff s where s.id = a.confirmed_by)),
    'visit_id', (select v.id from crm.opd_visit v where v.appointment_id = a.id and v.deleted_at is null order by v.created_at desc limit 1),
    'call', (select jsonb_build_object('id', t.id, 'code', tt.code, 'name', tt.name, 'due_at', t.due_at, 'attempts', t.attempts, 'mine', crm_private.can_work_task(t.id), 'desk', r.name) from crm.task t join crm.task_type tt on tt.id = t.task_type_id join crm.role r on r.id = t.owner_role_id where t.subject_type = 'appointment' and t.subject_id = a.id and t.status = 'open' and t.deleted_at is null order by t.due_at limit 1),
    'tele', case when v_type.code in ('TELECONSULT', 'SECOND_OPINION') then coalesce((select jsonb_build_object('made_at', x.created_at, 'joined_at', x.patient_joined_at) from crm.teleconsult x where x.appointment_id = a.id and x.deleted_at is null order by x.created_at desc limit 1), '{}'::jsonb) end,
    'reasons', case when v_manage then (select coalesce(jsonb_agg(jsonb_build_object('code', l.code, 'name', l.name, 'needs_date', false) order by l.display_order), '[]'::jsonb) from crm.lost_reason l where l.applies_to = 'appointment' and l.active and l.deleted_at is null) else '[]'::jsonb end,
    'doctors', case when v_manage then crm_private.doctors_at(a.centre_id) else '[]'::jsonb end,
    'can', jsonb_build_object('change', v_manage, 'check_in', a.status = 'booked' and crm_private.can('opd.manage', a.centre_id)));
end $$;

-- What the booking screen needs for a patient or an enquiry: who, the doctors of the centre, the kinds of visit, and what is already booked.
create or replace function crm_private.booking_page(p_person uuid, p_lead uuid, p_centre uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_person uuid := p_person; v_lead crm.lead; pe crm.person; v_centre uuid; v_centres uuid[] := crm_private.my_centres('appointment.manage', null); v_own uuid[];
begin
  if array_length(v_centres, 1) is null then return null; end if;
  if p_lead is not null then select * into v_lead from crm.lead where id = p_lead and deleted_at is null; v_person := v_lead.person_id; end if;
  select * into pe from crm.person where id = v_person and deleted_at is null and merged_into_id is null;
  if pe.id is null or (crm_private.own_consultant_id() is not null and not crm_private.is_own_patient(pe.id)) then return null; end if;
  v_centre := case when p_centre = any (v_centres) then p_centre when v_lead.centre_id = any (v_centres) then v_lead.centre_id when pe.centre_id = any (v_centres) then pe.centre_id else v_centres[1] end;
  perform crm_private.log_list('booking', array[pe.id], v_centre);
  return jsonb_build_object('person', jsonb_build_object('id', pe.id, 'name', pe.full_name, 'h1', pe.health1_id, 'age', crm_private.age_of(pe.date_of_birth), 'sex', pe.gender, 'practice', pe.is_training),
    'lead_id', v_lead.id, 'speciality_id', v_lead.speciality_id, 'speciality', (select s.name from crm.speciality s where s.id = v_lead.speciality_id), 'centre_id', v_centre,
    'centres', (select jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name) order by c.display_order) from crm.centre c where c.id = any (v_centres) and c.active),
    'doctors', crm_private.doctors_at(v_centre),
    'types', (select jsonb_agg(jsonb_build_object('code', t.code, 'name', t.name) order by t.display_order) from crm.appointment_type t where t.active and t.deleted_at is null),
    'seen_doctor', (select x.consultant_id from crm.opd_visit x where x.person_id = pe.id and x.status = 'left' and x.deleted_at is null order by x.arrived_at desc limit 1),
    'booked', coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'at', x.slot_start, 'doctor', co.full_name) order by x.slot_start) from crm.appointment x join crm.consultant co on co.id = x.consultant_id where x.person_id = pe.id and x.status = 'booked' and x.slot_start > now() and x.deleted_at is null), '[]'::jsonb));
end $$;

create or replace function crm.appointments_day(p_centre uuid, p_day date, p_consultant uuid default null) returns jsonb language sql set search_path = '' as $$ select crm_private.appointments_day(p_centre, p_day, p_consultant) $$;
create or replace function crm.appointment_page(p_appointment uuid) returns jsonb language sql set search_path = '' as $$ select crm_private.appointment_page(p_appointment) $$;
create or replace function crm.booking_page(p_person uuid, p_lead uuid, p_centre uuid) returns jsonb language sql set search_path = '' as $$ select crm_private.booking_page(p_person, p_lead, p_centre) $$;
revoke execute on function crm.appointments_day(uuid, date, uuid), crm.appointment_page(uuid), crm.booking_page(uuid, uuid, uuid), crm_private.appointments_day(uuid, date, uuid), crm_private.appointment_page(uuid), crm_private.booking_page(uuid, uuid, uuid), crm_private.doctors_at(uuid) from public, anon;
grant execute on function crm.appointments_day(uuid, date, uuid), crm.appointment_page(uuid), crm.booking_page(uuid, uuid, uuid), crm_private.appointments_day(uuid, date, uuid), crm_private.appointment_page(uuid), crm_private.booking_page(uuid, uuid, uuid), crm_private.doctors_at(uuid) to authenticated, service_role;

-- "Still open from before" on a visit leaves out what this visit itself started.
do $$ declare v text; a text := 'where i.person_id = pe.id and i.id <> v.id and not exists'; begin
  v := pg_get_functiondef('crm_private.opd_page(uuid)'::regprocedure);
  if position(a in v) = 0 then raise exception 'opd_page has changed'; end if;
  execute replace(v, a, 'where i.person_id = pe.id and i.id <> v.id and not exists (select 1 from crm.followup_task f where f.opd_visit_id = v.id and f.appointment_id = i.id) and not exists (select 1 from crm.opd_visit v2 where v2.id = i.id and v2.arrived_at > v.arrived_at) and not exists');
end $$;
