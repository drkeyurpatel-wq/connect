-- Phase 4, slice 1: discharge planning, fit for discharge, timed steps per desk, patient left and bed release. Touches nothing in public.
-- Rollback: drop view crm.discharge_live; drop the crm.discharge_* functions and their crm_private twins;
--   drop table crm.discharge_step, crm.discharge_case, crm.discharge_target, crm.discharge_step_template;
--   delete permissions discharge.mark and discharge.work with their role rows, the bed.view rows added for pharmacy and diagnostics_desk,
--   task type DISCHARGE_STEP and sla policy DISCHARGE_STEP_30.

create table crm.discharge_step_template (
  id uuid primary key default gen_random_uuid(),
  centre_id uuid references crm.centre (id),
  code text not null unique,
  name text not null,
  owner_role_id uuid not null references crm.role (id),
  target_minutes int not null check (target_minutes between 5 and 1440),
  payer_scope text not null default 'all' check (payer_scope in ('all', 'cash', 'cashless')),
  after_code text,
  active boolean not null default true,
  display_order int not null default 100
);
comment on table crm.discharge_step_template is 'The steps of a discharge, who owns each, the minutes allowed and which step must finish before its clock starts.';

create table crm.discharge_target (
  id uuid primary key default gen_random_uuid(),
  centre_id uuid references crm.centre (id),
  payer_group text not null unique check (payer_group in ('cash', 'cashless')),
  target_minutes int not null check (target_minutes between 15 and 2880),
  active boolean not null default true
);
comment on table crm.discharge_target is 'Minutes allowed from fit for discharge to leaving the gate, for cash and cashless patients.';

create table crm.discharge_case (
  id uuid primary key default gen_random_uuid(),
  centre_id uuid not null references crm.centre (id),
  admission_id uuid not null unique references crm.admission (id),
  person_id uuid not null references crm.person (id),
  discharge_type text not null default 'routine' check (discharge_type in ('routine', 'against_advice', 'referred_out', 'death')),
  payer_group text not null default 'cash' check (payer_group in ('cash', 'cashless')),
  status text not null default 'planned' check (status in ('planned', 'in_progress', 'left')),
  planned_on date,
  fit_at timestamptz,
  left_at timestamptz,
  target_minutes int,
  marked_by uuid references crm.staff (id),
  is_training boolean not null default false
);

create table crm.discharge_step (
  id uuid primary key default gen_random_uuid(),
  centre_id uuid not null references crm.centre (id),
  discharge_case_id uuid not null references crm.discharge_case (id),
  code text not null,
  name text not null,
  owner_role_id uuid not null references crm.role (id),
  target_minutes int not null,
  after_code text,
  display_order int not null default 100,
  status text not null default 'pending' check (status in ('pending', 'done', 'skipped')),
  started_at timestamptz,
  done_at timestamptz,
  done_by uuid references crm.staff (id),
  note text,
  task_id uuid references crm.task (id),
  unique (discharge_case_id, code)
);

do $$
declare t text;
begin
  foreach t in array array['discharge_step_template', 'discharge_target', 'discharge_case', 'discharge_step'] loop
    execute format('alter table crm.%I add column created_at timestamptz not null default now(), add column created_by uuid references crm.staff (id), add column updated_at timestamptz not null default now(), add column deleted_at timestamptz', t);
    execute format('create trigger %I before update on crm.%I for each row execute function crm_private.touch_updated_at()', t || '_touch', t);
    execute format('alter table crm.%I enable row level security', t);
  end loop;
  foreach t in array array['discharge_case', 'discharge_step'] loop
    execute format('revoke insert, update, delete on crm.%I from authenticated', t);
    execute format('create policy %I on crm.%I for select to authenticated using (crm_private.can(''bed.view'', centre_id))', t || '_read', t);
  end loop;
  foreach t in array array['discharge_step_template', 'discharge_target'] loop
    execute format('create policy %I on crm.%I for select to authenticated using ((select crm_private.current_staff_id()) is not null)', t || '_read', t);
    execute format('create policy %I on crm.%I for insert to authenticated with check (crm_private.can_any(''masters.manage''))', t || '_insert', t);
    execute format('create policy %I on crm.%I for update to authenticated using (crm_private.can_any(''masters.manage'')) with check (crm_private.can_any(''masters.manage''))', t || '_update', t);
    execute format('grant select, insert, update on crm.%I to authenticated', t);
  end loop;
