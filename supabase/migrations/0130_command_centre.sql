-- Command centre: every hospital on one screen. What waits at each stop, where patients are lost, what needs a decision now, the beds of
-- the next seven days, and today against the usual day. Warnings and targets are lists that can be changed in Settings.
-- Rollback: revoke execute on crm.command; unschedule crm-line-day; the tables can stay.

-- 1. A summary by day: of the patients who came to a stop on a day, how many went on, how many were lost, and how many are still open.
create table crm.line_day (
  id uuid primary key default gen_random_uuid(),
  centre_id uuid not null references crm.centre (id),
  day date not null,
  stop text not null,
  came int not null default 0, went_on int not null default 0, lost int not null default 0, still_open int not null default 0,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique (centre_id, day, stop)
);
create trigger line_day_touch before update on crm.line_day for each row execute function crm_private.touch_updated_at();
alter table crm.line_day enable row level security;
create policy line_day_read on crm.line_day for select to authenticated using (crm_private.can('leak.view', centre_id));
revoke insert, update, delete on crm.line_day from authenticated, anon;

create or replace function crm_private.line_day_refresh(p_from date default null, p_to date default null) returns int language plpgsql security definer set search_path = '' as $$
declare n int; v_to date := coalesce(p_to, crm_private.today_ist()); v_from date := coalesce(p_from, crm_private.today_ist() - 45); r record; k int := 0;
begin
  for r in select c.id from crm.centre c where c.deleted_at is null and c.active loop
    insert into crm.line_day as d (centre_id, day, stop, came, went_on, lost, still_open)
    select r.id, x.on_day, case x.link when 'visits' then 'review' when 'calls' then 'followup' else x.link end, count(*), count(*) filter (where x.part = 'done'), count(*) filter (where x.part in ('lost', 'elsewhere')), count(*) filter (where x.part = 'open')
    from crm_private.leak_rows(array[r.id], v_from, v_to) x where x.on_day between v_from and v_to group by 2, 3
    on conflict (centre_id, day, stop) do update set came = excluded.came, went_on = excluded.went_on, lost = excluded.lost, still_open = excluded.still_open
    where (d.came, d.went_on, d.lost, d.still_open) is distinct from (excluded.came, excluded.went_on, excluded.lost, excluded.still_open);
    get diagnostics n = row_count; k := k + n;
  end loop;
  return k;
end $$;
select cron.schedule('crm-line-day', '*/10 * * * *', 'select crm_private.line_day_refresh()');

-- 2. What to aim for. Without a number the usual day of the last week is the target.
create table crm.measure_target (
  id uuid primary key default gen_random_uuid(), centre_id uuid references crm.centre (id), code text not null, name text not null, unit text not null default 'count' check (unit in ('count', 'minutes', 'percent')), more_is_better boolean not null default true,
  target numeric, active boolean not null default true, display_order int not null default 0,
  created_at timestamptz not null default now(), created_by uuid default crm_private.current_staff_id() references crm.staff (id), updated_at timestamptz not null default now(), deleted_at timestamptz);
create unique index measure_target_one on crm.measure_target (coalesce(centre_id, '00000000-0000-0000-0000-000000000000'::uuid), code) where deleted_at is null;
-- 3. When to raise a warning on the command centre.
create table crm.watch_rule (
  id uuid primary key default gen_random_uuid(), centre_id uuid references crm.centre (id), code text not null, name text not null, name_one text, advice text, limit_value numeric not null default 0, at_least int not null default 1, serious boolean not null default false, active boolean not null default true, display_order int not null default 0,
  created_at timestamptz not null default now(), created_by uuid default crm_private.current_staff_id() references crm.staff (id), updated_at timestamptz not null default now(), deleted_at timestamptz);
create unique index watch_rule_one on crm.watch_rule (coalesce(centre_id, '00000000-0000-0000-0000-000000000000'::uuid), code) where deleted_at is null;
do $$ declare t text; begin
  foreach t in array array['measure_target', 'watch_rule'] loop
    execute format('create trigger %1$s_touch before update on crm.%1$s for each row execute function crm_private.touch_updated_at()', t);
    execute format('alter table crm.%I enable row level security', t);
    execute format('create policy %1$s_read on crm.%1$s for select to authenticated using (crm_private.current_staff_id() is not null)', t);
    execute format('create policy %1$s_add on crm.%1$s for insert to authenticated with check (crm_private.can(''masters.manage'', centre_id))', t);
    execute format('create policy %1$s_change on crm.%1$s for update to authenticated using (crm_private.can(''masters.manage'', centre_id)) with check (crm_private.can(''masters.manage'', centre_id))', t);
    execute format('revoke all on crm.%I from anon', t);
  end loop;
