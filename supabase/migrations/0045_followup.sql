-- Phase 4, slice 2: follow-up plans after discharge, released to the work list on the day they fall due. Touches nothing in public.
-- Rollback: select cron.unschedule('crm-followup-release'); drop view crm.followup_live; drop trigger discharge_case_followup on crm.discharge_case;
--   drop function crm.followup_log(uuid, text, text, date), crm_private.followup_log(uuid, text, text, date), crm_private.followup_release(),
--   crm_private.discharge_case_followup(), crm_private.followup_create(uuid); drop table crm.followup_task, crm.followup_step_template, crm.followup_plan_template;
--   delete permissions followup.view and followup.work with their role rows, task types FOLLOWUP and FOLLOWUP_CONCERN, sla policies FOLLOWUP_DAY and FOLLOWUP_CONCERN_60.

create table crm.followup_plan_template (
  id uuid primary key default gen_random_uuid(),
  centre_id uuid references crm.centre (id),
  code text not null unique,
  name text not null,
  speciality_id uuid references crm.speciality (id),
  active boolean not null default true,
  display_order int not null default 100
);
comment on table crm.followup_plan_template is 'A follow-up plan after discharge. The plan for the patient''s speciality is used when there is one, otherwise the plan with no speciality.';

create table crm.followup_step_template (
  id uuid primary key default gen_random_uuid(),
  centre_id uuid references crm.centre (id),
  followup_plan_template_id uuid not null references crm.followup_plan_template (id),
  code text not null,
  title text not null,
  day_offset int not null check (day_offset between 0 and 730),
  kind text not null default 'call' check (kind in ('call', 'visit', 'survey')),
  owner_role_id uuid not null references crm.role (id),
  active boolean not null default true,
  display_order int not null default 100,
  unique (followup_plan_template_id, code)
);

create table crm.followup_task (
  id uuid primary key default gen_random_uuid(),
  centre_id uuid not null references crm.centre (id),
  person_id uuid not null references crm.person (id),
  admission_id uuid references crm.admission (id),
  discharge_case_id uuid references crm.discharge_case (id),
  consultant_id uuid references crm.consultant (id),
  step_code text not null,
  title text not null,
  kind text not null check (kind in ('call', 'visit', 'survey')),
  day_offset int not null,
  owner_role_id uuid not null references crm.role (id),
  due_on date not null,
  status text not null default 'due' check (status in ('due', 'done', 'missed', 'cancelled')),
  outcome text check (outcome in ('fine', 'concern', 'no_answer', 'booked', 'declined')),
  attempts int not null default 0,
  red_flag boolean not null default false,
  note text,
  visit_on date,
  task_id uuid references crm.task (id),
  done_at timestamptz,
  done_by uuid references crm.staff (id),
  is_training boolean not null default false
);
comment on table crm.followup_task is 'One planned contact after discharge. It becomes a task on the work list on the day it falls due.';

do $$
declare t text;
begin
  foreach t in array array['followup_plan_template', 'followup_step_template', 'followup_task'] loop
    execute format('alter table crm.%I add column created_at timestamptz not null default now(), add column created_by uuid references crm.staff (id), add column updated_at timestamptz not null default now(), add column deleted_at timestamptz', t);
    execute format('create trigger %I before update on crm.%I for each row execute function crm_private.touch_updated_at()', t || '_touch', t);
    execute format('alter table crm.%I enable row level security', t);
  end loop;
  revoke insert, update, delete on crm.followup_task from authenticated;
  foreach t in array array['followup_plan_template', 'followup_step_template'] loop
    execute format('create policy %I on crm.%I for select to authenticated using ((select crm_private.current_staff_id()) is not null)', t || '_read', t);
    execute format('create policy %I on crm.%I for insert to authenticated with check (crm_private.can_any(''masters.manage''))', t || '_insert', t);
    execute format('create policy %I on crm.%I for update to authenticated using (crm_private.can_any(''masters.manage'')) with check (crm_private.can_any(''masters.manage''))', t || '_update', t);
    execute format('grant select, insert, update on crm.%I to authenticated', t);
  end loop;
