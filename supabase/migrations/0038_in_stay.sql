-- Phase 3, slice 2: the daily plan with the expected discharge date, flags on in-patients, and the view behind the live patient board.
-- Touches nothing in public.
-- Rollback: drop view crm.inpatient_live; drop function crm.stay_set_plan(uuid, text, date), crm.stay_flag(uuid, text, boolean, text),
--   crm_private.stay_set_plan(uuid, text, date), crm_private.stay_flag(uuid, text, boolean, text); drop table crm.flag, crm.flag_type, crm.daily_plan;
--   delete the permissions stay.plan and stay.flag with their role_permission rows.

create table crm.daily_plan (
  id uuid primary key default gen_random_uuid(),
  centre_id uuid not null references crm.centre (id),
  admission_id uuid not null references crm.admission (id),
  plan_date date not null,
  plan_text text not null check (char_length(plan_text) between 2 and 1000),
  expected_discharge_on date,
  entered_by uuid references crm.staff (id),
  unique (admission_id, plan_date)
);
comment on table crm.daily_plan is 'The plan for one patient for one day, entered at the consultant''s round. One row per stay per day.';

create table crm.flag_type (
  id uuid primary key default gen_random_uuid(),
  centre_id uuid references crm.centre (id),
  code text not null unique,
  name text not null,
  is_automatic boolean not null default false,
  active boolean not null default true,
  display_order int not null default 100
);
comment on table crm.flag_type is 'Flags on an in-patient. Automatic ones are worked out by the system; the others are raised and cleared by staff.';

create table crm.flag (
  id uuid primary key default gen_random_uuid(),
  centre_id uuid not null references crm.centre (id),
  admission_id uuid not null references crm.admission (id),
  flag_type_id uuid not null references crm.flag_type (id),
  note text,
  raised_by uuid references crm.staff (id),
  raised_at timestamptz not null default now(),
  cleared_at timestamptz,
  cleared_by uuid references crm.staff (id),
  clear_note text
);
create unique index flag_one_open_idx on crm.flag (admission_id, flag_type_id) where cleared_at is null;

do $$
declare t text;
begin
  foreach t in array array['daily_plan', 'flag_type', 'flag'] loop
    execute format('alter table crm.%I add column created_at timestamptz not null default now(), add column created_by uuid references crm.staff (id), add column updated_at timestamptz not null default now(), add column deleted_at timestamptz', t);
    execute format('create trigger %I before update on crm.%I for each row execute function crm_private.touch_updated_at()', t || '_touch', t);
    execute format('alter table crm.%I enable row level security', t);
  end loop;
  revoke insert, update, delete on crm.daily_plan, crm.flag from authenticated;
end $$;
create policy daily_plan_read on crm.daily_plan for select to authenticated using (crm_private.can('bed.view', centre_id));
create policy flag_read on crm.flag for select to authenticated using (crm_private.can('bed.view', centre_id));
create policy flag_type_read on crm.flag_type for select to authenticated using (true);  -- tightened in 0039
create policy flag_type_insert on crm.flag_type for insert to authenticated with check (crm_private.can_any('masters.manage'));
create policy flag_type_update on crm.flag_type for update to authenticated using (crm_private.can_any('masters.manage')) with check (crm_private.can_any('masters.manage'));
grant select, insert, update on crm.flag_type to authenticated;
create index daily_plan_admission_idx on crm.daily_plan (admission_id, plan_date desc);
create index flag_admission_idx on crm.flag (admission_id) where cleared_at is null;
create index flag_type_idx on crm.flag (flag_type_id);
select crm_private.attach_audit();

insert into crm.flag_type (code, name, is_automatic, display_order) values
  ('LONG_STAY', 'Stay longer than expected', true, 1),
  ('NO_DISCHARGE_DATE', 'No expected discharge date', true, 2),
  ('NO_PLAN_TODAY', 'No plan entered today', true, 3),
  ('VIP', 'VIP', false, 10),
  ('DEPOSIT_SHORT', 'Deposit running short', false, 11),
  ('BILL_OVER', 'Bill above estimate or approval', false, 12),
  ('ENHANCEMENT_PENDING', 'Waiting for more approval from the payer', false, 13),
  ('RETURN_TO_OT', 'Went back to theatre', false, 14),
  ('ICU_LONG', 'Long ICU stay', false, 15),
  ('READMISSION_30', 'Came back within 30 days', false, 16),
  ('COMPLAINT_OPEN', 'Complaint open', false, 17)
on conflict (code) do nothing;

