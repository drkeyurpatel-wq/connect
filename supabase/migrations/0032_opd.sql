-- Phase 2, slice 1: OPD check-in, token and queue, visit timestamps, and the outcome that every visit must have.
-- Touches nothing in public.
-- Rollback: remove the functions and views below, then tables opd_visit, visit_outcome, choice_reason; remove permissions
--   opd.view, opd.manage, opd.outcome; task type OPD_INVESTIGATION_CHECK and target time OPD_INVESTIGATION_DAY; the two LEAD stage rules.

create table crm.visit_outcome (
  id uuid primary key default gen_random_uuid(),
  centre_id uuid references crm.centre (id),
  code text not null unique,
  name text not null,
  needs_date boolean not null default false,
  opens_admission_case boolean not null default false,
  makes_investigation_task boolean not null default false,
  active boolean not null default true,
  display_order int not null default 0
);
comment on table crm.visit_outcome is 'What an OPD visit ended with. One must be picked before a visit can close.';

create table crm.choice_reason (
  id uuid primary key default gen_random_uuid(),
  centre_id uuid references crm.centre (id),
  code text not null unique,
  name text not null,
  active boolean not null default true,
  display_order int not null default 0
);
comment on table crm.choice_reason is 'Why a walk-in patient chose Health1. Asked once at the desk.';

create table crm.opd_visit (
  id uuid primary key default gen_random_uuid(),
  centre_id uuid not null references crm.centre (id),
  person_id uuid not null references crm.person (id),
  appointment_id uuid unique references crm.appointment (id),
  lead_id uuid references crm.lead (id),
  consultant_id uuid not null references crm.consultant (id),
  speciality_id uuid references crm.speciality (id),
  visit_date date not null,
  token_no int not null,
  is_walk_in boolean not null default false,
  choice_reason_id uuid references crm.choice_reason (id),
  status text not null default 'waiting' check (status in ('waiting', 'vitals_done', 'in_consult', 'consult_done', 'left', 'cancelled')),
  arrived_at timestamptz not null default now(),
  vitals_at timestamptz,
  called_at timestamptz,
  consult_ended_at timestamptz,
  billing_done_at timestamptz,
  left_at timestamptz,
  outcome_id uuid references crm.visit_outcome (id),
  outcome_note text,
  followup_on date,
  outcome_by uuid references crm.staff (id),
  outcome_at timestamptz,
  is_training boolean not null default false,
  unique (centre_id, consultant_id, visit_date, token_no)
);
comment on table crm.opd_visit is 'One OPD visit with its token and the time of each step, for waiting-time reports. visit_date is the India date.';

do $$
declare t text;
begin
  foreach t in array array['visit_outcome', 'choice_reason', 'opd_visit'] loop
    execute format('alter table crm.%I add column created_at timestamptz not null default now(), add column created_by uuid references crm.staff (id), add column updated_at timestamptz not null default now(), add column deleted_at timestamptz', t);
    execute format('create trigger %I before update on crm.%I for each row execute function crm_private.touch_updated_at()', t || '_touch', t);
    execute format('alter table crm.%I enable row level security', t);
  end loop;
  foreach t in array array['visit_outcome', 'choice_reason'] loop
    execute format('create policy %I on crm.%I for select to authenticated using ((select crm_private.current_staff_id()) is not null)', t || '_read', t);
    execute format('create policy %I on crm.%I for insert to authenticated with check (crm_private.can(''masters.manage'', centre_id))', t || '_add', t);
    execute format('create policy %I on crm.%I for update to authenticated using (crm_private.can(''masters.manage'', centre_id)) with check (crm_private.can(''masters.manage'', centre_id))', t || '_change', t);
    execute format('revoke delete on crm.%I from authenticated', t);
  end loop;