end $$;
create index followup_task_due_idx on crm.followup_task (centre_id, status, due_on);
create index followup_task_person_idx on crm.followup_task (person_id);
create index followup_task_case_idx on crm.followup_task (discharge_case_id);
create index followup_task_task_idx on crm.followup_task (task_id);
create index followup_step_template_plan_idx on crm.followup_step_template (followup_plan_template_id);

insert into crm.permission (code, name, permission_group, display_order) values
  ('followup.view', 'See follow-ups after discharge', 'general', 44),
  ('followup.work', 'Make follow-up calls and record what happened', 'general', 45)
on conflict (code) do nothing;
insert into crm.role_permission (role_id, permission_id)
select r.id, p.id from crm.role r, crm.permission p
where ((p.code = 'followup.view' and r.code in ('cmd', 'unit_head', 'team_lead', 'medical_director', 'consultant', 'followup_desk', 'patient_coordinator', 'nursing_incharge', 'app_admin'))
    or (p.code = 'followup.work' and r.code in ('followup_desk', 'patient_coordinator', 'nursing_incharge', 'app_admin')))
  and not exists (select 1 from crm.role_permission x where x.role_id = r.id and x.permission_id = p.id);
create policy followup_task_read on crm.followup_task for select to authenticated using (crm_private.can('followup.view', centre_id));
select crm_private.attach_audit();

insert into crm.followup_plan_template (code, name, display_order) values ('STANDARD', 'Standard plan after discharge', 1) on conflict (code) do nothing;
insert into crm.followup_step_template (followup_plan_template_id, code, title, day_offset, kind, owner_role_id, display_order)
select t.id, x.code, x.title, x.day, x.kind, r.id, x.n
from crm.followup_plan_template t,
  (values ('DAY1_CALL', 'Day 1 call: pain, fever, wound, medicines understood', 1, 'call', 'followup_desk', 1),
          ('DAY3_CHECK', 'Day 3 check-in: how is the patient doing', 3, 'call', 'followup_desk', 2),
          ('DAY7_VISIT', 'Follow-up visit: confirm the date or book it', 7, 'visit', 'followup_desk', 3),
          ('DAY30_OUTCOME', 'Day 30 call: how the patient is now, and feedback', 30, 'survey', 'followup_desk', 4)) x(code, title, day, kind, role_code, n)
join crm.role r on r.code = x.role_code
where t.code = 'STANDARD'
on conflict (followup_plan_template_id, code) do nothing;

insert into crm.sla_policy (code, name, target_minutes, warn_percent) values
  ('FOLLOWUP_DAY', 'Follow-up: same working day', 480, 75), ('FOLLOWUP_CONCERN_60', 'Follow-up concern: tell the doctor''s team', 60, 66)
on conflict (code) do nothing;
insert into crm.sla_escalation_level (sla_policy_id, level, after_minutes, to_role_id)
select sp.id, 1, x.after, r.id
from crm.sla_policy sp join (values ('FOLLOWUP_DAY', 240, 'unit_head'), ('FOLLOWUP_CONCERN_60', 30, 'medical_director')) x(code, after, role_code) on x.code = sp.code
join crm.role r on r.code = x.role_code
on conflict (sla_policy_id, level) do nothing;
insert into crm.task_type (code, name, owner_role_id, sla_policy_id)
select x.code, x.name, r.id, sp.id
from (values ('FOLLOWUP', 'Follow-up after discharge', 'followup_desk', 'FOLLOWUP_DAY'), ('FOLLOWUP_CONCERN', 'Follow-up concern: tell the doctor''s team', 'patient_coordinator', 'FOLLOWUP_CONCERN_60')) x(code, name, role_code, policy)
join crm.role r on r.code = x.role_code join crm.sla_policy sp on sp.code = x.policy
on conflict (code) do nothing;

