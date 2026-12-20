-- Phase 3, slice 1: live bed status, holding a bed for a planned admission, arrival, admission to a bed, ward handover,
-- transfer, housekeeping clock, and direct (emergency) admission. Touches nothing in public.
-- Rollback: remove the functions and views below, then tables bed_assignment, admission, bed_status_log; the added
--   columns on crm.bed; permissions bed.view, bed.manage, admission.manage; the task types and target times added here;
--   the ADMITTED stage rules.

alter table crm.bed
  add column status text not null default 'ready' check (status in ('ready', 'reserved', 'occupied', 'cleaning', 'blocked', 'maintenance')),
  add column status_since timestamptz not null default now(),
  add column status_note text,
  add column reserved_case_id uuid references crm.admission_case (id);
comment on column crm.bed.status is 'ready: can take a patient. reserved: held for a planned admission. occupied. cleaning: just vacated, housekeeping clock running. blocked and maintenance: out of use, with a reason.';
create index bed_board_idx on crm.bed (centre_id, ward_id, status);
create index bed_reserved_case_idx on crm.bed (reserved_case_id);

create table crm.bed_status_log (
  id uuid primary key default gen_random_uuid(),
  centre_id uuid not null references crm.centre (id),
  bed_id uuid not null references crm.bed (id),
  from_status text not null,
  to_status text not null,
  note text,
  staff_id uuid references crm.staff (id),
  changed_at timestamptz not null default now()
);

create table crm.admission (
  id uuid primary key default gen_random_uuid(),
  centre_id uuid not null references crm.centre (id),
  person_id uuid not null references crm.person (id),
  admission_case_id uuid unique references crm.admission_case (id),
  consultant_id uuid not null references crm.consultant (id),
  speciality_id uuid references crm.speciality (id),
  admission_type text not null default 'planned' check (admission_type in ('planned', 'emergency', 'direct', 'day_care')),
  payer_type text check (payer_type in ('cash', 'insurance', 'corporate', 'pmjay', 'other_scheme')),
  status text not null default 'arrived' check (status in ('arrived', 'admitted', 'discharged', 'cancelled')),
  arrived_at timestamptz not null default now(),
  admitted_at timestamptz,
  ward_accepted_at timestamptz,
  ward_accepted_by uuid references crm.staff (id),
  current_bed_id uuid references crm.bed (id),
  expected_discharge_on date,
  discharged_at timestamptz,
  is_training boolean not null default false
);
comment on table crm.admission is 'One stay. Starts when the patient arrives; admitted_at is the moment they are in a bed, so arrival-to-bed time can be reported.';

create table crm.bed_assignment (
  id uuid primary key default gen_random_uuid(),
  centre_id uuid not null references crm.centre (id),
  admission_id uuid not null references crm.admission (id),
  bed_id uuid not null references crm.bed (id),
  from_at timestamptz not null default now(),
  to_at timestamptz,
  kind text not null default 'admit' check (kind in ('admit', 'transfer')),
  note text
);

do $$
declare t text;
begin
  foreach t in array array['bed_status_log', 'admission', 'bed_assignment'] loop
    execute format('alter table crm.%I add column created_at timestamptz not null default now(), add column created_by uuid references crm.staff (id), add column updated_at timestamptz not null default now(), add column deleted_at timestamptz', t);
    execute format('create trigger %I before update on crm.%I for each row execute function crm_private.touch_updated_at()', t || '_touch', t);
    execute format('alter table crm.%I enable row level security', t);
    execute format('revoke insert, update, delete on crm.%I from authenticated', t);
    execute format('create policy %I on crm.%I for select to authenticated using (crm_private.can(''bed.view'', centre_id))', t || '_read', t);
  end loop;