end $$;
revoke insert, update, delete on crm.opd_visit from authenticated;
create index opd_visit_day_idx on crm.opd_visit (centre_id, visit_date, consultant_id);
create index opd_visit_person_idx on crm.opd_visit (person_id);
create index opd_visit_lead_idx on crm.opd_visit (lead_id);
create index opd_visit_consultant_idx on crm.opd_visit (consultant_id, visit_date);
select crm_private.attach_audit();

insert into crm.permission (code, name, permission_group, display_order) values
  ('opd.view', 'See the OPD list', 'general', 24),
  ('opd.manage', 'Check in patients and move them through OPD', 'general', 25),
  ('opd.outcome', 'Record what an OPD visit ended with', 'general', 26)
on conflict (code) do nothing;
insert into crm.role_permission (role_id, permission_id)
select r.id, p.id from crm.role r, crm.permission p
where ((p.code = 'opd.view' and r.code in ('cmd', 'unit_head', 'team_lead', 'medical_director', 'front_desk', 'consultant', 'counsellor', 'patient_coordinator', 'app_admin'))
    or (p.code = 'opd.manage' and r.code in ('front_desk', 'patient_coordinator', 'app_admin'))
    or (p.code = 'opd.outcome' and r.code in ('front_desk', 'consultant', 'patient_coordinator', 'app_admin')))
  and not exists (select 1 from crm.role_permission x where x.role_id = r.id and x.permission_id = p.id);
create policy opd_visit_read on crm.opd_visit for select to authenticated using (crm_private.can('opd.view', centre_id));

insert into crm.visit_outcome (code, name, needs_date, opens_admission_case, makes_investigation_task, display_order) values
  ('MEDICINES', 'Medicines only', false, false, false, 1),
  ('INVESTIGATIONS', 'Tests advised', false, false, true, 2),
  ('FOLLOW_UP', 'Come back on a date', true, false, false, 3),
  ('PROCEDURE_ADVISED', 'Procedure or surgery advised', false, true, false, 4),
  ('ADMISSION_ADVISED', 'Admission advised', false, true, false, 5),
  ('REFERRED_INSIDE', 'Sent to another Health1 speciality', false, false, false, 6),
  ('REFERRED_OUT', 'Referred outside Health1', false, false, false, 7)
on conflict (code) do nothing;
insert into crm.choice_reason (code, name, display_order) values
  ('KNOWS_DOCTOR', 'Knows the doctor', 1), ('FAMILY_FRIEND', 'Family or friend told them', 2), ('OTHER_DOCTOR', 'Another doctor sent them', 3),
  ('NEAR_HOME', 'Close to home', 4), ('INSURANCE', 'Insurance or scheme covers Health1', 5), ('SAW_AD', 'Saw an advertisement', 6),
  ('CAMP', 'Came to a camp', 7), ('BEEN_BEFORE', 'Has been here before', 8), ('OTHER', 'Other', 9)
on conflict (code) do nothing;

insert into crm.sla_policy (code, name, target_minutes, warn_percent)
values ('OPD_INVESTIGATION_DAY', 'OPD: check advised tests were done', 1440, 75)
on conflict (code) do nothing;
insert into crm.sla_escalation_level (sla_policy_id, level, after_minutes, to_role_id)
select sp.id, 1, 1440, r.id from crm.sla_policy sp, crm.role r where sp.code = 'OPD_INVESTIGATION_DAY' and r.code = 'unit_head'
on conflict (sla_policy_id, level) do nothing;
insert into crm.task_type (code, name, owner_role_id, sla_policy_id)
select 'OPD_INVESTIGATION_CHECK', 'Check the advised tests were done', r.id, sp.id from crm.role r, crm.sla_policy sp
where r.code = 'front_desk' and sp.code = 'OPD_INVESTIGATION_DAY'
on conflict (code) do nothing;