end $$;
insert into crm.measure_target (code, name, unit, more_is_better, target, display_order) values
  ('FIRST_CALL', 'Time to first call', 'minutes', false, 10, 1), ('OPD_SEEN', 'OPD patients seen', 'count', true, null, 2), ('OPD_WAIT', 'Wait to see the doctor', 'minutes', false, 25, 3), ('ADMITTED', 'Admissions', 'count', true, null, 4),
  ('OPERATIONS', 'Operations started', 'count', true, null, 5), ('GONE_HOME', 'Patients gone home', 'count', true, null, 6), ('FIT_TO_HOME', 'From fit to gone home', 'minutes', false, 180, 7), ('IN_TIME', 'Work done in time', 'percent', true, 90, 8),
  ('LOST', 'Surgery patients lost in 30 days', 'percent', false, 30, 9), ('BEDS_TAKEN', 'Beds taken', 'percent', false, 90, 10), ('THEATRE_LATE', 'Operations that may start late', 'count', false, 2, 11);
insert into crm.watch_rule (code, name, name_one, advice, limit_value, at_least, serious, display_order) values
  ('CRITICAL_UNSEEN', '{n} critical reports not seen by the doctor for {x} minutes', 'One critical report not seen by the doctor for {x} minutes', 'Call the doctor now. The report is waiting in the app.', 30, 1, true, 1),
  ('PROBLEM_AT_HOME', '{n} patients at home reported a problem and nobody has answered for {x} minutes', 'One patient at home reported a problem and nobody has answered for {x} minutes', 'Call them back, and tell the doctor.', 60, 1, true, 2),
  ('ICU_FULL', 'Only {n} intensive-care beds free', 'Only one intensive-care bed free', 'See who can move to a ward before the evening operations.', 1, 0, true, 3),
  ('THEATRE_LATE', '{n} operations are more than {x} minutes late', 'One operation is more than {x} minutes late', 'Ask the theatre desk what is holding them, and tell the families.', 30, 1, true, 4),
  ('HOME_STUCK', '{n} patients are fit to go home for over {x} hours and still here', 'One patient is fit to go home for over {x} hours and still here', 'Their beds are needed. Look at which step is holding each one.', 3, 1, true, 5),
  ('SURGERY_QUIET', '{n} surgery patients had no call for {x} days', 'One surgery patient had no call for {x} days', 'Families decide in the first week. Share these calls out today.', 5, 3, true, 6),
  ('INSURER_SLOW', '{n} insurance requests without an answer for {x} hours', 'One insurance request without an answer for {x} hours', 'Call the insurer or TPA. A second reminder usually moves them.', 24, 2, false, 7),
  ('TEST_WAITING', '{n} advised tests not done after {x} days', 'One advised test not done after {x} days', 'Call with the price and a time. Most say nobody told them.', 3, 5, false, 8),
  ('OPD_WAITING', '{n} OPD patients waiting longer than {x} minutes', 'One OPD patient waiting longer than {x} minutes', 'Tell them how long it will take, or move them to another doctor.', 45, 3, false, 9),
  ('FIRST_CALL_SLOW', 'New enquiries wait {n} minutes for the first call today', null, 'More than {x} minutes loses patients. Put one more person on new enquiries.', 15, 0, false, 10),
  ('BED_DIRTY', '{n} beds waiting for cleaning over {x} minutes', 'One bed waiting for cleaning over {x} minutes', 'Patients are waiting for these beds.', 60, 1, false, 11);
select crm_private.attach_audit();

