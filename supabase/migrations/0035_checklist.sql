-- Phase 2, slice 3: the pre-admission checklist. A template is picked by procedure, payer and centre when an admission
-- date is booked; each item has an owner role and a due time counted back from the admission date, and is a task on
-- that role's work list. Touches nothing in public.
-- Rollback: remove trigger admission_case_checklist, the functions and views below, then tables checklist_item,
--   checklist_instance, checklist_item_template, checklist_template; permission checklist.work; task type CHECKLIST_ITEM.

create table crm.checklist_template (
  id uuid primary key default gen_random_uuid(),
  centre_id uuid references crm.centre (id),
  code text not null unique,
  name text not null,
  procedure_id uuid references crm.procedure (id),
  payer_type text check (payer_type in ('cash', 'insurance', 'corporate', 'pmjay', 'other_scheme')),
  for_emergency boolean not null default false,
  version int not null default 1,
  active boolean not null default true
);
comment on table crm.checklist_template is 'A pre-admission checklist. The most specific active template wins: procedure, then payer, then centre. for_emergency marks the short list used for emergency and direct admissions.';

create table crm.checklist_item_template (
  id uuid primary key default gen_random_uuid(),
  centre_id uuid references crm.centre (id),
  checklist_template_id uuid not null references crm.checklist_template (id),
  group_code text not null check (group_code in ('identity', 'money', 'clinical', 'consent', 'theatre', 'room', 'instructions')),
  name text not null,
  owner_role_id uuid not null references crm.role (id),
  due_hours_before int not null default 24 check (due_hours_before between 0 and 720),
  only_payer_types text[],
  active boolean not null default true,
  display_order int not null default 0
);
comment on column crm.checklist_item_template.only_payer_types is 'Leave empty for every patient. Otherwise the item is added only when the case''s payer is one of these.';

create table crm.checklist_instance (
  id uuid primary key default gen_random_uuid(),
  centre_id uuid not null references crm.centre (id),
  admission_case_id uuid not null unique references crm.admission_case (id),
  checklist_template_id uuid not null references crm.checklist_template (id),
  template_version int not null,
  admit_on date not null,
  cleared_at timestamptz
);

create table crm.checklist_item (
  id uuid primary key default gen_random_uuid(),
  centre_id uuid not null references crm.centre (id),
  checklist_instance_id uuid not null references crm.checklist_instance (id),
  item_template_id uuid references crm.checklist_item_template (id),
  group_code text not null,
  name text not null,
  owner_role_id uuid not null references crm.role (id),
  due_hours_before int not null,
  due_at timestamptz not null,
  status text not null default 'pending' check (status in ('pending', 'done', 'waived', 'blocked')),
  note text,
  task_id uuid references crm.task (id),
  done_by uuid references crm.staff (id),
  done_at timestamptz,
  display_order int not null default 0
);

do $$
declare t text;
begin
  foreach t in array array['checklist_template', 'checklist_item_template', 'checklist_instance', 'checklist_item'] loop
    execute format('alter table crm.%I add column created_at timestamptz not null default now(), add column created_by uuid references crm.staff (id), add column updated_at timestamptz not null default now(), add column deleted_at timestamptz', t);
    execute format('create trigger %I before update on crm.%I for each row execute function crm_private.touch_updated_at()', t || '_touch', t);
    execute format('alter table crm.%I enable row level security', t);
  end loop;
  foreach t in array array['checklist_template', 'checklist_item_template'] loop
    execute format('create policy %I on crm.%I for select to authenticated using ((select crm_private.current_staff_id()) is not null)', t || '_read', t);
    execute format('create policy %I on crm.%I for insert to authenticated with check (crm_private.can(''journey.manage'', centre_id))', t || '_add', t);
    execute format('create policy %I on crm.%I for update to authenticated using (crm_private.can(''journey.manage'', centre_id)) with check (crm_private.can(''journey.manage'', centre_id))', t || '_change', t);
    execute format('revoke delete on crm.%I from authenticated', t);
  end loop;
  foreach t in array array['checklist_instance', 'checklist_item'] loop
    execute format('revoke insert, update, delete on crm.%I from authenticated', t);
    execute format('create policy %I on crm.%I for select to authenticated using (crm_private.can(''case.view'', centre_id) or crm_private.can(''checklist.work'', centre_id))', t || '_read', t);
  end loop;
