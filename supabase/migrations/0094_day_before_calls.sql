-- Day-before calls.
-- 1. The call centre calls every patient with an OPD appointment tomorrow to confirm it. "Confirmed" closes the call and
--    marks the appointment; "Could not reach" or "Wants another time" keeps the call open with a note.
-- 2. The admission desk calls every patient whose admission is planned for tomorrow: fasting, documents, deposit, time to come.
-- A morning job (09:10 India) makes both calls; calls whose appointment or admission is no longer on are cancelled.
-- Touches nothing in public.
-- Rollback: unschedule crm-day-before-calls; revoke execute on and remove the functions below; alter table crm.appointment
-- remove columns confirmed_at, confirmed_by; remove task types APPT_CONFIRM, PREOP_CALL and target times APPT_CONFIRM_6H, PREOP_CALL_6H.

alter table crm.appointment add column if not exists confirmed_at timestamptz, add column if not exists confirmed_by uuid references crm.staff (id);

insert into crm.sla_policy (code, name, target_minutes, warn_percent) values
  ('APPT_CONFIRM_6H', 'Confirm tomorrow''s appointment', 360, 75),
  ('PREOP_CALL_6H', 'Call the day before admission', 360, 75)
on conflict (code) do nothing;
insert into crm.task_type (code, name, owner_role_id, sla_policy_id)
select x.code, x.name, r.id, sp.id from (values
  ('APPT_CONFIRM', 'Call to confirm tomorrow''s appointment', 'call_centre_agent', 'APPT_CONFIRM_6H'),
  ('PREOP_CALL', 'Call the day before admission: fasting, documents, time to come', 'admission_desk', 'PREOP_CALL_6H')) as x(code, name, role_code, policy)
join crm.role r on r.code = x.role_code join crm.sla_policy sp on sp.code = x.policy
where not exists (select 1 from crm.task_type t where t.code = x.code);

