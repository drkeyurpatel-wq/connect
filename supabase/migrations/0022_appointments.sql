-- Phase 1, slice 3: consultant OPD timings, blocks, appointment types, appointments, reminders queue.
-- Touches nothing in public.
-- Rollback: drop the views, functions and tables below; restore the two check constraints changed at the top.

alter table crm.lost_reason drop constraint lost_reason_applies_to_check;
alter table crm.lost_reason add constraint lost_reason_applies_to_check check (applies_to in ('lead', 'admission_case', 'appointment'));
alter table crm.notification drop constraint notification_status_check;
alter table crm.notification add constraint notification_status_check check (status in ('queued', 'sent', 'failed', 'read', 'cancelled'));

create table crm.appointment_type (
  id uuid primary key default gen_random_uuid(),
  centre_id uuid references crm.centre (id),
  code text not null unique,
  name text not null,
  active boolean not null default true,
  display_order int not null default 0
);

create table crm.consultant_session (
  id uuid primary key default gen_random_uuid(),
  centre_id uuid not null references crm.centre (id),
  consultant_id uuid not null references crm.consultant (id),
  weekday int not null check (weekday between 0 and 6),
  start_time time not null,
  end_time time not null,
  slot_minutes int not null default 15 check (slot_minutes between 5 and 240),
  capacity_per_slot int not null default 1 check (capacity_per_slot between 1 and 50),
  valid_from date,
  valid_to date,
  active boolean not null default true,
  check (end_time > start_time)
);
comment on table crm.consultant_session is 'Weekly OPD timings of a consultant at a centre. weekday 0 is Sunday. Times are India time. Slots are worked out from these rows; no slot table is stored.';

create table crm.calendar_block (
  id uuid primary key default gen_random_uuid(),
  centre_id uuid references crm.centre (id),
  consultant_id uuid not null references crm.consultant (id),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  reason text not null check (reason in ('leave', 'ot', 'meeting', 'other')),
  note text,
  check (ends_at > starts_at)
);
comment on table crm.calendar_block is 'Time when a consultant takes no appointments: leave, theatre, other. centre empty = at every centre.';

create table crm.appointment (
  id uuid primary key default gen_random_uuid(),
  centre_id uuid not null references crm.centre (id),
  person_id uuid not null references crm.person (id),
  lead_id uuid references crm.lead (id),
  consultant_id uuid not null references crm.consultant (id),
  speciality_id uuid references crm.speciality (id),
  appointment_type_id uuid not null references crm.appointment_type (id),
  slot_start timestamptz not null,
  slot_end timestamptz not null,
  status text not null default 'booked' check (status in ('booked', 'arrived', 'completed', 'cancelled', 'no_show')),
  booked_via text not null default 'staff' check (booked_via in ('staff', 'whatsapp', 'website', 'landing_page', 'patient_app', 'referrer_app', 'api')),
  note text,
  cancel_reason_id uuid references crm.lost_reason (id),
  cancel_note text,
  cancelled_at timestamptz,
  rescheduled_count int not null default 0,
  is_training boolean not null default false
);

do $$
declare t text;
begin
  foreach t in array array['appointment_type','consultant_session','calendar_block','appointment'] loop
    execute format('alter table crm.%I add column created_at timestamptz not null default now(), add column created_by uuid references crm.staff (id), add column updated_at timestamptz not null default now(), add column deleted_at timestamptz', t);
    execute format('create trigger %I before update on crm.%I for each row execute function crm_private.touch_updated_at()', t || '_touch', t);
    execute format('alter table crm.%I enable row level security', t);
  end loop;
  foreach t in array array['appointment_type','consultant_session','calendar_block'] loop
    execute format('create policy %I on crm.%I for select to authenticated using ((select crm_private.current_staff_id()) is not null)', t || '_read', t);
    execute format('create policy %I on crm.%I for insert to authenticated with check (crm_private.can(''masters.manage'', centre_id))', t || '_add', t);
    execute format('create policy %I on crm.%I for update to authenticated using (crm_private.can(''masters.manage'', centre_id)) with check (crm_private.can(''masters.manage'', centre_id))', t || '_change', t);
  end loop;
end $$;
revoke insert, update, delete on crm.appointment from authenticated;
create policy appointment_read on crm.appointment for select to authenticated using (crm_private.can('appointment.view', centre_id));
create index appointment_day_idx on crm.appointment (centre_id, slot_start);
create index appointment_consultant_idx on crm.appointment (consultant_id, slot_start);
create index appointment_person_idx on crm.appointment (person_id);
create index appointment_lead_idx on crm.appointment (lead_id);
create index consultant_session_lookup_idx on crm.consultant_session (consultant_id, centre_id, weekday);
create index calendar_block_lookup_idx on crm.calendar_block (consultant_id, starts_at);
select crm_private.attach_audit();