end $$;
create index discharge_case_board_idx on crm.discharge_case (centre_id, status, fit_at);
create index discharge_case_person_idx on crm.discharge_case (person_id);
create index discharge_step_case_idx on crm.discharge_step (discharge_case_id, display_order);
create index discharge_step_task_idx on crm.discharge_step (task_id);
select crm_private.attach_audit();

insert into crm.discharge_step_template (code, name, owner_role_id, target_minutes, payer_scope, after_code, display_order)
select x.code, x.name, r.id, x.mins, x.scope, x.after, x.n
from (values
  ('SUMMARY', 'Discharge summary written and signed', 'consultant', 45, 'all', null, 1),
  ('INVESTIGATIONS', 'Pending test reports ready', 'diagnostics_desk', 30, 'all', null, 2),
  ('RETURNS', 'Ward returns sent to pharmacy and stores', 'nursing_incharge', 30, 'all', null, 3),
  ('MEDICINES', 'Discharge medicines delivered', 'pharmacy', 30, 'all', null, 4),
  ('FINAL_BILL', 'Final bill prepared', 'billing', 30, 'all', 'RETURNS', 5),
  ('CASHLESS_APPROVAL', 'Final approval from the payer', 'cashless_desk', 180, 'cashless', 'FINAL_BILL', 6),
  ('PAYMENT', 'Payment or settlement done', 'billing', 15, 'all', 'FINAL_BILL', 7),
  ('COUNSELLING', 'Medicines, diet, wound care and warning signs explained', 'nursing_incharge', 15, 'all', null, 8),
  ('FOLLOW_UP', 'Follow-up date given and home care offered', 'patient_coordinator', 15, 'all', null, 9),
  ('FEEDBACK', 'Feedback taken at the bedside', 'patient_coordinator', 15, 'all', null, 10),
  ('GATE_PASS', 'Gate pass given, transport arranged', 'front_desk', 10, 'all', 'PAYMENT', 11)
) x(code, name, role_code, mins, scope, after, n)
join crm.role r on r.code = x.role_code
on conflict (code) do nothing;
insert into crm.discharge_target (payer_group, target_minutes) values ('cash', 120), ('cashless', 240) on conflict (payer_group) do nothing;

insert into crm.permission (code, name, permission_group, display_order) values
  ('discharge.mark', 'Plan a discharge and mark a patient fit for discharge', 'general', 42),
  ('discharge.work', 'Mark discharge steps done and mark that the patient has left', 'general', 43)
on conflict (code) do nothing;
insert into crm.role_permission (role_id, permission_id)
select r.id, p.id from crm.role r, crm.permission p
where ((p.code = 'discharge.mark' and r.code in ('consultant', 'medical_director', 'nursing_incharge', 'app_admin'))
    or (p.code = 'discharge.work' and r.code in ('consultant', 'nursing_incharge', 'patient_coordinator', 'diagnostics_desk', 'pharmacy', 'billing', 'cashless_desk', 'front_desk', 'room_coordinator', 'unit_head', 'medical_director', 'app_admin')))
  and not exists (select 1 from crm.role_permission x where x.role_id = r.id and x.permission_id = p.id);
insert into crm.role_permission (role_id, permission_id)
select r.id, p.id from crm.role r, crm.permission p
where p.code = 'bed.view' and r.code in ('pharmacy', 'diagnostics_desk')
  and not exists (select 1 from crm.role_permission x where x.role_id = r.id and x.permission_id = p.id);