-- 4. The warnings that hold right now, by hospital.
create or replace function crm_private.watch_now(p_centres uuid[]) returns table (code text, centre_id uuid, n int, value_paise bigint) language sql stable security definer set search_path = '' as $$
  with r as materialized (select distinct on (w.code, c.id) w.code, c.id as centre_id, w.limit_value as x, w.at_least from crm.watch_rule w join crm.centre c on c.id = any (p_centres) and (w.centre_id is null or w.centre_id = c.id) where w.deleted_at is null and w.active order by w.code, c.id, w.centre_id nulls last),
  l as materialized (select * from crm.line_row z where z.open and not z.is_training and z.centre_id = any (p_centres)),
  q as (
    select 'SURGERY_QUIET' as code, r.centre_id, count(*)::int as n, sum(l.value_paise)::bigint as v from r join l on l.centre_id = r.centre_id and l.stop = 'surgery' and l.stage in ('advised', 'told', 'missed') and coalesce(l.last_contact_at, l.since) < now() - make_interval(days => r.x::int) where r.code = 'SURGERY_QUIET' group by 1, 2
    union all select 'INSURER_SLOW', r.centre_id, count(*)::int, sum(l.value_paise)::bigint from r join l on l.centre_id = r.centre_id and l.stop = 'insurance' and l.stage = 'sent' join crm.insurance_request i on i.id = l.subject_id and i.sent_at < now() - make_interval(hours => r.x::int) where r.code = 'INSURER_SLOW' group by 1, 2
    union all select 'TEST_WAITING', r.centre_id, count(*)::int, null from r join l on l.centre_id = r.centre_id and l.stop = 'tests' and l.stage in ('no_plan', 'planned') and l.since < now() - make_interval(days => r.x::int) where r.code = 'TEST_WAITING' group by 1, 2
    union all select 'CRITICAL_UNSEEN', r.centre_id, count(*)::int, null from r join crm.care_order o on o.centre_id = r.centre_id and o.status = 'reported' and o.is_critical and o.deleted_at is null and o.reported_at < now() - make_interval(mins => r.x::int) where r.code = 'CRITICAL_UNSEEN' group by 1, 2
    union all select 'PROBLEM_AT_HOME', r.centre_id, count(*)::int, null from r join l on l.centre_id = r.centre_id and l.stop = 'followup' and l.stage = 'problem' and coalesce(l.due_at, l.since) < now() - make_interval(mins => greatest(r.x::int - 60, 0)) where r.code = 'PROBLEM_AT_HOME' group by 1, 2
    union all select 'OPD_WAITING', r.centre_id, count(*)::int, null from r join crm.opd_visit o on o.centre_id = r.centre_id and o.visit_date = crm_private.today_ist() and o.status in ('waiting', 'vitals_done') and o.deleted_at is null and o.arrived_at < now() - make_interval(mins => r.x::int) where r.code = 'OPD_WAITING' group by 1, 2
    union all select 'THEATRE_LATE', r.centre_id, count(*)::int, null from r join crm.ot_booking o on o.centre_id = r.centre_id and o.status in ('booked', 'sent_for') and o.deleted_at is null and o.slot_start < now() - make_interval(mins => r.x::int) and o.slot_start > now() - interval '20 hours' where r.code = 'THEATRE_LATE' group by 1, 2
    union all select 'HOME_STUCK', r.centre_id, count(*)::int, null from r join crm.discharge_case d on d.centre_id = r.centre_id and d.status = 'in_progress' and d.deleted_at is null and d.fit_at < now() - make_interval(hours => r.x::int) where r.code = 'HOME_STUCK' group by 1, 2
    union all select 'BED_DIRTY', r.centre_id, count(*)::int, null from r join crm.bed b on b.centre_id = r.centre_id and b.status = 'cleaning' and b.active and b.deleted_at is null and b.status_since < now() - make_interval(mins => r.x::int) where r.code = 'BED_DIRTY' group by 1, 2
    union all select 'ICU_FULL', r.centre_id, z.free, null from r cross join lateral (select count(*) filter (where b.status = 'ready')::int as free, count(*)::int as total from crm.bed b join crm.ward w on w.id = b.ward_id and w.kind = 'icu' where b.centre_id = r.centre_id and b.active and b.deleted_at is null) z where r.code = 'ICU_FULL' and z.total > 0 and z.free <= r.x
    union all select 'FIRST_CALL_SLOW', r.centre_id, z.m, null from r cross join lateral (select round(percentile_cont(0.5) within group (order by extract(epoch from coalesce(e.first_response_at, now()) - e.created_at) / 60))::int as m, count(*) as k from crm.lead e where e.centre_id = r.centre_id and e.deleted_at is null and not e.is_training and e.created_at >= crm_private.today_ist()::timestamp at time zone 'Asia/Kolkata') z where r.code = 'FIRST_CALL_SLOW' and z.k >= 4 and z.m > r.x)
  select q.code, q.centre_id, q.n, q.v from q join r on r.code = q.code and r.centre_id = q.centre_id where q.n >= r.at_least