end $$;
create index checklist_item_template_idx on crm.checklist_item_template (checklist_template_id, display_order);
create index checklist_item_instance_idx on crm.checklist_item (checklist_instance_id, display_order);
create index checklist_item_task_idx on crm.checklist_item (task_id);
create index checklist_item_open_idx on crm.checklist_item (centre_id, owner_role_id, due_at) where status in ('pending', 'blocked');
create index checklist_instance_admit_idx on crm.checklist_instance (centre_id, admit_on);
select crm_private.attach_audit();

insert into crm.permission (code, name, permission_group, display_order)
values ('checklist.work', 'Tick off pre-admission checklist items', 'general', 30)
on conflict (code) do nothing;
insert into crm.role_permission (role_id, permission_id)
select r.id, p.id from crm.role r, crm.permission p
where p.code = 'checklist.work' and r.code in ('counsellor', 'cashless_desk', 'patient_coordinator', 'consultant', 'ot_coordinator', 'room_coordinator', 'admission_desk', 'nursing_incharge', 'unit_head', 'medical_director', 'app_admin')
  and not exists (select 1 from crm.role_permission x where x.role_id = r.id and x.permission_id = p.id);

insert into crm.sla_policy (code, name, target_minutes, warn_percent)
values ('CHECKLIST_ITEM', 'Pre-admission item', 1440, 80)
on conflict (code) do nothing;
insert into crm.sla_escalation_level (sla_policy_id, level, after_minutes, to_role_id)
select sp.id, x.level, x.after, r.id
from crm.sla_policy sp, (values (1, 120, 'unit_head'), (2, 480, 'medical_director')) x(level, after, role_code) join crm.role r on r.code = x.role_code
where sp.code = 'CHECKLIST_ITEM'
on conflict (sla_policy_id, level) do nothing;
insert into crm.task_type (code, name, owner_role_id, sla_policy_id)
select 'CHECKLIST_ITEM', 'Pre-admission item', r.id, sp.id from crm.role r, crm.sla_policy sp
where r.code = 'counsellor' and sp.code = 'CHECKLIST_ITEM'
on conflict (code) do nothing;

-- The standard list, from section 7.1 of the plan. Hours are counted back from 8 am on the admission date.
insert into crm.checklist_template (code, name) values ('STANDARD', 'Planned admission')
on conflict (code) do nothing;
insert into crm.checklist_template (code, name, for_emergency) values ('EMERGENCY', 'Emergency or direct admission (short list)', true)
on conflict (code) do nothing;
insert into crm.checklist_item_template (checklist_template_id, group_code, name, owner_role_id, due_hours_before, only_payer_types, display_order)
select t.id, x.grp, x.name, r.id, x.hrs, x.payers, x.ord
from crm.checklist_template t
join (values
  ('STANDARD', 'identity', 'Photo ID and address proof collected', 'counsellor', 48, null::text[], 1),
  ('STANDARD', 'identity', 'Insurance card or policy, or corporate letter collected', 'counsellor', 48, array['insurance', 'corporate'], 2),
  ('STANDARD', 'identity', 'PMJAY card collected', 'counsellor', 48, array['pmjay'], 3),
  ('STANDARD', 'identity', 'Previous reports collected', 'counsellor', 48, null, 4),
  ('STANDARD', 'money', 'Estimate accepted by the patient', 'counsellor', 48, null, 10),
  ('STANDARD', 'money', 'Deposit collected or waived', 'counsellor', 24, array['cash'], 11),
  ('STANDARD', 'money', 'Payer confirmed', 'cashless_desk', 48, array['insurance', 'corporate', 'pmjay', 'other_scheme'], 12),
  ('STANDARD', 'money', 'Pre-authorisation or PMJAY approval asked for', 'cashless_desk', 48, array['insurance', 'corporate', 'pmjay', 'other_scheme'], 13),
  ('STANDARD', 'money', 'Pre-authorisation or PMJAY approval received', 'cashless_desk', 12, array['insurance', 'corporate', 'pmjay', 'other_scheme'], 14),
  ('STANDARD', 'clinical', 'Tests before the procedure ordered and reported', 'patient_coordinator', 24, null, 20),
  ('STANDARD', 'clinical', 'Fitness from the physician (and heart doctor where needed)', 'patient_coordinator', 24, null, 21),
  ('STANDARD', 'clinical', 'Pre-anaesthesia check-up done', 'patient_coordinator', 24, null, 22),
  ('STANDARD', 'clinical', 'Blood arranged, where needed', 'patient_coordinator', 24, null, 23),
  ('STANDARD', 'clinical', 'Medicines to stop (such as blood thinners) told with dates', 'consultant', 72, null, 24),
  ('STANDARD', 'consent', 'Procedure and anaesthesia consent signed', 'consultant', 12, null, 30),
  ('STANDARD', 'consent', 'High-risk consent and implant choice signed, where needed', 'consultant', 12, null, 31),
  ('STANDARD', 'consent', 'Expected stay and visitor rules explained', 'counsellor', 24, null, 32),
  ('STANDARD', 'theatre', 'Theatre or cath lab slot booked', 'ot_coordinator', 48, null, 40),
  ('STANDARD', 'theatre', 'Surgeon and anaesthetist confirmed', 'ot_coordinator', 24, null, 41),
  ('STANDARD', 'theatre', 'Implant and special items confirmed with stores', 'ot_coordinator', 24, null, 42),
  ('STANDARD', 'theatre', 'Special equipment booked and ICU bed held, where needed', 'ot_coordinator', 24, null, 43),
  ('STANDARD', 'room', 'Room type confirmed and bed held', 'room_coordinator', 24, null, 50),
  ('STANDARD', 'room', 'Special needs noted (attendant, diet, wheelchair, interpreter)', 'room_coordinator', 24, null, 51),
  ('STANDARD', 'instructions', 'Fasting time, what to bring, arrival time and gate sent to the patient', 'counsellor', 14, null, 60),
  ('EMERGENCY', 'identity', 'Photo ID collected', 'admission_desk', 0, null, 1),
  ('EMERGENCY', 'money', 'Payer confirmed and deposit or approval started', 'cashless_desk', 0, null, 2),
  ('EMERGENCY', 'consent', 'Consent signed', 'consultant', 0, null, 3),
  ('EMERGENCY', 'room', 'Bed given', 'room_coordinator', 0, null, 4)
) as x(tpl, grp, name, role_code, hrs, payers, ord) on x.tpl = t.code
join crm.role r on r.code = x.role_code
where not exists (select 1 from crm.checklist_item_template i where i.checklist_template_id = t.id);