insert into crm.permission (code, name, permission_group, display_order) values
  ('appointment.view', 'See appointments', 'general', 18),
  ('appointment.manage', 'Book, move and cancel appointments', 'general', 19)
on conflict (code) do nothing;
insert into crm.role_permission (role_id, permission_id)
select r.id, p.id from crm.role r, crm.permission p
where ((p.code = 'appointment.view' and r.code in ('cmd', 'unit_head', 'team_lead', 'medical_director', 'marketing_head', 'call_centre_agent', 'front_desk', 'counsellor', 'patient_coordinator', 'followup_desk', 'consultant', 'app_admin'))
    or (p.code = 'appointment.manage' and r.code in ('cmd', 'unit_head', 'call_centre_agent', 'front_desk', 'counsellor', 'patient_coordinator', 'followup_desk', 'app_admin')))
  and not exists (select 1 from crm.role_permission x where x.role_id = r.id and x.permission_id = p.id);

insert into crm.appointment_type (code, name, display_order) values
  ('NEW', 'New visit', 1), ('FOLLOW_UP', 'Follow-up', 2), ('PROCEDURE', 'Procedure', 3),
  ('HEALTH_CHECK', 'Health check', 4), ('TELECONSULT', 'Teleconsult', 5), ('SECOND_OPINION', 'Second opinion', 6)
on conflict (code) do nothing;

insert into crm.lost_reason (code, name, applies_to, display_order) values
  ('APPT_PATIENT_ASKED', 'Patient asked to cancel', 'appointment', 1),
  ('APPT_DOCTOR_NOT_AVAILABLE', 'Doctor not available', 'appointment', 2),
  ('APPT_BOOKED_BY_MISTAKE', 'Booked by mistake', 'appointment', 3),
  ('APPT_OTHER', 'Other', 'appointment', 4)
on conflict (code) do nothing;

insert into crm.sla_policy (code, name, target_minutes, warn_percent)
values ('NO_SHOW_240', 'No-show: call the same day', 240, 75)
on conflict (code) do nothing;
insert into crm.sla_escalation_level (sla_policy_id, level, after_minutes, to_role_id)
select sp.id, 1, 120, r.id from crm.sla_policy sp, crm.role r
where sp.code = 'NO_SHOW_240' and r.code = 'unit_head'
on conflict (sla_policy_id, level) do nothing;
insert into crm.task_type (code, name, owner_role_id, sla_policy_id)
select 'NO_SHOW_CALLBACK', 'Call the patient who did not come', r.id, sp.id
from crm.role r, crm.sla_policy sp where r.code = 'call_centre_agent' and sp.code = 'NO_SHOW_240'
on conflict (code) do nothing;

-- A missed appointment makes a call task, with or without a lead behind it.
insert into crm.automation_rule (journey_definition_id, on_event_name, action, task_type_id, display_order)
select null, 'appointment.no_show', 'create_task', tt.id, 1 from crm.task_type tt
where tt.code = 'NO_SHOW_CALLBACK'
  and not exists (select 1 from crm.automation_rule a where a.on_event_name = 'appointment.no_show' and a.task_type_id = tt.id);

-- Booking an appointment finishes whatever call was waiting on the lead; cancelling puts the lead back to Contacted.
insert into crm.automation_rule (journey_definition_id, on_event_name, action, task_type_id, display_order)
select jd.id, 'appointment.booked', 'complete_task', tt.id, 1
from crm.journey_definition jd, crm.task_type tt
where jd.code = 'LEAD' and tt.code in ('LEAD_FIRST_CONTACT', 'LEAD_RETRY', 'LEAD_CALLBACK')
  and not exists (select 1 from crm.automation_rule a where a.journey_definition_id = jd.id and a.on_event_name = 'appointment.booked' and a.task_type_id = tt.id);
insert into crm.stage_rule (journey_definition_id, on_event_name, from_stage_id, to_stage_id, display_order)
select jd.id, 'appointment.cancelled', f.id, t.id, 8
from crm.journey_definition jd
join crm.stage f on f.journey_definition_id = jd.id and f.code = 'APPOINTMENT_BOOKED'
join crm.stage t on t.journey_definition_id = jd.id and t.code = 'CONTACTED'
where jd.code = 'LEAD'
  and not exists (select 1 from crm.stage_rule sr where sr.journey_definition_id = jd.id and sr.on_event_name = 'appointment.cancelled');