$$;

-- 5. Today, hospital by hospital, and the same hours of the last seven days to compare with.
create or replace function crm_private.day_numbers(p_centres uuid[]) returns table (centre_id uuid, code text, now_value numeric, usual numeric, usual_day numeric) language sql stable security definer set search_path = '' as $$
  with t as (select crm_private.today_ist() as d0, now() - (crm_private.today_ist()::timestamp at time zone 'Asia/Kolkata') as sofar),
  e as (
    select v.centre_id, 'OPD_SEEN' as code, v.visit_date as d, v.called_at as at, null::numeric as m from crm.opd_visit v, t where v.centre_id = any (p_centres) and v.visit_date >= t.d0 - 7 and v.deleted_at is null and not v.is_training and v.status <> 'cancelled' and v.called_at is not null
    union all select v.centre_id, 'OPD_WAIT', v.visit_date, v.called_at, extract(epoch from v.called_at - v.arrived_at) / 60 from crm.opd_visit v, t where v.centre_id = any (p_centres) and v.visit_date >= t.d0 - 7 and v.deleted_at is null and not v.is_training and v.called_at > v.arrived_at
    union all select g.centre_id, 'FIRST_CALL', (g.created_at at time zone 'Asia/Kolkata')::date, g.first_response_at, extract(epoch from g.first_response_at - g.created_at) / 60 from crm.lead g, t where g.centre_id = any (p_centres) and g.created_at >= (t.d0 - 7)::timestamp at time zone 'Asia/Kolkata' and g.deleted_at is null and not g.is_training and g.first_response_at is not null
    union all select a.centre_id, 'ADMITTED', (a.admitted_at at time zone 'Asia/Kolkata')::date, a.admitted_at, null from crm.admission a, t where a.centre_id = any (p_centres) and a.admitted_at >= (t.d0 - 7)::timestamp at time zone 'Asia/Kolkata' and a.deleted_at is null and not a.is_training
    union all select o.centre_id, 'OPERATIONS', (o.started_at at time zone 'Asia/Kolkata')::date, o.started_at, null from crm.ot_booking o, t where o.centre_id = any (p_centres) and o.started_at >= (t.d0 - 7)::timestamp at time zone 'Asia/Kolkata' and o.deleted_at is null and not o.is_training
    union all select x.centre_id, k.code, (x.left_at at time zone 'Asia/Kolkata')::date, x.left_at, case when k.code = 'FIT_TO_HOME' then extract(epoch from x.left_at - x.fit_at) / 60 end from crm.discharge_case x cross join (values ('GONE_HOME'), ('FIT_TO_HOME')) k(code), t where x.centre_id = any (p_centres) and x.left_at >= (t.d0 - 7)::timestamp at time zone 'Asia/Kolkata' and x.deleted_at is null and not x.is_training and (k.code = 'GONE_HOME' or x.fit_at is not null)
    union all select k.centre_id, 'IN_TIME', (k.completed_at at time zone 'Asia/Kolkata')::date, k.completed_at, case when k.in_time then 100 else 0 end from crm.task k, t where k.centre_id = any (p_centres) and k.completed_at >= (t.d0 - 7)::timestamp at time zone 'Asia/Kolkata' and k.status = 'done' and k.deleted_at is null and k.in_time is not null)
  select e.centre_id, e.code, case when e.code in ('OPD_WAIT', 'FIRST_CALL', 'FIT_TO_HOME') then percentile_cont(0.5) within group (order by e.m) filter (where e.d = t.d0) when e.code = 'IN_TIME' then avg(e.m) filter (where e.d = t.d0) else count(*) filter (where e.d = t.d0) end::numeric,
    case when e.code in ('OPD_WAIT', 'FIRST_CALL', 'FIT_TO_HOME') then percentile_cont(0.5) within group (order by e.m) filter (where e.d < t.d0) when e.code = 'IN_TIME' then avg(e.m) filter (where e.d < t.d0) else count(*) filter (where e.d < t.d0 and e.at < (e.d::timestamp at time zone 'Asia/Kolkata') + t.sofar) / 7.0 end::numeric,
    case when e.code in ('OPD_WAIT', 'FIRST_CALL', 'FIT_TO_HOME', 'IN_TIME') then null else count(*) filter (where e.d < t.d0) / 7.0 end::numeric
  from e, t group by e.centre_id, e.code, t.d0