insert into crm.permission (code, name, permission_group, display_order) values
  ('stay.plan', 'Enter the daily plan and expected discharge date', 'general', 34),
  ('stay.flag', 'Raise and clear flags on in-patients', 'general', 35)
on conflict (code) do nothing;
insert into crm.role_permission (role_id, permission_id)
select r.id, p.id from crm.role r, crm.permission p
where ((p.code = 'stay.plan' and r.code in ('consultant', 'nursing_incharge', 'patient_coordinator', 'medical_director', 'app_admin'))
    or (p.code = 'stay.flag' and r.code in ('consultant', 'nursing_incharge', 'patient_coordinator', 'medical_director', 'unit_head', 'room_coordinator', 'billing', 'cashless_desk', 'app_admin')))
  and not exists (select 1 from crm.role_permission x where x.role_id = r.id and x.permission_id = p.id);

create function crm_private.stay_set_plan(p_admission uuid, p_plan text, p_expected_discharge_on date) returns void
language plpgsql security definer set search_path = '' as $$
declare a crm.admission; v_h1 text; v_today date := (now() at time zone 'Asia/Kolkata')::date; v_plan text := nullif(btrim(coalesce(p_plan, '')), '');
begin
  select * into a from crm.admission where id = p_admission and deleted_at is null for update;
  if a.id is null then
    raise exception 'Patient not found';
  end if;
  if not crm_private.can('stay.plan', a.centre_id) then
    raise exception 'You are not allowed to enter the plan at this centre' using errcode = 'insufficient_privilege';
  end if;
  if a.status <> 'admitted' then
    raise exception 'This patient is not in a bed' using errcode = 'check_violation';
  end if;
  if v_plan is null or char_length(v_plan) < 2 then
    raise exception 'Write the plan for today' using errcode = 'check_violation';
  end if;
  if p_expected_discharge_on is null then
    raise exception 'Enter the expected discharge date. It can be changed later.' using errcode = 'check_violation';
  end if;
  if p_expected_discharge_on < v_today then
    raise exception 'The expected discharge date cannot be in the past' using errcode = 'check_violation';
  end if;
  insert into crm.daily_plan (centre_id, admission_id, plan_date, plan_text, expected_discharge_on, entered_by, created_by)
  values (a.centre_id, a.id, v_today, left(v_plan, 1000), p_expected_discharge_on, crm_private.current_staff_id(), crm_private.current_staff_id())
  on conflict (admission_id, plan_date) do update set plan_text = excluded.plan_text, expected_discharge_on = excluded.expected_discharge_on, entered_by = excluded.entered_by;
  select health1_id into v_h1 from crm.person where id = a.person_id;
  perform crm_private.write_event('daily_plan.recorded', a.centre_id, 'admission', a.id,
    jsonb_build_object('admission_id', a.id, 'plan_date', v_today, 'expected_discharge_on', p_expected_discharge_on), a.person_id, v_h1, null, null, null, 'screen', null, null, a.speciality_id, a.consultant_id);
  if a.expected_discharge_on is distinct from p_expected_discharge_on then
    update crm.admission set expected_discharge_on = p_expected_discharge_on where id = a.id;
    perform crm_private.write_event('expected_discharge.changed', a.centre_id, 'admission', a.id,
      jsonb_build_object('admission_id', a.id, 'from_date', a.expected_discharge_on, 'to_date', p_expected_discharge_on), a.person_id, v_h1, null, null, null, 'screen');
  end if;
end $$;

create function crm_private.stay_flag(p_admission uuid, p_flag_code text, p_raise boolean, p_note text) returns void
language plpgsql security definer set search_path = '' as $$
declare a crm.admission; ft crm.flag_type; v_h1 text; v_note text := left(nullif(btrim(coalesce(p_note, '')), ''), 300); v_id uuid;
begin
  select * into a from crm.admission where id = p_admission and deleted_at is null for update;
  if a.id is null then
    raise exception 'Patient not found';
  end if;
  if not crm_private.can('stay.flag', a.centre_id) then
    raise exception 'You are not allowed to change flags at this centre' using errcode = 'insufficient_privilege';
  end if;
  select * into ft from crm.flag_type where code = upper(coalesce(p_flag_code, '')) and active and deleted_at is null;
  if ft.id is null or ft.is_automatic then
    raise exception 'Pick a flag' using errcode = 'check_violation';
  end if;
  select health1_id into v_h1 from crm.person where id = a.person_id;
  if p_raise then
    if a.status not in ('arrived', 'admitted') then
      raise exception 'This stay is over' using errcode = 'check_violation';
    end if;
    insert into crm.flag (centre_id, admission_id, flag_type_id, note, raised_by, created_by)
    values (a.centre_id, a.id, ft.id, v_note, crm_private.current_staff_id(), crm_private.current_staff_id())
    on conflict (admission_id, flag_type_id) where cleared_at is null do nothing returning id into v_id;
    if v_id is not null then
      perform crm_private.write_event('flag.raised', a.centre_id, 'admission', a.id, jsonb_build_object('admission_id', a.id, 'flag_code', ft.code), a.person_id, v_h1, null, null, null, 'screen');
    end if;
  else
    update crm.flag set cleared_at = now(), cleared_by = crm_private.current_staff_id(), clear_note = v_note
    where admission_id = a.id and flag_type_id = ft.id and cleared_at is null returning id into v_id;
    if v_id is not null then
      perform crm_private.write_event('flag.cleared', a.centre_id, 'admission', a.id, jsonb_build_object('admission_id', a.id, 'flag_code', ft.code), a.person_id, v_h1, null, null, null, 'screen');
    end if;
  end if;