-- A finished visit moves the lead to "Visit done" from any earlier stage, and closes its waiting call tasks.
insert into crm.stage_rule (journey_definition_id, on_event_name, from_stage_id, to_stage_id, display_order)
select jd.id, 'opd.visit.completed', f.id, t.id, 10 + f.display_order
from crm.journey_definition jd
join crm.stage f on f.journey_definition_id = jd.id and f.code in ('NEW', 'ATTEMPTED', 'CONTACTED', 'APPOINTMENT_BOOKED')
join crm.stage t on t.journey_definition_id = jd.id and t.code = 'VISIT_DONE'
where jd.code = 'LEAD'
  and not exists (select 1 from crm.stage_rule sr where sr.journey_definition_id = jd.id and sr.on_event_name = 'opd.visit.completed' and sr.from_stage_id = f.id);
insert into crm.automation_rule (journey_definition_id, on_event_name, action, task_type_id, display_order)
select jd.id, 'opd.visit.arrived', 'complete_task', tt.id, 1
from crm.journey_definition jd, crm.task_type tt
where jd.code = 'LEAD' and tt.code in ('LEAD_FIRST_CONTACT', 'LEAD_RETRY', 'LEAD_CALLBACK', 'MISSED_CALLBACK')
  and not exists (select 1 from crm.automation_rule a where a.journey_definition_id = jd.id and a.on_event_name = 'opd.visit.arrived' and a.task_type_id = tt.id);

create function crm_private.opd_new_visit(
  p_centre uuid, p_person uuid, p_appointment uuid, p_lead uuid, p_consultant uuid, p_walk_in boolean, p_reason uuid
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_day date := (now() at time zone 'Asia/Kolkata')::date; v_token int; v_id uuid; v_spec uuid; v_p crm.person;
begin
  select * into v_p from crm.person where id = p_person and deleted_at is null;
  select speciality_id into v_spec from crm.consultant where id = p_consultant and active and deleted_at is null;
  if v_p.id is null or not found then
    raise exception 'Pick the patient and the doctor' using errcode = 'check_violation';
  end if;
  if exists (select 1 from crm.opd_visit v where v.person_id = p_person and v.consultant_id = p_consultant and v.visit_date = v_day
             and v.status not in ('left', 'cancelled') and v.deleted_at is null) then
    raise exception 'This patient is already checked in for this doctor today' using errcode = 'check_violation';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('opd-token:' || p_centre::text || p_consultant::text || v_day::text, 0));
  select coalesce(max(token_no), 0) + 1 into v_token from crm.opd_visit where centre_id = p_centre and consultant_id = p_consultant and visit_date = v_day;
  insert into crm.opd_visit (centre_id, person_id, appointment_id, lead_id, consultant_id, speciality_id, visit_date, token_no, is_walk_in,
                             choice_reason_id, is_training, created_by)
  values (p_centre, p_person, p_appointment, p_lead, p_consultant, v_spec, v_day, v_token, p_walk_in, p_reason, v_p.is_training, crm_private.current_staff_id())
  returning id into v_id;
  perform crm_private.write_event('opd.visit.arrived', p_centre, 'opd_visit', v_id,
    jsonb_build_object('visit_id', v_id, 'appointment_id', p_appointment, 'lead_id', p_lead, 'token_no', v_token, 'walk_in', p_walk_in),
    p_person, v_p.health1_id, null, null, null, 'screen', null, null, v_spec, p_consultant);
  return v_id;
end $$;