$$;

-- 6. The beds of the next days: who stays, who is planned, and how many more usually come. New patients of a day thin out as those of the last month did.
create or replace function crm_private.bed_days(p_centres uuid[], p_days int default 7) returns table (day date, cap int, stays int, planned int, usual int) language sql stable security definer set search_path = '' as $$
  with t as (select crm_private.today_ist() as d0), d as (select t.d0 + g as day, g from t, generate_series(0, p_days - 1) g),
  cap as (select count(*)::int as n from crm.bed b join crm.ward w on w.id = b.ward_id and w.kind in ('ward', 'icu') where b.centre_id = any (p_centres) and b.active and b.deleted_at is null and b.status not in ('blocked', 'maintenance')),
  s as materialized (select greatest(coalesce(a.expected_discharge_on, t.d0 + 2), t.d0 + 1) as until from crm.admission a, t where a.centre_id = any (p_centres) and a.status = 'admitted' and a.deleted_at is null and not a.is_training),
  p as materialized (select c.planned_admission_on as f, c.planned_admission_on + greatest(coalesce(c.expected_stay_days, 2), 1) as until from crm.admission_case c, t where c.centre_id = any (p_centres) and c.closed_at is null and c.deleted_at is null and not c.is_training and c.planned_admission_on >= t.d0),
  past as materialized (select (a.admission_type <> 'planned') as unplanned, a.discharged_at, greatest(1, (a.discharged_at at time zone 'Asia/Kolkata')::date - (a.admitted_at at time zone 'Asia/Kolkata')::date) as nights from crm.admission a, t where a.centre_id = any (p_centres) and a.admitted_at >= (t.d0 - 28)::timestamp at time zone 'Asia/Kolkata' and a.admitted_at < t.d0::timestamp at time zone 'Asia/Kolkata' and a.deleted_at is null and not a.is_training),
  rate as (select count(*) filter (where unplanned) / 28.0 as unplanned, count(*) filter (where not unplanned) / 28.0 as planned from past),
  stay as (select g as k, coalesce(avg((past.nights > g)::int), 0) as left_share from generate_series(0, p_days) g left join past on past.discharged_at is not null group by 1),
  fresh as (select d.g, (rate.unplanned + greatest(rate.planned - (select count(*) from p where p.f = d.day), 0)) * case when d.g = 0 then 0.45 else 1 end as n from d, rate)
  select d.day, cap.n, (select count(*)::int from s where s.until > d.day), (select count(*)::int from p where p.f <= d.day and p.until > d.day), (select round(sum(f.n * st.left_share))::int from fresh f join stay st on st.k = d.g - f.g where f.g <= d.g) from d, cap
$$;