end $$;

create function crm.stay_set_plan(p_admission uuid, p_plan text, p_expected_discharge_on date) returns void
language sql set search_path = '' as $$ select crm_private.stay_set_plan(p_admission, p_plan, p_expected_discharge_on) $$;
create function crm.stay_flag(p_admission uuid, p_flag_code text, p_raise boolean, p_note text default null) returns void
language sql set search_path = '' as $$ select crm_private.stay_flag(p_admission, p_flag_code, p_raise, p_note) $$;

create view crm.inpatient_live with (security_invoker = true) as
  select a.id, a.centre_id, ce.name as centre_name, a.person_id, p.full_name, p.health1_id, p.date_of_birth, p.gender, a.admission_case_id,
    a.consultant_id, co.full_name as consultant_name, a.speciality_id, sp.name as speciality_name, a.admission_type, a.payer_type,
    a.admitted_at, a.current_bed_id, b.code as bed_code, w.id as ward_id, w.name as ward_name, w.kind as ward_kind, w.display_order as ward_order,
    a.expected_discharge_on, c.expected_stay_days, c.procedure_text, a.is_training,
    d.day_of_stay, pl.plan_text, pl.plan_date, (pl.plan_date = d.today) as plan_is_today,
    (select count(*)::int from crm.task k where k.person_id = a.person_id and k.status = 'open' and k.deleted_at is null) as pending_tasks,
    (select count(*)::int from crm.task k where k.person_id = a.person_id and k.status = 'open' and k.deleted_at is null and k.due_at is not null and k.due_at <= now()) as late_tasks,
    coalesce((select array_agg(ft.name order by ft.display_order) from crm.flag f join crm.flag_type ft on ft.id = f.flag_type_id
              where f.admission_id = a.id and f.cleared_at is null and f.deleted_at is null), '{}') as manual_flags,
    (a.expected_discharge_on is not null and a.expected_discharge_on < d.today)
      or (a.expected_discharge_on is null and c.expected_stay_days is not null and c.expected_stay_days > 0 and d.day_of_stay > c.expected_stay_days) as long_stay,
    (a.expected_discharge_on is null) as no_discharge_date,
    (pl.plan_date is distinct from d.today) as no_plan_today
  from crm.admission a
  join crm.person p on p.id = a.person_id
  join crm.centre ce on ce.id = a.centre_id
  join crm.consultant co on co.id = a.consultant_id
  left join crm.speciality sp on sp.id = a.speciality_id
  left join crm.bed b on b.id = a.current_bed_id
  left join crm.ward w on w.id = b.ward_id
  left join crm.admission_case c on c.id = a.admission_case_id
  cross join lateral (select (now() at time zone 'Asia/Kolkata')::date as today,
    ((now() at time zone 'Asia/Kolkata')::date - (a.admitted_at at time zone 'Asia/Kolkata')::date + 1) as day_of_stay) d
  left join lateral (select dp.plan_text, dp.plan_date from crm.daily_plan dp where dp.admission_id = a.id and dp.deleted_at is null order by dp.plan_date desc limit 1) pl on true
  where a.deleted_at is null and a.status = 'admitted';

revoke execute on function crm_private.stay_set_plan(uuid, text, date), crm_private.stay_flag(uuid, text, boolean, text),
  crm.stay_set_plan(uuid, text, date), crm.stay_flag(uuid, text, boolean, text) from public, anon;
grant execute on function crm_private.stay_set_plan(uuid, text, date), crm_private.stay_flag(uuid, text, boolean, text),
  crm.stay_set_plan(uuid, text, date), crm.stay_flag(uuid, text, boolean, text) to authenticated, service_role;