create function crm_private.followup_create(p_case uuid) returns int
language plpgsql security definer set search_path = '' as $$
declare c crm.discharge_case; a crm.admission; v_plan uuid; v_n int; v_h1 text; v_day date;
begin
  select * into c from crm.discharge_case where id = p_case;
  if c.id is null or c.discharge_type in ('death', 'referred_out') then return 0; end if;
  if exists (select 1 from crm.followup_task where discharge_case_id = c.id) then return 0; end if;
  select * into a from crm.admission where id = c.admission_id;
  select id into v_plan from crm.followup_plan_template
  where active and deleted_at is null and (speciality_id = a.speciality_id or speciality_id is null)
  order by (speciality_id is null), display_order limit 1;
  if v_plan is null then return 0; end if;
  v_day := (coalesce(c.left_at, now()) at time zone 'Asia/Kolkata')::date;
  insert into crm.followup_task (centre_id, person_id, admission_id, discharge_case_id, consultant_id, step_code, title, kind, day_offset, owner_role_id, due_on, is_training)
  select c.centre_id, c.person_id, a.id, c.id, a.consultant_id, s.code, s.title, s.kind, s.day_offset, s.owner_role_id, v_day + s.day_offset, c.is_training
  from crm.followup_step_template s where s.followup_plan_template_id = v_plan and s.active and s.deleted_at is null;
  get diagnostics v_n = row_count;
  select health1_id into v_h1 from crm.person where id = c.person_id;
  perform crm_private.write_event('followup.plan.created', c.centre_id, 'discharge_case', c.id,
    jsonb_build_object('plan_id', c.id, 'template_id', v_plan, 'task_count', v_n), c.person_id, v_h1, null, null, null, 'engine', 'engine');
  return v_n;
end $$;

create function crm_private.discharge_case_followup() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.status = 'left' and old.status is distinct from 'left' then
    perform crm_private.followup_create(new.id);
  end if;
  return null;
end $$;
create trigger discharge_case_followup after update on crm.discharge_case for each row execute function crm_private.discharge_case_followup();

create function crm_private.followup_release() returns int
language plpgsql security definer set search_path = '' as $$
declare f record; v_tt uuid; v_task uuid; v_n int := 0; v_h1 text;
begin
  select id into v_tt from crm.task_type where code = 'FOLLOWUP' and active and deleted_at is null;
  if v_tt is null then return 0; end if;
  for f in select * from crm.followup_task where status = 'due' and task_id is null and deleted_at is null and due_on <= (now() at time zone 'Asia/Kolkata')::date order by due_on limit 500 for update skip locked loop
    v_task := crm_private.create_task(v_tt, f.centre_id, f.person_id, null, 'followup', f.id, null, null);
    update crm.task set title = f.title, owner_role_id = f.owner_role_id where id = v_task;
    update crm.followup_task set task_id = v_task where id = f.id;
    select health1_id into v_h1 from crm.person where id = f.person_id;
    perform crm_private.write_event('followup.due', f.centre_id, 'followup', f.id, jsonb_build_object('followup_task_id', f.id, 'step_code', f.step_code, 'due_at', f.due_on), f.person_id, v_h1, null, null, null, 'engine', 'engine');
    v_n := v_n + 1;
  end loop;
  return v_n;
end $$;

