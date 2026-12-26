-- Every test a doctor asks for becomes an order with its own path, for OPD and in-patients together: advised, waiting, done,
-- report ready, seen by the doctor, patient told. A settings list says which desk does each kind of order. The advice at an
-- OPD visit can hold as many things as apply (tests, surgery, another doctor, come back), and each one gets a plan before the
-- patient leaves. A visit to come (a return visit or a visit to another Health1 doctor) closes by itself when the patient arrives.
-- crm.order_live, crm.order_place and crm.order_step keep their shape, so screens written before this keep working.
-- Touches nothing in public.
-- Rollback: point crm.order_live, crm_private.order_place and crm_private.order_step back to crm.order_status (0043), clear
-- deleted_at on its two copied rows, and switch the new task types off (active = false). The new tables can stay.

-- 1. Settings lists ---------------------------------------------------------------------------------------------------------

create table crm.order_kind (
  id uuid primary key default gen_random_uuid(),
  centre_id uuid references crm.centre (id),
  code text not null unique check (code ~ '^[a-z_]{2,30}$'),
  name text not null,
  desk_role_id uuid not null references crm.role (id),
  taken_label text not null,
  ready_label text not null default 'Report ready',
  default_minutes int not null default 240 check (default_minutes between 5 and 2880),
  active boolean not null default true,
  display_order int not null default 100,
  created_at timestamptz not null default now(),
  created_by uuid references crm.staff (id),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
comment on table crm.order_kind is 'What a doctor can ask another desk to do, which desk does it, and what its steps are called. A new department is a new row.';

create table crm.test_item (
  id uuid primary key default gen_random_uuid(),
  centre_id uuid references crm.centre (id),
  name text not null check (char_length(name) between 2 and 120),
  order_kind text not null references crm.order_kind (code),
  speciality_id uuid references crm.speciality (id),
  fasting boolean not null default false,
  active boolean not null default true,
  display_order int not null default 100,
  created_at timestamptz not null default now(),
  created_by uuid references crm.staff (id),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
comment on table crm.test_item is 'The common tests offered as buttons when recording the doctor''s advice. No speciality means every doctor sees it.';
create index test_item_speciality_idx on crm.test_item (speciality_id);

create table crm.decline_reason (
  id uuid primary key default gen_random_uuid(),
  centre_id uuid references crm.centre (id),
  code text not null unique,
  name text not null,
  for_tests boolean not null default true,
  for_visits boolean not null default true,
  active boolean not null default true,
  display_order int not null default 100,
  created_at timestamptz not null default now(),
  created_by uuid references crm.staff (id),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
comment on table crm.decline_reason is 'Why a patient is not doing an advised test or visit.';

create table crm.loop_rule (
  id uuid primary key default gen_random_uuid(),
  centre_id uuid references crm.centre (id),
  code text not null unique,
  name text not null,
  days int not null check (days between 0 and 365),
  active boolean not null default true,
  display_order int not null default 100,
  created_at timestamptz not null default now(),
  created_by uuid references crm.staff (id),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
comment on table crm.loop_rule is 'How many days to wait before a patient with something open is called or shown as not followed up.';

do $$ declare t text; begin
  foreach t in array array['order_kind', 'test_item', 'decline_reason', 'loop_rule'] loop
    execute format('create trigger %I before update on crm.%I for each row execute function crm_private.touch_updated_at()', t || '_touch', t);
    execute format('alter table crm.%I enable row level security', t);
    execute format('create policy %I on crm.%I for select to authenticated using ((select crm_private.current_staff_id()) is not null)', t || '_read', t);
    execute format('create policy %I on crm.%I for insert to authenticated with check (crm_private.can(''masters.manage'', centre_id))', t || '_add', t);
    execute format('create policy %I on crm.%I for update to authenticated using (crm_private.can(''masters.manage'', centre_id)) with check (crm_private.can(''masters.manage'', centre_id))', t || '_change', t);
    execute format('grant select, insert, update on crm.%I to authenticated', t);
  end loop;
end $$;

insert into crm.order_kind (code, name, desk_role_id, taken_label, ready_label, default_minutes, display_order)
select x.code, x.name, r.id, x.taken, 'Report ready', x.mins, x.ord
from (values ('lab', 'Lab', 'Sample taken', 240, 10), ('radiology', 'X-ray and scans', 'Scan done', 360, 20), ('other', 'Heart and other tests', 'Test done', 240, 30)) x(code, name, taken, mins, ord)
join crm.role r on r.code = 'diagnostics_desk';

insert into crm.decline_reason (code, name, for_tests, for_visits, display_order) values
  ('COST', 'Cost', true, true, 10), ('ELSEWHERE', 'Doing it at another hospital', true, true, 20), ('BETTER', 'Feels better now', true, true, 30),
  ('FAR', 'Too far or no time', true, true, 40), ('FEAR', 'Afraid of the test', true, false, 50), ('FAMILY', 'Family said no', true, true, 60),
  ('NOT_REACHED', 'Could not be reached', true, true, 70), ('OTHER', 'Other', true, true, 90);

insert into crm.loop_rule (code, name, days, display_order) values
  ('TEST_CALL_AFTER', 'Call if an advised test is not done after this many days', 1, 10),
  ('TEST_OUTSIDE_AFTER', 'Ask for the report of a test done outside after this many days', 3, 20),
  ('VISIT_CALL_BEFORE', 'Call to book a return visit this many days before it is due', 2, 30),
  ('VISIT_LATE_AFTER', 'Show a return visit as missed this many days after it was due', 2, 40),
  ('SURGERY_REPEAT', 'After the fifth call, call a surgery patient again every so many days', 30, 50),
  ('SLIPPED_AFTER', 'Show a patient as not followed up when something is this many days late', 1, 60);

insert into crm.test_item (name, order_kind, speciality_id, fasting, display_order)
select x.name, x.kind, s.id, x.fasting, x.ord from (values
  ('Blood count (CBC)', 'lab', null, false, 10), ('Blood sugar, fasting and after food', 'lab', null, true, 20), ('HbA1c', 'lab', null, false, 30),
  ('Kidney function', 'lab', null, false, 40), ('Liver function', 'lab', null, false, 50), ('Thyroid (TSH)', 'lab', null, false, 60),
  ('Lipid profile', 'lab', null, true, 70), ('Urine routine', 'lab', null, false, 80), ('Vitamin D and B12', 'lab', null, false, 85), ('PT / INR', 'lab', null, false, 88),
  ('Chest X-ray', 'radiology', null, false, 90), ('Ultrasound abdomen', 'radiology', null, true, 100), ('ECG', 'other', null, false, 110),
  ('X-ray knee, standing', 'radiology', 'joint_replacement', false, 1), ('X-ray hip', 'radiology', 'joint_replacement', false, 2), ('MRI knee', 'radiology', 'joint_replacement', false, 3),
  ('Bone density (DEXA)', 'radiology', 'joint_replacement', false, 4), ('Uric acid', 'lab', 'joint_replacement', false, 5), ('CRP and ESR', 'lab', 'joint_replacement', false, 6),
  ('X-ray of the injured part', 'radiology', 'orthopedics', false, 1), ('MRI joint', 'radiology', 'orthopedics', false, 2), ('CRP and ESR', 'lab', 'orthopedics', false, 3),
  ('MRI lower back', 'radiology', 'spine_surgery', false, 1), ('MRI neck', 'radiology', 'spine_surgery', false, 2), ('X-ray spine', 'radiology', 'spine_surgery', false, 3), ('Nerve test (NCV)', 'other', 'spine_surgery', false, 4),
  ('MRI brain', 'radiology', 'neurology', false, 1), ('CT brain', 'radiology', 'neurology', false, 2), ('EEG', 'other', 'neurology', false, 3), ('Nerve test (NCV)', 'other', 'neurology', false, 4),
  ('CT brain', 'radiology', 'neurosurgery', false, 1), ('MRI brain', 'radiology', 'neurosurgery', false, 2), ('MRI lower back', 'radiology', 'neurosurgery', false, 3),
  ('2D echo', 'other', 'cardiology', false, 1), ('Treadmill test (TMT)', 'other', 'cardiology', false, 2), ('Holter, 24 hours', 'other', 'cardiology', false, 3), ('Troponin I', 'lab', 'cardiology', false, 4), ('CT heart arteries', 'radiology', 'cardiology', false, 5),
  ('CT abdomen', 'radiology', 'general_surgery', true, 1), ('Endoscopy', 'other', 'general_surgery', true, 2), ('Colonoscopy', 'other', 'general_surgery', true, 3),
  ('Endoscopy', 'other', 'gastroenterology', true, 1), ('Colonoscopy', 'other', 'gastroenterology', true, 2), ('CT abdomen', 'radiology', 'gastroenterology', true, 3),
  ('Endoscopy', 'other', 'gi_surgery', true, 1), ('CT abdomen', 'radiology', 'gi_surgery', true, 2),
  ('Ultrasound pelvis', 'radiology', 'gynecology', false, 1), ('Pap smear', 'lab', 'gynecology', false, 2), ('Mammography', 'radiology', 'gynecology', false, 3),
  ('Ultrasound kidney and bladder', 'radiology', 'urology', false, 1), ('PSA', 'lab', 'urology', false, 2), ('Urine culture', 'lab', 'urology', false, 3), ('CT kidney and bladder', 'radiology', 'urology', false, 4),
  ('Ultrasound kidney and bladder', 'radiology', 'nephrology', false, 1), ('Urine culture', 'lab', 'nephrology', false, 2),
  ('HRCT chest', 'radiology', 'pulmonology', false, 1), ('Lung function test', 'other', 'pulmonology', false, 2), ('Sputum test', 'lab', 'pulmonology', false, 3),
  ('PET-CT', 'radiology', 'oncology', true, 1), ('Biopsy', 'other', 'oncology', false, 2), ('CT chest', 'radiology', 'oncology', false, 3),
  ('PET-CT', 'radiology', 'surgical_oncology', true, 1), ('Biopsy', 'other', 'surgical_oncology', false, 2)
) x(name, kind, spec, fasting, ord) left join crm.speciality s on s.code = x.spec;

-- 2. Orders -----------------------------------------------------------------------------------------------------------------

create table crm.care_order (
  id uuid primary key default gen_random_uuid(),
  centre_id uuid not null references crm.centre (id),
  person_id uuid not null references crm.person (id),
  order_kind text not null references crm.order_kind (code),
  test_item_id uuid references crm.test_item (id),
  test_name text not null check (char_length(test_name) between 2 and 120),
  urgency text not null default 'routine' check (urgency in ('routine', 'urgent', 'stat')),
  status text not null default 'ordered' check (status in ('advised', 'ordered', 'taken', 'reported', 'seen', 'closed', 'declined', 'cancelled')),
  place text not null default 'here' check (place in ('here', 'outside')),
  opd_visit_id uuid references crm.opd_visit (id),
  admission_id uuid references crm.admission (id),
  admission_case_id uuid references crm.admission_case (id),
  consultant_id uuid references crm.consultant (id),
  ordered_by uuid references crm.staff (id),
  planned_on date,
  started_at timestamptz,
  taken_at timestamptz,
  reported_at timestamptz,
  is_critical boolean not null default false,
  seen_at timestamptz,
  seen_by uuid references crm.staff (id),
  next_step text check (next_step in ('fine', 'come_back', 'surgery', 'call_now')),
  doctor_note text,
  told_at timestamptz,
  told_by uuid references crm.staff (id),
  closed_at timestamptz,
  decline_reason_id uuid references crm.decline_reason (id),
  declined_note text,
  call_attempts int not null default 0,
  task_id uuid references crm.task (id),
  is_training boolean not null default false,
  created_at timestamptz not null default now(),
  created_by uuid references crm.staff (id),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
comment on table crm.care_order is 'One thing a doctor asked another desk to do for a patient (today: tests). Open until closed, declined or cancelled.';
create index care_order_open_idx on crm.care_order (centre_id, status, created_at) where status not in ('closed', 'declined', 'cancelled');
create index care_order_person_idx on crm.care_order (person_id, created_at desc);
create index care_order_visit_idx on crm.care_order (opd_visit_id);
create index care_order_admission_idx on crm.care_order (admission_id);
create index care_order_case_idx on crm.care_order (admission_case_id);
create index care_order_consultant_idx on crm.care_order (consultant_id, created_at desc);
create index care_order_task_idx on crm.care_order (task_id);
create trigger care_order_touch before update on crm.care_order for each row execute function crm_private.touch_updated_at();
alter table crm.care_order enable row level security;
create policy care_order_read on crm.care_order for select to authenticated using (crm_private.can('order.view', centre_id) or crm_private.can('opd.view', centre_id));
create policy care_order_own_scope on crm.care_order as restrictive for select to authenticated
  using ((select crm_private.own_consultant_id()) is null or person_id in (select crm_private.own_patient_ids()));
revoke insert, update, delete on crm.care_order from authenticated;
grant select on crm.care_order to authenticated;

insert into crm.care_order (id, centre_id, person_id, order_kind, test_name, urgency, status, admission_id, consultant_id, ordered_by, started_at, taken_at, reported_at, is_critical, task_id, is_training, created_at, created_by)
select o.id, o.centre_id, o.person_id, o.order_kind, o.test_name, o.urgency,
  case o.status when 'collected' then 'taken' when 'done' then 'taken' else o.status end, o.admission_id, a.consultant_id, o.ordered_by, o.created_at,
  coalesce(o.collected_at, o.done_at), o.reported_at, o.is_critical, o.task_id, o.is_training, o.created_at, o.created_by
from crm.order_status o join crm.admission a on a.id = o.admission_id where o.deleted_at is null;
update crm.order_status set deleted_at = now() where deleted_at is null;

-- 3. Visits to come: a return visit, or a visit to another Health1 doctor -----------------------------------------------------

alter table crm.followup_task
  add column if not exists opd_visit_id uuid references crm.opd_visit (id),
  add column if not exists appointment_id uuid references crm.appointment (id),
  add column if not exists to_speciality_id uuid references crm.speciality (id),
  add column if not exists from_consultant_id uuid references crm.consultant (id),
  add column if not exists call_on date,
  add column if not exists decline_reason_id uuid references crm.decline_reason (id);
create index if not exists followup_task_visit_idx on crm.followup_task (opd_visit_id);
create index if not exists followup_task_appointment_idx on crm.followup_task (appointment_id);

alter table crm.opd_visit add column if not exists advice jsonb;

select crm_private.attach_audit();

-- 4. A doctor's own patients: also those with day-care, a second opinion, a test they asked for, or a visit to come with them.

create or replace function crm_private.own_patient_ids()
returns setof uuid language sql stable security definer set search_path = '' as $$
  with me as (select crm_private.own_consultant_id() as c)
  select a.person_id from crm.appointment a, me where a.consultant_id = me.c and a.deleted_at is null
  union select v.person_id from crm.opd_visit v, me where v.consultant_id = me.c and v.deleted_at is null
  union select k.person_id from crm.admission_case k, me where k.consultant_id = me.c and k.deleted_at is null
  union select d.person_id from crm.admission d, me where d.consultant_id = me.c and d.deleted_at is null
  union select o.person_id from crm.ot_booking o, me where o.consultant_id = me.c and o.deleted_at is null
  union select x.person_id from crm.cross_consult x, me where x.to_consultant_id = me.c and x.deleted_at is null
  union select s.person_id from crm.daycare_session s, me where s.consultant_id = me.c and s.deleted_at is null
  union select q.person_id from crm.second_opinion q, me where q.consultant_id = me.c and q.deleted_at is null
  union select co.person_id from crm.care_order co, me where co.consultant_id = me.c and co.deleted_at is null
  union select f.person_id from crm.followup_task f, me where f.consultant_id = me.c and f.deleted_at is null
$$;

create or replace function crm_private.is_own_patient(p_person uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select case
    when (select crm_private.own_consultant_id()) is null then true
    when p_person is null then false
    else exists (select 1 from crm.appointment a where a.person_id = p_person and a.consultant_id = crm_private.own_consultant_id() and a.deleted_at is null)
      or exists (select 1 from crm.opd_visit v where v.person_id = p_person and v.consultant_id = crm_private.own_consultant_id() and v.deleted_at is null)
      or exists (select 1 from crm.admission_case c where c.person_id = p_person and c.consultant_id = crm_private.own_consultant_id() and c.deleted_at is null)
      or exists (select 1 from crm.admission ad where ad.person_id = p_person and ad.consultant_id = crm_private.own_consultant_id() and ad.deleted_at is null)
      or exists (select 1 from crm.ot_booking o where o.person_id = p_person and o.consultant_id = crm_private.own_consultant_id() and o.deleted_at is null)
      or exists (select 1 from crm.cross_consult x where x.person_id = p_person and x.to_consultant_id = crm_private.own_consultant_id() and x.deleted_at is null)
      or exists (select 1 from crm.daycare_session s where s.person_id = p_person and s.consultant_id = crm_private.own_consultant_id() and s.deleted_at is null)
      or exists (select 1 from crm.second_opinion q where q.person_id = p_person and q.consultant_id = crm_private.own_consultant_id() and q.deleted_at is null)
      or exists (select 1 from crm.care_order co where co.person_id = p_person and co.consultant_id = crm_private.own_consultant_id() and co.deleted_at is null)
      or exists (select 1 from crm.followup_task f where f.person_id = p_person and f.consultant_id = crm_private.own_consultant_id() and f.deleted_at is null)
  end
$$;

-- 5. New kinds of work, their target times and who hears when they run late -----------------------------------------------------

insert into crm.sla_policy (code, name, target_minutes, warn_percent) values
  ('EXIT_PLAN_15M', 'Plan the next steps before the patient leaves', 15, 60),
  ('TEST_CALL_8H', 'Call about a test that is not done', 480, 75),
  ('TEST_SEE_24H', 'Doctor sees a report', 1440, 75),
  ('TEST_TELL_4H', 'Tell the patient the result', 240, 75),
  ('VISIT_BOOK_8H', 'Book a return visit or a visit to another doctor', 480, 75),
  ('OPD_ADVICE_4H', 'Fill in the doctor''s advice', 240, 75)
on conflict (code) do nothing;
insert into crm.sla_escalation_level (sla_policy_id, level, after_minutes, to_role_id)
select sp.id, x.lvl, x.after, r.id from crm.sla_policy sp
join (values ('EXIT_PLAN_15M', 1, 30, 'patient_coordinator'), ('TEST_CALL_8H', 1, 1440, 'patient_coordinator'), ('TEST_CALL_8H', 2, 4320, 'unit_head'),
             ('TEST_SEE_24H', 1, 240, 'patient_coordinator'), ('TEST_SEE_24H', 2, 1440, 'medical_director'), ('TEST_TELL_4H', 1, 1440, 'patient_coordinator'),
             ('VISIT_BOOK_8H', 1, 1440, 'patient_coordinator'), ('OPD_ADVICE_4H', 1, 240, 'patient_coordinator')) x(code, lvl, after, role_code) on x.code = sp.code
join crm.role r on r.code = x.role_code
where not exists (select 1 from crm.sla_escalation_level e where e.sla_policy_id = sp.id and e.level = x.lvl and e.deleted_at is null);
insert into crm.task_type (code, name, owner_role_id, sla_policy_id)
select x.code, x.name, r.id, sp.id from (values
  ('EXIT_PLAN', 'Before the patient leaves: plan the next steps', 'front_desk', 'EXIT_PLAN_15M'),
  ('TEST_CALL', 'Call: an advised test is not done yet', 'front_desk', 'TEST_CALL_8H'),
  ('TEST_SEE', 'Report ready: the doctor has to see it', 'consultant', 'TEST_SEE_24H'),
  ('TEST_TELL', 'Tell the patient the result', 'front_desk', 'TEST_TELL_4H'),
  ('VISIT_BOOK', 'Call to book the next visit', 'call_centre_agent', 'VISIT_BOOK_8H'),
  ('OPD_ADVICE_MISSING', 'Fill in what the doctor advised', 'front_desk', 'OPD_ADVICE_4H')
) x(code, name, role_code, policy) join crm.role r on r.code = x.role_code join crm.sla_policy sp on sp.code = x.policy
where not exists (select 1 from crm.task_type t where t.code = x.code);

-- 6. Small helpers --------------------------------------------------------------------------------------------------------------

create or replace function crm_private.rule_days(p_code text, p_default int)
returns int language sql stable security definer set search_path = '' as $$
  select coalesce((select days from crm.loop_rule where code = p_code and active and deleted_at is null), p_default)
$$;

create or replace function crm_private.today_ist() returns date language sql stable set search_path = '' as $$ select (now() at time zone 'Asia/Kolkata')::date $$;

-- The doctor's own login, if the doctor uses the app.
create or replace function crm_private.consultant_login(p_consultant uuid)
returns uuid language sql stable security definer set search_path = '' as $$
  select s.id from crm.consultant c join crm.staff s on s.id = c.staff_id
  where c.id = p_consultant and s.active and s.deleted_at is null and s.exited_at is null and s.auth_user_id is not null
$$;

-- Desks that may plan a patient's next steps: OPD, call centre, follow-up desk, counsellor.
create or replace function crm_private.can_plan(p_centre uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select crm_private.can('opd.manage', p_centre) or crm_private.can('opd.outcome', p_centre) or crm_private.can('lead.work', p_centre)
    or crm_private.can('followup.work', p_centre) or crm_private.can('case.work', p_centre)
$$;

create or replace function crm_private.close_tasks(p_code text, p_subject_type text, p_subject uuid, p_status text, p_note text)
returns int language plpgsql security definer set search_path = '' as $$
declare t record; n int := 0;
begin
  for t in select k.id from crm.task k join crm.task_type tt on tt.id = k.task_type_id
           where tt.code = p_code and k.subject_type = p_subject_type and k.subject_id = p_subject and k.status = 'open' and k.deleted_at is null loop
    perform crm_private.finish_task(t.id, p_status, p_note, 'screen', null, null); n := n + 1;
  end loop;
  return n;
end $$;

create or replace function crm_private.new_task(p_code text, p_centre uuid, p_person uuid, p_subject_type text, p_subject uuid, p_title text default null,
  p_role uuid default null, p_staff uuid default null, p_minutes int default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_tt uuid; v_task uuid;
begin
  select id into v_tt from crm.task_type where code = p_code and active and deleted_at is null;
  if v_tt is null then return null; end if;
  select k.id into v_task from crm.task k where k.task_type_id = v_tt and k.subject_type = p_subject_type and k.subject_id = p_subject and k.status = 'open' and k.deleted_at is null limit 1;
  if v_task is not null then return v_task; end if;
  v_task := crm_private.create_task(v_tt, p_centre, p_person, null, p_subject_type, p_subject, null, null);
  update crm.task set title = coalesce(p_title, title), owner_role_id = coalesce(p_role, owner_role_id), owner_staff_id = coalesce(p_staff, owner_staff_id),
    due_at = case when p_minutes is not null then now() + make_interval(mins => p_minutes) else due_at end,
    warn_at = case when p_minutes is not null then now() + make_interval(mins => greatest(1, p_minutes * 3 / 4)) else warn_at end
  where id = v_task;
  return v_task;
end $$;

-- 7. Orders: the work each state makes for the next desk --------------------------------------------------------------------------

create or replace function crm_private.order_next_task(p_order uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare o crm.care_order; k crm.order_kind; v_task uuid; v_bed text; v_in boolean; v_min int; v_doc text; v_staff uuid; v_role uuid;
begin
  select * into o from crm.care_order where id = p_order;
  select * into k from crm.order_kind where code = o.order_kind;
  select b.code, a.status = 'admitted' into v_bed, v_in from crm.admission a left join crm.bed b on b.id = a.current_bed_id where a.id = o.admission_id;
  if o.task_id is not null and o.status <> 'taken' then
    perform crm_private.finish_task(o.task_id, case when o.status in ('cancelled', 'declined') then 'cancelled' else 'done' end, 'Moved on: ' || o.status, 'screen', null, null);
  end if;
  if o.status = 'ordered' then
    select target_minutes into v_min from crm.order_target t where t.order_kind = o.order_kind and t.urgency = o.urgency and t.active and t.deleted_at is null;
    v_task := crm_private.new_task('DIAGNOSTIC_ORDER', o.centre_id, o.person_id, 'order', o.id,
      k.name || ': ' || o.test_name || coalesce(', bed ' || v_bed, '') || case o.urgency when 'urgent' then ', urgent' when 'stat' then ', at once' else '' end,
      k.desk_role_id, null, coalesce(v_min, k.default_minutes));
  elsif o.status = 'reported' then
    select full_name into v_doc from crm.consultant where id = o.consultant_id;
    v_staff := crm_private.consultant_login(o.consultant_id);
    if v_staff is null then
      -- The doctor does not use the app: the desk near the patient shows the report and records what the doctor says.
      select id into v_role from crm.role where code = case when coalesce(v_in, false) then 'nursing_incharge' else 'front_desk' end;
    end if;
    v_task := crm_private.new_task('TEST_SEE', o.centre_id, o.person_id, 'order', o.id,
      case when v_staff is null then 'Show the report to ' || coalesce(v_doc, 'the doctor') || ': ' else 'Report to see: ' end || o.test_name || coalesce(', bed ' || v_bed, ''),
      v_role, v_staff, case when o.is_critical then 30 end);
  elsif o.status = 'seen' then
    v_task := crm_private.new_task('TEST_TELL', o.centre_id, o.person_id, 'order', o.id,
      case when o.next_step = 'call_now' then 'Call now about the result: ' else 'Tell the patient the result: ' end || o.test_name, null, null,
      case when o.next_step = 'call_now' then 30 end);
  elsif o.status = 'taken' then
    return o.task_id;
  end if;
  update crm.care_order set task_id = v_task where id = o.id;
  return v_task;
end $$;

create or replace function crm_private.order_event(o crm.care_order, p_name text, p_extra jsonb default '{}'::jsonb)
returns void language sql security definer set search_path = '' as $$
  select crm_private.write_event(p_name, o.centre_id, 'order', o.id,
    jsonb_strip_nulls(jsonb_build_object('order_id', o.id, 'order_type', o.order_kind, 'urgency_code', o.urgency, 'admission_id', o.admission_id, 'visit_id', o.opd_visit_id) || p_extra),
    o.person_id, (select health1_id from crm.person where id = o.person_id), null, null, null, 'screen', null, null, null, o.consultant_id)
$$;

-- Closes the "before the patient leaves" work once everything advised at the visit has a plan.
create or replace function crm_private.opd_exit_check(p_visit uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
declare v_open boolean;
begin
  if p_visit is null then return true; end if;
  v_open := exists (select 1 from crm.care_order o where o.opd_visit_id = p_visit and o.status = 'advised' and o.planned_on is null and o.deleted_at is null)
    or exists (select 1 from crm.followup_task f where f.opd_visit_id = p_visit and f.kind = 'visit' and f.status = 'due' and f.appointment_id is null and f.call_on is null and f.deleted_at is null);
  if not v_open then perform crm_private.close_tasks('EXIT_PLAN', 'opd_visit', p_visit, 'done', 'Every next step has a plan'); end if;
  return not v_open;
end $$;

create or replace function crm_private.order_place(p_admission uuid, p_kind text, p_test text, p_urgency text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare a crm.admission; o crm.care_order; v_test text := left(nullif(btrim(coalesce(p_test, '')), ''), 120); v_urg text := coalesce(nullif(p_urgency, ''), 'routine');
begin
  select * into a from crm.admission where id = p_admission and deleted_at is null;
  if a.id is null then raise exception 'Patient not found'; end if;
  if not crm_private.can('order.place', a.centre_id) then
    raise exception 'You are not allowed to order tests at this centre' using errcode = 'insufficient_privilege';
  end if;
  if a.status <> 'admitted' then raise exception 'This patient is not in a bed' using errcode = 'check_violation'; end if;
  if not exists (select 1 from crm.order_kind where code = coalesce(p_kind, '') and active and deleted_at is null) then
    raise exception 'Pick lab, scan or other test' using errcode = 'check_violation';
  end if;
  if v_test is null or char_length(v_test) < 2 then raise exception 'Write the name of the test' using errcode = 'check_violation'; end if;
  if v_urg not in ('routine', 'urgent', 'stat') then raise exception 'Pick how urgent it is' using errcode = 'check_violation'; end if;
  insert into crm.care_order (centre_id, person_id, order_kind, test_name, urgency, status, admission_id, admission_case_id, consultant_id, ordered_by, started_at, is_training, created_by)
  values (a.centre_id, a.person_id, p_kind, v_test, v_urg, 'ordered', a.id, a.admission_case_id, a.consultant_id, crm_private.current_staff_id(), now(), a.is_training, crm_private.current_staff_id())
  returning * into o;
  perform crm_private.order_next_task(o.id);
  perform crm_private.order_event(o, 'order.placed');
  return o.id;
end $$;

create or replace function crm_private.order_step(p_order uuid, p_step text, p_critical boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare o crm.care_order; v_to text; v_bed text; v_in boolean;
begin
  select * into o from crm.care_order where id = p_order and deleted_at is null for update;
  if o.id is null then raise exception 'Order not found'; end if;
  if not (crm_private.can('order.manage', o.centre_id) or (p_step = 'reported' and o.place = 'outside' and crm_private.can_plan(o.centre_id))) then
    raise exception 'You are not allowed to update orders at this centre' using errcode = 'insufficient_privilege';
  end if;
  if p_step in ('collected', 'done', 'taken') and o.status = 'taken' then return; end if;
  v_to := case
    when p_step in ('collected', 'done', 'taken') and o.status in ('advised', 'ordered') then 'taken'
    when p_step = 'reported' and (o.status in ('ordered', 'taken') or (o.status = 'advised' and o.place = 'outside')) then 'reported'
    when p_step = 'cancelled' and o.status in ('advised', 'ordered', 'taken') then 'cancelled'
    when p_step = 'undo' and o.status = 'taken' and o.taken_at > now() - interval '30 minutes' then 'ordered'
  end;
  if v_to is null then raise exception 'That step does not come next for this order' using errcode = 'check_violation'; end if;
  update crm.care_order set status = v_to,
    started_at = coalesce(started_at, now()),
    taken_at = case when v_to = 'taken' then now() when p_step = 'undo' then null when v_to = 'reported' then coalesce(taken_at, now()) else taken_at end,
    reported_at = case when v_to = 'reported' then now() else reported_at end,
    is_critical = case when v_to = 'reported' then coalesce(p_critical, false) else is_critical end,
    planned_on = coalesce(planned_on, crm_private.today_ist()),
    closed_at = case when v_to = 'cancelled' then now() end
  where id = o.id returning * into o;
  if p_step <> 'undo' then perform crm_private.order_next_task(o.id); end if;
  if v_to = 'taken' then
    -- An advised test done straight away still needs the desk's clock until the report is out.
    if o.task_id is null then
      update crm.care_order set status = 'ordered' where id = o.id;
      perform crm_private.order_next_task(o.id);
      update crm.care_order set status = 'taken' where id = o.id;
    end if;
    perform crm_private.order_event(o, case when o.order_kind = 'lab' then 'order.sample_taken' else 'order.done' end);
  elsif v_to = 'reported' then
    perform crm_private.order_event(o, 'order.reported', jsonb_build_object('turnaround_seconds', extract(epoch from now() - coalesce(o.started_at, o.created_at))::int));
    if o.is_critical then
      perform crm_private.order_event(o, 'order.critical');
      select b.code, a.status = 'admitted' into v_bed, v_in from crm.admission a left join crm.bed b on b.id = a.current_bed_id where a.id = o.admission_id;
      if coalesce(v_in, false) then
        perform crm_private.new_task('CRITICAL_RESULT', o.centre_id, o.person_id, 'critical_result', o.admission_id,
          'Critical result (' || o.test_name || ')' || coalesce(', bed ' || v_bed, '') || ': tell the doctor now');
      end if;
    end if;
  elsif v_to = 'cancelled' then
    perform crm_private.order_event(o, 'order.cancelled');
  end if;
  if p_step <> 'undo' then
    perform crm_private.close_tasks('TEST_CALL', 'order', o.id, 'done', 'Test ' || v_to);
    perform crm_private.opd_exit_check(o.opd_visit_id);
  end if;
end $$;

-- What the desk plans for an advised test: now, later (a date), outside, or not doing it (reason).
create or replace function crm_private.order_plan(p_order uuid, p_plan text, p_on date default null, p_reason text default null, p_note text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare o crm.care_order; v_reason uuid; v_note text := left(nullif(btrim(coalesce(p_note, '')), ''), 300);
begin
  select * into o from crm.care_order where id = p_order and deleted_at is null for update;
  if o.id is null then raise exception 'Test not found'; end if;
  if not crm_private.can_plan(o.centre_id) then
    raise exception 'You are not allowed to plan tests at this centre' using errcode = 'insufficient_privilege';
  end if;
  if not crm_private.is_own_patient(o.person_id) then raise exception 'Test not found'; end if;
  if o.status not in ('advised', 'ordered') then raise exception 'This test is already done or closed' using errcode = 'check_violation'; end if;
  if p_plan = 'now' then
    if o.status = 'ordered' then return; end if;
    update crm.care_order set status = 'ordered', place = 'here', planned_on = crm_private.today_ist(), started_at = now() where id = o.id returning * into o;
    perform crm_private.order_next_task(o.id);
    perform crm_private.order_event(o, 'order.placed');
  elsif p_plan = 'later' then
    if p_on is null or p_on < crm_private.today_ist() or p_on > crm_private.today_ist() + 180 then
      raise exception 'Pick the day the patient will come for the test' using errcode = 'check_violation';
    end if;
    if o.task_id is not null then perform crm_private.finish_task(o.task_id, 'cancelled', 'Patient will come later', 'screen', null, null); end if;
    update crm.care_order set status = 'advised', place = 'here', planned_on = p_on, started_at = null, task_id = null where id = o.id returning * into o;
    perform crm_private.order_event(o, 'order.planned', jsonb_build_object('planned_on', p_on));
  elsif p_plan = 'outside' then
    if o.task_id is not null then perform crm_private.finish_task(o.task_id, 'cancelled', 'Doing it outside', 'screen', null, null); end if;
    update crm.care_order set status = 'advised', place = 'outside', planned_on = crm_private.today_ist() + crm_private.rule_days('TEST_OUTSIDE_AFTER', 3), started_at = null, task_id = null
    where id = o.id returning * into o;
    perform crm_private.order_event(o, 'order.planned', jsonb_build_object('outside', true));
  elsif p_plan = 'declined' then
    select id into v_reason from crm.decline_reason where code = upper(coalesce(p_reason, '')) and for_tests and active and deleted_at is null;
    if v_reason is null then raise exception 'Pick why the test is not being done' using errcode = 'check_violation'; end if;
    update crm.care_order set status = 'declined', decline_reason_id = v_reason, declined_note = v_note, closed_at = now() where id = o.id returning * into o;
    perform crm_private.order_next_task(o.id);
    perform crm_private.order_event(o, 'order.declined', jsonb_build_object('reason_code', upper(p_reason)));
  else
    raise exception 'Pick what the patient will do about the test' using errcode = 'check_violation';
  end if;
  perform crm_private.close_tasks('TEST_CALL', 'order', o.id, 'done', 'Planned: ' || p_plan);
  perform crm_private.opd_exit_check(o.opd_visit_id);
end $$;

-- 8. Visits to come ----------------------------------------------------------------------------------------------------------------

create or replace function crm_private.visit_due_add(p_kind text, p_centre uuid, p_person uuid, p_consultant uuid, p_speciality uuid, p_due date, p_note text,
  p_from_consultant uuid default null, p_opd_visit uuid default null, p_admission uuid default null, p_call_on date default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid; v_title text; v_to text; pe crm.person; v_spec uuid := p_speciality;
begin
  if p_kind not in ('REVIEW', 'REFERRAL') then raise exception 'Unknown kind of visit' using errcode = 'check_violation'; end if;
  select * into pe from crm.person where id = p_person and deleted_at is null;
  if pe.id is null then raise exception 'Patient not found' using errcode = 'check_violation'; end if;
  if p_consultant is not null then select full_name, coalesce(p_speciality, speciality_id) into v_to, v_spec from crm.consultant where id = p_consultant and deleted_at is null; end if;
  if v_to is null and v_spec is not null then select name into v_to from crm.speciality where id = v_spec; end if;
  if v_to is null then raise exception 'Pick the doctor or the speciality' using errcode = 'check_violation'; end if;
  v_title := case p_kind when 'REVIEW' then 'Come back to see ' else 'See ' end || v_to;
  insert into crm.followup_task (centre_id, person_id, admission_id, consultant_id, step_code, title, kind, day_offset, owner_role_id, due_on, note,
                                 opd_visit_id, to_speciality_id, from_consultant_id, call_on, is_training, created_by)
  values (p_centre, p_person, p_admission, p_consultant, p_kind, v_title, 'visit', greatest(0, p_due - crm_private.today_ist()), (select id from crm.role where code = 'call_centre_agent'),
          p_due, left(nullif(btrim(coalesce(p_note, '')), ''), 500), p_opd_visit, v_spec, p_from_consultant, p_call_on, pe.is_training, crm_private.current_staff_id())
  returning id into v_id;
  perform crm_private.write_event('visit.due.created', p_centre, 'followup', v_id, jsonb_strip_nulls(jsonb_build_object('followup_task_id', v_id, 'kind', p_kind, 'due_on', p_due, 'visit_id', p_opd_visit)),
    p_person, pe.health1_id, null, null, null, 'screen', null, null, v_spec, p_consultant);
  return v_id;
end $$;

create or replace function crm_private.visit_due_for_plan(p_followup uuid)
returns crm.followup_task language plpgsql security definer set search_path = '' as $$
declare f crm.followup_task;
begin
  select * into f from crm.followup_task where id = p_followup and deleted_at is null for update;
  if f.id is null or f.kind <> 'visit' or not crm_private.is_own_patient(f.person_id) then raise exception 'Visit not found'; end if;
  if not crm_private.can_plan(f.centre_id) then raise exception 'You are not allowed to plan visits at this centre' using errcode = 'insufficient_privilege'; end if;
  if f.status <> 'due' then raise exception 'This visit is already closed' using errcode = 'check_violation'; end if;
  return f;
end $$;

-- p_plan: book (consultant and slot), today (see the doctor now), later (call nearer the day), declined (reason).
create or replace function crm_private.visit_due_plan(p_followup uuid, p_plan text, p_consultant uuid default null, p_slot timestamptz default null, p_on date default null,
  p_reason text default null, p_note text default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare f crm.followup_task := crm_private.visit_due_for_plan(p_followup); v_cons uuid := coalesce(p_consultant, f.consultant_id); v_ref uuid; v_reason uuid; v_h1 text;
  v_note text := left(nullif(btrim(coalesce(p_note, '')), ''), 500);
begin
  select health1_id into v_h1 from crm.person where id = f.person_id;
  if p_plan = 'book' then
    if v_cons is null then raise exception 'Pick the doctor' using errcode = 'check_violation'; end if;
    if p_slot is null then raise exception 'Pick the day and time' using errcode = 'check_violation'; end if;
    v_ref := crm_private.appointment_book(f.person_id, null, v_cons, f.centre_id, p_slot, case when f.step_code = 'REFERRAL' then 'NEW' else 'FOLLOW_UP' end, f.title);
    update crm.followup_task set appointment_id = v_ref, consultant_id = v_cons, visit_on = (p_slot at time zone 'Asia/Kolkata')::date, outcome = 'booked', call_on = null where id = f.id;
    perform crm_private.write_event('visit.due.booked', f.centre_id, 'followup', f.id, jsonb_build_object('followup_task_id', f.id, 'appointment_id', v_ref), f.person_id, v_h1);
  elsif p_plan = 'today' then
    if v_cons is null then raise exception 'Pick the doctor' using errcode = 'check_violation'; end if;
    if not crm_private.can('opd.manage', f.centre_id) then raise exception 'You are not allowed to check in patients at this centre' using errcode = 'insufficient_privilege'; end if;
    update crm.followup_task set consultant_id = v_cons where id = f.id;
    -- The arrival closes this visit to come (trigger on crm.opd_visit).
    v_ref := crm_private.opd_new_visit(f.centre_id, f.person_id, null, null, v_cons, true, null);
  elsif p_plan = 'later' then
    if p_on is not null and p_on < crm_private.today_ist() then raise exception 'Pick a day from today' using errcode = 'check_violation'; end if;
    update crm.followup_task set due_on = coalesce(p_on, due_on), call_on = greatest(crm_private.today_ist() + 1, coalesce(p_on, due_on) - crm_private.rule_days('VISIT_CALL_BEFORE', 2)), note = coalesce(v_note, note) where id = f.id;
    perform crm_private.write_event('visit.due.planned', f.centre_id, 'followup', f.id, jsonb_build_object('followup_task_id', f.id, 'due_on', coalesce(p_on, f.due_on)), f.person_id, v_h1);
  elsif p_plan = 'declined' then
    select id into v_reason from crm.decline_reason where code = upper(coalesce(p_reason, '')) and for_visits and active and deleted_at is null;
    if v_reason is null then raise exception 'Pick why the patient is not coming' using errcode = 'check_violation'; end if;
    update crm.followup_task set status = 'cancelled', outcome = 'declined', decline_reason_id = v_reason, note = coalesce(v_note, note), done_at = now(), done_by = crm_private.current_staff_id() where id = f.id;
    perform crm_private.write_event('visit.due.declined', f.centre_id, 'followup', f.id, jsonb_build_object('followup_task_id', f.id, 'reason_code', upper(p_reason)), f.person_id, v_h1);
  else
    raise exception 'Pick what the patient will do' using errcode = 'check_violation';
  end if;
  perform crm_private.close_tasks('VISIT_BOOK', 'followup', f.id, 'done', 'Planned: ' || p_plan);
  if f.task_id is not null then perform crm_private.finish_task(f.task_id, 'done', 'Planned: ' || p_plan, 'screen', null, null); end if;
  perform crm_private.opd_exit_check(f.opd_visit_id);
  return v_ref;
end $$;

-- The patient walked in: any visit to come with this doctor (or this speciality) is done.
create or replace function crm_private.opd_visit_closes_due()
returns trigger language plpgsql security definer set search_path = '' as $$
declare f record;
begin
  for f in select * from crm.followup_task x where x.person_id = new.person_id and x.kind = 'visit' and x.status = 'due' and x.deleted_at is null
             and x.opd_visit_id is distinct from new.id
             and (x.appointment_id = new.appointment_id or x.consultant_id = new.consultant_id or (x.consultant_id is null and x.to_speciality_id = new.speciality_id)) loop
    update crm.followup_task set status = 'done', outcome = coalesce(outcome, 'fine'), visit_on = new.visit_date, done_at = now(), done_by = crm_private.current_staff_id() where id = f.id;
    if f.task_id is not null then perform crm_private.finish_task(f.task_id, 'done', 'The patient came', 'engine', null, null); end if;
    perform crm_private.close_tasks('VISIT_BOOK', 'followup', f.id, 'done', 'The patient came');
    perform crm_private.write_event('visit.due.arrived', new.centre_id, 'followup', f.id, jsonb_build_object('followup_task_id', f.id, 'visit_id', new.id), new.person_id,
      (select health1_id from crm.person where id = new.person_id));
    perform crm_private.opd_exit_check(f.opd_visit_id);
  end loop;
  return null;
end $$;
create trigger opd_visit_closes_due after insert on crm.opd_visit for each row execute function crm_private.opd_visit_closes_due();

-- Return visits and referrals are called by the 15-minute sweep on their own day, so the general release leaves them alone.
create or replace function crm_private.followup_release()
returns integer language plpgsql security definer set search_path = '' as $$
declare f record; v_tt uuid; v_task uuid; v_n int := 0; v_h1 text;
begin
  select id into v_tt from crm.task_type where code = 'FOLLOWUP' and active and deleted_at is null;
  if v_tt is null then return 0; end if;
  for f in select * from crm.followup_task where status = 'due' and task_id is null and deleted_at is null and step_code not in ('REVIEW', 'REFERRAL') and appointment_id is null
             and due_on <= (now() at time zone 'Asia/Kolkata')::date order by due_on limit 500 for update skip locked loop
    v_task := crm_private.create_task(v_tt, f.centre_id, f.person_id, null, 'followup', f.id, null, null);
    update crm.task set title = f.title, owner_role_id = f.owner_role_id where id = v_task;
    update crm.followup_task set task_id = v_task where id = f.id;
    select health1_id into v_h1 from crm.person where id = f.person_id;
    perform crm_private.write_event('followup.due', f.centre_id, 'followup', f.id, jsonb_build_object('followup_task_id', f.id, 'step_code', f.step_code, 'due_at', f.due_on), f.person_id, v_h1, null, null, null, 'engine', 'engine');
    v_n := v_n + 1;
  end loop;
  return v_n;
end $$;

-- 9. The doctor sees a report, and the patient is told ---------------------------------------------------------------------------

create or replace function crm_private.case_open(p_centre uuid, p_person uuid, p_consultant uuid, p_text text, p_urgency text, p_visit uuid default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid; v_h1 text; v_counsellor uuid; v_spec uuid; v_training boolean; v_lead uuid; v_urg text := coalesce(nullif(p_urgency, ''), 'planned');
begin
  if v_urg not in ('emergency', 'urgent', 'planned') then raise exception 'Pick how urgent it is' using errcode = 'check_violation'; end if;
  select c.id into v_id from crm.admission_case c where c.person_id = p_person and c.consultant_id = p_consultant and c.closed_at is null and c.deleted_at is null
    and not exists (select 1 from crm.admission a where a.admission_case_id = c.id and a.deleted_at is null) order by c.advised_at desc limit 1;
  if v_id is not null then
    update crm.admission_case set procedure_text = coalesce(left(nullif(btrim(coalesce(p_text, '')), ''), 200), procedure_text), urgency = v_urg where id = v_id;
    return v_id;
  end if;
  select speciality_id into v_spec from crm.consultant where id = p_consultant;
  select health1_id, is_training into v_h1, v_training from crm.person where id = p_person;
  select id into v_lead from crm.lead where person_id = p_person and closed_at is null and deleted_at is null order by created_at desc limit 1;
  select s.id into v_counsellor
  from crm.staff_role sr join crm.role r on r.id = sr.role_id and r.code = 'counsellor' join crm.staff s on s.id = sr.staff_id
  cross join lateral (select count(*) n from crm.admission_case c where c.counsellor_staff_id = s.id and c.closed_at is null and c.deleted_at is null) load
  where sr.active and sr.deleted_at is null and (sr.centre_id is null or sr.centre_id = p_centre) and s.active and s.deleted_at is null and s.exited_at is null
  order by load.n, s.full_name limit 1;
  insert into crm.admission_case (centre_id, person_id, opd_visit_id, lead_id, consultant_id, speciality_id, counsellor_staff_id, procedure_text, urgency, is_training, created_by)
  values (p_centre, p_person, p_visit, v_lead, p_consultant, v_spec, v_counsellor, left(nullif(btrim(coalesce(p_text, '')), ''), 200), v_urg, coalesce(v_training, false), crm_private.current_staff_id())
  returning id into v_id;
  perform crm_private.write_event('admission.advised', p_centre, 'admission_case', v_id,
    jsonb_strip_nulls(jsonb_build_object('admission_case_id', v_id, 'visit_id', p_visit, 'lead_id', v_lead, 'urgency_code', v_urg)),
    p_person, v_h1, null, null, null, 'screen', null, null, v_spec, p_consultant);
  update crm.task set owner_staff_id = v_counsellor where subject_type = 'admission_case' and subject_id = v_id and status = 'open' and v_counsellor is not null;
  return v_id;
end $$;

create or replace function crm_private.order_see(p_order uuid, p_next text, p_note text default null, p_on date default null, p_text text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare o crm.care_order; v_in boolean; v_note text := left(nullif(btrim(coalesce(p_note, '')), ''), 500); v_f uuid;
begin
  select * into o from crm.care_order where id = p_order and deleted_at is null for update;
  if o.id is null or not crm_private.is_own_patient(o.person_id) then raise exception 'Report not found'; end if;
  if not (crm_private.can('opd.outcome', o.centre_id) or crm_private.can('stay.plan', o.centre_id)) then
    raise exception 'You are not allowed to record that a report was seen' using errcode = 'insufficient_privilege';
  end if;
  if o.status <> 'reported' then raise exception 'This report is already seen or not ready' using errcode = 'check_violation'; end if;
  if p_next is null or p_next not in ('fine', 'come_back', 'surgery', 'call_now') then raise exception 'Pick what is next for the patient' using errcode = 'check_violation'; end if;
  select a.status = 'admitted' into v_in from crm.admission a where a.id = o.admission_id;
  update crm.care_order set seen_at = now(), seen_by = crm_private.current_staff_id(), next_step = p_next, doctor_note = v_note,
    status = case when coalesce(v_in, false) or p_next in ('come_back', 'surgery') then 'closed' else 'seen' end,
    closed_at = case when coalesce(v_in, false) or p_next in ('come_back', 'surgery') then now() end
  where id = o.id returning * into o;
  perform crm_private.order_next_task(o.id);
  perform crm_private.order_event(o, 'order.seen', jsonb_build_object('next_step', p_next));
  if p_next = 'come_back' and not coalesce(v_in, false) then
    v_f := crm_private.visit_due_add('REVIEW', o.centre_id, o.person_id, o.consultant_id, null, coalesce(p_on, crm_private.today_ist() + 2), coalesce(v_note, 'After the report of ' || o.test_name), o.consultant_id, null, null, crm_private.today_ist());
    perform crm_private.new_task('VISIT_BOOK', o.centre_id, o.person_id, 'followup', v_f, 'Call: the doctor wants to see the patient after the report');
  elsif p_next = 'surgery' then
    perform crm_private.case_open(o.centre_id, o.person_id, o.consultant_id, coalesce(p_text, v_note), 'planned', o.opd_visit_id);
  end if;
end $$;

-- Tells the patient every result the doctor has seen, in one call.
create or replace function crm_private.order_told(p_person uuid, p_centre uuid, p_note text default null)
returns int language plpgsql security definer set search_path = '' as $$
declare o crm.care_order; n int := 0;
begin
  if not crm_private.can_plan(p_centre) or not crm_private.is_own_patient(p_person) then
    raise exception 'You are not allowed to record this call' using errcode = 'insufficient_privilege';
  end if;
  for o in select * from crm.care_order where person_id = p_person and centre_id = p_centre and status = 'seen' and deleted_at is null for update loop
    update crm.care_order set status = 'closed', told_at = now(), told_by = crm_private.current_staff_id(), closed_at = now() where id = o.id returning * into o;
    perform crm_private.order_next_task(o.id);
    perform crm_private.order_event(o, 'order.patient_told', jsonb_strip_nulls(jsonb_build_object('note', left(p_note, 300))));
    n := n + 1;
  end loop;
  return n;
end $$;

-- 10. The doctor's advice at a visit, and the plan before the patient leaves -------------------------------------------------------

create or replace function crm_private.opd_advise(p_visit uuid, p jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare v crm.opd_visit; v_h1 text; t jsonb; v_name text; v_kind text; v_names text[] := '{}'; v_code text; v_first boolean; v_o crm.care_order; r record;
  v_review date := nullif(p ->> 'review_on', '')::date; v_ref jsonb := nullif(p -> 'refer', 'null'::jsonb); v_sur jsonb := nullif(p -> 'surgery', 'null'::jsonb);
  v_note text := left(nullif(btrim(coalesce(p ->> 'note', '')), ''), 500); v_out text := left(nullif(btrim(coalesce(p ->> 'refer_out', '')), ''), 200);
  v_case uuid; v_cons uuid; v_spec uuid;
begin
  select * into v from crm.opd_visit where id = p_visit and deleted_at is null for update;
  if v.id is null or (crm_private.own_consultant_id() is not null and v.consultant_id is distinct from crm_private.own_consultant_id()) then raise exception 'Visit not found'; end if;
  if not crm_private.can('opd.outcome', v.centre_id) then
    raise exception 'You are not allowed to record the advice at this centre' using errcode = 'insufficient_privilege';
  end if;
  if v.status in ('left', 'cancelled') and v.outcome_id is not null then raise exception 'This visit is already closed'; end if;
  if jsonb_array_length(coalesce(p -> 'tests', '[]'::jsonb)) = 0 and v_review is null and v_ref is null and v_sur is null and not coalesce((p ->> 'medicines')::boolean, false) and v_out is null then
    raise exception 'Tick what the doctor advised' using errcode = 'check_violation';
  end if;
  if v_review is not null and v_review <= crm_private.today_ist() then raise exception 'The day to come back must be after today' using errcode = 'check_violation'; end if;
  select health1_id into v_h1 from crm.person where id = v.person_id;
  v_first := v.outcome_id is null;

  -- Tests
  for t in select * from jsonb_array_elements(coalesce(p -> 'tests', '[]'::jsonb)) loop
    v_name := left(nullif(btrim(coalesce(t ->> 'name', '')), ''), 120); v_kind := coalesce(nullif(t ->> 'kind', ''), 'other');
    if v_name is null or char_length(v_name) < 2 then continue; end if;
    if not exists (select 1 from crm.order_kind k where k.code = v_kind and k.active and k.deleted_at is null) then raise exception 'Pick lab, scan or other test for %', v_name using errcode = 'check_violation'; end if;
    v_names := array_append(v_names, lower(v_name));
    if exists (select 1 from crm.care_order o where o.opd_visit_id = v.id and lower(o.test_name) = lower(v_name) and o.status <> 'cancelled' and o.deleted_at is null) then continue; end if;
    insert into crm.care_order (centre_id, person_id, order_kind, test_item_id, test_name, urgency, status, opd_visit_id, consultant_id, ordered_by, is_training, created_by)
    values (v.centre_id, v.person_id, v_kind, nullif(t ->> 'item_id', '')::uuid, v_name, case when t ->> 'urgency' in ('urgent', 'stat') then t ->> 'urgency' else 'routine' end,
            'advised', v.id, v.consultant_id, crm_private.current_staff_id(), v.is_training, crm_private.current_staff_id())
    returning * into v_o;
    perform crm_private.order_event(v_o, 'order.advised');
  end loop;
  -- A correction: tests taken off the list before anything was planned are cancelled.
  for r in select o.id from crm.care_order o where o.opd_visit_id = v.id and o.status = 'advised' and o.planned_on is null and o.deleted_at is null and not (lower(o.test_name) = any (v_names)) loop
    update crm.care_order set status = 'cancelled', closed_at = now() where id = r.id;
  end loop;
  if array_length(v_names, 1) > 0 then
    perform crm_private.write_event('investigation.advised', v.centre_id, 'opd_visit', v.id, jsonb_build_object('visit_id', v.id, 'count', array_length(v_names, 1)),
      v.person_id, v_h1, null, null, null, 'screen', null, null, v.speciality_id, v.consultant_id);
  end if;

  -- Surgery or admission
  if v_sur is not null then
    if nullif(btrim(coalesce(v_sur ->> 'text', '')), '') is null then raise exception 'Write which operation or treatment was advised' using errcode = 'check_violation'; end if;
    v_case := crm_private.case_open(v.centre_id, v.person_id, v.consultant_id, v_sur ->> 'text', v_sur ->> 'urgency', v.id);
  end if;

  -- Another Health1 doctor
  if v_ref is not null then
    v_cons := nullif(v_ref ->> 'consultant_id', '')::uuid; v_spec := nullif(v_ref ->> 'speciality_id', '')::uuid;
    if v_cons = v.consultant_id then raise exception 'Pick a different doctor to send the patient to' using errcode = 'check_violation'; end if;
    if not exists (select 1 from crm.followup_task f where f.opd_visit_id = v.id and f.step_code = 'REFERRAL' and f.status = 'due' and f.deleted_at is null) then
      perform crm_private.visit_due_add('REFERRAL', v.centre_id, v.person_id, v_cons, v_spec, crm_private.today_ist() + 3, v_ref ->> 'note', v.consultant_id, v.id);
    end if;
  end if;

  -- Come back
  if v_review is not null then
    if exists (select 1 from crm.followup_task f where f.opd_visit_id = v.id and f.step_code = 'REVIEW' and f.status = 'due' and f.deleted_at is null) then
      update crm.followup_task set due_on = v_review where opd_visit_id = v.id and step_code = 'REVIEW' and status = 'due' and appointment_id is null and deleted_at is null;
    else
      perform crm_private.visit_due_add('REVIEW', v.centre_id, v.person_id, v.consultant_id, null, v_review, null, v.consultant_id, v.id);
    end if;
  end if;

  v_code := case when v_case is not null then case when coalesce((v_sur ->> 'is_procedure')::boolean, true) then 'PROCEDURE_ADVISED' else 'ADMISSION_ADVISED' end
    when array_length(v_names, 1) > 0 then 'INVESTIGATIONS' when v_ref is not null then 'REFERRED_INSIDE'
    when v_review is not null then 'FOLLOW_UP' when v_out is not null then 'REFERRED_OUT' else 'MEDICINES' end;
  update crm.opd_visit set outcome_id = (select id from crm.visit_outcome where code = v_code and deleted_at is null), outcome_note = coalesce(v_note, case when v_out is not null then 'Sent to ' || v_out end, outcome_note),
    followup_on = v_review, advice = p, outcome_by = crm_private.current_staff_id(), outcome_at = now(),
    status = case when v.status in ('left', 'cancelled') then v.status else 'consult_done' end, called_at = coalesce(called_at, now()), consult_ended_at = coalesce(consult_ended_at, now())
  where id = v.id;
  perform crm_private.write_event('opd.visit.outcome.recorded', v.centre_id, 'opd_visit', v.id,
    jsonb_strip_nulls(jsonb_build_object('visit_id', v.id, 'outcome_code', v_code, 'followup_on', v_review, 'tests', array_length(v_names, 1), 'surgery', v_case is not null, 'corrected', not v_first)),
    v.person_id, v_h1, null, null, null, 'screen', null, null, v.speciality_id, v.consultant_id);
  perform crm_private.close_tasks('OPD_ADVICE_MISSING', 'opd_visit', v.id, 'done', 'Advice recorded');
  if not crm_private.opd_exit_check(v.id) then
    perform crm_private.new_task('EXIT_PLAN', v.centre_id, v.person_id, 'opd_visit', v.id);
  end if;
end $$;

-- The patient goes home. Everything advised must have a plan first.
create or replace function crm_private.opd_finish(p_visit uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare v crm.opd_visit;
begin
  select * into v from crm.opd_visit where id = p_visit and deleted_at is null for update;
  if v.id is null then raise exception 'Visit not found'; end if;
  if not crm_private.can('opd.manage', v.centre_id) then raise exception 'You are not allowed to do this at this centre' using errcode = 'insufficient_privilege'; end if;
  if v.status in ('left', 'cancelled') then return; end if;
  if v.outcome_id is null then raise exception 'Fill in what the doctor advised first' using errcode = 'check_violation'; end if;
  if not crm_private.opd_exit_check(v.id) then raise exception 'Plan every test and visit first, so nothing is forgotten' using errcode = 'check_violation'; end if;
  update crm.opd_visit set billing_done_at = coalesce(billing_done_at, now()) where id = v.id returning * into v;
  perform crm_private.opd_close(v);
end $$;

-- A wrong tap at the OPD desk can be taken back for ten minutes.
create or replace function crm_private.opd_undo(p_visit uuid)
returns text language plpgsql security definer set search_path = '' as $$
declare v crm.opd_visit; v_to text;
begin
  select * into v from crm.opd_visit where id = p_visit and deleted_at is null for update;
  if v.id is null then raise exception 'Visit not found'; end if;
  if not crm_private.can('opd.manage', v.centre_id) then raise exception 'You are not allowed to do this at this centre' using errcode = 'insufficient_privilege'; end if;
  if v.status = 'in_consult' and v.called_at > now() - interval '10 minutes' then
    update crm.opd_visit set status = case when vitals_at is not null then 'vitals_done' else 'waiting' end, called_at = null where id = v.id returning status into v_to;
  elsif v.status = 'vitals_done' and v.vitals_at > now() - interval '10 minutes' then
    update crm.opd_visit set status = 'waiting', vitals_at = null where id = v.id returning status into v_to;
  elsif v.status = 'consult_done' and v.outcome_id is null and v.consult_ended_at > now() - interval '10 minutes' then
    update crm.opd_visit set status = 'in_consult', consult_ended_at = null where id = v.id returning status into v_to;
  else
    raise exception 'It is too late to take that back' using errcode = 'check_violation';
  end if;
  perform crm_private.write_event('opd.visit.step_undone', v.centre_id, 'opd_visit', v.id, jsonb_build_object('visit_id', v.id, 'from', v.status, 'to', v_to), v.person_id, (select health1_id from crm.person where id = v.person_id));
  return v_to;
end $$;

-- Any desk can send a patient to another Health1 doctor, from the patient's page.
create or replace function crm_private.referral_add(p_person uuid, p_centre uuid, p_consultant uuid, p_speciality uuid, p_note text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  if not (crm_private.can_plan(p_centre) or crm_private.can('stay.plan', p_centre)) or not crm_private.is_own_patient(p_person) then
    raise exception 'You are not allowed to send this patient to another doctor' using errcode = 'insufficient_privilege';
  end if;
  v_id := crm_private.visit_due_add('REFERRAL', p_centre, p_person, p_consultant, p_speciality, crm_private.today_ist() + 3, p_note, crm_private.own_consultant_id(), null, null, crm_private.today_ist());
  perform crm_private.new_task('VISIT_BOOK', p_centre, p_person, 'followup', v_id, 'Call to book the visit to another doctor');
  return v_id;
end $$;

-- 11. Views and wrappers -----------------------------------------------------------------------------------------------------------

create or replace view crm.order_live with (security_invoker = true) as
  select o.id, o.centre_id, o.admission_id, o.person_id, p.full_name, p.health1_id, o.order_kind, o.test_name, o.urgency,
    case o.status when 'taken' then 'done' when 'seen' then 'reported' when 'closed' then 'reported' when 'declined' then 'cancelled' else o.status end as status,
    o.created_at as ordered_at, o.taken_at as collected_at, o.taken_at as done_at, o.reported_at, o.is_critical, o.is_training,
    b.code as bed_code, w.name as ward_name, a.consultant_id, co.full_name as consultant_name, k.due_at,
    case when o.status in ('ordered', 'taken') and k.due_at is not null then extract(epoch from k.due_at - now())::integer else null::integer end as seconds_left,
    case o.urgency when 'stat' then 1 when 'urgent' then 2 else 3 end as urgency_order
  from crm.care_order o join crm.person p on p.id = o.person_id join crm.admission a on a.id = o.admission_id join crm.consultant co on co.id = a.consultant_id
  left join crm.bed b on b.id = a.current_bed_id left join crm.ward w on w.id = b.ward_id left join crm.task k on k.id = o.task_id
  where o.deleted_at is null and (o.status not in ('closed', 'seen', 'reported') or o.reported_at is not null);

-- The journey page reads tests from the new table.
do $$ declare v text; begin
  v := pg_get_functiondef('crm_private.journey_map_data(uuid)'::regprocedure);
  if position('from crm.order_status x where' in v) = 0 then raise exception 'journey_map_data has changed: update this step'; end if;
  execute replace(v, 'from crm.order_status x where', 'from crm.care_order x where');
end $$;

create or replace function crm.opd_advise(p_visit uuid, p jsonb) returns void language sql set search_path = '' as $$ select crm_private.opd_advise(p_visit, p) $$;
create or replace function crm.opd_finish(p_visit uuid) returns void language sql set search_path = '' as $$ select crm_private.opd_finish(p_visit) $$;
create or replace function crm.opd_undo(p_visit uuid) returns text language sql set search_path = '' as $$ select crm_private.opd_undo(p_visit) $$;
create or replace function crm.order_plan(p_order uuid, p_plan text, p_on date default null, p_reason text default null, p_note text default null) returns void language sql set search_path = '' as $$ select crm_private.order_plan(p_order, p_plan, p_on, p_reason, p_note) $$;
create or replace function crm.order_see(p_order uuid, p_next text, p_note text default null, p_on date default null, p_text text default null) returns void language sql set search_path = '' as $$ select crm_private.order_see(p_order, p_next, p_note, p_on, p_text) $$;
create or replace function crm.order_told(p_person uuid, p_centre uuid, p_note text default null) returns int language sql set search_path = '' as $$ select crm_private.order_told(p_person, p_centre, p_note) $$;
create or replace function crm.visit_due_plan(p_followup uuid, p_plan text, p_consultant uuid default null, p_slot timestamptz default null, p_on date default null, p_reason text default null, p_note text default null) returns uuid language sql set search_path = '' as $$ select crm_private.visit_due_plan(p_followup, p_plan, p_consultant, p_slot, p_on, p_reason, p_note) $$;
create or replace function crm.referral_add(p_person uuid, p_centre uuid, p_consultant uuid, p_speciality uuid, p_note text default null) returns uuid language sql set search_path = '' as $$ select crm_private.referral_add(p_person, p_centre, p_consultant, p_speciality, p_note) $$;

do $$ declare f record; begin
  for f in select p.oid::regprocedure as sig, n.nspname from pg_catalog.pg_proc p join pg_catalog.pg_namespace n on n.oid = p.pronamespace
           where (n.nspname = 'crm' and p.proname in ('opd_advise', 'opd_finish', 'opd_undo', 'order_plan', 'order_see', 'order_told', 'visit_due_plan', 'referral_add'))
              or (n.nspname = 'crm_private' and p.proname in ('rule_days', 'today_ist', 'consultant_login', 'can_plan', 'close_tasks', 'new_task', 'order_next_task', 'order_event', 'order_place', 'order_step', 'order_plan',
                  'visit_due_add', 'visit_due_for_plan', 'visit_due_plan', 'opd_visit_closes_due', 'followup_release', 'case_open', 'order_see', 'order_told', 'opd_exit_check', 'opd_advise', 'opd_finish', 'opd_undo', 'referral_add')) loop
    execute format('revoke execute on function %s from public, anon', f.sig);
    execute format('grant execute on function %s to authenticated, service_role', f.sig);
  end loop;
  -- Inner workers that check nothing themselves are not for direct calls.
  for f in select p.oid::regprocedure as sig from pg_catalog.pg_proc p join pg_catalog.pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'crm_private' and p.proname in ('close_tasks', 'new_task', 'order_next_task', 'order_event', 'visit_due_add', 'visit_due_for_plan', 'opd_visit_closes_due', 'followup_release', 'case_open', 'opd_exit_check') loop
    execute format('revoke execute on function %s from authenticated', f.sig);
  end loop;
end $$;
