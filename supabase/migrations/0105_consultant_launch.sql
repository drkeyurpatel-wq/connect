-- New consultant launch kit. When a doctor joins, the marketing head starts a launch: the steps come from a list kept in
-- Settings (profile on the website, OPD days in the calendar, photo and short bio, landing page, campaign, introductions
-- to referring doctors, a camp, 30-day review, 90-day review), each due a set number of days from the joining day and
-- owned by a role. On its due day each open step becomes a task for that role; marking the step done closes the task.
-- A first-90-day scorecard counts the doctor's appointments, OPD visits, admissions advised, admissions, theatre cases and
-- patients sent by referring doctors. Touches nothing in public.
-- Rollback: unschedule crm-launch-daily; revoke execute on and remove the launch_* functions; remove tables
-- crm.launch_step, crm.consultant_launch, crm.launch_step_template; remove task type LAUNCH_STEP and its target time.

create table crm.launch_step_template (
  id uuid primary key default gen_random_uuid(),
  centre_id uuid references crm.centre (id),
  code text not null,
  label text not null,
  help text,
  offset_days int not null default 0 check (offset_days between -60 and 180),
  owner_role_id uuid not null references crm.role (id),
  link_hint text check (link_hint in ('consultant', 'landing', 'campaign', 'network', 'camp', 'scorecard')),
  active boolean not null default true,
  display_order int not null default 0,
  created_at timestamptz not null default now(),
  created_by uuid references crm.staff (id),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
comment on table crm.launch_step_template is 'The steps of a new consultant launch, each due a number of days from the joining day (negative = before joining) and owned by a role.';
create unique index launch_step_template_code_uq on crm.launch_step_template (code) where deleted_at is null;
create trigger launch_step_template_touch before update on crm.launch_step_template for each row execute function crm_private.touch_updated_at();
alter table crm.launch_step_template enable row level security;
create policy launch_step_template_read on crm.launch_step_template for select to authenticated using ((select crm_private.current_staff_id()) is not null);
create policy launch_step_template_add on crm.launch_step_template for insert to authenticated with check (crm_private.can('masters.manage', centre_id));
create policy launch_step_template_change on crm.launch_step_template for update to authenticated using (crm_private.can('masters.manage', centre_id)) with check (crm_private.can('masters.manage', centre_id));
grant select, insert, update on crm.launch_step_template to authenticated;

create table crm.consultant_launch (
  id uuid primary key default gen_random_uuid(),
  centre_id uuid not null references crm.centre (id),
  consultant_id uuid not null references crm.consultant (id),
  joining_on date not null,
  owner_staff_id uuid references crm.staff (id),
  note text,
  status text not null default 'active' check (status in ('active', 'done', 'stopped')),
  done_at timestamptz,
  created_at timestamptz not null default now(),
  created_by uuid references crm.staff (id),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
comment on table crm.consultant_launch is 'The launch of one joining consultant: joining day, who runs it, and its steps.';
create unique index consultant_launch_one_uq on crm.consultant_launch (consultant_id) where deleted_at is null and status = 'active';
create trigger consultant_launch_touch before update on crm.consultant_launch for each row execute function crm_private.touch_updated_at();

create table crm.launch_step (
  id uuid primary key default gen_random_uuid(),
  centre_id uuid not null references crm.centre (id),
  launch_id uuid not null references crm.consultant_launch (id),
  template_id uuid references crm.launch_step_template (id),
  code text not null,
  label text not null,
  help text,
  link_hint text,
  owner_role_id uuid not null references crm.role (id),
  due_on date not null,
  display_order int not null default 0,
  done_at timestamptz,
  done_by uuid references crm.staff (id),
  note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
comment on table crm.launch_step is 'One step of one consultant launch, copied from the step list when the launch starts.';
create index launch_step_launch_idx on crm.launch_step (launch_id);
create trigger launch_step_touch before update on crm.launch_step for each row execute function crm_private.touch_updated_at();

alter table crm.consultant_launch enable row level security;
alter table crm.launch_step enable row level security;
create or replace function crm_private.launch_sees(p_centre uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select crm_private.can('marketing.view', p_centre) or crm_private.can('cockpit.view', p_centre) or crm_private.can('network.view', p_centre)
$$;
create policy consultant_launch_read on crm.consultant_launch for select to authenticated using (crm_private.launch_sees(centre_id));
create policy launch_step_read on crm.launch_step for select to authenticated using (crm_private.launch_sees(centre_id));
revoke insert, update, delete on crm.consultant_launch, crm.launch_step from authenticated;
grant select on crm.consultant_launch, crm.launch_step to authenticated;
select crm_private.attach_audit();

create or replace view crm.consultant_launch_live with (security_invoker = true) as
  select l.id, l.centre_id, l.consultant_id, c.full_name as consultant_name, sp.name as speciality_name, l.joining_on, l.owner_staff_id, s.full_name as owner_name,
    l.note, l.status, l.done_at, l.created_at,
    (select count(*) from crm.launch_step x where x.launch_id = l.id and x.deleted_at is null) as steps_total,
    (select count(*) from crm.launch_step x where x.launch_id = l.id and x.deleted_at is null and x.done_at is not null) as steps_done,
    (select count(*) from crm.launch_step x where x.launch_id = l.id and x.deleted_at is null and x.done_at is null and x.due_on < (now() at time zone 'Asia/Kolkata')::date) as steps_late
  from crm.consultant_launch l join crm.consultant c on c.id = l.consultant_id left join crm.speciality sp on sp.id = c.speciality_id left join crm.staff s on s.id = l.owner_staff_id
  where l.deleted_at is null;
grant select on crm.consultant_launch_live to authenticated;

insert into crm.sla_policy (code, name, target_minutes, warn_percent) values ('LAUNCH_STEP_3D', 'Consultant launch: step due', 4320, 75) on conflict (code) do nothing;
insert into crm.task_type (code, name, owner_role_id, sla_policy_id)
select 'LAUNCH_STEP', 'New consultant launch: step due', r.id, sp.id from crm.role r, crm.sla_policy sp
where r.code = 'marketing_head' and sp.code = 'LAUNCH_STEP_3D' and not exists (select 1 from crm.task_type where code = 'LAUNCH_STEP');

insert into crm.launch_step_template (code, label, help, offset_days, owner_role_id, link_hint, display_order)
select x.code, x.label, x.help, x.off, r.id, x.hint, x.ord from (values
  ('PROFILE', 'Doctor''s profile ready', 'Name, degrees, speciality, languages, OPD days and a short bio on the website and in the app.', -7, 'marketing_head', 'consultant', 1),
  ('PHOTO', 'Photo taken', 'A clear photo in the Health1 coat for the website, landing page and posters.', -7, 'marketing_head', null, 2),
  ('CALENDAR', 'OPD days in the calendar', 'OPD days and times set so the call centre and front desk can book appointments.', -3, 'unit_head', 'consultant', 3),
  ('CALLCENTRE', 'Call centre told', 'Call centre and front desk know the doctor, the speciality and what to say on calls.', -1, 'call_centre_head', null, 4),
  ('LANDING', 'Landing page live', 'A landing page in English, Gujarati and Hindi with the enquiry form.', 0, 'marketing_head', 'landing', 5),
  ('CAMPAIGN', 'Launch campaign running', 'A campaign with QR code and short link for social media, WhatsApp and posters.', 0, 'marketing_head', 'campaign', 6),
  ('REFERRERS', 'Introduced to referring doctors', 'Visit or call the referring doctors of this speciality and introduce the new doctor.', 14, 'marketing_head', 'network', 7),
  ('CAMP', 'First health camp', 'A health camp in the doctor''s speciality to meet new patients.', 30, 'marketing_head', 'camp', 8),
  ('REVIEW30', '30-day review', 'Look at the scorecard with the doctor and the unit head; agree what to change.', 30, 'unit_head', 'scorecard', 9),
  ('REVIEW90', '90-day review', 'The first-90-day scorecard with the CMD: patients, admissions, theatre cases, referrals.', 90, 'cmd', 'scorecard', 10)
) as x(code, label, help, off, role_code, hint, ord)
join crm.role r on r.code = x.role_code
where not exists (select 1 from crm.launch_step_template t where t.code = x.code and t.deleted_at is null);

create or replace function crm_private.launch_can(p_centre uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select crm_private.can('marketing.manage', p_centre) or crm_private.can('cockpit.view', p_centre)
$$;

-- Start a launch for a consultant: copy the step list with due days from the joining day.
create or replace function crm_private.launch_start(p_consultant uuid, p_joining date, p_note text default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare c crm.consultant; v_id uuid; v_centre uuid;
begin
  select * into c from crm.consultant where id = p_consultant and deleted_at is null;
  if c.id is null then raise exception 'Doctor not found' using errcode = 'check_violation'; end if;
  v_centre := c.centre_id;
  if not crm_private.launch_can(v_centre) then raise exception 'You are not allowed to start a doctor launch here' using errcode = 'insufficient_privilege'; end if;
  if p_joining is null then raise exception 'Pick the joining day' using errcode = 'check_violation'; end if;
  if exists (select 1 from crm.consultant_launch where consultant_id = c.id and status = 'active' and deleted_at is null) then
    raise exception 'A launch for this doctor is already running' using errcode = 'check_violation';
  end if;
  insert into crm.consultant_launch (centre_id, consultant_id, joining_on, owner_staff_id, note, created_by)
  values (v_centre, c.id, p_joining, crm_private.current_staff_id(), left(nullif(btrim(coalesce(p_note, '')), ''), 500), crm_private.current_staff_id()) returning id into v_id;
  insert into crm.launch_step (centre_id, launch_id, template_id, code, label, help, link_hint, owner_role_id, due_on, display_order)
  select v_centre, v_id, t.id, t.code, t.label, t.help, t.link_hint, t.owner_role_id, p_joining + t.offset_days, t.display_order
  from crm.launch_step_template t where t.active and t.deleted_at is null and (t.centre_id is null or t.centre_id = v_centre);
  perform crm_private.write_event('consultant.launch.started', v_centre, 'consultant_launch', v_id,
    jsonb_build_object('consultant_launch_id', v_id, 'consultant_id', c.id, 'joining_on', p_joining), null, null);
  perform crm_private.launch_daily();
  return v_id;
end $$;

-- Mark a step done (with an optional note) or open it again.
create or replace function crm_private.launch_step_set(p_step uuid, p_done boolean, p_note text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare s crm.launch_step; l crm.consultant_launch; tk record;
begin
  select * into s from crm.launch_step where id = p_step and deleted_at is null for update;
  if s.id is null then raise exception 'Step not found' using errcode = 'check_violation'; end if;
  select * into l from crm.consultant_launch where id = s.launch_id;
  if not (crm_private.launch_can(s.centre_id) or exists (select 1 from crm.staff_role sr where sr.staff_id = crm_private.current_staff_id() and sr.role_id = s.owner_role_id and sr.active and sr.deleted_at is null)) then
    raise exception 'You are not allowed to change this step' using errcode = 'insufficient_privilege';
  end if;
  if l.status <> 'active' then raise exception 'This launch is closed' using errcode = 'check_violation'; end if;
  update crm.launch_step set done_at = case when p_done then coalesce(done_at, now()) end, done_by = case when p_done then crm_private.current_staff_id() end,
    note = coalesce(left(nullif(btrim(coalesce(p_note, '')), ''), 300), note) where id = s.id;
  if p_done then
    for tk in select t.id from crm.task t join crm.task_type tt on tt.id = t.task_type_id where tt.code = 'LAUNCH_STEP' and t.subject_type = 'launch_step' and t.subject_id = s.id and t.status = 'open' loop
      perform crm_private.finish_task(tk.id, 'done', 'Step done', 'launch', null, null);
    end loop;
  end if;
  perform crm_private.write_event(case when p_done then 'consultant.launch.step_done' else 'consultant.launch.step_reopened' end, s.centre_id, 'consultant_launch', s.launch_id,
    jsonb_build_object('consultant_launch_id', s.launch_id, 'step', s.code), null, null);
  if p_done and not exists (select 1 from crm.launch_step where launch_id = s.launch_id and done_at is null and deleted_at is null) then
    update crm.consultant_launch set status = 'done', done_at = now() where id = s.launch_id;
    perform crm_private.write_event('consultant.launch.done', s.centre_id, 'consultant_launch', s.launch_id, jsonb_build_object('consultant_launch_id', s.launch_id), null, null);
  end if;
end $$;

-- Stop a launch (the doctor did not join, or the launch is not needed).
create or replace function crm_private.launch_stop(p_launch uuid, p_note text) returns void
language plpgsql security definer set search_path = '' as $$
declare l crm.consultant_launch; tk record;
begin
  select * into l from crm.consultant_launch where id = p_launch and deleted_at is null;
  if l.id is null then raise exception 'Launch not found' using errcode = 'check_violation'; end if;
  if not crm_private.launch_can(l.centre_id) then raise exception 'You are not allowed to stop this launch' using errcode = 'insufficient_privilege'; end if;
  if nullif(btrim(coalesce(p_note, '')), '') is null then raise exception 'Say why the launch is stopped' using errcode = 'check_violation'; end if;
  update crm.consultant_launch set status = 'stopped', note = left(btrim(p_note), 500) where id = l.id;
  for tk in select t.id from crm.task t join crm.task_type tt on tt.id = t.task_type_id where tt.code = 'LAUNCH_STEP' and t.subject_type = 'launch_step' and t.status = 'open'
             and t.subject_id in (select id from crm.launch_step where launch_id = l.id) loop
    perform crm_private.finish_task(tk.id, 'cancelled', 'Launch stopped', 'launch', null, null);
  end loop;
  perform crm_private.write_event('consultant.launch.stopped', l.centre_id, 'consultant_launch', l.id, jsonb_build_object('consultant_launch_id', l.id, 'note', p_note), null, null);
end $$;

-- Each morning: a task for every open step that has come due, for the step's own role.
create or replace function crm_private.launch_daily() returns int
language plpgsql security definer set search_path = '' as $$
declare s record; n int := 0; v_tt uuid := (select id from crm.task_type where code = 'LAUNCH_STEP'); v_task uuid;
begin
  for s in select x.* from crm.launch_step x join crm.consultant_launch l on l.id = x.launch_id
           where l.status = 'active' and l.deleted_at is null and x.deleted_at is null and x.done_at is null and x.due_on <= (now() at time zone 'Asia/Kolkata')::date
             and not exists (select 1 from crm.task t where t.task_type_id = v_tt and t.subject_type = 'launch_step' and t.subject_id = x.id) loop
    v_task := crm_private.create_task(v_tt, s.centre_id, null, null, 'launch_step', s.id, null, null);
    update crm.task set owner_role_id = s.owner_role_id,
      title = s.label || ': ' || (select c.full_name from crm.consultant_launch l join crm.consultant c on c.id = l.consultant_id where l.id = s.launch_id)
    where id = v_task;
    n := n + 1;
  end loop;
  return n;
end $$;
select cron.schedule('crm-launch-daily', '20 3 * * *', 'select crm_private.launch_daily()');

-- The first-90-day scorecard, read with the caller's own rights.
create or replace function crm.launch_scorecard(p_launch uuid) returns jsonb
language sql stable security invoker set search_path = '' as $$
  with l as (select l.consultant_id, l.joining_on, l.joining_on + 90 as until_on from crm.consultant_launch l where l.id = p_launch),
  b as (select l.*, (l.joining_on::timestamp at time zone 'Asia/Kolkata') as t0, ((l.until_on + 1)::timestamp at time zone 'Asia/Kolkata') as t1 from l)
  select jsonb_build_object(
    'joining_on', (select joining_on from b), 'until_on', (select until_on from b),
    'days_in', greatest(0, least(90, (now() at time zone 'Asia/Kolkata')::date - (select joining_on from b))),
    'appointments', (select count(*) from crm.appointment a, b where a.consultant_id = b.consultant_id and a.deleted_at is null and not a.is_training and a.status <> 'cancelled' and a.slot_start >= b.t0 and a.slot_start < b.t1),
    'opd_visits', (select count(*) from crm.opd_visit v, b where v.consultant_id = b.consultant_id and v.deleted_at is null and not v.is_training and v.visit_date between b.joining_on and b.until_on),
    'advised', (select count(*) from crm.admission_case k, b where k.consultant_id = b.consultant_id and k.deleted_at is null and not k.is_training and k.advised_at >= b.t0 and k.advised_at < b.t1),
    'admitted', (select count(*) from crm.admission d, b where d.consultant_id = b.consultant_id and d.deleted_at is null and not d.is_training and d.admitted_at >= b.t0 and d.admitted_at < b.t1),
    'theatre', (select count(*) from crm.ot_booking o, b where o.consultant_id = b.consultant_id and o.deleted_at is null and not o.is_training and o.status <> 'cancelled' and o.slot_start >= b.t0 and o.slot_start < b.t1),
    'referred', (select count(distinct r.person_id) from crm.referral r, b where r.deleted_at is null and r.referred_on between b.joining_on and b.until_on
                 and exists (select 1 from crm.appointment a where a.person_id = r.person_id and a.consultant_id = b.consultant_id and a.deleted_at is null))
  )
$$;

create or replace function crm.launch_start(p_consultant uuid, p_joining date, p_note text default null) returns uuid language sql set search_path = '' as $$ select crm_private.launch_start(p_consultant, p_joining, p_note) $$;
create or replace function crm.launch_step_set(p_step uuid, p_done boolean, p_note text default null) returns void language sql set search_path = '' as $$ select crm_private.launch_step_set(p_step, p_done, p_note) $$;
create or replace function crm.launch_stop(p_launch uuid, p_note text) returns void language sql set search_path = '' as $$ select crm_private.launch_stop(p_launch, p_note) $$;
revoke execute on function crm_private.launch_sees(uuid), crm_private.launch_can(uuid), crm_private.launch_start(uuid, date, text), crm_private.launch_step_set(uuid, boolean, text),
  crm_private.launch_stop(uuid, text), crm_private.launch_daily(), crm.launch_scorecard(uuid), crm.launch_start(uuid, date, text), crm.launch_step_set(uuid, boolean, text), crm.launch_stop(uuid, text) from public, anon;
grant execute on function crm_private.launch_sees(uuid), crm_private.launch_can(uuid), crm_private.launch_start(uuid, date, text), crm_private.launch_step_set(uuid, boolean, text), crm_private.launch_stop(uuid, text),
  crm.launch_scorecard(uuid), crm.launch_start(uuid, date, text), crm.launch_step_set(uuid, boolean, text), crm.launch_stop(uuid, text) to authenticated, service_role;
grant execute on function crm_private.launch_daily() to service_role;