create function crm_private.followup_log(p_followup uuid, p_outcome text, p_note text, p_visit_on date) returns void
language plpgsql security definer set search_path = '' as $$
declare f crm.followup_task; v_h1 text; v_note text := left(nullif(btrim(coalesce(p_note, '')), ''), 500); v_tt uuid; v_task uuid; v_status text;
begin
  select * into f from crm.followup_task where id = p_followup and deleted_at is null for update;
  if f.id is null then raise exception 'Follow-up not found'; end if;
  if not crm_private.can('followup.work', f.centre_id) then
    raise exception 'You are not allowed to record follow-ups at this centre' using errcode = 'insufficient_privilege';
  end if;
  if f.status <> 'due' then raise exception 'This follow-up is already closed' using errcode = 'check_violation'; end if;
  if coalesce(p_outcome, '') not in ('fine', 'concern', 'no_answer', 'booked', 'declined') then
    raise exception 'Pick what happened' using errcode = 'check_violation';
  end if;
  if p_outcome in ('booked', 'declined') and f.kind <> 'visit' then
    raise exception 'Pick what happened on the call' using errcode = 'check_violation';
  end if;
  if p_outcome = 'concern' and v_note is null then
    raise exception 'Write what the patient said, so the doctor''s team knows' using errcode = 'check_violation';
  end if;
  if p_outcome = 'booked' and (p_visit_on is null or p_visit_on < (now() at time zone 'Asia/Kolkata')::date) then
    raise exception 'Enter the date of the follow-up visit' using errcode = 'check_violation';
  end if;
  select health1_id into v_h1 from crm.person where id = f.person_id;
  if p_outcome = 'no_answer' then
    v_status := case when f.attempts + 1 >= 3 then 'missed' else 'due' end;
    update crm.followup_task set attempts = attempts + 1, outcome = 'no_answer', note = coalesce(v_note, note), status = v_status,
      done_at = case when v_status = 'missed' then now() end, done_by = case when v_status = 'missed' then crm_private.current_staff_id() end
    where id = f.id;
    if v_status = 'missed' then
      if f.task_id is not null then perform crm_private.finish_task(f.task_id, 'cancelled', 'No answer after 3 tries', 'screen', null, null); end if;
      perform crm_private.write_event('followup.missed', f.centre_id, 'followup', f.id, jsonb_build_object('followup_task_id', f.id), f.person_id, v_h1, null, null, null, 'screen');
    end if;
    return;
  end if;
  update crm.followup_task set status = 'done', outcome = p_outcome, attempts = attempts + 1, note = v_note, red_flag = (p_outcome = 'concern'), visit_on = p_visit_on,
    done_at = now(), done_by = crm_private.current_staff_id() where id = f.id;
  if f.task_id is not null then perform crm_private.finish_task(f.task_id, 'done', coalesce(v_note, p_outcome), 'screen', null, null); end if;
  perform crm_private.write_event('followup.done', f.centre_id, 'followup', f.id, jsonb_build_object('followup_task_id', f.id, 'outcome_code', p_outcome), f.person_id, v_h1, null, null, null, 'screen');
  if p_outcome = 'concern' then
    perform crm_private.write_event('followup.red_flag', f.centre_id, 'followup', f.id, jsonb_build_object('followup_task_id', f.id, 'flag_code', 'CONCERN'), f.person_id, v_h1, null, null, null, 'screen', null, null, null, f.consultant_id);
    select id into v_tt from crm.task_type where code = 'FOLLOWUP_CONCERN' and active and deleted_at is null;
    if v_tt is not null then
      v_task := crm_private.create_task(v_tt, f.centre_id, f.person_id, null, 'followup_concern', f.id, null, null);
    end if;
  end if;
end $$;

create function crm.followup_log(p_followup uuid, p_outcome text, p_note text default null, p_visit_on date default null) returns void
language sql set search_path = '' as $$ select crm_private.followup_log(p_followup, p_outcome, p_note, p_visit_on) $$;

create view crm.followup_live with (security_invoker = true) as
  select f.id, f.centre_id, f.person_id, p.full_name, p.health1_id, f.consultant_id, co.full_name as consultant_name, f.step_code, f.title, f.kind, f.day_offset, f.due_on,
    f.status, f.outcome, f.attempts, f.red_flag, f.note, f.visit_on, f.done_at, f.is_training, dc.left_at as discharged_at, r.name as owner_role_name,
    (f.status = 'due' and f.due_on < (now() at time zone 'Asia/Kolkata')::date) as overdue
  from crm.followup_task f
  join crm.person p on p.id = f.person_id
  left join crm.consultant co on co.id = f.consultant_id
  left join crm.discharge_case dc on dc.id = f.discharge_case_id
  join crm.role r on r.id = f.owner_role_id
  where f.deleted_at is null;

revoke execute on function crm_private.followup_create(uuid), crm_private.discharge_case_followup(), crm_private.followup_release(), crm_private.followup_log(uuid, text, text, date),
  crm.followup_log(uuid, text, text, date) from public, anon;
revoke execute on function crm_private.followup_create(uuid), crm_private.discharge_case_followup(), crm_private.followup_release() from authenticated;
grant execute on function crm_private.followup_log(uuid, text, text, date), crm.followup_log(uuid, text, text, date) to authenticated, service_role;
select cron.schedule('crm-followup-release', '*/10 * * * *', 'select crm_private.followup_release()');
