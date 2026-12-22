-- Health-check plans: packages such as a basic, executive, women's, senior or heart check, each with its price, the tests in it,
-- the consultations included and who it suits. The desk books a check for a person on a date; on the day it goes
-- booked -> arrived -> tests done -> report reviewed -> done, or did not come / cancelled. The call centre gets a confirm call
-- the day before; when the tests are done the front desk gets "report ready: give it and book the review"; eleven months
-- after a check is done the call centre gets "call to book this year's health check".
-- Touches nothing in public.
-- Rollback: unschedule crm-health-check-daily; revoke execute on and remove the health_check_* functions; remove tables
-- crm.health_plan and crm.health_check; remove task types HC_CONFIRM, HC_REPORT, HC_REPEAT and their target times.

create table crm.health_plan (
  id uuid primary key default gen_random_uuid(),
  centre_id uuid references crm.centre (id),
  code text not null,
  name text not null,
  price_paise bigint not null check (price_paise >= 0),
  tests text not null,
  includes text,
  for_gender text not null default 'any' check (for_gender in ('any', 'female', 'male')),
  min_age int check (min_age between 0 and 120),
  minutes int not null default 180 check (minutes between 30 and 600),
  fasting boolean not null default true,
  active boolean not null default true,
  display_order int not null default 0,
  created_at timestamptz not null default now(),
  created_by uuid references crm.staff (id),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
comment on table crm.health_plan is 'A health-check package: price, tests (one per line), consultations included, and who it suits.';
create unique index health_plan_code_uq on crm.health_plan (code) where deleted_at is null;
create trigger health_plan_touch before update on crm.health_plan for each row execute function crm_private.touch_updated_at();
alter table crm.health_plan enable row level security;
create policy health_plan_read on crm.health_plan for select to authenticated using ((select crm_private.current_staff_id()) is not null);
create policy health_plan_add on crm.health_plan for insert to authenticated with check (crm_private.can('masters.manage', centre_id));
create policy health_plan_change on crm.health_plan for update to authenticated using (crm_private.can('masters.manage', centre_id)) with check (crm_private.can('masters.manage', centre_id));
grant select, insert, update on crm.health_plan to authenticated;

create table crm.health_check (
  id uuid primary key default gen_random_uuid(),
  centre_id uuid not null references crm.centre (id),
  person_id uuid not null references crm.person (id),
  plan_id uuid not null references crm.health_plan (id),
  plan_name text not null,
  price_paise bigint not null,
  corporate_account_id uuid references crm.corporate_account (id),
  booked_for date not null,
  arrive_at time not null default '08:00',
  status text not null default 'booked' check (status in ('booked', 'arrived', 'tests_done', 'reviewed', 'done', 'no_show', 'cancelled')),
  confirmed_at timestamptz,
  arrived_at timestamptz,
  tests_done_at timestamptz,
  reviewed_at timestamptz,
  done_at timestamptz,
  note text,
  created_at timestamptz not null default now(),
  created_by uuid references crm.staff (id),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
comment on table crm.health_check is 'One health check booked for a person on a day, with its steps.';
create index health_check_day_idx on crm.health_check (centre_id, booked_for);
create index health_check_person_idx on crm.health_check (person_id);
create trigger health_check_touch before update on crm.health_check for each row execute function crm_private.touch_updated_at();
alter table crm.health_check enable row level security;
create policy health_check_read on crm.health_check for select to authenticated using (crm_private.can('appointment.view', centre_id));
create policy health_check_own_scope on crm.health_check as restrictive for select to authenticated
  using ((select crm_private.own_consultant_id()) is null or person_id in (select crm_private.own_patient_ids()));
revoke insert, update, delete on crm.health_check from authenticated;
grant select on crm.health_check to authenticated;
select crm_private.attach_audit();

create or replace view crm.health_check_live with (security_invoker = true) as
  select h.id, h.centre_id, h.person_id, p.full_name, p.health1_id, p.gender, h.plan_id, h.plan_name, h.price_paise, h.corporate_account_id, ca.name as corporate_name,
    h.booked_for, h.arrive_at, h.status, h.confirmed_at, h.arrived_at, h.tests_done_at, h.reviewed_at, h.done_at, h.note, h.created_at
  from crm.health_check h join crm.person p on p.id = h.person_id left join crm.corporate_account ca on ca.id = h.corporate_account_id
  where h.deleted_at is null;
grant select on crm.health_check_live to authenticated;

insert into crm.sla_policy (code, name, target_minutes, warn_percent) values
  ('HC_CONFIRM_6H', 'Health check: confirm tomorrow''s check', 360, 75),
  ('HC_REPORT_24H', 'Health check: report ready, give it and book the review', 1440, 75),
  ('HC_REPEAT_7D', 'Health check: call to book this year''s check', 10080, 75)
on conflict (code) do nothing;
insert into crm.task_type (code, name, owner_role_id, sla_policy_id)
select x.code, x.name, r.id, sp.id from (values
  ('HC_CONFIRM', 'Call to confirm tomorrow''s health check (fasting, time)', 'call_centre_agent', 'HC_CONFIRM_6H'),
  ('HC_REPORT', 'Health check report ready: give it and book the doctor''s review', 'front_desk', 'HC_REPORT_24H'),
  ('HC_REPEAT', 'Call to book this year''s health check', 'call_centre_agent', 'HC_REPEAT_7D')) as x(code, name, role_code, policy)
join crm.role r on r.code = x.role_code join crm.sla_policy sp on sp.code = x.policy
where not exists (select 1 from crm.task_type t where t.code = x.code);

create or replace function crm_private.hc_close_tasks(p_check uuid, p_code text, p_status text, p_note text) returns void
language plpgsql security definer set search_path = '' as $$
declare tk record;
begin
  for tk in select t.id from crm.task t join crm.task_type tt on tt.id = t.task_type_id
            where (p_code is null or tt.code = p_code) and tt.code like 'HC\_%' and t.subject_type = 'health_check' and t.subject_id = p_check and t.status = 'open' and t.deleted_at is null loop
    perform crm_private.finish_task(tk.id, p_status, p_note, 'health-check', null, null);
  end loop;
end $$;

-- Book a check. p: person_id, plan_id, booked_for (date), arrive_at (HH:MM), corporate_account_id, note.
create or replace function crm_private.health_check_book(p jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare pe crm.person; pl crm.health_plan; v_day date := nullif(p ->> 'booked_for', '')::date; v_id uuid; v_centre uuid := nullif(p ->> 'centre_id', '')::uuid;
begin
  select * into pe from crm.person where id = nullif(p ->> 'person_id', '')::uuid and deleted_at is null and merged_into_id is null;
  if pe.id is null then raise exception 'Patient not found' using errcode = 'check_violation'; end if;
  v_centre := coalesce(v_centre, pe.centre_id);
  if not crm_private.can('appointment.manage', v_centre) then raise exception 'You are not allowed to book health checks here' using errcode = 'insufficient_privilege'; end if;
  select * into pl from crm.health_plan where id = nullif(p ->> 'plan_id', '')::uuid and active and deleted_at is null and (centre_id is null or centre_id = v_centre);
  if pl.id is null then raise exception 'Pick a health-check plan' using errcode = 'check_violation'; end if;
  if v_day is null or v_day < (now() at time zone 'Asia/Kolkata')::date then raise exception 'Pick today or a later day' using errcode = 'check_violation'; end if;
  if pl.for_gender <> 'any' and pe.gender is not null and pe.gender <> pl.for_gender then raise exception 'This plan is for % patients', pl.for_gender using errcode = 'check_violation'; end if;
  insert into crm.health_check (centre_id, person_id, plan_id, plan_name, price_paise, corporate_account_id, booked_for, arrive_at, note, created_by)
  values (v_centre, pe.id, pl.id, pl.name, pl.price_paise, nullif(p ->> 'corporate_account_id', '')::uuid, v_day, coalesce(nullif(p ->> 'arrive_at', '')::time, '08:00'),
    left(nullif(btrim(coalesce(p ->> 'note', '')), ''), 300), crm_private.current_staff_id()) returning id into v_id;
  -- Booked from a repeat reminder: that reminder is done.
  perform crm_private.hc_close_tasks(h.id, 'HC_REPEAT', 'done', 'Booked again') from crm.health_check h where h.person_id = pe.id and h.id <> v_id;
  perform crm_private.write_event('health_check.booked', v_centre, 'health_check', v_id,
    jsonb_build_object('health_check_id', v_id, 'plan', pl.code, 'booked_for', p ->> 'booked_for'), pe.id, pe.health1_id);
  return v_id;
end $$;

-- Steps: confirm, arrived, tests_done, reviewed, done, no_show, cancel (with a note), undo (arrived/no_show back to booked).
create or replace function crm_private.health_check_step(p_check uuid, p_step text, p_note text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare h crm.health_check; v_next text; v_note text := left(nullif(btrim(coalesce(p_note, '')), ''), 300);
begin
  select * into h from crm.health_check where id = p_check and deleted_at is null for update;
  if h.id is null then raise exception 'Health check not found' using errcode = 'check_violation'; end if;
  if not (crm_private.can('appointment.manage', h.centre_id) or (p_step = 'confirm' and crm_private.can('lead.work', h.centre_id))
          or (p_step = 'reviewed' and crm_private.can('opd.outcome', h.centre_id))) then
    raise exception 'You are not allowed to change this health check' using errcode = 'insufficient_privilege';
  end if;
  if p_step = 'confirm' then
    if h.status <> 'booked' then raise exception 'Only a booked check can be confirmed' using errcode = 'check_violation'; end if;
    update crm.health_check set confirmed_at = now(), note = coalesce(v_note, note) where id = h.id;
    perform crm_private.hc_close_tasks(h.id, 'HC_CONFIRM', 'done', coalesce(v_note, 'Confirmed'));
    perform crm_private.write_event('health_check.confirmed', h.centre_id, 'health_check', h.id, jsonb_build_object('health_check_id', h.id), h.person_id, (select health1_id from crm.person where id = h.person_id));
    return;
  end if;
  v_next := case
    when p_step = 'arrived' and h.status = 'booked' then 'arrived'
    when p_step = 'tests_done' and h.status = 'arrived' then 'tests_done'
    when p_step = 'reviewed' and h.status = 'tests_done' then 'reviewed'
    when p_step = 'done' and h.status in ('tests_done', 'reviewed') then 'done'
    when p_step = 'no_show' and h.status = 'booked' then 'no_show'
    when p_step = 'cancel' and h.status in ('booked', 'arrived') then 'cancelled'
    when p_step = 'undo' and h.status in ('arrived', 'no_show') then 'booked' end;
  if v_next is null then raise exception 'That step does not fit this check now' using errcode = 'check_violation'; end if;
  if v_next = 'cancelled' and v_note is null then raise exception 'Say why it is cancelled' using errcode = 'check_violation'; end if;
  update crm.health_check set status = v_next, note = coalesce(v_note, note),
    arrived_at = case when v_next = 'arrived' then now() when p_step = 'undo' then null else arrived_at end,
    tests_done_at = case when v_next = 'tests_done' then now() else tests_done_at end,
    reviewed_at = case when v_next = 'reviewed' then now() else reviewed_at end,
    done_at = case when v_next = 'done' then now() else done_at end
  where id = h.id;
  if v_next in ('arrived', 'no_show', 'cancelled') then perform crm_private.hc_close_tasks(h.id, 'HC_CONFIRM', case when v_next = 'arrived' then 'done' else 'cancelled' end, 'Check ' || v_next); end if;
  if v_next = 'tests_done' then
    perform crm_private.create_task((select id from crm.task_type where code = 'HC_REPORT'), h.centre_id, h.person_id, null, 'health_check', h.id, null, null);
  end if;
  if v_next in ('reviewed', 'done', 'cancelled') then perform crm_private.hc_close_tasks(h.id, 'HC_REPORT', case when v_next = 'cancelled' then 'cancelled' else 'done' end, 'Check ' || v_next); end if;
  perform crm_private.write_event('health_check.' || v_next, h.centre_id, 'health_check', h.id,
    jsonb_build_object('health_check_id', h.id, 'note', v_note), h.person_id, (select health1_id from crm.person where id = h.person_id));
end $$;

-- Morning job: tomorrow's confirm calls; yesterday's still-booked checks become "did not come"; the yearly repeat reminder.
create or replace function crm_private.health_check_daily() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare r record; c int := 0; m int := 0; y int := 0; v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v_conf uuid := (select id from crm.task_type where code = 'HC_CONFIRM'); v_rep uuid := (select id from crm.task_type where code = 'HC_REPEAT');
begin
  for r in select h.* from crm.health_check h where h.deleted_at is null and h.status = 'booked' and h.confirmed_at is null and h.booked_for = v_today + 1
             and not exists (select 1 from crm.task t where t.task_type_id = v_conf and t.subject_type = 'health_check' and t.subject_id = h.id) loop
    perform crm_private.create_task(v_conf, r.centre_id, r.person_id, null, 'health_check', r.id, null, null); c := c + 1;
  end loop;
  for r in select h.* from crm.health_check h where h.deleted_at is null and h.status = 'booked' and h.booked_for < v_today loop
    update crm.health_check set status = 'no_show', note = coalesce(note, 'Marked by the system: did not come') where id = r.id;
    perform crm_private.hc_close_tasks(r.id, 'HC_CONFIRM', 'cancelled', 'Did not come');
    perform crm_private.write_event('health_check.no_show', r.centre_id, 'health_check', r.id, jsonb_build_object('health_check_id', r.id, 'by_system', true),
      r.person_id, (select health1_id from crm.person where id = r.person_id), null, null, null, 'health-check', 'engine');
    m := m + 1;
  end loop;
  -- Eleven months after a done check, unless a later check is already booked or done.
  for r in select h.* from crm.health_check h where h.deleted_at is null and h.status in ('done', 'reviewed') and coalesce(h.done_at, h.reviewed_at) < now() - interval '11 months'
             and coalesce(h.done_at, h.reviewed_at) > now() - interval '14 months'
             and not exists (select 1 from crm.health_check l where l.person_id = h.person_id and l.deleted_at is null and l.created_at > coalesce(h.done_at, h.reviewed_at) and l.status <> 'cancelled')
             and not exists (select 1 from crm.task t where t.task_type_id = v_rep and t.subject_type = 'health_check' and t.subject_id = h.id) loop
    perform crm_private.create_task(v_rep, r.centre_id, r.person_id, null, 'health_check', r.id, null, null); y := y + 1;
  end loop;
  return jsonb_build_object('confirm_calls', c, 'marked_no_show', m, 'repeat_calls', y);
end $$;
select cron.schedule('crm-health-check-daily', '50 3 * * *', 'select crm_private.health_check_daily()');

create or replace function crm.health_check_book(p jsonb) returns uuid language sql set search_path = '' as $$ select crm_private.health_check_book(p) $$;
create or replace function crm.health_check_step(p_check uuid, p_step text, p_note text default null) returns void language sql set search_path = '' as $$ select crm_private.health_check_step(p_check, p_step, p_note) $$;
revoke execute on function crm_private.hc_close_tasks(uuid, text, text, text), crm_private.health_check_book(jsonb), crm_private.health_check_step(uuid, text, text),
  crm_private.health_check_daily(), crm.health_check_book(jsonb), crm.health_check_step(uuid, text, text) from public, anon;
grant execute on function crm_private.health_check_book(jsonb), crm_private.health_check_step(uuid, text, text), crm.health_check_book(jsonb), crm.health_check_step(uuid, text, text) to authenticated, service_role;
grant execute on function crm_private.health_check_daily() to service_role;

-- Starter plans (prices are placeholders to set in Settings).
insert into crm.health_plan (code, name, price_paise, tests, includes, for_gender, min_age, minutes, fasting, display_order) values
  ('HC_BASIC', 'Basic health check', 199900, E'Complete blood count\nBlood sugar (fasting)\nLipid profile\nLiver function\nKidney function\nUrine routine\nECG', 'Physician review', 'any', 18, 120, true, 1),
  ('HC_EXEC', 'Executive health check', 599900, E'Complete blood count\nBlood sugar (fasting and after food)\nHbA1c\nLipid profile\nLiver function\nKidney function\nThyroid profile\nVitamin D and B12\nUrine routine\nECG\nChest X-ray\nUltrasound abdomen\n2D echo', 'Physician review, diet advice', 'any', 25, 240, true, 2),
  ('HC_WOMEN', 'Women''s health check', 449900, E'Complete blood count\nBlood sugar (fasting)\nLipid profile\nThyroid profile\nVitamin D\nPap smear\nUltrasound pelvis\nMammogram (40 and above)\nUrine routine', 'Gynaecologist review', 'female', 21, 210, true, 3),
  ('HC_SENIOR', 'Senior citizen health check', 549900, E'Complete blood count\nBlood sugar and HbA1c\nLipid profile\nLiver and kidney function\nThyroid profile\nVitamin D and B12\nPSA (men)\nECG\n2D echo\nChest X-ray\nBone density\nEye check', 'Physician review', 'any', 60, 240, true, 4),
  ('HC_HEART', 'Heart check', 699900, E'Lipid profile\nBlood sugar and HbA1c\nKidney function\nECG\n2D echo\nTreadmill test (TMT)\nChest X-ray', 'Cardiologist review', 'any', 30, 210, true, 5)
on conflict do nothing;