end $$;
create index bed_status_log_bed_idx on crm.bed_status_log (bed_id, changed_at desc);
create index admission_open_idx on crm.admission (centre_id, status, arrived_at desc);
create index admission_person_idx on crm.admission (person_id);
create index admission_bed_idx on crm.admission (current_bed_id);
create index admission_consultant_idx on crm.admission (consultant_id);
create index bed_assignment_admission_idx on crm.bed_assignment (admission_id, from_at desc);
create index bed_assignment_bed_idx on crm.bed_assignment (bed_id, from_at desc);
select crm_private.attach_audit();

insert into crm.permission (code, name, permission_group, display_order) values
  ('bed.view', 'See the bed board and admissions', 'general', 31),
  ('bed.manage', 'Hold, block, release and clean beds; move patients', 'general', 32),
  ('admission.manage', 'Mark arrival, admit to a bed, accept in the ward', 'general', 33)
on conflict (code) do nothing;
insert into crm.role_permission (role_id, permission_id)
select r.id, p.id from crm.role r, crm.permission p
where ((p.code = 'bed.view' and r.code in ('cmd', 'unit_head', 'team_lead', 'medical_director', 'consultant', 'counsellor', 'cashless_desk', 'admission_desk', 'room_coordinator', 'nursing_incharge', 'patient_coordinator', 'ot_coordinator', 'billing', 'front_desk', 'app_admin'))
    or (p.code = 'bed.manage' and r.code in ('room_coordinator', 'nursing_incharge', 'app_admin'))
    or (p.code = 'admission.manage' and r.code in ('admission_desk', 'room_coordinator', 'nursing_incharge', 'front_desk', 'patient_coordinator', 'app_admin')))
  and not exists (select 1 from crm.role_permission x where x.role_id = r.id and x.permission_id = p.id);

insert into crm.sla_policy (code, name, target_minutes, warn_percent) values
  ('ARRIVAL_TO_BED_30', 'Admission: arrival to bed', 30, 66),
  ('BED_CLEAN_30', 'Bed: clean and make ready', 30, 66),
  ('WARD_ACCEPT_15', 'Ward: accept the handover', 15, 66)
on conflict (code) do nothing;
insert into crm.sla_escalation_level (sla_policy_id, level, after_minutes, to_role_id)
select sp.id, 1, x.after, r.id
from crm.sla_policy sp join (values ('ARRIVAL_TO_BED_30', 15, 'unit_head'), ('BED_CLEAN_30', 30, 'unit_head'), ('WARD_ACCEPT_15', 15, 'unit_head')) x(code, after, role_code) on x.code = sp.code
join crm.role r on r.code = x.role_code
on conflict (sla_policy_id, level) do nothing;
insert into crm.task_type (code, name, owner_role_id, sla_policy_id)
select x.code, x.name, r.id, sp.id
from (values ('ADMIT_TO_BED', 'Patient has arrived: admit to a bed', 'admission_desk', 'ARRIVAL_TO_BED_30'),
             ('BED_CLEAN', 'Bed vacated: clean and mark ready', 'room_coordinator', 'BED_CLEAN_30'),
             ('WARD_ACCEPT', 'New patient in your ward: accept the handover', 'nursing_incharge', 'WARD_ACCEPT_15')) x(code, name, role_code, policy)
join crm.role r on r.code = x.role_code join crm.sla_policy sp on sp.code = x.policy
on conflict (code) do nothing;

-- The case and the lead both end at "Admitted" when the patient is in a bed.
insert into crm.stage_rule (journey_definition_id, on_event_name, from_stage_id, to_stage_id, display_order)
select jd.id, 'admission.completed', null, t.id, 30
from crm.journey_definition jd join crm.stage t on t.journey_definition_id = jd.id and t.code = 'ADMITTED'
where jd.code in ('ADMISSION_CASE', 'LEAD')
  and not exists (select 1 from crm.stage_rule sr where sr.journey_definition_id = jd.id and sr.on_event_name = 'admission.completed');
