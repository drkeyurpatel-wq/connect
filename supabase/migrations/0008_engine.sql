-- Phase 0, slice 4: journey definitions, stage rules, tasks, target times, escalation, notification queue.
-- Touches nothing in public. Turns on the pg_cron extension (its own schema, cron).
-- Rollback: select cron.unschedule('crm-target-sweep'); select cron.unschedule('crm-event-partition');
--           drop trigger event_process on crm.event; drop the tables and functions created below.

-- ---------------------------------------------------------------- configuration

create table crm.sla_policy (
  id uuid primary key default gen_random_uuid(),
  centre_id uuid references crm.centre (id),
  code text not null unique,
  name text not null,
  target_minutes int not null check (target_minutes > 0),
  warn_percent int not null default 75 check (warn_percent between 1 and 99),
  active boolean not null default true,
  display_order int not null default 0,
  created_at timestamptz not null default now(),
  created_by uuid references crm.staff (id),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
comment on table crm.sla_policy is 'Target time for a kind of work. Amber at warn_percent of the time, red when the time is up.';

create table crm.sla_escalation_level (
  id uuid primary key default gen_random_uuid(),
  centre_id uuid references crm.centre (id),
  sla_policy_id uuid not null references crm.sla_policy (id),
  level int not null check (level between 1 and 3),
  after_minutes int not null check (after_minutes >= 0),
  to_role_id uuid not null references crm.role (id),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  created_by uuid references crm.staff (id),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  unique (sla_policy_id, level)
);
comment on column crm.sla_escalation_level.after_minutes is 'Minutes after the target time is missed.';

create table crm.task_type (
  id uuid primary key default gen_random_uuid(),
  centre_id uuid references crm.centre (id),
  code text not null unique,
  name text not null,
  owner_role_id uuid not null references crm.role (id),
  sla_policy_id uuid references crm.sla_policy (id),
  active boolean not null default true,
  display_order int not null default 0,
  created_at timestamptz not null default now(),
  created_by uuid references crm.staff (id),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create table crm.journey_definition (
  id uuid primary key default gen_random_uuid(),
  centre_id uuid references crm.centre (id),
  code text not null unique,
  name text not null,
  subject_type text not null,
  start_event_name text not null,
  is_training boolean not null default false,
  active boolean not null default true,
  version int not null default 1,
  created_at timestamptz not null default now(),
  created_by uuid references crm.staff (id),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create table crm.stage (
  id uuid primary key default gen_random_uuid(),
  centre_id uuid references crm.centre (id),
  journey_definition_id uuid not null references crm.journey_definition (id),
  code text not null,
  name text not null,
  display_order int not null default 0,
  is_start boolean not null default false,
  is_end boolean not null default false,
  created_at timestamptz not null default now(),
  created_by uuid references crm.staff (id),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  unique (journey_definition_id, code)
);
create unique index stage_one_start_idx on crm.stage (journey_definition_id) where is_start and deleted_at is null;

create table crm.stage_rule (
  id uuid primary key default gen_random_uuid(),
  centre_id uuid references crm.centre (id),
  journey_definition_id uuid not null references crm.journey_definition (id),
  on_event_name text not null,
  from_stage_id uuid references crm.stage (id),
  when_task_type_id uuid references crm.task_type (id),
  to_stage_id uuid not null references crm.stage (id),
  active boolean not null default true,
  display_order int not null default 0,
  created_at timestamptz not null default now(),
  created_by uuid references crm.staff (id),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
comment on table crm.stage_rule is 'When this event arrives, move the journey to to_stage. from_stage empty means from any stage.';
create index stage_rule_lookup_idx on crm.stage_rule (journey_definition_id, on_event_name);

create table crm.automation_rule (
  id uuid primary key default gen_random_uuid(),
  centre_id uuid references crm.centre (id),
  journey_definition_id uuid references crm.journey_definition (id),
  on_event_name text not null,
  when_stage_id uuid references crm.stage (id),
  action text not null check (action in ('create_task', 'complete_task', 'cancel_tasks', 'queue_notification')),
  task_type_id uuid references crm.task_type (id),
  channel text check (channel in ('app', 'whatsapp', 'sms', 'email')),
  template_code text,
  to_role_id uuid references crm.role (id),
  active boolean not null default true,
  display_order int not null default 0,
  created_at timestamptz not null default now(),
  created_by uuid references crm.staff (id),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  check (
    (action in ('create_task', 'complete_task') and task_type_id is not null)
    or (action = 'queue_notification' and channel is not null and template_code is not null and to_role_id is not null)
    or action = 'cancel_tasks')
);
comment on table crm.automation_rule is 'When this event arrives (and the journey is in when_stage, if set), do the action. journey.started, journey.stage.changed and journey.ended can be used as the event.';
create index automation_rule_lookup_idx on crm.automation_rule (on_event_name);

-- ---------------------------------------------------------------- running data

create table crm.journey_instance (
  id uuid primary key default gen_random_uuid(),
  centre_id uuid not null references crm.centre (id),
  journey_definition_id uuid not null references crm.journey_definition (id),
  person_id uuid references crm.person (id),
  subject_type text not null,
  subject_id uuid not null,
  stage_id uuid not null references crm.stage (id),
  stage_entered_at timestamptz not null default now(),
  started_at timestamptz not null default now(),
  ended_at timestamptz,
  end_code text,
  created_at timestamptz not null default now(),
  created_by uuid references crm.staff (id),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create unique index journey_instance_one_open_idx on crm.journey_instance (journey_definition_id, subject_type, subject_id)
  where ended_at is null;
create index journey_instance_subject_idx on crm.journey_instance (subject_type, subject_id);
create index journey_instance_person_idx on crm.journey_instance (person_id);
create index journey_instance_centre_idx on crm.journey_instance (centre_id, stage_id);

create table crm.task (
  id uuid primary key default gen_random_uuid(),
  centre_id uuid not null references crm.centre (id),
  task_type_id uuid not null references crm.task_type (id),
  title text not null,
  person_id uuid references crm.person (id),
  journey_instance_id uuid references crm.journey_instance (id),
  subject_type text,
  subject_id uuid,
  owner_role_id uuid not null references crm.role (id),
  owner_staff_id uuid references crm.staff (id),
  sla_policy_id uuid references crm.sla_policy (id),
  started_at timestamptz not null default now(),
  warn_at timestamptz,
  due_at timestamptz,
  warned_at timestamptz,
  missed_at timestamptz,
  status text not null default 'open' check (status in ('open', 'done', 'cancelled')),
  escalation_level int not null default 0,
  completed_at timestamptz,
  completed_by uuid references crm.staff (id),
  in_time boolean,
  note text,
  cancel_reason text,
  source_event_id uuid,
  created_at timestamptz not null default now(),
  created_by uuid references crm.staff (id),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
comment on table crm.task is 'The one work-item table behind every queue.';
create index task_queue_idx on crm.task (centre_id, owner_role_id, status, due_at);
create index task_owner_idx on crm.task (owner_staff_id, status);
create index task_person_idx on crm.task (person_id);
create index task_subject_idx on crm.task (subject_type, subject_id);
create index task_instance_idx on crm.task (journey_instance_id);
create index task_open_due_idx on crm.task (due_at) where status = 'open';

create table crm.escalation (
  id uuid primary key default gen_random_uuid(),
  centre_id uuid not null references crm.centre (id),
  task_id uuid not null references crm.task (id),
  level int not null,
  to_role_id uuid not null references crm.role (id),
  raised_at timestamptz not null default now(),
  closed_at timestamptz,
  closed_by uuid references crm.staff (id),
  closing_note text,
  created_at timestamptz not null default now(),
  created_by uuid references crm.staff (id),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  unique (task_id, level),
  check (closed_at is null or nullif(btrim(closing_note), '') is not null)
);
create index escalation_open_idx on crm.escalation (centre_id, to_role_id) where closed_at is null;

create table crm.notification (
  id uuid primary key default gen_random_uuid(),
  centre_id uuid not null references crm.centre (id),
  person_id uuid references crm.person (id),
  to_staff_id uuid references crm.staff (id),
  to_role_id uuid references crm.role (id),
  channel text not null check (channel in ('app', 'whatsapp', 'sms', 'email')),
  template_code text not null,
  payload jsonb not null default '{}'::jsonb,
  status text not null default 'queued' check (status in ('queued', 'sent', 'failed', 'read')),
  attempts int not null default 0,
  next_attempt_at timestamptz not null default now(),
  sent_at timestamptz,
  task_id uuid references crm.task (id),
  escalation_id uuid references crm.escalation (id),
  created_at timestamptz not null default now(),
  created_by uuid references crm.staff (id),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index notification_queue_idx on crm.notification (status, next_attempt_at);
create index notification_to_idx on crm.notification (centre_id, to_role_id, status);
create index notification_person_idx on crm.notification (person_id);

-- ---------------------------------------------------------------- security

do $$
declare t text;
begin
  foreach t in array array['sla_policy','sla_escalation_level','task_type','journey_definition','stage','stage_rule','automation_rule'] loop
    execute format('create trigger %I before update on crm.%I for each row execute function crm_private.touch_updated_at()', t || '_touch', t);
    execute format('alter table crm.%I enable row level security', t);
    execute format('create policy %I on crm.%I for select to authenticated using ((select crm_private.current_staff_id()) is not null)', t || '_read', t);
    execute format('create policy %I on crm.%I for insert to authenticated with check (crm_private.can(''journey.manage'', centre_id))', t || '_add', t);
    execute format('create policy %I on crm.%I for update to authenticated using (crm_private.can(''journey.manage'', centre_id)) with check (crm_private.can(''journey.manage'', centre_id))', t || '_change', t);
  end loop;
  -- Running data is read by centre and changed only through the functions below.
  foreach t in array array['journey_instance','task','escalation','notification'] loop
    execute format('create trigger %I before update on crm.%I for each row execute function crm_private.touch_updated_at()', t || '_touch', t);
    execute format('alter table crm.%I enable row level security', t);
    execute format('revoke insert, update, delete on crm.%I from authenticated', t);
    execute format('create policy %I on crm.%I for select to authenticated using (crm_private.sees_centre(centre_id))', t || '_read', t);
  end loop;
end $$;
select crm_private.attach_audit();

insert into crm.permission (code, name, permission_group, display_order)
values ('journey.override', 'Move a patient to another stage by hand', 'admin', 13)
on conflict (code) do nothing;
insert into crm.role_permission (role_id, permission_id)
select r.id, p.id from crm.role r, crm.permission p
where r.code in ('cmd', 'unit_head', 'medical_director') and p.code = 'journey.override'
  and not exists (select 1 from crm.role_permission x where x.role_id = r.id and x.permission_id = p.id);

create function crm_private.has_role(p_role uuid, p_centre uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from crm.staff_role sr
    where sr.staff_id = crm_private.current_staff_id() and sr.active and sr.deleted_at is null
      and sr.role_id = p_role and (sr.centre_id is null or sr.centre_id = p_centre))
$$;

-- ---------------------------------------------------------------- engine

create function crm_private.queue_notification(
  p_centre uuid, p_channel text, p_template text, p_to_role uuid, p_to_staff uuid, p_person uuid,
  p_task uuid, p_escalation uuid, p_payload jsonb, p_correlation uuid, p_causation uuid
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  insert into crm.notification (centre_id, person_id, to_staff_id, to_role_id, channel, template_code, payload, task_id, escalation_id)
  values (p_centre, p_person, p_to_staff, p_to_role, p_channel, p_template, coalesce(p_payload, '{}'::jsonb), p_task, p_escalation)
  returning id into v_id;
  perform crm_private.write_event('notification.queued', p_centre, 'notification', v_id,
    jsonb_build_object('notification_id', v_id, 'channel', p_channel, 'template_code', p_template),
    p_person, null, null, p_correlation, p_causation, 'engine', 'engine');
  return v_id;
end $$;

create function crm_private.create_task(
  p_task_type uuid, p_centre uuid, p_person uuid, p_instance uuid, p_subject_type text, p_subject_id uuid,
  p_event uuid, p_correlation uuid
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_tt record; v_id uuid; v_due timestamptz; v_warn timestamptz;
begin
  select tt.id, tt.code, tt.name, tt.owner_role_id, tt.sla_policy_id, sp.target_minutes, sp.warn_percent, r.code as role_code
  into v_tt
  from crm.task_type tt
  join crm.role r on r.id = tt.owner_role_id
  left join crm.sla_policy sp on sp.id = tt.sla_policy_id and sp.active and sp.deleted_at is null
  where tt.id = p_task_type;
  if v_tt.id is null then
    raise exception 'Task type not found';
  end if;
  if v_tt.target_minutes is not null then
    v_due := now() + make_interval(mins => v_tt.target_minutes);
    v_warn := now() + make_interval(secs => v_tt.target_minutes * 60.0 * v_tt.warn_percent / 100);
  end if;
  insert into crm.task (centre_id, task_type_id, title, person_id, journey_instance_id, subject_type, subject_id,
                        owner_role_id, sla_policy_id, warn_at, due_at, source_event_id)
  values (p_centre, v_tt.id, v_tt.name, p_person, p_instance, p_subject_type, p_subject_id,
          v_tt.owner_role_id, case when v_tt.target_minutes is not null then v_tt.sla_policy_id end, v_warn, v_due, p_event)
  returning id into v_id;
  perform crm_private.write_event('task.created', p_centre, 'task', v_id,
    jsonb_build_object('task_id', v_id, 'task_type', v_tt.code, 'task_type_id', v_tt.id, 'owner_role', v_tt.role_code, 'due_at', v_due),
    p_person, null, null, p_correlation, p_event, 'engine', 'engine');
  return v_id;
end $$;

-- Closes one open task as done or cancelled and writes the event. p_source 'engine' when a rule did it.
create function crm_private.finish_task(
  p_task uuid, p_status text, p_note text, p_source text, p_correlation uuid, p_causation uuid
) returns boolean
language plpgsql security definer set search_path = '' as $$
declare v_t crm.task; v_code text;
begin
  update crm.task set
    status = p_status,
    completed_at = now(),
    completed_by = crm_private.current_staff_id(),
    in_time = case when p_status = 'done' then (due_at is null or now() <= due_at) end,
    note = case when p_status = 'done' then p_note else note end,
    cancel_reason = case when p_status = 'cancelled' then p_note end
  where id = p_task and status = 'open'
  returning * into v_t;
  if v_t.id is null then
    return false;
  end if;
  select code into v_code from crm.task_type where id = v_t.task_type_id;
  if p_status = 'done' then
    perform crm_private.write_event('task.completed', v_t.centre_id, 'task', v_t.id,
      jsonb_build_object('task_id', v_t.id, 'task_type', v_code, 'task_type_id', v_t.task_type_id, 'in_time', v_t.in_time,
                         'seconds_taken', extract(epoch from now() - v_t.started_at)::int),
      v_t.person_id, null, null, p_correlation, p_causation, p_source, case when p_source = 'engine' then 'engine' end);
  else
    perform crm_private.write_event('task.cancelled', v_t.centre_id, 'task', v_t.id,
      jsonb_build_object('task_id', v_t.id, 'task_type', v_code, 'reason', p_note),
      v_t.person_id, null, null, p_correlation, p_causation, p_source, case when p_source = 'engine' then 'engine' end);
  end if;
  return true;
end $$;

-- Runs the automation rules for one event name. p_def empty runs the rules that belong to no journey.
create function crm_private.run_automations(
  p_event_name text, p_centre uuid, p_def uuid, p_instance uuid, p_stage uuid, p_person uuid,
  p_subject_type text, p_subject_id uuid, p_event uuid, p_correlation uuid
) returns void
language plpgsql security definer set search_path = '' as $$
declare r record; t record;
begin
  for r in
    select a.* from crm.automation_rule a
    where a.on_event_name = p_event_name and a.active and a.deleted_at is null
      and (a.centre_id is null or a.centre_id = p_centre)
      and a.journey_definition_id is not distinct from p_def
      and (a.when_stage_id is null or a.when_stage_id = p_stage)
    order by a.display_order, a.created_at
  loop
    if r.action = 'create_task' then
      perform crm_private.create_task(r.task_type_id, p_centre, p_person, p_instance, p_subject_type, p_subject_id, p_event, p_correlation);
    elsif r.action in ('complete_task', 'cancel_tasks') then
      for t in
        select k.id from crm.task k
        where k.status = 'open'
          and (r.action = 'cancel_tasks' or k.task_type_id = r.task_type_id)
          and ((p_instance is not null and k.journey_instance_id = p_instance)
               or (p_instance is null and k.subject_type = p_subject_type and k.subject_id = p_subject_id))
      loop
        perform crm_private.finish_task(t.id, case when r.action = 'complete_task' then 'done' else 'cancelled' end,
          case when r.action = 'cancel_tasks' then 'No longer needed' end, 'engine', p_correlation, p_event);
      end loop;
    elsif r.action = 'queue_notification' then
      perform crm_private.queue_notification(p_centre, r.channel, r.template_code, r.to_role_id, null, p_person, null, null,
        jsonb_build_object('event', p_event_name, 'journey_instance_id', p_instance), p_correlation, p_event);
    end if;
  end loop;
end $$;

-- Moves a journey to a stage, writes the events and runs the rules for entering it.
create function crm_private.move_stage(
  p_instance uuid, p_to_stage uuid, p_rule uuid, p_override_reason text, p_event uuid, p_correlation uuid
) returns void
language plpgsql security definer set search_path = '' as $$
declare v_i crm.journey_instance; v_from crm.stage; v_to crm.stage; v_ev uuid;
begin
  select * into v_i from crm.journey_instance where id = p_instance for update;
  select * into v_from from crm.stage where id = v_i.stage_id;
  select * into v_to from crm.stage where id = p_to_stage and journey_definition_id = v_i.journey_definition_id and deleted_at is null;
  if v_to.id is null then
    raise exception 'That stage is not part of this journey';
  end if;
  update crm.journey_instance set stage_id = v_to.id, stage_entered_at = now(),
    ended_at = case when v_to.is_end then now() end, end_code = case when v_to.is_end then v_to.code end
  where id = p_instance;

  if p_override_reason is not null then
    v_ev := crm_private.write_event('journey.stage.overridden', v_i.centre_id, 'journey_instance', v_i.id,
      jsonb_build_object('from_stage_code', v_from.code, 'to_stage_code', v_to.code),
      v_i.person_id, null, null, p_correlation, p_event, 'engine', 'staff', null, null, null, p_override_reason);
  else
    v_ev := crm_private.write_event('journey.stage.changed', v_i.centre_id, 'journey_instance', v_i.id,
      jsonb_build_object('from_stage_code', v_from.code, 'to_stage_code', v_to.code, 'rule_id', p_rule),
      v_i.person_id, null, null, p_correlation, p_event, 'engine', 'engine');
  end if;
  perform crm_private.run_automations('journey.stage.changed', v_i.centre_id, v_i.journey_definition_id, v_i.id, v_to.id,
    v_i.person_id, v_i.subject_type, v_i.subject_id, v_ev, coalesce(p_correlation, v_ev));
  if v_to.is_end then
    v_ev := crm_private.write_event('journey.ended', v_i.centre_id, 'journey_instance', v_i.id,
      jsonb_build_object('end_code', v_to.code), v_i.person_id, null, null, p_correlation, p_event, 'engine', 'engine');
    perform crm_private.run_automations('journey.ended', v_i.centre_id, v_i.journey_definition_id, v_i.id, v_to.id,
      v_i.person_id, v_i.subject_type, v_i.subject_id, v_ev, coalesce(p_correlation, v_ev));
  end if;
end $$;

-- Runs once for every event that did not come from the engine itself.
create function crm_private.process_event() returns trigger
language plpgsql security definer set search_path = '' as $$
declare d record; i record; v_rule crm.stage_rule; v_id uuid; v_ev uuid;
begin
  if new.source = 'engine' then
    return null;
  end if;

  -- Start a journey when its start event arrives and none is open for this subject.
  for d in
    select jd.id, s.id as start_stage_id, s.code as start_code
    from crm.journey_definition jd
    join crm.stage s on s.journey_definition_id = jd.id and s.is_start and s.deleted_at is null
    where jd.start_event_name = new.name and jd.subject_type = new.subject_type
      and jd.active and jd.deleted_at is null
      and (jd.centre_id is null or jd.centre_id = new.centre_id)
      and not exists (select 1 from crm.journey_instance x
                      where x.journey_definition_id = jd.id and x.subject_type = new.subject_type
                        and x.subject_id = new.subject_id and x.ended_at is null)
  loop
    insert into crm.journey_instance (centre_id, journey_definition_id, person_id, subject_type, subject_id, stage_id, created_by)
    values (new.centre_id, d.id, new.person_id, new.subject_type, new.subject_id, d.start_stage_id, crm_private.current_staff_id())
    returning id into v_id;
    v_ev := crm_private.write_event('journey.started', new.centre_id, 'journey_instance', v_id,
      jsonb_build_object('journey_definition_id', d.id, 'stage_code', d.start_code),
      new.person_id, new.health1_id, null, new.correlation_id, new.id, 'engine', 'engine');
    perform crm_private.run_automations('journey.started', new.centre_id, d.id, v_id, d.start_stage_id,
      new.person_id, new.subject_type, new.subject_id, v_ev, new.correlation_id);
  end loop;

  -- Open journeys this event belongs to: same subject, the journey of the task it is about, or named in the payload.
  for i in
    select ji.* from crm.journey_instance ji
    where ji.ended_at is null and ji.deleted_at is null
      and ((ji.subject_type = new.subject_type and ji.subject_id = new.subject_id)
           or (new.subject_type = 'task' and ji.id = (select k.journey_instance_id from crm.task k where k.id = new.subject_id))
           or ji.id::text = new.payload ->> 'journey_instance_id')
  loop
    select sr.* into v_rule from crm.stage_rule sr
    where sr.journey_definition_id = i.journey_definition_id and sr.on_event_name = new.name
      and sr.active and sr.deleted_at is null
      and (sr.centre_id is null or sr.centre_id = new.centre_id)
      and (sr.from_stage_id is null or sr.from_stage_id = i.stage_id)
      and (sr.when_task_type_id is null or sr.when_task_type_id::text = new.payload ->> 'task_type_id')
    order by sr.display_order, sr.created_at
    limit 1;
    if v_rule.id is not null and v_rule.to_stage_id <> i.stage_id then
      perform crm_private.move_stage(i.id, v_rule.to_stage_id, v_rule.id, null, new.id, new.correlation_id);
    end if;
    perform crm_private.run_automations(new.name, new.centre_id, i.journey_definition_id, i.id,
      (select stage_id from crm.journey_instance where id = i.id),
      i.person_id, i.subject_type, i.subject_id, new.id, new.correlation_id);
  end loop;

  perform crm_private.run_automations(new.name, new.centre_id, null, null, null,
    new.person_id, new.subject_type, new.subject_id, new.id, new.correlation_id);
  return null;
end $$;

create trigger event_process after insert on crm.event
  for each row execute function crm_private.process_event();

-- Turns steps amber and red and moves late ones up the chain. Runs every minute.
create function crm_private.sla_sweep() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare t record; v_esc uuid; v_ev uuid; n_warn int := 0; n_miss int := 0; n_esc int := 0;
begin
  for t in
    select * from crm.task where status = 'open' and warned_at is null and missed_at is null and warn_at <= now() and due_at > now()
    for update skip locked
  loop
    update crm.task set warned_at = now() where id = t.id;
    perform crm_private.write_event('target.warned', t.centre_id, 'task', t.id,
      jsonb_build_object('task_id', t.id, 'sla_policy_id', t.sla_policy_id), t.person_id, null, null, null, null, 'engine', 'engine');
    n_warn := n_warn + 1;
  end loop;

  for t in
    select * from crm.task where status = 'open' and missed_at is null and due_at <= now()
    for update skip locked
  loop
    update crm.task set missed_at = now() where id = t.id;
    perform crm_private.write_event('target.missed', t.centre_id, 'task', t.id,
      jsonb_build_object('task_id', t.id, 'sla_policy_id', t.sla_policy_id, 'late_seconds', extract(epoch from now() - t.due_at)::int),
      t.person_id, null, null, null, null, 'engine', 'engine');
    n_miss := n_miss + 1;
  end loop;

  for t in
    select k.id, k.centre_id, k.person_id, k.title, l.level, l.to_role_id, r.code as role_code
    from crm.task k
    join crm.sla_escalation_level l on l.sla_policy_id = k.sla_policy_id and l.level = k.escalation_level + 1
      and l.active and l.deleted_at is null
    join crm.role r on r.id = l.to_role_id
    where k.status = 'open' and k.due_at + make_interval(mins => l.after_minutes) <= now()
    for update of k skip locked
  loop
    insert into crm.escalation (centre_id, task_id, level, to_role_id)
    values (t.centre_id, t.id, t.level, t.to_role_id) returning id into v_esc;
    update crm.task set escalation_level = t.level where id = t.id;
    v_ev := crm_private.write_event('escalation.raised', t.centre_id, 'task', t.id,
      jsonb_build_object('escalation_id', v_esc, 'task_id', t.id, 'level', t.level, 'to_role', t.role_code),
      t.person_id, null, null, null, null, 'engine', 'engine');
    perform crm_private.queue_notification(t.centre_id, 'app', 'escalation_raised', t.to_role_id, null, t.person_id, t.id, v_esc,
      jsonb_build_object('title', t.title, 'level', t.level), v_ev, v_ev);
    n_esc := n_esc + 1;
  end loop;
  return jsonb_build_object('warned', n_warn, 'missed', n_miss, 'escalated', n_esc);
end $$;

-- ---------------------------------------------------------------- staff actions

create function crm_private.can_work_task(p_task uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from crm.task k
    where k.id = p_task and crm_private.sees_centre(k.centre_id)
      and (k.owner_staff_id = crm_private.current_staff_id()
           or crm_private.has_role(k.owner_role_id, k.centre_id)
           or crm_private.can('journey.manage', k.centre_id)
           or exists (select 1 from crm.escalation e
                      where e.task_id = k.id and e.closed_at is null and crm_private.has_role(e.to_role_id, k.centre_id))))
$$;

create function crm_private.task_complete(p_task uuid, p_note text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not crm_private.can_work_task(p_task) then
    raise exception 'This task is not on your list' using errcode = 'insufficient_privilege';
  end if;
  if not crm_private.finish_task(p_task, 'done', p_note, 'screen', null, null) then
    raise exception 'This task is already closed';
  end if;
end $$;

create function crm_private.task_assign(p_task uuid, p_staff uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_t crm.task;
begin
  if not crm_private.can_work_task(p_task) then
    raise exception 'This task is not on your list' using errcode = 'insufficient_privilege';
  end if;
  update crm.task set owner_staff_id = p_staff where id = p_task and status = 'open' returning * into v_t;
  if v_t.id is null then
    raise exception 'This task is already closed';
  end if;
  perform crm_private.write_event('task.assigned', v_t.centre_id, 'task', v_t.id,
    jsonb_build_object('task_id', v_t.id, 'owner_staff_id', p_staff), v_t.person_id);
end $$;

create function crm_private.escalation_close(p_escalation uuid, p_note text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_e crm.escalation; v_person uuid;
begin
  if nullif(btrim(p_note), '') is null then
    raise exception 'A note is required to close an escalation';
  end if;
  select * into v_e from crm.escalation where id = p_escalation and closed_at is null for update;
  if v_e.id is null then
    raise exception 'Escalation not found or already closed';
  end if;
  if not (crm_private.has_role(v_e.to_role_id, v_e.centre_id) or crm_private.can('journey.manage', v_e.centre_id)) then
    raise exception 'This escalation is not on your list' using errcode = 'insufficient_privilege';
  end if;
  update crm.escalation set closed_at = now(), closed_by = crm_private.current_staff_id(), closing_note = btrim(p_note)
  where id = v_e.id;
  select person_id into v_person from crm.task where id = v_e.task_id;
  perform crm_private.write_event('escalation.closed', v_e.centre_id, 'task', v_e.task_id,
    jsonb_build_object('escalation_id', v_e.id), v_person);
end $$;

create function crm_private.journey_override_stage(p_instance uuid, p_stage_code text, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_i crm.journey_instance; v_stage uuid;
begin
  if nullif(btrim(p_reason), '') is null then
    raise exception 'A reason is required';
  end if;
  select * into v_i from crm.journey_instance where id = p_instance and ended_at is null;
  if v_i.id is null then
    raise exception 'Journey not found or already ended';
  end if;
  if not crm_private.can('journey.override', v_i.centre_id) then
    raise exception 'You are not allowed to move a stage by hand' using errcode = 'insufficient_privilege';
  end if;
  select id into v_stage from crm.stage
  where journey_definition_id = v_i.journey_definition_id and code = p_stage_code and deleted_at is null;
  if v_stage is null then
    raise exception 'That stage is not part of this journey';
  end if;
  perform crm_private.move_stage(v_i.id, v_stage, null, btrim(p_reason), null, null);
end $$;

create function crm.task_complete(p_task uuid, p_note text default null) returns void
language sql set search_path = '' as $$ select crm_private.task_complete(p_task, p_note) $$;
create function crm.task_assign(p_task uuid, p_staff uuid) returns void
language sql set search_path = '' as $$ select crm_private.task_assign(p_task, p_staff) $$;
create function crm.escalation_close(p_escalation uuid, p_note text) returns void
language sql set search_path = '' as $$ select crm_private.escalation_close(p_escalation, p_note) $$;
create function crm.journey_override_stage(p_instance uuid, p_stage_code text, p_reason text) returns void
language sql set search_path = '' as $$ select crm_private.journey_override_stage(p_instance, p_stage_code, p_reason) $$;

-- How a staff action raises an event. Engine event names cannot be raised by hand.
create function crm.raise_event(
  p_name text, p_centre_id uuid, p_subject_type text, p_subject_id uuid,
  p_payload jsonb default '{}'::jsonb, p_person_id uuid default null, p_idempotency_key text default null
) returns uuid
language plpgsql set search_path = '' as $$
begin
  if not crm_private.sees_centre(p_centre_id) then
    raise exception 'You do not work at this centre' using errcode = 'insufficient_privilege';
  end if;
  if p_name ~ '^(journey|task|target|escalation|notification)\.' then
    raise exception 'This event is raised by the system only';
  end if;
  return crm_private.write_event(p_name, p_centre_id, p_subject_type, p_subject_id, p_payload, p_person_id,
    (select health1_id from crm.person where id = p_person_id), p_idempotency_key);
end $$;

-- Work list with the colour of each step.
create view crm.task_live with (security_invoker = true) as
  select k.*,
    tt.code as task_type_code,
    r.name as owner_role_name,
    case
      when k.status <> 'open' then 'closed'
      when k.due_at is not null and now() >= k.due_at then 'red'
      when k.warn_at is not null and now() >= k.warn_at then 'amber'
      else 'green'
    end as colour,
    case when k.status = 'open' and k.due_at is not null then extract(epoch from k.due_at - now())::int end as seconds_left
  from crm.task k
  join crm.task_type tt on tt.id = k.task_type_id
  join crm.role r on r.id = k.owner_role_id
  where k.deleted_at is null;

revoke execute on all functions in schema crm_private from public, anon;
revoke execute on all functions in schema crm from public, anon;
grant execute on all functions in schema crm to authenticated, service_role;
grant execute on function crm_private.has_role(uuid, uuid), crm_private.can_work_task(uuid),
  crm_private.task_complete(uuid, text), crm_private.task_assign(uuid, uuid),
  crm_private.escalation_close(uuid, text), crm_private.journey_override_stage(uuid, text, text)
  to authenticated, service_role;
grant execute on function crm_private.sla_sweep() to service_role;

-- ---------------------------------------------------------------- schedule

create extension if not exists pg_cron;
select cron.schedule('crm-target-sweep', '* * * * *', 'select crm_private.sla_sweep()');
select cron.schedule('crm-event-partition', '0 0 25 * *',
  $job$select crm_private.ensure_event_partition((now() + interval '1 month')::date)$job$);