insert into crm.sla_policy (code, name, target_minutes, warn_percent) values ('DISCHARGE_STEP_30', 'Discharge step', 30, 66) on conflict (code) do nothing;
insert into crm.sla_escalation_level (sla_policy_id, level, after_minutes, to_role_id)
select sp.id, 1, 15, r.id from crm.sla_policy sp, crm.role r where sp.code = 'DISCHARGE_STEP_30' and r.code = 'unit_head'
on conflict (sla_policy_id, level) do nothing;
insert into crm.task_type (code, name, owner_role_id, sla_policy_id)
select 'DISCHARGE_STEP', 'Discharge step', r.id, sp.id from crm.role r, crm.sla_policy sp where r.code = 'nursing_incharge' and sp.code = 'DISCHARGE_STEP_30'
on conflict (code) do nothing;

create function crm_private.discharge_step_start(p_step uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare s crm.discharge_step; c crm.discharge_case; v_tt uuid; v_task uuid; v_bed text; v_h1 text;
begin
  select * into s from crm.discharge_step where id = p_step for update;
  if s.id is null or s.status <> 'pending' or s.started_at is not null then return; end if;
  select * into c from crm.discharge_case where id = s.discharge_case_id;
  select b.code into v_bed from crm.admission a join crm.bed b on b.id = a.current_bed_id where a.id = c.admission_id;
  select id into v_tt from crm.task_type where code = 'DISCHARGE_STEP' and active and deleted_at is null;
  if v_tt is not null then
    v_task := crm_private.create_task(v_tt, s.centre_id, c.person_id, null, 'discharge_step', s.id, null, null);
    update crm.task set title = 'Discharge: ' || s.name || coalesce(' · bed ' || v_bed, ''), owner_role_id = s.owner_role_id,
      due_at = now() + make_interval(mins => s.target_minutes), warn_at = now() + make_interval(mins => (s.target_minutes * 2 / 3))
    where id = v_task;
  end if;
  update crm.discharge_step set started_at = now(), task_id = v_task where id = s.id;
  select health1_id into v_h1 from crm.person where id = c.person_id;
  perform crm_private.write_event('discharge.step.started', s.centre_id, 'discharge_case', c.id, jsonb_build_object('discharge_case_id', c.id, 'step_code', s.code), c.person_id, v_h1, null, null, null, 'engine', 'engine');
end $$;

create function crm_private.discharge_plan(p_admission uuid, p_on date) returns uuid
language plpgsql security definer set search_path = '' as $$
declare a crm.admission; v_id uuid; v_h1 text; v_training boolean;
begin
  select * into a from crm.admission where id = p_admission and deleted_at is null;
  if a.id is null then raise exception 'Patient not found'; end if;
  if not crm_private.can('discharge.mark', a.centre_id) then
    raise exception 'You are not allowed to plan discharges at this centre' using errcode = 'insufficient_privilege';
  end if;
  if a.status <> 'admitted' then raise exception 'This patient is not in a bed' using errcode = 'check_violation'; end if;
  if p_on is null or p_on < (now() at time zone 'Asia/Kolkata')::date then
    raise exception 'Pick today or a later day' using errcode = 'check_violation';
  end if;
  select health1_id, is_training into v_h1, v_training from crm.person where id = a.person_id;
  insert into crm.discharge_case (centre_id, admission_id, person_id, planned_on, payer_group, is_training, marked_by, created_by)
  values (a.centre_id, a.id, a.person_id, p_on, case when a.payer_type in ('insurance', 'corporate', 'pmjay', 'other_scheme') then 'cashless' else 'cash' end,
    v_training, crm_private.current_staff_id(), crm_private.current_staff_id())
  on conflict (admission_id) do update set planned_on = excluded.planned_on where crm.discharge_case.status = 'planned'
  returning id into v_id;
  if v_id is null then raise exception 'This discharge has already started' using errcode = 'check_violation'; end if;
  update crm.admission set expected_discharge_on = p_on where id = a.id;
  perform crm_private.write_event('discharge.planned', a.centre_id, 'admission', a.id, jsonb_build_object('admission_id', a.id, 'planned_on', p_on), a.person_id, v_h1, null, null, null, 'screen');
  return v_id;
end $$;

create function crm_private.discharge_mark_fit(p_admission uuid, p_type text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare a crm.admission; c crm.discharge_case; v_h1 text; v_training boolean; v_group text; v_type text := coalesce(nullif(p_type, ''), 'routine'); s record;
begin
  select * into a from crm.admission where id = p_admission and deleted_at is null for update;
  if a.id is null then raise exception 'Patient not found'; end if;
  if not crm_private.can('discharge.mark', a.centre_id) then
    raise exception 'You are not allowed to mark discharges at this centre' using errcode = 'insufficient_privilege';
  end if;
  if a.status <> 'admitted' then raise exception 'This patient is not in a bed' using errcode = 'check_violation'; end if;
  if v_type not in ('routine', 'against_advice', 'referred_out', 'death') then
    raise exception 'Pick the kind of discharge' using errcode = 'check_violation';
  end if;
  v_group := case when a.payer_type in ('insurance', 'corporate', 'pmjay', 'other_scheme') then 'cashless' else 'cash' end;
  select health1_id, is_training into v_h1, v_training from crm.person where id = a.person_id;
  select * into c from crm.discharge_case where admission_id = a.id for update;
  if c.id is not null and c.status <> 'planned' then
    raise exception 'This discharge has already started' using errcode = 'check_violation';
  end if;
  if c.id is null then
    insert into crm.discharge_case (centre_id, admission_id, person_id, payer_group, is_training, created_by)
    values (a.centre_id, a.id, a.person_id, v_group, v_training, crm_private.current_staff_id()) returning * into c;
  end if;
  update crm.discharge_case set status = 'in_progress', fit_at = now(), discharge_type = v_type, payer_group = v_group, marked_by = crm_private.current_staff_id(),
    target_minutes = (select target_minutes from crm.discharge_target where payer_group = v_group and active and deleted_at is null)
  where id = c.id;
  insert into crm.discharge_step (centre_id, discharge_case_id, code, name, owner_role_id, target_minutes, after_code, display_order, created_by)
  select a.centre_id, c.id, t.code, t.name, t.owner_role_id, t.target_minutes, t.after_code, t.display_order, crm_private.current_staff_id()
  from crm.discharge_step_template t
  where t.active and t.deleted_at is null and (t.payer_scope = 'all' or t.payer_scope = v_group)
    and (v_type = 'routine' or t.code in ('SUMMARY', 'RETURNS', 'FINAL_BILL', 'CASHLESS_APPROVAL', 'PAYMENT', 'GATE_PASS'));
  update crm.discharge_step d set after_code = null
  where d.discharge_case_id = c.id and d.after_code is not null and not exists (select 1 from crm.discharge_step x where x.discharge_case_id = c.id and x.code = d.after_code);
  perform crm_private.write_event('discharge.marked', a.centre_id, 'discharge_case', c.id,
    jsonb_build_object('discharge_case_id', c.id, 'admission_id', a.id, 'discharge_type', v_type), a.person_id, v_h1, null, null, null, 'screen', null, null, a.speciality_id, a.consultant_id);
  for s in select id from crm.discharge_step where discharge_case_id = c.id and after_code is null order by display_order loop
    perform crm_private.discharge_step_start(s.id);
  end loop;
  return c.id;
end $$;

create function crm_private.discharge_step_set(p_step uuid, p_status text, p_note text) returns void
language plpgsql security definer set search_path = '' as $$
declare s crm.discharge_step; c crm.discharge_case; v_h1 text; v_note text := left(nullif(btrim(coalesce(p_note, '')), ''), 300); n record;
begin
  select * into s from crm.discharge_step where id = p_step and deleted_at is null for update;
  if s.id is null then raise exception 'Step not found'; end if;
  if not crm_private.can('discharge.work', s.centre_id) then
    raise exception 'You are not allowed to update discharge steps at this centre' using errcode = 'insufficient_privilege';
  end if;
  select * into c from crm.discharge_case where id = s.discharge_case_id;
  if c.status <> 'in_progress' then raise exception 'This discharge is not in progress' using errcode = 'check_violation'; end if;
  if p_status not in ('done', 'skipped') then raise exception 'Pick done or not needed' using errcode = 'check_violation'; end if;
  if s.status <> 'pending' then return; end if;
  if p_status = 'skipped' and v_note is null then
    raise exception 'Write why this step is not needed' using errcode = 'check_violation';
  end if;
  update crm.discharge_step set status = p_status, done_at = now(), done_by = crm_private.current_staff_id(), note = v_note, started_at = coalesce(started_at, now()) where id = s.id;
  if s.task_id is not null then
    perform crm_private.finish_task(s.task_id, case when p_status = 'done' then 'done' else 'cancelled' end, coalesce(v_note, 'Done'), 'screen', null, null);
  end if;
  select health1_id into v_h1 from crm.person where id = c.person_id;
  perform crm_private.write_event('discharge.step.completed', s.centre_id, 'discharge_case', c.id,
    jsonb_build_object('discharge_case_id', c.id, 'step_code', s.code, 'skipped', p_status = 'skipped', 'seconds_taken', extract(epoch from now() - coalesce(s.started_at, now()))::int),
    c.person_id, v_h1, null, null, null, 'screen');
  for n in select id from crm.discharge_step where discharge_case_id = c.id and after_code = s.code and status = 'pending' and started_at is null order by display_order loop
    perform crm_private.discharge_step_start(n.id);
  end loop;
end $$;

create function crm_private.discharge_complete(p_case uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare c crm.discharge_case; a crm.admission; v_h1 text; v_left int; v_tt uuid;
begin
  select * into c from crm.discharge_case where id = p_case and deleted_at is null for update;
  if c.id is null then raise exception 'Discharge not found'; end if;
  if not crm_private.can('discharge.work', c.centre_id) then
    raise exception 'You are not allowed to do this at this centre' using errcode = 'insufficient_privilege';
  end if;
  if c.status <> 'in_progress' then raise exception 'This discharge is not in progress' using errcode = 'check_violation'; end if;
  select count(*) into v_left from crm.discharge_step where discharge_case_id = c.id and status = 'pending' and deleted_at is null;
  if v_left > 0 then
    raise exception '% step(s) are still open. Finish them or mark them not needed first.', v_left using errcode = 'check_violation';
  end if;
  select * into a from crm.admission where id = c.admission_id for update;
  update crm.discharge_case set status = 'left', left_at = now() where id = c.id;
  update crm.bed_assignment set to_at = now() where admission_id = a.id and to_at is null;
  update crm.admission set status = 'discharged', discharged_at = now(), current_bed_id = null where id = a.id;
  select health1_id into v_h1 from crm.person where id = c.person_id;
  perform crm_private.write_event('patient.left', c.centre_id, 'discharge_case', c.id,
    jsonb_build_object('discharge_case_id', c.id, 'admission_id', a.id, 'total_seconds', extract(epoch from now() - c.fit_at)::int), c.person_id, v_h1, null, null, null, 'screen');
  if a.current_bed_id is not null then
    perform crm_private.bed_move_status(a.current_bed_id, 'cleaning', 'Patient discharged');
    select id into v_tt from crm.task_type where code = 'BED_CLEAN' and active and deleted_at is null;
    if v_tt is not null then
      perform crm_private.create_task(v_tt, c.centre_id, null, null, 'bed', a.current_bed_id, null, null);
    end if;
    perform crm_private.write_event('bed.released', c.centre_id, 'bed', a.current_bed_id, jsonb_build_object('bed_id', a.current_bed_id, 'admission_id', a.id), c.person_id, v_h1, null, null, null, 'engine', 'engine');
  end if;
  update crm.flag set cleared_at = now(), clear_note = 'Patient discharged' where admission_id = a.id and cleared_at is null;
end $$;

create function crm.discharge_plan(p_admission uuid, p_on date) returns uuid language sql set search_path = '' as $$ select crm_private.discharge_plan(p_admission, p_on) $$;
create function crm.discharge_mark_fit(p_admission uuid, p_type text default 'routine') returns uuid language sql set search_path = '' as $$ select crm_private.discharge_mark_fit(p_admission, p_type) $$;
create function crm.discharge_step_set(p_step uuid, p_status text, p_note text default null) returns void language sql set search_path = '' as $$ select crm_private.discharge_step_set(p_step, p_status, p_note) $$;
create function crm.discharge_complete(p_case uuid) returns void language sql set search_path = '' as $$ select crm_private.discharge_complete(p_case) $$;

create view crm.discharge_live with (security_invoker = true) as
  select c.id, c.centre_id, c.admission_id, c.person_id, p.full_name, p.health1_id, c.discharge_type, c.payer_group, c.status, c.planned_on, c.fit_at, c.left_at,
    c.target_minutes, c.is_training, a.consultant_id, co.full_name as consultant_name, b.code as bed_code, w.name as ward_name,
    case when c.fit_at is not null then extract(epoch from coalesce(c.left_at, now()) - c.fit_at)::int end as elapsed_seconds,
    (select count(*)::int from crm.discharge_step s where s.discharge_case_id = c.id and s.deleted_at is null) as steps_total,
    (select count(*)::int from crm.discharge_step s where s.discharge_case_id = c.id and s.deleted_at is null and s.status <> 'pending') as steps_closed,
    h.name as holding_step, h.late_seconds as holding_late_seconds
  from crm.discharge_case c
  join crm.person p on p.id = c.person_id
  join crm.admission a on a.id = c.admission_id
  join crm.consultant co on co.id = a.consultant_id
  left join lateral (select ba.bed_id from crm.bed_assignment ba where ba.admission_id = a.id order by ba.from_at desc limit 1) lb on true
  left join crm.bed b on b.id = coalesce(a.current_bed_id, lb.bed_id)
  left join crm.ward w on w.id = b.ward_id
  left join lateral (select s.name, extract(epoch from now() - (s.started_at + make_interval(mins => s.target_minutes)))::int as late_seconds
    from crm.discharge_step s where s.discharge_case_id = c.id and s.status = 'pending' and s.started_at is not null and s.deleted_at is null
    order by (s.started_at + make_interval(mins => s.target_minutes)) limit 1) h on c.status = 'in_progress'
  where c.deleted_at is null;

revoke execute on function crm_private.discharge_step_start(uuid), crm_private.discharge_plan(uuid, date), crm_private.discharge_mark_fit(uuid, text),
  crm_private.discharge_step_set(uuid, text, text), crm_private.discharge_complete(uuid),
  crm.discharge_plan(uuid, date), crm.discharge_mark_fit(uuid, text), crm.discharge_step_set(uuid, text, text), crm.discharge_complete(uuid) from public, anon;
grant execute on function crm_private.discharge_plan(uuid, date), crm_private.discharge_mark_fit(uuid, text), crm_private.discharge_step_set(uuid, text, text), crm_private.discharge_complete(uuid),
  crm.discharge_plan(uuid, date), crm.discharge_mark_fit(uuid, text), crm.discharge_step_set(uuid, text, text), crm.discharge_complete(uuid) to authenticated, service_role;