insert into crm.automation_rule (journey_definition_id, on_event_name, action, task_type_id, display_order)
select jd.id, 'admission.completed', 'cancel_tasks', null, 30
from crm.journey_definition jd
where jd.code = 'ADMISSION_CASE'
  and not exists (select 1 from crm.automation_rule a where a.journey_definition_id = jd.id and a.on_event_name = 'admission.completed');

create function crm_private.bed_move_status(p_bed uuid, p_to text, p_note text) returns void
language plpgsql security definer set search_path = '' as $$
declare b crm.bed;
begin
  select * into b from crm.bed where id = p_bed for update;
  if b.status = p_to then
    return;
  end if;
  update crm.bed set status = p_to, status_since = now(), status_note = left(nullif(btrim(p_note), ''), 200),
    reserved_case_id = case when p_to = 'reserved' then reserved_case_id end
  where id = b.id;
  insert into crm.bed_status_log (centre_id, bed_id, from_status, to_status, note, staff_id, created_by)
  values (b.centre_id, b.id, b.status, p_to, left(nullif(btrim(p_note), ''), 200), crm_private.current_staff_id(), crm_private.current_staff_id());
end $$;

create function crm_private.bed_for_change(p_bed uuid) returns crm.bed
language plpgsql security definer set search_path = '' as $$
declare b crm.bed;
begin
  select * into b from crm.bed where id = p_bed and deleted_at is null and active for update;
  if b.id is null then
    raise exception 'Bed not found';
  end if;
  if not crm_private.can('bed.manage', b.centre_id) then
    raise exception 'You are not allowed to change beds at this centre' using errcode = 'insufficient_privilege';
  end if;
  return b;
end $$;

-- Room coordinator: mark ready after cleaning, block, send to maintenance, or bring back into use.
create function crm_private.bed_set_status(p_bed uuid, p_status text, p_note text) returns void
language plpgsql security definer set search_path = '' as $$
declare b crm.bed := crm_private.bed_for_change(p_bed); t record;
begin
  if p_status not in ('ready', 'blocked', 'maintenance', 'cleaning') then
    raise exception 'Pick what to do with the bed' using errcode = 'check_violation';
  end if;
  if b.status = 'occupied' then
    raise exception 'A patient is in this bed. Move or discharge the patient first.' using errcode = 'check_violation';
  end if;
  if b.status = 'reserved' and p_status <> 'ready' then
    raise exception 'This bed is held for a planned admission. Release it first.' using errcode = 'check_violation';
  end if;
  if p_status in ('blocked', 'maintenance') and nullif(btrim(coalesce(p_note, '')), '') is null then
    raise exception 'Write why the bed is out of use' using errcode = 'check_violation';
  end if;
  if b.status = 'reserved' then
    update crm.bed set reserved_case_id = null where id = b.id;
  end if;
  perform crm_private.bed_move_status(b.id, p_status, p_note);
  if p_status = 'ready' then
    for t in select k.id from crm.task k join crm.task_type tt on tt.id = k.task_type_id
             where tt.code = 'BED_CLEAN' and k.status = 'open' and k.subject_type = 'bed' and k.subject_id = b.id loop
      perform crm_private.finish_task(t.id, 'done', 'Bed ready', 'screen', null, null);
    end loop;
  end if;
  if p_status in ('blocked', 'maintenance') or (b.status in ('blocked', 'maintenance') and p_status = 'ready') then
    perform crm_private.write_event(case when p_status = 'ready' then 'bed.unblocked' else 'bed.blocked' end, b.centre_id, 'bed', b.id,
      jsonb_build_object('bed_id', b.id, 'status', p_status), null, null, null, null, null, 'screen');
  end if;
end $$;