-- p_outcome: confirmed | not_reached | wants_change
create or replace function crm_private.appointment_confirm(p_appointment uuid, p_outcome text, p_note text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare a crm.appointment; tk record; v_note text := left(nullif(btrim(coalesce(p_note, '')), ''), 300);
begin
  select * into a from crm.appointment where id = p_appointment and deleted_at is null for update;
  if a.id is null then raise exception 'Appointment not found' using errcode = 'check_violation'; end if;
  if not (crm_private.can('appointment.manage', a.centre_id) or crm_private.can('lead.work', a.centre_id)) then
    raise exception 'You are not allowed to confirm this appointment' using errcode = 'insufficient_privilege';
  end if;
  if a.status <> 'booked' then raise exception 'This appointment is no longer booked' using errcode = 'check_violation'; end if;
  if p_outcome not in ('confirmed', 'not_reached', 'wants_change') then raise exception 'Pick what happened on the call' using errcode = 'check_violation'; end if;
  if p_outcome = 'confirmed' then
    update crm.appointment set confirmed_at = now(), confirmed_by = crm_private.current_staff_id() where id = a.id;
    for tk in select t.id from crm.task t join crm.task_type tt on tt.id = t.task_type_id
              where tt.code = 'APPT_CONFIRM' and t.subject_type = 'appointment' and t.subject_id = a.id and t.status = 'open' and t.deleted_at is null loop
      perform crm_private.finish_task(tk.id, 'done', coalesce(v_note, 'Confirmed'), 'appointment', null, null);
    end loop;
  else
    update crm.task t set note = left(coalesce(t.note || ' / ', '') || case when p_outcome = 'not_reached' then 'Could not reach' else 'Wants another time' end || coalesce(': ' || v_note, ''), 1000)
    from crm.task_type tt where tt.id = t.task_type_id and tt.code = 'APPT_CONFIRM' and t.subject_type = 'appointment' and t.subject_id = a.id and t.status = 'open';
  end if;
  perform crm_private.write_event('appointment.confirm_call', a.centre_id, 'appointment', a.id, jsonb_build_object('appointment_id', a.id, 'outcome', p_outcome, 'note', v_note),
    a.person_id, (select health1_id from crm.person where id = a.person_id));
end $$;

-- p_outcome: ready | needs_change | not_reached
create or replace function crm_private.preop_call(p_case uuid, p_outcome text, p_note text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare k crm.admission_case; tk record; v_note text := left(nullif(btrim(coalesce(p_note, '')), ''), 500);
begin
  select * into k from crm.admission_case where id = p_case and deleted_at is null;
  if k.id is null then raise exception 'Admission case not found' using errcode = 'check_violation'; end if;
  if not (crm_private.can('admission.manage', k.centre_id) or crm_private.can('case.work', k.centre_id)) then
    raise exception 'You are not allowed to record this call' using errcode = 'insufficient_privilege';
  end if;
  if p_outcome not in ('ready', 'needs_change', 'not_reached') then raise exception 'Pick what happened on the call' using errcode = 'check_violation'; end if;
  if p_outcome = 'ready' then
    -- A call made before the morning job raised it is still recorded as done work.
    if not exists (select 1 from crm.task t join crm.task_type tt on tt.id = t.task_type_id where tt.code = 'PREOP_CALL' and t.subject_type = 'admission_case' and t.subject_id = k.id and t.status = 'open' and t.deleted_at is null) then
      perform crm_private.create_task((select id from crm.task_type where code = 'PREOP_CALL'), k.centre_id, k.person_id, null, 'admission_case', k.id, null, null);
    end if;
    for tk in select t.id from crm.task t join crm.task_type tt on tt.id = t.task_type_id
              where tt.code = 'PREOP_CALL' and t.subject_type = 'admission_case' and t.subject_id = k.id and t.status = 'open' and t.deleted_at is null loop
      perform crm_private.finish_task(tk.id, 'done', coalesce(v_note, 'Patient ready for tomorrow'), 'admission', null, null);
    end loop;
  else
    update crm.task t set note = left(coalesce(t.note || ' / ', '') || case when p_outcome = 'not_reached' then 'Could not reach' else 'Needs a change' end || coalesce(': ' || v_note, ''), 1000)
    from crm.task_type tt where tt.id = t.task_type_id and tt.code = 'PREOP_CALL' and t.subject_type = 'admission_case' and t.subject_id = k.id and t.status = 'open';
  end if;
  perform crm_private.write_event('admission_case.preop_call', k.centre_id, 'admission_case', k.id, jsonb_build_object('admission_case_id', k.id, 'outcome', p_outcome, 'note', v_note),
    k.person_id, (select health1_id from crm.person where id = k.person_id));
end $$;

-- Every morning: make tomorrow's calls; cancel calls whose appointment or admission is off.
create or replace function crm_private.day_before_calls() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_ac uuid; v_pc uuid; r record; a int := 0; p int := 0; c int := 0; v_t1 timestamptz; v_t2 timestamptz;
  v_tom date := (now() at time zone 'Asia/Kolkata')::date + 1;
begin
  select id into v_ac from crm.task_type where code = 'APPT_CONFIRM' and active and deleted_at is null;
  select id into v_pc from crm.task_type where code = 'PREOP_CALL' and active and deleted_at is null;
  v_t1 := v_tom::timestamp at time zone 'Asia/Kolkata'; v_t2 := (v_tom + 1)::timestamp at time zone 'Asia/Kolkata';
  for r in select x.id, x.centre_id, x.person_id from crm.appointment x
           where x.deleted_at is null and x.status = 'booked' and x.confirmed_at is null and not x.is_training and x.slot_start >= v_t1 and x.slot_start < v_t2
             and not exists (select 1 from crm.task t where t.task_type_id = v_ac and t.subject_type = 'appointment' and t.subject_id = x.id) loop
    perform crm_private.create_task(v_ac, r.centre_id, r.person_id, null, 'appointment', r.id, null, null); a := a + 1;
  end loop;
  for r in select k.id, k.centre_id, k.person_id from crm.admission_case k
           where k.deleted_at is null and k.closed_at is null and not k.is_training and k.planned_admission_on = v_tom
             and not exists (select 1 from crm.task t where t.task_type_id = v_pc and t.subject_type = 'admission_case' and t.subject_id = k.id and t.created_at > now() - interval '3 days') loop
    perform crm_private.create_task(v_pc, r.centre_id, r.person_id, null, 'admission_case', r.id, null, null); p := p + 1;
  end loop;
  for r in select t.id from crm.task t join crm.appointment x on x.id = t.subject_id
           where t.task_type_id = v_ac and t.subject_type = 'appointment' and t.status = 'open' and (x.status <> 'booked' or x.deleted_at is not null) loop
    perform crm_private.finish_task(r.id, 'cancelled', 'Appointment no longer booked', 'engine', null, null); c := c + 1;
  end loop;
  for r in select t.id from crm.task t join crm.admission_case k on k.id = t.subject_id
           where t.task_type_id = v_pc and t.subject_type = 'admission_case' and t.status = 'open'
             and (k.closed_at is not null or k.deleted_at is not null or k.planned_admission_on is distinct from (t.created_at at time zone 'Asia/Kolkata')::date + 1) loop
    perform crm_private.finish_task(r.id, 'cancelled', 'Admission date changed or case closed', 'engine', null, null); c := c + 1;
  end loop;
  return jsonb_build_object('appointment_calls', a, 'admission_calls', p, 'cancelled', c);
end $$;
-- Hourly from 08:40 to 19:40 India, so an appointment booked during the day for tomorrow still gets its call.
select cron.schedule('crm-day-before-calls', '10 3-14 * * *', 'select crm_private.day_before_calls()');

create or replace function crm.appointment_confirm(p_appointment uuid, p_outcome text, p_note text default null) returns void language sql set search_path = '' as $$ select crm_private.appointment_confirm(p_appointment, p_outcome, p_note) $$;
create or replace function crm.preop_call(p_case uuid, p_outcome text, p_note text default null) returns void language sql set search_path = '' as $$ select crm_private.preop_call(p_case, p_outcome, p_note) $$;
revoke execute on function crm_private.appointment_confirm(uuid, text, text), crm_private.preop_call(uuid, text, text), crm_private.day_before_calls(),
  crm.appointment_confirm(uuid, text, text), crm.preop_call(uuid, text, text) from public, anon;
grant execute on function crm_private.appointment_confirm(uuid, text, text), crm_private.preop_call(uuid, text, text), crm.appointment_confirm(uuid, text, text), crm.preop_call(uuid, text, text) to authenticated, service_role;
grant execute on function crm_private.day_before_calls() to service_role;