-- Free and taken slots of a consultant at a centre on one day (India time), from the weekly timings minus blocks.
create function crm.appointment_slots(p_consultant uuid, p_centre uuid, p_date date)
returns table (slot_start timestamptz, slot_end timestamptz, capacity int, booked int)
language sql stable set search_path = '' as $$
  with s as (
    select cs.slot_minutes, cs.capacity_per_slot, (g at time zone 'Asia/Kolkata') as st
    from crm.consultant_session cs
    cross join lateral generate_series(p_date + cs.start_time, p_date + cs.end_time - make_interval(mins => cs.slot_minutes),
                                       make_interval(mins => cs.slot_minutes)) g
    where cs.consultant_id = p_consultant and cs.centre_id = p_centre and cs.weekday = extract(dow from p_date)::int
      and cs.active and cs.deleted_at is null
      and (cs.valid_from is null or cs.valid_from <= p_date) and (cs.valid_to is null or cs.valid_to >= p_date)
  )
  select s.st, s.st + make_interval(mins => s.slot_minutes), s.capacity_per_slot,
    (select count(*)::int from crm.appointment a
     where a.consultant_id = p_consultant and a.centre_id = p_centre and a.slot_start = s.st
       and a.status in ('booked', 'arrived', 'completed') and a.deleted_at is null)
  from s
  where not exists (
    select 1 from crm.calendar_block b
    where b.consultant_id = p_consultant and (b.centre_id is null or b.centre_id = p_centre) and b.deleted_at is null
      and b.starts_at < s.st + make_interval(mins => s.slot_minutes) and b.ends_at > s.st)
  order by 1
$$;

-- Queues the WhatsApp confirmation and the 24-hour and 2-hour reminders for an appointment.
create function crm_private.appointment_queue_messages(p_appointment uuid, p_first_template text) returns void
language plpgsql security definer set search_path = '' as $$
declare a crm.appointment; v_id uuid; h int;
begin
  select * into a from crm.appointment where id = p_appointment;
  perform crm_private.queue_notification(a.centre_id, 'whatsapp', p_first_template, null, null, a.person_id, null, null,
    jsonb_build_object('appointment_id', a.id, 'slot_start', a.slot_start), null, null);
  foreach h in array array[24, 2] loop
    if a.slot_start - make_interval(hours => h) > now() then
      v_id := crm_private.queue_notification(a.centre_id, 'whatsapp', 'appointment_reminder_' || h || 'h', null, null, a.person_id, null, null,
        jsonb_build_object('appointment_id', a.id, 'slot_start', a.slot_start, 'hours_before', h), null, null);
      update crm.notification set next_attempt_at = a.slot_start - make_interval(hours => h) where id = v_id;
    end if;
  end loop;
end $$;

create function crm_private.appointment_cancel_messages(p_appointment uuid) returns void
language sql security definer set search_path = '' as $$
  update crm.notification set status = 'cancelled'
  where status = 'queued' and payload ->> 'appointment_id' = p_appointment::text
$$;

-- Checks that the time is a real, free slot of this consultant. Holds a lock so two people cannot take the last place.
create function crm_private.appointment_check_slot(p_consultant uuid, p_centre uuid, p_slot timestamptz) returns timestamptz
language plpgsql security definer set search_path = '' as $$
declare v record;
begin
  if p_slot < now() - interval '5 minutes' then
    raise exception 'This time has already passed. Pick a later one.' using errcode = 'check_violation';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(p_consultant::text || p_slot::text, 0));
  select * into v from crm.appointment_slots(p_consultant, p_centre, (p_slot at time zone 'Asia/Kolkata')::date) s where s.slot_start = p_slot;
  if v.slot_start is null then
    raise exception 'The doctor does not see patients at this time. Pick a time from the list.' using errcode = 'check_violation';
  end if;
  if v.booked >= v.capacity then
    raise exception 'This time has just been taken. Pick another one.' using errcode = 'check_violation';
  end if;
  return v.slot_end;
end $$;