-- Holds a ready bed for a case with an admission date.
create function crm_private.bed_reserve(p_bed uuid, p_case uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare b crm.bed := crm_private.bed_for_change(p_bed); c crm.admission_case; v_h1 text;
begin
  select * into c from crm.admission_case where id = p_case and deleted_at is null and closed_at is null;
  if c.id is null or c.centre_id <> b.centre_id then
    raise exception 'Pick an open case at this centre' using errcode = 'check_violation';
  end if;
  if b.status <> 'ready' then
    raise exception 'Only a ready bed can be held' using errcode = 'check_violation';
  end if;
  update crm.bed set status = 'ready', reserved_case_id = null where reserved_case_id = c.id and status = 'reserved';
  update crm.bed set reserved_case_id = c.id where id = b.id;
  perform crm_private.bed_move_status(b.id, 'reserved', 'Held for a planned admission');
  update crm.bed set reserved_case_id = c.id where id = b.id;
  select health1_id into v_h1 from crm.person where id = c.person_id;
  perform crm_private.write_event('bed.reserved', b.centre_id, 'bed', b.id,
    jsonb_build_object('bed_id', b.id, 'admission_case_id', c.id), c.person_id, v_h1, null, null, null, 'screen');
end $$;

-- The patient has reached the hospital. Starts the 30-minute arrival-to-bed clock.
create function crm_private.admission_arrive(p_case uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare c crm.admission_case; v_id uuid; v_h1 text; v_tt uuid;
begin
  select * into c from crm.admission_case where id = p_case and deleted_at is null for update;
  if c.id is null then
    raise exception 'Case not found';
  end if;
  if not crm_private.can('admission.manage', c.centre_id) then
    raise exception 'You are not allowed to admit patients at this centre' using errcode = 'insufficient_privilege';
  end if;
  if c.closed_at is not null then
    raise exception 'This case is closed' using errcode = 'check_violation';
  end if;
  select id into v_id from crm.admission where admission_case_id = c.id and deleted_at is null;
  if v_id is not null then
    return v_id;
  end if;
  insert into crm.admission (centre_id, person_id, admission_case_id, consultant_id, speciality_id, admission_type, payer_type, is_training, created_by)
  values (c.centre_id, c.person_id, c.id, c.consultant_id, c.speciality_id, case when c.urgency = 'emergency' then 'emergency' else 'planned' end,
          c.payer_type, c.is_training, crm_private.current_staff_id())
  returning id into v_id;
  select health1_id into v_h1 from crm.person where id = c.person_id;
  perform crm_private.write_event('patient.arrived', c.centre_id, 'admission', v_id,
    jsonb_build_object('admission_id', v_id, 'admission_case_id', c.id), c.person_id, v_h1, null, null, null, 'screen', null, null, c.speciality_id, c.consultant_id);
  select id into v_tt from crm.task_type where code = 'ADMIT_TO_BED' and active and deleted_at is null;
  if v_tt is not null then
    perform crm_private.create_task(v_tt, c.centre_id, c.person_id, null, 'admission', v_id, null, null);
  end if;
  return v_id;
end $$;

create function crm_private.admission_put_in_bed(a crm.admission, p_bed uuid, p_kind text) returns void
language plpgsql security definer set search_path = '' as $$
declare b crm.bed; v_h1 text; v_tt uuid; t record; v_old uuid := a.current_bed_id;
begin
  select * into b from crm.bed where id = p_bed and deleted_at is null and active for update;
  if b.id is null or b.centre_id <> a.centre_id then
    raise exception 'Pick a bed at this centre' using errcode = 'check_violation';
  end if;
  if not (b.status = 'ready' or (b.status = 'reserved' and b.reserved_case_id is not distinct from a.admission_case_id and a.admission_case_id is not null)) then
    raise exception 'That bed is not free. Pick a ready bed.' using errcode = 'check_violation';
  end if;
  update crm.bed set reserved_case_id = null where id = b.id;
  perform crm_private.bed_move_status(b.id, 'occupied', null);
  -- Any other bed still held for this case is let go.
  if a.admission_case_id is not null then
    for t in select id from crm.bed where reserved_case_id = a.admission_case_id and status = 'reserved' and id <> b.id loop
      update crm.bed set reserved_case_id = null where id = t.id;
      perform crm_private.bed_move_status(t.id, 'ready', 'Patient was given another bed');
    end loop;
  end if;
  update crm.bed_assignment set to_at = now() where admission_id = a.id and to_at is null;
  insert into crm.bed_assignment (centre_id, admission_id, bed_id, kind, created_by) values (a.centre_id, a.id, b.id, p_kind, crm_private.current_staff_id());
  update crm.admission set current_bed_id = b.id, status = 'admitted', admitted_at = coalesce(admitted_at, now()),
    ward_accepted_at = null, ward_accepted_by = null
  where id = a.id;
  select health1_id into v_h1 from crm.person where id = a.person_id;
  if p_kind = 'transfer' and v_old is not null then
    perform crm_private.bed_move_status(v_old, 'cleaning', 'Patient moved');
    select id into v_tt from crm.task_type where code = 'BED_CLEAN' and active and deleted_at is null;
    if v_tt is not null then
      perform crm_private.create_task(v_tt, a.centre_id, null, null, 'bed', v_old, null, null);
    end if;
    perform crm_private.write_event('bed.transferred', a.centre_id, 'admission', a.id,
      jsonb_build_object('admission_id', a.id, 'from_bed_id', v_old, 'to_bed_id', b.id), a.person_id, v_h1, null, null, null, 'screen');
  else
    perform crm_private.write_event('bed.assigned', a.centre_id, 'admission', a.id,
      jsonb_build_object('admission_id', a.id, 'bed_id', b.id, 'ward_id', b.ward_id), a.person_id, v_h1, null, null, null, 'screen');
    perform crm_private.write_event('admission.completed', a.centre_id, 'admission', a.id,
      jsonb_build_object('admission_id', a.id, 'admission_case_id', a.admission_case_id, 'admission_type', a.admission_type,
                         'lead_id', (select lead_id from crm.admission_case where id = a.admission_case_id)),
      a.person_id, v_h1, null, null, null, 'screen', null, null, a.speciality_id, a.consultant_id);
    if a.admission_case_id is not null then
      update crm.admission_case set closed_at = coalesce(closed_at, now()) where id = a.admission_case_id;
    end if;
    for t in select k.id from crm.task k join crm.task_type tt on tt.id = k.task_type_id
             where tt.code = 'ADMIT_TO_BED' and k.status = 'open' and k.subject_type = 'admission' and k.subject_id = a.id loop
      perform crm_private.finish_task(t.id, 'done', 'In bed', 'screen', null, null);
    end loop;
  end if;
  select id into v_tt from crm.task_type where code = 'WARD_ACCEPT' and active and deleted_at is null;
  if v_tt is not null and not exists (select 1 from crm.task k where k.task_type_id = v_tt and k.status = 'open' and k.subject_type = 'admission' and k.subject_id = a.id) then
    perform crm_private.create_task(v_tt, a.centre_id, a.person_id, null, 'admission', a.id, null, null);
  end if;
end $$;

create function crm_private.admission_for_change(p_admission uuid, p_permission text) returns crm.admission
language plpgsql security definer set search_path = '' as $$
declare a crm.admission;
begin
  select * into a from crm.admission where id = p_admission and deleted_at is null for update;
  if a.id is null then
    raise exception 'Admission not found';
  end if;
  if not crm_private.can(p_permission, a.centre_id) then
    raise exception 'You are not allowed to do this at this centre' using errcode = 'insufficient_privilege';
  end if;
  if a.status in ('discharged', 'cancelled') then
    raise exception 'This stay is over';
  end if;
  return a;
end $$;

-- Admission desk: registration is done, the patient goes to this bed.
create function crm_private.admission_assign_bed(p_admission uuid, p_bed uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare a crm.admission := crm_private.admission_for_change(p_admission, 'admission.manage');
begin
  if a.status <> 'arrived' then
    raise exception 'This patient already has a bed. Use Move to another bed.' using errcode = 'check_violation';
  end if;
  perform crm_private.admission_put_in_bed(a, p_bed, 'admit');
end $$;

-- Room coordinator: move the patient, for example ward to ICU. The old bed goes to cleaning.
create function crm_private.admission_transfer(p_admission uuid, p_bed uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare a crm.admission := crm_private.admission_for_change(p_admission, 'bed.manage');
begin
  if a.status <> 'admitted' or a.current_bed_id is null then
    raise exception 'This patient is not in a bed yet' using errcode = 'check_violation';
  end if;
  if a.current_bed_id = p_bed then
    raise exception 'The patient is already in that bed' using errcode = 'check_violation';
  end if;
  perform crm_private.admission_put_in_bed(a, p_bed, 'transfer');
end $$;

-- Ward nurse accepts the patient.
create function crm_private.admission_ward_accept(p_admission uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare a crm.admission := crm_private.admission_for_change(p_admission, 'admission.manage'); v_h1 text; t record;
begin
  if a.status <> 'admitted' then
    raise exception 'The patient is not in a bed yet' using errcode = 'check_violation';
  end if;
  if a.ward_accepted_at is not null then
    return;
  end if;
  update crm.admission set ward_accepted_at = now(), ward_accepted_by = crm_private.current_staff_id() where id = a.id;
  select health1_id into v_h1 from crm.person where id = a.person_id;
  perform crm_private.write_event('ward.handover.accepted', a.centre_id, 'admission', a.id,
    jsonb_build_object('admission_id', a.id, 'arrival_to_bed_seconds', extract(epoch from a.admitted_at - a.arrived_at)::int), a.person_id, v_h1, null, null, null, 'screen');
  for t in select k.id from crm.task k join crm.task_type tt on tt.id = k.task_type_id
           where tt.code = 'WARD_ACCEPT' and k.status = 'open' and k.subject_type = 'admission' and k.subject_id = a.id loop
    perform crm_private.finish_task(t.id, 'done', 'Accepted in the ward', 'screen', null, null);
  end loop;
end $$;

-- Emergency or direct admission in one step: the person (new or known), the case, arrival and the bed.
-- p: centre_id, consultant_id, bed_id, admission_type (emergency|direct), and person_id or full_name + mobile.
create function crm_private.admission_direct(p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_centre uuid := nullif(p ->> 'centre_id', '')::uuid; v_person uuid := nullif(p ->> 'person_id', '')::uuid; v_lead uuid; v_res jsonb;
  v_cons crm.consultant; v_case uuid; v_adm uuid; v_h1 text; a crm.admission; v_type text := coalesce(nullif(p ->> 'admission_type', ''), 'emergency'); v_training boolean;
begin
  if v_centre is null or not crm_private.can('admission.manage', v_centre) then
    raise exception 'You are not allowed to admit patients at this centre' using errcode = 'insufficient_privilege';
  end if;
  if v_type not in ('emergency', 'direct') then
    raise exception 'Pick emergency or direct' using errcode = 'check_violation';
  end if;
  select * into v_cons from crm.consultant where id = nullif(p ->> 'consultant_id', '')::uuid and active and deleted_at is null;
  if v_cons.id is null then
    raise exception 'Pick the doctor' using errcode = 'check_violation';
  end if;
  if v_person is null then
    v_res := crm_private.lead_intake(jsonb_strip_nulls(jsonb_build_object(
      'full_name', p ->> 'full_name', 'mobile', p ->> 'mobile', 'centre_id', v_centre, 'source_code', 'WALK_IN', 'kind', 'walk_in',
      'entry_point', 'admission:' || v_type, 'speciality_id', v_cons.speciality_id, 'is_training', coalesce((p ->> 'is_training')::boolean, false))));
    v_person := (v_res ->> 'person_id')::uuid; v_lead := (v_res ->> 'lead_id')::uuid;
  else
    select id into v_lead from crm.lead where person_id = v_person and closed_at is null and deleted_at is null order by created_at desc limit 1;
  end if;
  select health1_id, is_training into v_h1, v_training from crm.person where id = v_person and deleted_at is null;
  if v_h1 is null then
    raise exception 'Patient not found';
  end if;
  if exists (select 1 from crm.admission where person_id = v_person and status in ('arrived', 'admitted') and deleted_at is null) then
    raise exception 'This patient is already admitted' using errcode = 'check_violation';
  end if;
  insert into crm.admission_case (centre_id, person_id, lead_id, consultant_id, speciality_id, urgency, procedure_text, is_training, created_by)
  values (v_centre, v_person, v_lead, v_cons.id, v_cons.speciality_id, 'emergency', case when v_type = 'emergency' then 'Emergency admission' else 'Direct admission' end,
          v_training, crm_private.current_staff_id())
  returning id into v_case;
  perform crm_private.write_event('admission.advised', v_centre, 'admission_case', v_case,
    jsonb_build_object('admission_case_id', v_case, 'lead_id', v_lead, 'urgency_code', 'emergency', 'direct', true),
    v_person, v_h1, null, null, null, 'screen', null, null, v_cons.speciality_id, v_cons.id);
  insert into crm.admission (centre_id, person_id, admission_case_id, consultant_id, speciality_id, admission_type, is_training, created_by)
  values (v_centre, v_person, v_case, v_cons.id, v_cons.speciality_id, v_type, v_training, crm_private.current_staff_id())
  returning * into a;
  perform crm_private.write_event('patient.arrived', v_centre, 'admission', a.id,
    jsonb_build_object('admission_id', a.id, 'admission_case_id', v_case), v_person, v_h1, null, null, null, 'screen', null, null, v_cons.speciality_id, v_cons.id);
  perform crm_private.admission_put_in_bed(a, nullif(p ->> 'bed_id', '')::uuid, 'admit');
  -- The short checklist is filled in after the patient is in a bed.
  update crm.admission_case set planned_admission_on = (now() at time zone 'Asia/Kolkata')::date, closed_at = null where id = v_case;
  update crm.admission_case set closed_at = now() where id = v_case;
  return jsonb_build_object('admission_id', a.id, 'admission_case_id', v_case, 'person_id', v_person);
end $$;

create function crm.bed_set_status(p_bed uuid, p_status text, p_note text default null) returns void
language sql set search_path = '' as $$ select crm_private.bed_set_status(p_bed, p_status, p_note) $$;
create function crm.bed_reserve(p_bed uuid, p_case uuid) returns void
language sql set search_path = '' as $$ select crm_private.bed_reserve(p_bed, p_case) $$;
create function crm.admission_arrive(p_case uuid) returns uuid
language sql set search_path = '' as $$ select crm_private.admission_arrive(p_case) $$;
create function crm.admission_assign_bed(p_admission uuid, p_bed uuid) returns void
language sql set search_path = '' as $$ select crm_private.admission_assign_bed(p_admission, p_bed) $$;
create function crm.admission_transfer(p_admission uuid, p_bed uuid) returns void
language sql set search_path = '' as $$ select crm_private.admission_transfer(p_admission, p_bed) $$;
create function crm.admission_ward_accept(p_admission uuid) returns void
language sql set search_path = '' as $$ select crm_private.admission_ward_accept(p_admission) $$;
create function crm.admission_direct(p jsonb) returns jsonb
language sql set search_path = '' as $$ select crm_private.admission_direct(p) $$;

create view crm.admission_live with (security_invoker = true) as
  select a.id, a.centre_id, ce.name as centre_name, a.person_id, p.full_name, p.health1_id, a.admission_case_id, a.consultant_id, co.full_name as consultant_name,
    a.speciality_id, sp.name as speciality_name, a.admission_type, a.payer_type, a.status, a.arrived_at, a.admitted_at, a.ward_accepted_at,
    a.current_bed_id, b.code as bed_code, b.room_type, w.id as ward_id, w.name as ward_name, a.expected_discharge_on, a.is_training,
    case when a.admitted_at is not null then extract(epoch from a.admitted_at - a.arrived_at)::int else extract(epoch from now() - a.arrived_at)::int end as arrival_to_bed_seconds,
    ((now() at time zone 'Asia/Kolkata')::date - (coalesce(a.admitted_at, a.arrived_at) at time zone 'Asia/Kolkata')::date + 1) as day_of_stay
  from crm.admission a
  join crm.person p on p.id = a.person_id
  join crm.centre ce on ce.id = a.centre_id
  join crm.consultant co on co.id = a.consultant_id
  left join crm.speciality sp on sp.id = a.speciality_id
  left join crm.bed b on b.id = a.current_bed_id
  left join crm.ward w on w.id = b.ward_id
  where a.deleted_at is null;

create view crm.bed_live with (security_invoker = true) as
  select b.id, b.centre_id, b.ward_id, w.name as ward_name, w.kind as ward_kind, w.floor, w.display_order as ward_order, b.code, b.room_type, b.status, b.status_since,
    b.status_note, b.display_order, b.reserved_case_id,
    a.id as admission_id, p.full_name, p.health1_id, co.full_name as consultant_name, a.payer_type, a.expected_discharge_on, a.ward_accepted_at,
    case when a.id is not null then ((now() at time zone 'Asia/Kolkata')::date - (a.admitted_at at time zone 'Asia/Kolkata')::date + 1) end as day_of_stay,
    rp.full_name as reserved_for_name, rc.planned_admission_on as reserved_for_date,
    case when b.status = 'cleaning' then extract(epoch from now() - b.status_since)::int end as cleaning_seconds
  from crm.bed b
  join crm.ward w on w.id = b.ward_id
  left join crm.admission a on a.current_bed_id = b.id and a.status = 'admitted' and a.deleted_at is null
  left join crm.person p on p.id = a.person_id
  left join crm.consultant co on co.id = a.consultant_id
  left join crm.admission_case rc on rc.id = b.reserved_case_id
  left join crm.person rp on rp.id = rc.person_id
  where b.deleted_at is null and b.active and w.deleted_at is null and w.active;

revoke execute on function crm_private.bed_move_status(uuid, text, text), crm_private.bed_for_change(uuid), crm_private.admission_put_in_bed(crm.admission, uuid, text),
  crm_private.admission_for_change(uuid, text), crm_private.bed_set_status(uuid, text, text), crm_private.bed_reserve(uuid, uuid), crm_private.admission_arrive(uuid),
  crm_private.admission_assign_bed(uuid, uuid), crm_private.admission_transfer(uuid, uuid), crm_private.admission_ward_accept(uuid), crm_private.admission_direct(jsonb),
  crm.bed_set_status(uuid, text, text), crm.bed_reserve(uuid, uuid), crm.admission_arrive(uuid), crm.admission_assign_bed(uuid, uuid), crm.admission_transfer(uuid, uuid),
  crm.admission_ward_accept(uuid), crm.admission_direct(jsonb) from public, anon;
grant execute on function crm_private.bed_set_status(uuid, text, text), crm_private.bed_reserve(uuid, uuid), crm_private.admission_arrive(uuid),
  crm_private.admission_assign_bed(uuid, uuid), crm_private.admission_transfer(uuid, uuid), crm_private.admission_ward_accept(uuid), crm_private.admission_direct(jsonb),
  crm.bed_set_status(uuid, text, text), crm.bed_reserve(uuid, uuid), crm.admission_arrive(uuid), crm.admission_assign_bed(uuid, uuid), crm.admission_transfer(uuid, uuid),
  crm.admission_ward_accept(uuid), crm.admission_direct(jsonb) to authenticated, service_role;