-- When an item is due: so many hours before 8 am India time on the admission date, and never sooner than 2 hours from now.
create function crm_private.checklist_due(p_admit_on date, p_hours int) returns timestamptz
language sql stable set search_path = '' as $$
  select greatest(((p_admit_on + time '08:00') at time zone 'Asia/Kolkata') - make_interval(hours => p_hours), now() + interval '2 hours')
$$;

-- Starts the checklist for a case with an admission date, or moves the due times when the date changes.
create function crm_private.checklist_sync(p_case uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare c crm.admission_case; i crm.checklist_instance; t crm.checklist_template; it record; v_tt uuid; v_task uuid; v_item uuid; v_due timestamptz; v_h1 text; v_n int := 0;
begin
  select * into c from crm.admission_case where id = p_case;
  if c.id is null or c.planned_admission_on is null or c.closed_at is not null then
    return null;
  end if;
  select * into i from crm.checklist_instance where admission_case_id = c.id and deleted_at is null;
  if i.id is not null then
    if i.admit_on is distinct from c.planned_admission_on then
      update crm.checklist_instance set admit_on = c.planned_admission_on where id = i.id;
      for it in select ci.id, ci.task_id, ci.due_hours_before from crm.checklist_item ci where ci.checklist_instance_id = i.id and ci.status in ('pending', 'blocked') loop
        v_due := crm_private.checklist_due(c.planned_admission_on, it.due_hours_before);
        update crm.checklist_item set due_at = v_due where id = it.id;
        update crm.task set due_at = v_due, warn_at = v_due - interval '4 hours', missed_at = null, warned_at = null where id = it.task_id and status = 'open';
      end loop;
    end if;
    return i.id;
  end if;

  select tpl.* into t from crm.checklist_template tpl
  where tpl.active and tpl.deleted_at is null and tpl.for_emergency = (c.urgency = 'emergency')
    and (tpl.procedure_id is null or tpl.procedure_id = c.procedure_id) and (tpl.payer_type is null or tpl.payer_type = c.payer_type)
    and (tpl.centre_id is null or tpl.centre_id = c.centre_id)
  order by (tpl.procedure_id is not null) desc, (tpl.payer_type is not null) desc, (tpl.centre_id is not null) desc, tpl.created_at limit 1;
  if t.id is null then
    return null;
  end if;
  insert into crm.checklist_instance (centre_id, admission_case_id, checklist_template_id, template_version, admit_on, created_by)
  values (c.centre_id, c.id, t.id, t.version, c.planned_admission_on, crm_private.current_staff_id())
  returning * into i;
  select id into v_tt from crm.task_type where code = 'CHECKLIST_ITEM' and active and deleted_at is null;
  for it in select x.* from crm.checklist_item_template x
            where x.checklist_template_id = t.id and x.active and x.deleted_at is null
              and (x.only_payer_types is null or c.payer_type = any (x.only_payer_types))
            order by x.display_order, x.name loop
    v_due := crm_private.checklist_due(c.planned_admission_on, it.due_hours_before);
    insert into crm.checklist_item (centre_id, checklist_instance_id, item_template_id, group_code, name, owner_role_id, due_hours_before, due_at, display_order)
    values (c.centre_id, i.id, it.id, it.group_code, it.name, it.owner_role_id, it.due_hours_before, v_due, it.display_order)
    returning id into v_item;
    if v_tt is not null then
      v_task := crm_private.create_task(v_tt, c.centre_id, c.person_id, null, 'checklist_item', v_item, null, null);
      update crm.task set title = it.name, owner_role_id = it.owner_role_id, due_at = v_due, warn_at = v_due - interval '4 hours',
        owner_staff_id = case when it.owner_role_id = (select id from crm.role where code = 'counsellor') then c.counsellor_staff_id end
      where id = v_task;
      update crm.checklist_item set task_id = v_task where id = v_item;
    end if;
    v_n := v_n + 1;
  end loop;
  select health1_id into v_h1 from crm.person where id = c.person_id;
  perform crm_private.write_event('checklist.started', c.centre_id, 'admission_case', c.id,
    jsonb_build_object('admission_case_id', c.id, 'checklist_instance_id', i.id, 'template_id', t.id, 'template_version', t.version, 'item_count', v_n),
    c.person_id, v_h1, null, null, null, 'engine', 'engine');
  return i.id;
end $$;

create function crm_private.admission_case_checklist() returns trigger
language plpgsql security definer set search_path = '' as $$
declare t record;
begin
  if new.planned_admission_on is not null and new.planned_admission_on is distinct from old.planned_admission_on then
    perform crm_private.checklist_sync(new.id);
  end if;
  if new.closed_at is not null and old.closed_at is null then
    -- A case that is closed needs no more checklist work.
    for t in select ci.task_id from crm.checklist_item ci join crm.checklist_instance i on i.id = ci.checklist_instance_id
             join crm.task k on k.id = ci.task_id and k.status = 'open' where i.admission_case_id = new.id loop
      perform crm_private.finish_task(t.task_id, 'cancelled', 'Case closed', 'engine', null, null);
    end loop;
  end if;
  return null;
end $$;
create trigger admission_case_checklist after update of planned_admission_on, closed_at on crm.admission_case
  for each row execute function crm_private.admission_case_checklist();

-- Ticks an item done, waives it (with a reason), marks it stuck (with a reason), or puts it back to pending.
create function crm_private.checklist_item_set(p_item uuid, p_status text, p_note text) returns void
language plpgsql security definer set search_path = '' as $$
declare ci crm.checklist_item; i crm.checklist_instance; c crm.admission_case; v_h1 text; v_note text := nullif(btrim(coalesce(p_note, '')), ''); v_left int; v_total int; v_ok int;
begin
  select * into ci from crm.checklist_item where id = p_item and deleted_at is null for update;
  if ci.id is null then
    raise exception 'Item not found';
  end if;
  if not crm_private.can('checklist.work', ci.centre_id) then
    raise exception 'You are not allowed to change checklist items at this centre' using errcode = 'insufficient_privilege';
  end if;
  select * into i from crm.checklist_instance where id = ci.checklist_instance_id;
  select * into c from crm.admission_case where id = i.admission_case_id;
  if c.closed_at is not null then
    raise exception 'This case is closed';
  end if;
  if p_status not in ('done', 'waived', 'blocked', 'pending') then
    raise exception 'Pick what happened with this item' using errcode = 'check_violation';
  end if;
  if p_status in ('waived', 'blocked') and v_note is null then
    raise exception 'Write the reason' using errcode = 'check_violation';
  end if;
  if p_status = ci.status then
    return;
  end if;
  update crm.checklist_item set status = p_status, note = case when p_status = 'pending' then null else coalesce(left(v_note, 300), note) end,
    done_by = case when p_status in ('done', 'waived') then crm_private.current_staff_id() end,
    done_at = case when p_status in ('done', 'waived') then now() end
  where id = ci.id;
  if p_status in ('done', 'waived') then
    perform crm_private.finish_task(ci.task_id, case when p_status = 'done' then 'done' else 'cancelled' end, coalesce(v_note, 'Done'), 'screen', null, null);
  elsif ci.status in ('done', 'waived') then
    update crm.task set status = 'open', completed_at = null, completed_by = null, in_time = null, cancel_reason = null where id = ci.task_id;
  end if;
  select health1_id into v_h1 from crm.person where id = c.person_id;
  if p_status <> 'pending' then
    perform crm_private.write_event('checklist.item.' || p_status, ci.centre_id, 'admission_case', c.id,
      jsonb_build_object('checklist_instance_id', i.id, 'item_id', ci.id, 'group_code', ci.group_code, 'reason', case when p_status <> 'done' then v_note end),
      c.person_id, v_h1, null, null, null, 'screen');
  end if;
  select count(*), count(*) filter (where status in ('done', 'waived')), count(*) filter (where status in ('pending', 'blocked'))
  into v_total, v_ok, v_left from crm.checklist_item where checklist_instance_id = i.id and deleted_at is null;
  if v_left = 0 and i.cleared_at is null then
    update crm.checklist_instance set cleared_at = now() where id = i.id;
    perform crm_private.write_event('preadmission.cleared', ci.centre_id, 'admission_case', c.id,
      jsonb_build_object('admission_case_id', c.id, 'checklist_instance_id', i.id, 'readiness_score', 100), c.person_id, v_h1, null, null, null, 'engine', 'engine');
  elsif v_left > 0 and i.cleared_at is not null then
    update crm.checklist_instance set cleared_at = null where id = i.id;
  end if;
end $$;

create function crm.checklist_item_set(p_item uuid, p_status text, p_note text default null) returns void
language sql set search_path = '' as $$ select crm_private.checklist_item_set(p_item, p_status, p_note) $$;

-- One row per case with a checklist: how ready it is and how many items are late or stuck.
create view crm.checklist_summary with (security_invoker = true) as
  select i.id as checklist_instance_id, i.admission_case_id, i.centre_id, i.admit_on, i.cleared_at,
    count(ci.id)::int as items_total,
    count(ci.id) filter (where ci.status in ('done', 'waived'))::int as items_ok,
    count(ci.id) filter (where ci.status = 'blocked')::int as items_blocked,
    count(ci.id) filter (where ci.status = 'pending' and ci.due_at <= now())::int as items_late,
    case when count(ci.id) = 0 then 100 else round(100.0 * count(ci.id) filter (where ci.status in ('done', 'waived')) / count(ci.id))::int end as readiness_percent
  from crm.checklist_instance i
  left join crm.checklist_item ci on ci.checklist_instance_id = i.id and ci.deleted_at is null
  where i.deleted_at is null
  group by i.id;

create view crm.checklist_item_live with (security_invoker = true) as
  select ci.id, ci.centre_id, ci.checklist_instance_id, i.admission_case_id, ci.group_code, ci.name, ci.owner_role_id, r.name as owner_role_name,
    ci.due_at, ci.status, ci.note, ci.done_at, s.full_name as done_by_name, ci.display_order,
    (ci.status = 'pending' and ci.due_at <= now()) as is_late
  from crm.checklist_item ci
  join crm.checklist_instance i on i.id = ci.checklist_instance_id
  join crm.role r on r.id = ci.owner_role_id
  left join crm.staff s on s.id = ci.done_by
  where ci.deleted_at is null;

revoke execute on function crm_private.checklist_due(date, int), crm_private.checklist_sync(uuid), crm_private.admission_case_checklist(),
  crm_private.checklist_item_set(uuid, text, text), crm.checklist_item_set(uuid, text, text) from public, anon;
grant execute on function crm_private.checklist_item_set(uuid, text, text), crm.checklist_item_set(uuid, text, text) to authenticated, service_role;