create function crm_private.appointment_book(
  p_person uuid, p_lead uuid, p_consultant uuid, p_centre uuid, p_slot timestamptz, p_type_code text, p_note text
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_person crm.person; v_cons crm.consultant; v_type uuid; v_end timestamptz; v_id uuid; v_pid uuid := p_person;
begin
  if not crm_private.can('appointment.manage', p_centre) then
    raise exception 'You are not allowed to book appointments at this centre' using errcode = 'insufficient_privilege';
  end if;
  if p_lead is not null then
    select person_id into v_pid from crm.lead where id = p_lead and deleted_at is null;
    if v_pid is null then
      raise exception 'Lead not found';
    end if;
  end if;
  select * into v_person from crm.person where id = v_pid and deleted_at is null;
  select * into v_cons from crm.consultant where id = p_consultant and active and deleted_at is null;
  select id into v_type from crm.appointment_type where code = upper(coalesce(p_type_code, 'NEW')) and active and deleted_at is null;
  if v_person.id is null or v_cons.id is null or v_type is null then
    raise exception 'Pick the patient, the doctor and the kind of visit' using errcode = 'check_violation';
  end if;
  v_end := crm_private.appointment_check_slot(p_consultant, p_centre, p_slot);
  if exists (select 1 from crm.appointment a where a.person_id = v_person.id and a.consultant_id = p_consultant
             and a.slot_start = p_slot and a.status = 'booked' and a.deleted_at is null) then
    raise exception 'This patient already has this appointment' using errcode = 'check_violation';
  end if;
  insert into crm.appointment (centre_id, person_id, lead_id, consultant_id, speciality_id, appointment_type_id, slot_start, slot_end,
                               note, is_training, created_by)
  values (p_centre, v_person.id, p_lead, p_consultant, v_cons.speciality_id, v_type, p_slot, v_end,
          nullif(btrim(p_note), ''), v_person.is_training, crm_private.current_staff_id())
  returning id into v_id;
  perform crm_private.write_event('appointment.booked', p_centre, 'appointment', v_id,
    jsonb_build_object('appointment_id', v_id, 'lead_id', p_lead, 'slot_start', p_slot, 'type_code', upper(coalesce(p_type_code, 'NEW')), 'booked_via', 'staff'),
    v_person.id, v_person.health1_id, null, null, null, 'screen', null, null, v_cons.speciality_id, p_consultant);
  perform crm_private.appointment_queue_messages(v_id, 'appointment_confirmation');
  return v_id;
end $$;

create function crm_private.appointment_for_change(p_appointment uuid) returns crm.appointment
language plpgsql security definer set search_path = '' as $$
declare a crm.appointment;
begin
  select * into a from crm.appointment where id = p_appointment and deleted_at is null for update;
  if a.id is null then
    raise exception 'Appointment not found';
  end if;
  if not crm_private.can('appointment.manage', a.centre_id) then
    raise exception 'You are not allowed to change appointments at this centre' using errcode = 'insufficient_privilege';
  end if;
  if a.status <> 'booked' then
    raise exception 'This appointment can no longer be changed';
  end if;
  return a;
end $$;

create function crm_private.appointment_reschedule(p_appointment uuid, p_slot timestamptz) returns void
language plpgsql security definer set search_path = '' as $$
declare a crm.appointment := crm_private.appointment_for_change(p_appointment); v_end timestamptz; v_h1 text;
begin
  if p_slot = a.slot_start then
    raise exception 'That is the time it is already booked for' using errcode = 'check_violation';
  end if;
  v_end := crm_private.appointment_check_slot(a.consultant_id, a.centre_id, p_slot);
  select health1_id into v_h1 from crm.person where id = a.person_id;
  update crm.appointment set slot_start = p_slot, slot_end = v_end, rescheduled_count = rescheduled_count + 1 where id = a.id;
  perform crm_private.appointment_cancel_messages(a.id);
  perform crm_private.write_event('appointment.rescheduled', a.centre_id, 'appointment', a.id,
    jsonb_build_object('appointment_id', a.id, 'lead_id', a.lead_id, 'from_slot_start', a.slot_start, 'to_slot_start', p_slot),
    a.person_id, v_h1, null, null, null, 'screen', null, null, a.speciality_id, a.consultant_id);
  perform crm_private.appointment_queue_messages(a.id, 'appointment_rescheduled');
end $$;

create function crm_private.appointment_cancel(p_appointment uuid, p_reason_code text, p_note text) returns void
language plpgsql security definer set search_path = '' as $$
declare a crm.appointment := crm_private.appointment_for_change(p_appointment); v_reason crm.lost_reason; v_h1 text;
begin
  select * into v_reason from crm.lost_reason
  where code = upper(coalesce(p_reason_code, '')) and applies_to = 'appointment' and active and deleted_at is null;
  if v_reason.id is null then
    raise exception 'Pick a reason for cancelling' using errcode = 'check_violation';
  end if;
  select health1_id into v_h1 from crm.person where id = a.person_id;
  update crm.appointment set status = 'cancelled', cancel_reason_id = v_reason.id, cancel_note = nullif(btrim(p_note), ''), cancelled_at = now()
  where id = a.id;
  perform crm_private.appointment_cancel_messages(a.id);
  perform crm_private.write_event('appointment.cancelled', a.centre_id, 'appointment', a.id,
    jsonb_build_object('appointment_id', a.id, 'lead_id', a.lead_id, 'reason_code', v_reason.code, 'cancelled_by', 'staff'),
    a.person_id, v_h1, null, null, null, 'screen', null, null, a.speciality_id, a.consultant_id);
end $$;

-- Marks that the patient did not come. Allowed only once the appointment time has started.
create function crm_private.appointment_no_show(p_appointment uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare a crm.appointment := crm_private.appointment_for_change(p_appointment); v_h1 text;
begin
  if a.slot_start > now() then
    raise exception 'The appointment time has not come yet' using errcode = 'check_violation';
  end if;
  select health1_id into v_h1 from crm.person where id = a.person_id;
  update crm.appointment set status = 'no_show' where id = a.id;
  perform crm_private.appointment_cancel_messages(a.id);
  perform crm_private.write_event('appointment.no_show', a.centre_id, 'appointment', a.id,
    jsonb_build_object('appointment_id', a.id, 'lead_id', a.lead_id), a.person_id, v_h1, null, null, null, 'screen', null, null,
    a.speciality_id, a.consultant_id);
end $$;

create function crm.appointment_book(p_person uuid, p_lead uuid, p_consultant uuid, p_centre uuid, p_slot timestamptz, p_type_code text default 'NEW', p_note text default null) returns uuid
language sql set search_path = '' as $$ select crm_private.appointment_book(p_person, p_lead, p_consultant, p_centre, p_slot, p_type_code, p_note) $$;
create function crm.appointment_reschedule(p_appointment uuid, p_slot timestamptz) returns void
language sql set search_path = '' as $$ select crm_private.appointment_reschedule(p_appointment, p_slot) $$;
create function crm.appointment_cancel(p_appointment uuid, p_reason_code text, p_note text default null) returns void
language sql set search_path = '' as $$ select crm_private.appointment_cancel(p_appointment, p_reason_code, p_note) $$;
create function crm.appointment_no_show(p_appointment uuid) returns void
language sql set search_path = '' as $$ select crm_private.appointment_no_show(p_appointment) $$;

create view crm.appointment_live with (security_invoker = true) as
  select a.id, a.centre_id, c.name as centre_name, a.person_id, p.full_name, p.health1_id, p.mobile_masked, a.lead_id,
    a.consultant_id, co.full_name as consultant_name, a.speciality_id, sp.name as speciality_name,
    a.appointment_type_id, t.code as type_code, t.name as type_name, a.slot_start, a.slot_end, a.status, a.booked_via, a.note,
    lr.name as cancel_reason_name, a.cancel_note, a.cancelled_at, a.rescheduled_count, a.is_training, a.created_at
  from crm.appointment a
  join crm.person p on p.id = a.person_id
  join crm.centre c on c.id = a.centre_id
  join crm.consultant co on co.id = a.consultant_id
  join crm.appointment_type t on t.id = a.appointment_type_id
  left join crm.speciality sp on sp.id = a.speciality_id
  left join crm.lost_reason lr on lr.id = a.cancel_reason_id
  where a.deleted_at is null;

revoke execute on all functions in schema crm_private from public, anon;
revoke execute on all functions in schema crm from public, anon;
grant execute on all functions in schema crm to authenticated, service_role;
grant execute on function crm_private.appointment_book(uuid, uuid, uuid, uuid, timestamptz, text, text),
  crm_private.appointment_reschedule(uuid, timestamptz), crm_private.appointment_cancel(uuid, text, text),
  crm_private.appointment_no_show(uuid) to authenticated, service_role;
grant execute on function crm.staff_sign_in(text, text), crm.staff_set_pin(text, text), crm.api_lead_intake(text, jsonb, text) to anon;
grant execute on function crm_private.staff_sign_in(text, text), crm_private.staff_set_pin(text, text),
  crm_private.api_lead_intake(text, jsonb, text) to anon, authenticated, service_role;