create or replace function crm_private.command(p_centre uuid) returns jsonb language plpgsql security definer set search_path = '' as $fn$
declare v_c uuid[] := crm_private.my_centres('line.view', p_centre); v_m uuid[] := crm_private.my_centres('financial.view', p_centre); d0 date := crm_private.today_ist(); v jsonb;
begin
  if cardinality(v_c) = 0 then raise exception 'You are not allowed to see the command centre' using errcode = 'insufficient_privilege'; end if;
  with l as materialized (select r.*, (r.nobody or r.late_from < now()) is true as is_late from crm.line_row r where r.open and not r.is_training and r.centre_id = any (v_c)),
  dn as materialized (select * from crm_private.day_numbers(v_c)),
  ld as materialized (select * from crm.line_day x where x.centre_id = any (v_c) and x.day > d0 - 60),
  wn as materialized (select * from crm_private.watch_now(v_c)),
  wr as (select distinct on (w.code) w.* from crm.watch_rule w where w.deleted_at is null and w.active order by w.code, w.centre_id nulls first),
  bd as materialized (select b.centre_id, count(*) filter (where b.status not in ('blocked', 'maintenance'))::int as total, count(*) filter (where b.status in ('occupied', 'reserved'))::int as taken, count(*) filter (where b.status = 'cleaning')::int as cleaning from crm.bed b join crm.ward w on w.id = b.ward_id and w.kind in ('ward', 'icu') where b.centre_id = any (v_c) and b.active and b.deleted_at is null group by 1),
  ot as materialized (select o.centre_id, count(*)::int as total, count(*) filter (where o.status in ('ended', 'out'))::int as done, count(*) filter (where o.status in ('in_ot', 'anaesthesia', 'started'))::int as running, count(*) filter (where o.status in ('booked', 'sent_for') and o.slot_start < now() - interval '15 minutes')::int as late from crm.ot_booking o where o.centre_id = any (v_c) and o.deleted_at is null and o.status <> 'cancelled' and not o.is_training and (o.slot_start at time zone 'Asia/Kolkata')::date = d0 group by 1),
  h as (select c.id, c.name, c.display_order from crm.centre c where c.id = any (v_c))
  select jsonb_build_object('at', now(),
    'stops', (select jsonb_object_agg(z.stop, jsonb_build_object('n', z.n, 'late', z.late)) from (select l.stop, count(*) as n, count(*) filter (where l.is_late) as late from l group by 1) z),
    'lost', (select jsonb_object_agg(z.stop, z.pc) from (select ld.stop, round(100.0 * sum(ld.lost) / nullif(sum(ld.lost + ld.went_on), 0)) as pc from ld where ld.day > d0 - 30 group by 1) z),
    'people', (select count(distinct l.person_id) from l), 'late', (select count(distinct l.person_id) from l where l.is_late),
    'undated', (select jsonb_build_object('n', count(*), 'value', sum(l.value_paise) filter (where l.centre_id = any (v_m))) from l where l.stop = 'surgery' and l.stage in ('advised', 'told', 'missed')),
    'done_today', (select count(*) from crm.task k where k.centre_id = any (v_c) and k.status = 'done' and k.completed_at >= d0::timestamp at time zone 'Asia/Kolkata' and k.deleted_at is null),
    'hospitals', (select jsonb_agg(jsonb_build_object('id', h.id, 'name', h.name,
        'enquiry', (select jsonb_build_object('n', count(*), 'late', count(*) filter (where l.is_late)) from l where l.centre_id = h.id and l.stop = 'enquiry'),
        'opd', (select jsonb_build_object('n', count(*), 'late', count(*) filter (where l.is_late)) from l where l.centre_id = h.id and l.stop = 'opd'),
        'tests', (select jsonb_build_object('n', count(*), 'late', count(*) filter (where l.is_late)) from l where l.centre_id = h.id and l.stop = 'tests'),
        'undated', (select jsonb_build_object('n', count(*), 'late', count(*) filter (where l.is_late), 'value', case when h.id = any (v_m) then sum(l.value_paise) end) from l where l.centre_id = h.id and l.stop = 'surgery' and l.stage in ('advised', 'told', 'missed')),
        'insurance', (select jsonb_build_object('n', count(*), 'late', count(*) filter (where l.is_late)) from l where l.centre_id = h.id and l.stop = 'insurance'),
        'followup', (select jsonb_build_object('n', count(*), 'late', count(*) filter (where l.is_late)) from l where l.centre_id = h.id and l.stop = 'followup'),
        'late', (select count(distinct l.person_id) from l where l.centre_id = h.id and l.is_late),
        'first_call', (select round(dn.now_value) from dn where dn.centre_id = h.id and dn.code = 'FIRST_CALL'), 'opd_wait', (select round(dn.now_value) from dn where dn.centre_id = h.id and dn.code = 'OPD_WAIT'),
        'beds', (select to_jsonb(bd) - 'centre_id' from bd where bd.centre_id = h.id), 'theatre', (select to_jsonb(ot) - 'centre_id' from ot where ot.centre_id = h.id),
        'lost', (select round(100.0 * sum(ld.lost) / nullif(sum(ld.lost + ld.went_on), 0)) from ld where ld.centre_id = h.id and ld.stop = 'surgery' and ld.day > d0 - 30),
        'trend', (select jsonb_agg(z.pc order by z.g desc) from (select g, (select round(100.0 * sum(ld.lost) / nullif(sum(ld.lost + ld.went_on), 0)) from ld where ld.centre_id = h.id and ld.stop = 'surgery' and ld.day between d0 - 13 - g * 3 and d0 - g * 3) as pc from generate_series(0, 6) g) z)) order by h.display_order, h.name) from h),
    'watch', coalesce((select jsonb_agg(jsonb_build_object('code', wn.code, 'centre_id', wn.centre_id, 'centre', h.name, 'n', wn.n, 'value', case when wn.centre_id = any (v_m) then wn.value_paise end, 'text', replace(replace(case when wn.n = 1 then coalesce(wr.name_one, wr.name) when wn.n = 0 and wn.code = 'ICU_FULL' then 'No intensive-care bed free' else wr.name end, '{n}', wn.n::text), '{x}', trim_scale(wr.limit_value)::text), 'advice', replace(wr.advice, '{x}', trim_scale(wr.limit_value)::text), 'x', wr.limit_value, 'name', wr.name, 'serious', wr.serious) order by wr.serious desc, wr.display_order, wn.n desc) from wn join wr on wr.code = wn.code join h on h.id = wn.centre_id), '[]'::jsonb),
    'risky', coalesce((select jsonb_agg(jsonb_build_object('id', z.kind || ':' || z.subject_id, 'pid', p.id, 'name', p.full_name, 'age', crm_private.age_of(p.date_of_birth), 'sex', p.gender, 'what', z.what, 'centre', h.name, 'stop', z.stop, 'risk', z.risk, 'why', z.reasons -> 0 ->> 'text', 'value', case when z.centre_id = any (v_m) then z.value_paise end) order by z.sc desc)
        from (select l.*, crm_private.queue_score(l.risk, l.nobody, l.late_from, l.due_at, l.value_paise) as sc from l where l.risk >= 40 and l.stop in ('surgery', 'tests', 'enquiry', 'insurance') order by sc desc limit 7) z join crm.person p on p.id = z.person_id join h on h.id = z.centre_id), '[]'::jsonb),
    -- One hospital: what every desk has to do today, how much of it is late, and how many people sit there.
    'desks', case when cardinality(v_c) = 1 then (select jsonb_agg(jsonb_build_object('code', z.code, 'name', z.name, 'n', z.n, 'late', z.late, 'people', z.people, 'oldest', z.oldest) order by z.late desc, z.n desc) from (
        select r.code, r.name, count(*) as n, count(*) filter (where k.due_at < now()) as late, min(k.due_at) filter (where k.due_at < now()) as oldest,
          (select count(distinct sr.staff_id) from crm.staff_role sr join crm.staff s on s.id = sr.staff_id and s.active and s.deleted_at is null and s.exited_at is null where sr.role_id = r.id and sr.active and sr.deleted_at is null and (sr.centre_id is null or sr.centre_id = v_c[1])) as people
        from crm.task k join crm.role r on r.id = k.owner_role_id where k.centre_id = v_c[1] and k.status = 'open' and k.deleted_at is null and k.due_at < (d0 + 1)::timestamp at time zone 'Asia/Kolkata' group by r.id, r.code, r.name) z) end,
    'desks_open', cardinality(v_c) = 1 and crm_private.can('journey.manage', v_c[1]),
    'beds', (select jsonb_agg(to_jsonb(b) order by b.day) from crm_private.bed_days(v_c) b),
    'today', (select jsonb_agg(jsonb_build_object('code', t.code, 'name', t.name, 'unit', t.unit, 'more', t.more_is_better, 'value', z.v, 'usual', z.u, 'target', coalesce(t.target, round(z.d))) order by t.display_order)
        from (select distinct on (m.code) m.* from crm.measure_target m where m.active and m.deleted_at is null and (m.centre_id is null or (p_centre is not null and m.centre_id = p_centre)) order by m.code, m.centre_id nulls last) t
        left join lateral (select case when t.unit = 'count' then sum(dn.now_value) else round(avg(dn.now_value)) end as v, case when t.unit = 'count' then round(sum(dn.usual)) else round(avg(dn.usual)) end as u, sum(dn.usual_day) as d from dn where dn.code = t.code) z on true)) into v;
  -- The patients named under "most likely to be lost" were seen by this person.
  perform crm_private.log_list('command', (select array_agg((x ->> 'pid')::uuid) from jsonb_array_elements(v -> 'risky') x), p_centre);
  return v;
end $fn$;
create or replace function crm.command(p_centre uuid default null) returns jsonb language sql set search_path = '' as $$ select crm_private.command(p_centre) $$;
revoke execute on function crm_private.line_day_refresh(date, date), crm_private.watch_now(uuid[]), crm_private.day_numbers(uuid[]), crm_private.bed_days(uuid[], int), crm_private.command(uuid), crm.command(uuid) from public, anon, authenticated;
grant execute on function crm_private.command(uuid), crm.command(uuid) to authenticated, service_role;