-- Check in a patient who has an appointment today.
create function crm_private.opd_check_in(p_appointment uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare a crm.appointment; v_id uuid;
begin
  select * into a from crm.appointment where id = p_appointment and deleted_at is null for update;
  if a.id is null then
    raise exception 'Appointment not found';
  end if;
  if not crm_private.can('opd.manage', a.centre_id) then
    raise exception 'You are not allowed to check in patients at this centre' using errcode = 'insufficient_privilege';
  end if;
  if a.status <> 'booked' then
    raise exception 'This appointment is already checked in, cancelled or closed' using errcode = 'check_violation';
  end if;
  if (a.slot_start at time zone 'Asia/Kolkata')::date <> (now() at time zone 'Asia/Kolkata')::date then
    raise exception 'This appointment is not for today' using errcode = 'check_violation';
  end if;
  v_id := crm_private.opd_new_visit(a.centre_id, a.person_id, a.id, a.lead_id, a.consultant_id, false, null);
  update crm.appointment set status = 'arrived' where id = a.id;
  update crm.notification set status = 'cancelled' where status = 'queued' and payload ->> 'appointment_id' = a.id::text;
  return v_id;
end $$;

-- A patient who walked in without an appointment. p: centre_id, consultant_id, choice_reason_code, and either person_id
-- or full_name + mobile (+ city). A new person gets a lead with the source "Walk-in".
create function crm_private.opd_walk_in(p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_centre uuid := nullif(p ->> 'centre_id', '')::uuid; v_person uuid := nullif(p ->> 'person_id', '')::uuid; v_lead uuid; v_reason uuid; v_res jsonb; v_id uuid;
begin
  if v_centre is null or not crm_private.can('opd.manage', v_centre) then
    raise exception 'You are not allowed to check in patients at this centre' using errcode = 'insufficient_privilege';
  end if;
  select id into v_reason from crm.choice_reason where code = upper(coalesce(p ->> 'choice_reason_code', '')) and active and deleted_at is null;
  if v_person is null then
    if v_reason is null then
      raise exception 'Ask why they chose Health1 and pick the answer' using errcode = 'check_violation';
    end if;
    v_res := crm_private.lead_intake(jsonb_strip_nulls(jsonb_build_object(
      'full_name', p ->> 'full_name', 'mobile', p ->> 'mobile', 'city', p ->> 'city', 'centre_id', v_centre, 'source_code', 'WALK_IN', 'kind', 'walk_in',
      'entry_point', 'opd:walk_in', 'is_training', coalesce((p ->> 'is_training')::boolean, false),
      'speciality_id', (select speciality_id from crm.consultant where id = nullif(p ->> 'consultant_id', '')::uuid))));
    v_person := (v_res ->> 'person_id')::uuid; v_lead := (v_res ->> 'lead_id')::uuid;
  else
    select id into v_lead from crm.lead where person_id = v_person and closed_at is null and deleted_at is null order by created_at desc limit 1;
  end if;
  v_id := crm_private.opd_new_visit(v_centre, v_person, null, v_lead, nullif(p ->> 'consultant_id', '')::uuid, true, v_reason);
  return jsonb_build_object('visit_id', v_id, 'person_id', v_person, 'lead_id', v_lead);
end $$;

create function crm_private.opd_close(v crm.opd_visit) returns void
language plpgsql security definer set search_path = '' as $$
declare v_h1 text; v_code text;
begin
  select health1_id into v_h1 from crm.person where id = v.person_id;
  select code into v_code from crm.visit_outcome where id = v.outcome_id;
  update crm.opd_visit set status = 'left', left_at = now() where id = v.id;
  if v.appointment_id is not null then
    update crm.appointment set status = 'completed' where id = v.appointment_id and status = 'arrived';
  end if;
  perform crm_private.write_event('opd.visit.completed', v.centre_id, 'opd_visit', v.id,
    jsonb_build_object('visit_id', v.id, 'lead_id', v.lead_id, 'outcome_code', v_code,
                       'waited_seconds', extract(epoch from coalesce(v.called_at, now()) - v.arrived_at)::int),
    v.person_id, v_h1, null, null, null, 'screen', null, null, v.speciality_id, v.consultant_id);
end $$;

-- The next step of a visit: vitals_done, called_in, consult_ended, billing_done, left. Each is one tap and stamps its time.
create function crm_private.opd_step(p_visit uuid, p_step text) returns void
language plpgsql security definer set search_path = '' as $$
declare v crm.opd_visit; v_h1 text;
begin
  select * into v from crm.opd_visit where id = p_visit and deleted_at is null for update;
  if v.id is null then
    raise exception 'Visit not found';
  end if;
  if not crm_private.can('opd.manage', v.centre_id) then
    raise exception 'You are not allowed to do this at this centre' using errcode = 'insufficient_privilege';
  end if;
  if v.status in ('left', 'cancelled') then
    raise exception 'This visit is already closed';
  end if;
  select health1_id into v_h1 from crm.person where id = v.person_id;
  if p_step = 'vitals_done' and v.status = 'waiting' then
    update crm.opd_visit set status = 'vitals_done', vitals_at = now() where id = v.id;
  elsif p_step = 'called_in' and v.status in ('waiting', 'vitals_done') then
    update crm.opd_visit set status = 'in_consult', called_at = now() where id = v.id;
  elsif p_step = 'consult_ended' and v.status = 'in_consult' then
    update crm.opd_visit set status = 'consult_done', consult_ended_at = now() where id = v.id;
  elsif p_step = 'billing_done' and v.status = 'consult_done' and v.billing_done_at is null then
    update crm.opd_visit set billing_done_at = now() where id = v.id;
    return;
  elsif p_step = 'left' and v.status = 'consult_done' then
    if v.outcome_id is null then
      raise exception 'Pick what the visit ended with before the patient leaves' using errcode = 'check_violation';
    end if;
    perform crm_private.opd_close(v);
    return;
  elsif p_step = 'cancelled' and v.status in ('waiting', 'vitals_done') then
    update crm.opd_visit set status = 'cancelled', left_at = now() where id = v.id;
    if v.appointment_id is not null then
      update crm.appointment set status = 'booked' where id = v.appointment_id and status = 'arrived';
    end if;
    return;
  else
    raise exception 'That step does not come next for this patient' using errcode = 'check_violation';
  end if;
  perform crm_private.write_event('opd.visit.' || p_step, v.centre_id, 'opd_visit', v.id, jsonb_build_object('visit_id', v.id),
    v.person_id, v_h1, null, null, null, 'screen', null, null, v.speciality_id, v.consultant_id);
end $$;

-- What the visit ended with. Needed before the visit can close; can be corrected until the patient has left.
create function crm_private.opd_set_outcome(p_visit uuid, p_outcome_code text, p_note text, p_followup_on date) returns void
language plpgsql security definer set search_path = '' as $$
declare v crm.opd_visit; o crm.visit_outcome; v_h1 text; v_tt uuid; v_first boolean;
begin
  select * into v from crm.opd_visit where id = p_visit and deleted_at is null for update;
  if v.id is null then
    raise exception 'Visit not found';
  end if;
  if not crm_private.can('opd.outcome', v.centre_id) then
    raise exception 'You are not allowed to record the outcome at this centre' using errcode = 'insufficient_privilege';
  end if;
  if v.status in ('left', 'cancelled') then
    raise exception 'This visit is already closed';
  end if;
  if v.status not in ('in_consult', 'consult_done') then
    raise exception 'The patient has not been seen yet' using errcode = 'check_violation';
  end if;
  select * into o from crm.visit_outcome where code = upper(coalesce(p_outcome_code, '')) and active and deleted_at is null;
  if o.id is null then
    raise exception 'Pick what the visit ended with' using errcode = 'check_violation';
  end if;
  if o.needs_date and (p_followup_on is null or p_followup_on <= (now() at time zone 'Asia/Kolkata')::date) then
    raise exception 'Give the date to come back, after today' using errcode = 'check_violation';
  end if;
  v_first := v.outcome_id is null;
  select health1_id into v_h1 from crm.person where id = v.person_id;
  update crm.opd_visit set outcome_id = o.id, outcome_note = nullif(btrim(p_note), ''), followup_on = case when o.needs_date then p_followup_on end,
    outcome_by = crm_private.current_staff_id(), outcome_at = now(),
    status = 'consult_done', consult_ended_at = coalesce(consult_ended_at, now())
  where id = v.id;
  perform crm_private.write_event('opd.visit.outcome.recorded', v.centre_id, 'opd_visit', v.id,
    jsonb_build_object('visit_id', v.id, 'outcome_code', o.code, 'followup_on', case when o.needs_date then p_followup_on end, 'corrected', not v_first),
    v.person_id, v_h1, null, null, null, 'screen', null, null, v.speciality_id, v.consultant_id);
  if o.makes_investigation_task and not exists (select 1 from crm.task k where k.subject_type = 'opd_visit' and k.subject_id = v.id and k.status = 'open') then
    select id into v_tt from crm.task_type where code = 'OPD_INVESTIGATION_CHECK' and active and deleted_at is null;
    if v_tt is not null then
      perform crm_private.create_task(v_tt, v.centre_id, v.person_id, null, 'opd_visit', v.id, null, null);
    end if;
    perform crm_private.write_event('investigation.advised', v.centre_id, 'opd_visit', v.id, jsonb_build_object('visit_id', v.id),
      v.person_id, v_h1, null, null, null, 'screen', null, null, v.speciality_id, v.consultant_id);
  end if;
end $$;

create function crm.opd_check_in(p_appointment uuid) returns uuid
language sql set search_path = '' as $$ select crm_private.opd_check_in(p_appointment) $$;
create function crm.opd_walk_in(p jsonb) returns jsonb
language sql set search_path = '' as $$ select crm_private.opd_walk_in(p) $$;
create function crm.opd_step(p_visit uuid, p_step text) returns void
language sql set search_path = '' as $$ select crm_private.opd_step(p_visit, p_step) $$;
create function crm.opd_set_outcome(p_visit uuid, p_outcome_code text, p_note text default null, p_followup_on date default null) returns void
language sql set search_path = '' as $$ select crm_private.opd_set_outcome(p_visit, p_outcome_code, p_note, p_followup_on) $$;

create view crm.opd_visit_live with (security_invoker = true) as
  select v.id, v.centre_id, c.name as centre_name, v.person_id, p.full_name, p.health1_id, p.mobile_masked, v.appointment_id, v.lead_id,
    v.consultant_id, co.full_name as consultant_name, v.speciality_id, sp.name as speciality_name, v.visit_date, v.token_no, v.is_walk_in,
    v.status, v.arrived_at, v.vitals_at, v.called_at, v.consult_ended_at, v.billing_done_at, v.left_at,
    o.code as outcome_code, o.name as outcome_name, v.outcome_note, v.followup_on, v.is_training,
    case when v.status in ('waiting', 'vitals_done') then extract(epoch from now() - v.arrived_at)::int
         when v.called_at is not null then extract(epoch from v.called_at - v.arrived_at)::int end as waited_seconds
  from crm.opd_visit v
  join crm.person p on p.id = v.person_id
  join crm.centre c on c.id = v.centre_id
  join crm.consultant co on co.id = v.consultant_id
  left join crm.speciality sp on sp.id = v.speciality_id
  left join crm.visit_outcome o on o.id = v.outcome_id
  where v.deleted_at is null;

revoke execute on function crm_private.opd_new_visit(uuid, uuid, uuid, uuid, uuid, boolean, uuid), crm_private.opd_close(crm.opd_visit),
  crm_private.opd_check_in(uuid), crm_private.opd_walk_in(jsonb), crm_private.opd_step(uuid, text), crm_private.opd_set_outcome(uuid, text, text, date),
  crm.opd_check_in(uuid), crm.opd_walk_in(jsonb), crm.opd_step(uuid, text), crm.opd_set_outcome(uuid, text, text, date) from public, anon;
grant execute on function crm_private.opd_check_in(uuid), crm_private.opd_walk_in(jsonb), crm_private.opd_step(uuid, text), crm_private.opd_set_outcome(uuid, text, text, date),
  crm.opd_check_in(uuid), crm.opd_walk_in(jsonb), crm.opd_step(uuid, text), crm.opd_set_outcome(uuid, text, text, date) to authenticated, service_role;
