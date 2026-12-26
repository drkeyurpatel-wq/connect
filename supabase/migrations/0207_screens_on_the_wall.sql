-- 0207: screens on the wall, and the room of the doctor.
-- 1. crm.consultant_session.room: the room or cabin as it is written on the door (Settings, "OPD timings"). It stands on the token, at the check-in desk, on the OPD board and on the screen in the waiting room.
-- 2. crm.wall_screen: a TV in a waiting room, at a nursing station, in the command room or at the desk of an event. The TV opens the address /w and shows a number of six digits; a manager types that number in Settings, "Screens on the wall", and says what the screen shows. Nobody signs in on the TV, and a screen can be stopped from Settings at any time. The command centre can show one hospital or all of them.
--    A screen gets tokens, bed numbers and the first letters of names, never a full name, a number, an amount or a diagnosis; also none of the flags of a stay ("Deposit running short", "VIP"), which the screen of before printed.
--    When a screen was last on is kept in crm_private.wall_seen, outside the log of changes: it moves every minute.
-- Safe to run twice; run it again after the files of check_in_desk and token_card (0151) and opd_flow (0145 and later). Rollback: revoke execute on crm.api_wall(jsonb); the three functions take their older file.

alter table crm.consultant_session add column if not exists room text;
-- Used by 0208: a called patient who is called once more, and one who was called and was not there.
alter table crm.opd_visit add column if not exists recalled_at timestamptz, add column if not exists missed_call_at timestamptz;
comment on column crm.consultant_session.room is 'Room or cabin as it is written on the door. On the token, at the check-in desk, on the OPD board and on the screen in the waiting room.';

create or replace function crm_private.room_of(p_doctor uuid, p_centre uuid, p_at timestamptz default now())
returns text language sql stable security definer set search_path to ''
as $$
  select btrim(x.room) from crm.consultant_session x, lateral (select (p_at at time zone 'Asia/Kolkata')::date as d, extract(epoch from (p_at at time zone 'Asia/Kolkata')::time) / 60 as m) n
  where x.consultant_id = p_doctor and x.centre_id = p_centre and x.active and x.deleted_at is null and nullif(btrim(x.room), '') is not null and (x.valid_to is null or x.valid_to >= n.d)
  order by (x.weekday = extract(dow from n.d) and (x.valid_from is null or x.valid_from <= n.d)) desc, (n.m between extract(epoch from x.start_time) / 60 - 60 and extract(epoch from x.end_time) / 60 + 60) desc, abs(n.m - extract(epoch from x.start_time) / 60), x.start_time
  limit 1
$$;
comment on function crm_private.room_of(uuid, uuid, timestamptz) is 'The room of a doctor at this hour: of the OPD hours that run, else of the nearest ones.';

create or replace function crm_private.initials(p_name text)
returns text language sql immutable set search_path to ''
as $$ select coalesce((select string_agg(upper(left(z.w, 1)) || '.', ' ' order by z.n) from (select x.w, x.n from regexp_split_to_table(btrim(coalesce(p_name, '')), '\s+') with ordinality x(w, n) where x.w <> '' order by x.n limit 3) z), '–') $$;

create table if not exists crm.wall_screen (
  id uuid primary key default gen_random_uuid(),
  centre_id uuid references crm.centre (id),
  kind text check (kind in ('opd', 'beds', 'stays', 'command', 'event')),
  programme_id uuid references crm.programme (id),
  name text check (length(btrim(name)) between 2 and 80),
  languages text[] not null default '{gu,en}' check (languages <@ '{gu,en,hi}'::text[] and array_length(languages, 1) between 1 and 2),
  doctor_ids uuid[],
  ward_ids uuid[],
  code text,
  code_until timestamptz,
  token_hash text not null unique,
  connected_at timestamptz,
  stopped_at timestamptz,
  created_at timestamptz not null default now(),
  created_by uuid default crm_private.current_staff_id(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  -- Only the command centre may show all hospitals.
  check (connected_at is null or (kind is not null and name is not null and (centre_id is not null or kind = 'command') and (programme_id is not null) = (kind = 'event')))
);
comment on table crm.wall_screen is 'TVs that show the waiting room, the beds, the in-patients, the command centre or an event without a sign-in. Connected with a number of six digits.';
create index if not exists wall_screen_centre_idx on crm.wall_screen (centre_id) where deleted_at is null;
create index if not exists wall_screen_code_idx on crm.wall_screen (code) where connected_at is null and deleted_at is null;
create table if not exists crm_private.wall_seen (screen_id uuid primary key references crm.wall_screen (id), seen_at timestamptz not null default now(), seen_from text);

alter table crm.wall_screen enable row level security;
alter table crm_private.wall_seen enable row level security;
do $do$ begin
  if not exists (select 1 from pg_policy where polrelid = 'crm.wall_screen'::regclass and polname = 'wall_screen_read') then
    create policy wall_screen_read on crm.wall_screen for select to authenticated using (centre_id = any ((select crm_private.centres_with('masters.manage'))::uuid[]));
  end if;
  if not exists (select 1 from pg_policy where polrelid = 'crm_private.wall_seen'::regclass and polname = 'wall_seen_none') then
    create policy wall_seen_none on crm_private.wall_seen for select to authenticated using (false);
  end if;
end $do$;
revoke all on crm.wall_screen from anon, authenticated;
revoke all on crm_private.wall_seen from anon, authenticated;
create or replace trigger touch_updated_at before update on crm.wall_screen for each row execute function crm_private.touch_updated_at();
select crm_private.attach_audit();

-- What a screen shows. Only first letters of names leave this function.
create or replace function crm_private.wall_data(p_kind text, p_centre uuid, p_doctors uuid[] default null, p_wards uuid[] default null)
returns jsonb language plpgsql stable security definer set search_path to ''
as $$
declare d0 date := crm_private.today_ist(); t0 timestamptz := crm_private.today_ist()::timestamp at time zone 'Asia/Kolkata'; n time := (now() at time zone 'Asia/Kolkata')::time; j jsonb;
begin
  if p_kind = 'opd' then
    with v as materialized (
      select x.consultant_id, x.token_no, x.status, x.arrived_at, greatest(x.called_at, x.recalled_at) as called_at, case when x.status <> 'in_consult' then x.missed_call_at end as missed, crm_private.initials(p.full_name) as i, case when x.status <> 'in_consult' then coalesce(crm_private.loyalty_priority(x.person_id), 0) else 0 end as pr
      from crm.opd_visit x join crm.person p on p.id = x.person_id and p.deleted_at is null
      where x.centre_id = p_centre and x.visit_date = d0 and x.deleted_at is null and x.status in ('waiting', 'vitals_done', 'in_consult') and (p_doctors is null or x.consultant_id = any (p_doctors))),
    q as (select v.*, row_number() over (partition by v.consultant_id order by v.pr desc, v.arrived_at) as rn from v where v.status <> 'in_consult' and v.missed is null),
    s as (select x.consultant_id, min(x.start_time) filter (where x.start_time > n) as later, bool_or(n between x.start_time and x.end_time) as open from crm.consultant_session x
      where x.centre_id = p_centre and x.active and x.deleted_at is null and x.weekday = extract(dow from d0) and (x.valid_from is null or x.valid_from <= d0) and (x.valid_to is null or x.valid_to >= d0) and (p_doctors is null or x.consultant_id = any (p_doctors)) group by 1)
    select jsonb_build_object(
      'doctors', coalesce((select jsonb_agg(jsonb_strip_nulls(jsonb_build_object('id', d.id, 'name', d.full_name, 'area', sp.name, 'area_gu', t.gu, 'area_hi', t.hi, 'room', crm_private.room_of(d.id, p_centre), 'n', (select count(*) from q where q.consultant_id = d.id),
          'now', (select jsonb_agg(jsonb_build_object('t', v.token_no, 'i', v.i, 'at', v.called_at) order by v.called_at) from v where v.consultant_id = d.id and v.status = 'in_consult'),
          'next', (select jsonb_agg(jsonb_build_object('t', q.token_no, 'i', q.i) order by q.rn) from q where q.consultant_id = d.id and q.rn <= 8))) order by d.full_name, d.id)
        from crm.consultant d left join crm.speciality sp on sp.id = d.speciality_id left join lateral (select x.gu, x.hi from crm.translation x where x.en = sp.name limit 1) t on true where d.id in (select v.consultant_id from v)), '[]'::jsonb),
      'missed', coalesce((select jsonb_agg(jsonb_build_object('t', m.token_no, 'i', m.i, 'name', d.full_name) order by m.missed desc) from (select * from v where v.missed > now() - interval '90 minutes' order by v.missed desc limit 8) m join crm.consultant d on d.id = m.consultant_id), '[]'::jsonb),
      'later', coalesce((select jsonb_agg(jsonb_strip_nulls(jsonb_build_object('name', d.full_name, 'room', crm_private.room_of(d.id, p_centre, (d0 + s.later) at time zone 'Asia/Kolkata'), 'from', to_char(s.later, 'HH24:MI'))) order by s.later, d.full_name)
        from s join crm.consultant d on d.id = s.consultant_id and d.active and d.deleted_at is null
        where s.later is not null and not coalesce(s.open, false) and d.id not in (select v.consultant_id from v) and not exists (select 1 from crm.calendar_block b where b.consultant_id = d.id and b.deleted_at is null and b.starts_at <= (d0 + s.later) at time zone 'Asia/Kolkata' and b.ends_at > (d0 + s.later) at time zone 'Asia/Kolkata')), '[]'::jsonb)) into j;
  elsif p_kind = 'beds' then
    with b as materialized (
      select x.id, x.code, x.status, x.display_order, x.ward_id, w.name as ward, w.display_order as word, a.id as adm, crm_private.initials(p.full_name) as i, greatest(1, d0 - (coalesce(a.admitted_at, a.arrived_at) at time zone 'Asia/Kolkata')::date + 1) as day,
        a.id is not null and (a.expected_discharge_on = d0 or exists (select 1 from crm.discharge_case g where g.admission_id = a.id and g.deleted_at is null and g.status = 'in_progress')) as home,
        (select to_char(o.slot_start at time zone 'Asia/Kolkata', 'HH24:MI') from crm.ot_booking o where o.person_id = a.person_id and o.centre_id = p_centre and o.deleted_at is null and o.status not in ('cancelled', 'out') and o.slot_start >= t0 and o.slot_start < t0 + interval '1 day' order by o.slot_start limit 1) as op
      from crm.bed x join crm.ward w on w.id = x.ward_id and w.deleted_at is null left join crm.admission a on a.current_bed_id = x.id and a.status = 'admitted' and a.deleted_at is null left join crm.person p on p.id = a.person_id
      where x.centre_id = p_centre and x.active and x.deleted_at is null and (p_wards is null or x.ward_id = any (p_wards)))
    select jsonb_build_object(
      'numbers', (select jsonb_build_object('ready', count(*) filter (where b.status = 'ready'), 'reserved', count(*) filter (where b.status = 'reserved'), 'occupied', count(*) filter (where b.status = 'occupied'), 'cleaning', count(*) filter (where b.status = 'cleaning'), 'out', count(*) filter (where b.status in ('blocked', 'maintenance')), 'home', count(*) filter (where b.home)) from b)
        || jsonb_build_object('coming', case when p_wards is null then (select count(*) from crm.admission_case k where k.centre_id = p_centre and k.planned_admission_on = d0 and k.closed_at is null and k.deleted_at is null) end),
      'wards', coalesce((select jsonb_agg(w.j order by w.word, w.name) from (select max(b.word) as word, max(b.ward) as name, jsonb_build_object('name', max(b.ward), 'beds', jsonb_agg(jsonb_strip_nulls(jsonb_build_object('c', b.code, 's', b.status, 'i', case when b.adm is not null then b.i end, 'd', case when b.adm is not null then b.day end, 'home', case when b.home then true end, 'op', b.op)) order by b.display_order, b.code)) as j from b group by b.ward_id) w), '[]'::jsonb)) into j;
  elsif p_kind = 'stays' then
    with a as materialized (
      select x.id, b.code, b.display_order, w.id as ward_id, coalesce(w.name, 'No bed yet') as ward, coalesce(w.display_order, 9999) as word, crm_private.initials(p.full_name) as i, d.full_name as doctor, (coalesce(x.admitted_at, x.arrived_at) at time zone 'Asia/Kolkata')::date as since, x.expected_discharge_on as until, k.expected_stay_days as planned,
        x.expected_discharge_on = d0 or exists (select 1 from crm.discharge_case g where g.admission_id = x.id and g.deleted_at is null and g.status = 'in_progress') as home,
        (select jsonb_build_object('at', to_char(o.slot_start at time zone 'Asia/Kolkata', 'HH24:MI'), 's', case when o.status = 'booked' then 'planned' when o.status = 'out' then 'done' else 'now' end) from crm.ot_booking o where o.person_id = x.person_id and o.centre_id = p_centre and o.deleted_at is null and o.status <> 'cancelled' and o.slot_start >= t0 and o.slot_start < t0 + interval '1 day' order by (o.status = 'out'), o.slot_start limit 1) as op,
        exists (select 1 from crm.care_order o where o.person_id = x.person_id and o.is_critical and o.reported_at is not null and o.seen_at is null and o.status not in ('closed', 'declined', 'cancelled') and o.deleted_at is null) as critical,
        (select count(*) from crm.task t join crm.role r on r.id = t.owner_role_id and r.code in ('nursing_incharge', 'patient_coordinator') where t.person_id = x.person_id and t.centre_id = p_centre and t.status = 'open' and t.deleted_at is null and t.due_at < now()) as late,
        not exists (select 1 from crm.daily_plan y where y.admission_id = x.id and y.plan_date = d0 and y.deleted_at is null) as no_plan
      from crm.admission x join crm.person p on p.id = x.person_id left join crm.consultant d on d.id = x.consultant_id left join crm.bed b on b.id = x.current_bed_id left join crm.ward w on w.id = b.ward_id left join crm.admission_case k on k.id = x.admission_case_id
      where x.centre_id = p_centre and x.status = 'admitted' and x.deleted_at is null and (p_wards is null or b.ward_id = any (p_wards))),
    z as (select a.*, d0 - a.since + 1 as day, coalesce(a.until - a.since + 1, nullif(a.planned, 0)) as days from a)
    select jsonb_build_object(
      'numbers', (select jsonb_build_object('all', count(*), 'home', count(*) filter (where z.home), 'op', count(*) filter (where z.op is not null), 'long', count(*) filter (where z.day > z.days), 'critical', count(*) filter (where z.critical), 'no_plan', count(*) filter (where z.no_plan)) from z),
      'wards', coalesce((select jsonb_agg(w.j order by w.word, w.name) from (select max(z.word) as word, max(z.ward) as name, jsonb_build_object('name', max(z.ward), 'rows', jsonb_agg(jsonb_strip_nulls(jsonb_build_object('c', coalesce(z.code, '–'), 'i', z.i, 'dr', z.doctor, 'd', greatest(z.day, 1), 'of', z.days, 'long', case when z.day > z.days then true end, 'home', case when z.home then true end, 'op', z.op, 'critical', case when z.critical then true end, 'late', nullif(z.late, 0), 'no_plan', case when z.no_plan then true end)) order by z.display_order, z.code)) as j from z group by z.ward_id) w), '[]'::jsonb)) into j;
  else
    return null;
  end if;
  return j || (select jsonb_build_object('kind', p_kind, 'place', jsonb_strip_nulls(jsonb_build_object('en', regexp_replace(c.name, '^Health1 ', ''), 'gu', c.name_gu, 'hi', c.name_hi))) from crm.centre c where c.id = p_centre);
end $$;

-- The command centre on a wall: where the patients are, what is off its limit and who has it in hand. Numbers only, no patient and no amount.
create or replace function crm_private.wall_command(p_centres uuid[])
returns jsonb language sql stable security definer set search_path to ''
as $$
  with l as materialized (select r.centre_id, r.stop, r.stage, r.person_id, (r.nobody or r.late_from < now()) is true as is_late from crm.line_row r where r.open and not r.is_training and r.centre_id = any (p_centres)),
  dn as materialized (select * from crm_private.day_numbers(p_centres)),
  ld as materialized (select x.centre_id, x.stop, sum(x.lost) as lost, sum(x.lost + x.went_on) as gone from crm.line_day x where x.centre_id = any (p_centres) and x.day > crm_private.today_ist() - 30 group by 1, 2),
  wn as materialized (select * from crm_private.watch_now(p_centres)),
  wr as (select distinct on (w.code) w.* from crm.watch_rule w where w.deleted_at is null and w.active order by w.code, w.centre_id nulls first),
  bd as materialized (select b.centre_id, count(*) filter (where b.status not in ('blocked', 'maintenance'))::int as total, count(*) filter (where b.status in ('occupied', 'reserved'))::int as taken, count(*) filter (where b.status = 'ready')::int as free, count(*) filter (where w.kind = 'icu')::int as icu_all, count(*) filter (where w.kind = 'icu' and b.status = 'ready')::int as icu from crm.bed b join crm.ward w on w.id = b.ward_id and w.kind in ('ward', 'icu') where b.centre_id = any (p_centres) and b.active and b.deleted_at is null group by 1),
  ot as materialized (select o.centre_id, count(*)::int as total, count(*) filter (where o.status in ('ended', 'out'))::int as done, count(*) filter (where o.status in ('in_ot', 'anaesthesia', 'started'))::int as running, count(*) filter (where o.status in ('booked', 'sent_for') and o.slot_start < now() - interval '15 minutes')::int as late from crm.ot_booking o where o.centre_id = any (p_centres) and o.deleted_at is null and o.status <> 'cancelled' and not o.is_training and (o.slot_start at time zone 'Asia/Kolkata')::date = crm_private.today_ist() group by 1),
  dc as materialized (select d.centre_id, count(*)::int as n from crm.discharge_case d where d.centre_id = any (p_centres) and d.status = 'in_progress' and d.fit_at is not null and d.deleted_at is null group by 1)
  select jsonb_build_object(
    'stops', coalesce((select jsonb_object_agg(z.stop, jsonb_build_object('n', z.n, 'late', z.late)) from (select l.stop, count(*) as n, count(*) filter (where l.is_late) as late from l group by 1) z), '{}'::jsonb),
    'lost', coalesce((select jsonb_object_agg(z.stop, z.pc) from (select ld.stop, round(100.0 * sum(ld.lost) / nullif(sum(ld.gone), 0)) as pc from ld group by 1) z), '{}'::jsonb),
    'people', (select count(distinct l.person_id) from l), 'late', (select count(distinct l.person_id) from l where l.is_late),
    'undated', (select count(*) from l where l.stop = 'surgery' and l.stage in ('advised', 'told', 'missed')),
    'free', (select coalesce(sum(bd.free), 0) from bd), 'icu', (select case when sum(bd.icu_all) > 0 then sum(bd.icu) end from bd),
    'done', (select count(*) from crm.task k where k.centre_id = any (p_centres) and k.status = 'done' and k.completed_at >= crm_private.today_ist()::timestamp at time zone 'Asia/Kolkata' and k.deleted_at is null),
    'limits', (select jsonb_object_agg(z.code, z.target) from (select distinct on (m.code) m.code, m.target from crm.measure_target m where m.active and m.deleted_at is null and (m.centre_id is null or (cardinality(p_centres) = 1 and m.centre_id = p_centres[1])) order by m.code, m.centre_id nulls last) z where z.target is not null),
    'hospitals', (select jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name, 'late', (select count(distinct l.person_id) from l where l.centre_id = c.id and l.is_late),
        'n', (select coalesce(jsonb_object_agg(z.stop, jsonb_build_object('n', z.n, 'late', z.late)), '{}'::jsonb) from (select l.stop, count(*) as n, count(*) filter (where l.is_late) as late from l where l.centre_id = c.id group by 1) z),
        'undated', (select jsonb_build_object('n', count(*), 'late', count(*) filter (where l.is_late)) from l where l.centre_id = c.id and l.stop = 'surgery' and l.stage in ('advised', 'told', 'missed')),
        'first_call', (select round(dn.now_value) from dn where dn.centre_id = c.id and dn.code = 'FIRST_CALL'), 'opd_wait', (select round(dn.now_value) from dn where dn.centre_id = c.id and dn.code = 'OPD_WAIT'),
        'beds', coalesce((select to_jsonb(bd) - 'centre_id' from bd where bd.centre_id = c.id), '{"total": 0, "taken": 0, "free": 0, "icu": 0, "icu_all": 0}'::jsonb), 'theatre', coalesce((select to_jsonb(ot) - 'centre_id' from ot where ot.centre_id = c.id), '{"total": 0, "done": 0, "running": 0, "late": 0}'::jsonb),
        'fit', coalesce((select dc.n from dc where dc.centre_id = c.id), 0), 'lost', (select round(100.0 * ld.lost / nullif(ld.gone, 0)) from ld where ld.centre_id = c.id and ld.stop = 'surgery')) order by c.display_order, c.name) from crm.centre c where c.id = any (p_centres)),
    'today', (select jsonb_agg(jsonb_build_object('code', t.code, 'name', t.name, 'n', z.v, 'usual', z.u) order by t.display_order) from (select distinct on (m.code) m.* from crm.measure_target m where m.active and m.deleted_at is null and m.centre_id is null and m.unit = 'count' and m.more_is_better order by m.code) t left join lateral (select round(sum(dn.now_value)) as v, round(sum(dn.usual)) as u from dn where dn.code = t.code) z on true),
    'watch', coalesce((select jsonb_agg(jsonb_build_object('code', wn.code, 'centre_id', wn.centre_id, 'centre', c.name, 'n', wn.n, 'text', replace(replace(case when wn.n = 1 then coalesce(wr.name_one, wr.name) when wn.n = 0 and wn.code = 'ICU_FULL' then 'No intensive-care bed free' else wr.name end, '{n}', wn.n::text), '{x}', trim_scale(wr.limit_value)::text), 'advice', replace(wr.advice, '{x}', trim_scale(wr.limit_value)::text), 'x', wr.limit_value, 'name', wr.name, 'serious', wr.serious,
        'given', (select jsonb_build_object('who', crm_private.staff_name(g.owner_staff_id), 'due', g.due_at) from crm.task g where g.centre_id = wn.centre_id and g.about = wn.code and g.status = 'open' and g.deleted_at is null order by g.due_at limit 1)) order by wr.serious desc, wr.display_order, wn.n desc) from wn join wr on wr.code = wn.code join crm.centre c on c.id = wn.centre_id), '[]'::jsonb),
    'desks', case when cardinality(p_centres) = 1 then (select jsonb_agg(jsonb_build_object('name', z.name, 'n', z.n, 'late', z.late) order by z.late desc, z.n desc) from (select r.name, count(distinct coalesce(k.person_id, k.id)) as n, count(distinct coalesce(k.person_id, k.id)) filter (where k.due_at < now()) as late from crm.task k join crm.role r on r.id = k.owner_role_id join crm.task_type tt on tt.id = k.task_type_id
        where k.centre_id = p_centres[1] and k.status = 'open' and k.deleted_at is null and (k.due_at < (select crm_private.now_until()) or tt.show_at_once or k.running) group by r.id, r.name) z) end,
    'kind', 'command', 'place', case when cardinality(p_centres) = 1 then (select jsonb_strip_nulls(jsonb_build_object('en', regexp_replace(c.name, '^Health1 ', ''), 'gu', c.name_gu, 'hi', c.name_hi)) from crm.centre c where c.id = p_centres[1]) else '{"en": "All hospitals", "gu": "બધી હોસ્પિટલ", "hi": "सभी अस्पताल"}'::jsonb end)
$$;

-- An event: how many have come. No names.
create or replace function crm_private.wall_event(p_programme uuid)
returns jsonb language sql stable security definer set search_path to ''
as $$
  select jsonb_build_object('kind', 'event', 'title', pr.name, 'registered', pr.registered, 'came', pr.attended,
    'today', (select count(distinct k.registration_id) from crm.programme_checkin k where k.programme_id = pr.id and k.scan_type = 'checkin' and k.deleted_at is null and k.scanned_at >= crm_private.today_ist()::timestamp at time zone 'Asia/Kolkata'),
    'hour', (select count(distinct k.registration_id) from crm.programme_checkin k where k.programme_id = pr.id and k.scan_type = 'checkin' and k.deleted_at is null and k.scanned_at > now() - interval '1 hour'), 'place', jsonb_build_object('en', coalesce(pr.venue_name, regexp_replace(pr.centre_name, '^Health1 ', ''))))
  from crm.programme_summary pr where pr.id = p_programme
$$;

-- What one screen shows, whatever its kind.
create or replace function crm_private.wall_picture(p_kind text, p_centre uuid, p_doctors uuid[], p_wards uuid[], p_programme uuid)
returns jsonb language sql stable security definer set search_path to ''
as $$ select case p_kind when 'command' then crm_private.wall_command(case when p_centre is not null then array[p_centre] else (select array_agg(c.id) from crm.centre c where c.active and c.deleted_at is null) end) when 'event' then crm_private.wall_event(p_programme) else crm_private.wall_data(p_kind, p_centre, p_doctors, p_wards) end $$;

-- The door for the TVs. Without a token: a screen that is new asks for its number. With one: what it shows, or nothing any more.
create or replace function crm_private.api_wall(p jsonb)
returns jsonb language plpgsql security definer set search_path to ''
as $$
declare s crm.wall_screen; v_token text; v_code text; j jsonb; v_mark text;
begin
  if p ->> 'token' is not null then
    if p ->> 'token' !~ '^[0-9a-f]{36}$' then return null; end if;
    select * into s from crm.wall_screen where token_hash = encode(extensions.digest(p ->> 'token', 'sha256'), 'hex') and deleted_at is null and stopped_at is null;
    if s.id is null or (s.connected_at is null and s.code_until < now()) then return null; end if;
    if s.connected_at is null then return jsonb_build_object('code', s.code, 'until', s.code_until); end if;
    insert into crm_private.wall_seen as w (screen_id, seen_from) values (s.id, left(p ->> 'from', 300)) on conflict (screen_id) do update set seen_at = now(), seen_from = excluded.seen_from where w.seen_at < now() - interval '1 minute';
    j := crm_private.wall_picture(s.kind, s.centre_id, s.doctor_ids, s.ward_ids, s.programme_id) || jsonb_build_object('name', s.name, 'languages', s.languages); if j is null then return null; end if; v_mark := md5(j::text);
    return case when p ->> 'have' = v_mark then jsonb_build_object('same', true, 'at', now()) else j || jsonb_build_object('mark', v_mark, 'at', now()) end;
  end if;
  if (select count(*) from crm.wall_screen x where x.connected_at is null and x.created_at > now() - interval '10 minutes') >= 60 then return jsonb_build_object('busy', true); end if;
  update crm.wall_screen set deleted_at = now() where connected_at is null and deleted_at is null and code_until < now() - interval '1 hour';
  v_token := encode(extensions.gen_random_bytes(18), 'hex');
  loop
    v_code := lpad((('x' || encode(extensions.gen_random_bytes(4), 'hex'))::bit(32)::bigint % 1000000)::text, 6, '0');
    exit when not exists (select 1 from crm.wall_screen x where x.code = v_code and x.connected_at is null and x.deleted_at is null);
  end loop;
  insert into crm.wall_screen (code, code_until, token_hash) values (v_code, now() + interval '15 minutes', encode(extensions.digest(v_token, 'sha256'), 'hex'));
  return jsonb_build_object('token', v_token, 'code', v_code, 'until', now() + interval '15 minutes');
end $$;

-- The same picture for a colleague who is signed in. A doctor sees the own waiting room only.
create or replace function crm_private.wall_now(p_kind text, p_centre uuid, p_programme uuid)
returns jsonb language plpgsql stable security definer set search_path to ''
as $$
declare v_own uuid := crm_private.own_consultant_id(); v_c uuid[];
begin
  if p_kind = 'command' then
    v_c := crm_private.my_centres('line.view', p_centre); if v_own is not null or cardinality(v_c) = 0 then raise exception 'You are not allowed to see this screen' using errcode = 'insufficient_privilege'; end if;
    return crm_private.wall_command(v_c) || jsonb_build_object('languages', '["en"]'::jsonb, 'at', now());
  elsif p_kind = 'event' then
    if not exists (select 1 from crm.programme x where x.id = p_programme and x.deleted_at is null and crm_private.sees_centre(x.centre_id)) then raise exception 'This event is not here any more' using errcode = 'check_violation'; end if;
    return crm_private.wall_event(p_programme) || jsonb_build_object('languages', '["en"]'::jsonb, 'at', now());
  end if;
  if p_centre is null or p_kind not in ('opd', 'beds', 'stays') or not crm_private.can(case when p_kind = 'opd' then 'opd.view' else 'bed.view' end, p_centre) or (v_own is not null and p_kind <> 'opd') then
    raise exception 'You are not allowed to see this screen' using errcode = 'insufficient_privilege'; end if;
  return crm_private.wall_data(p_kind, p_centre, case when v_own is not null then array[v_own] end) || jsonb_build_object('languages', case when p_kind = 'opd' then '["gu", "en"]'::jsonb else '["en"]'::jsonb end, 'at', now());
end $$;

create or replace function crm_private.wall_screens(p_centre uuid)
returns jsonb language plpgsql stable security definer set search_path to ''
as $$
declare v_c uuid[] := crm_private.my_centres('masters.manage', p_centre); v_all boolean := crm_private.can('masters.manage', null);
begin
  if array_length(v_c, 1) is null then raise exception 'You are not allowed to set up screens' using errcode = 'insufficient_privilege'; end if;
  return jsonb_build_object('at', now(), 'all', v_all and p_centre is null,
    'events', coalesce((select jsonb_agg(jsonb_build_object('id', y.id, 'name', y.name, 'centre_id', y.centre_id) order by y.start_date) from crm.programme y where y.centre_id = any (v_c) and y.deleted_at is null and coalesce(y.end_date, y.start_date) >= crm_private.today_ist()), '[]'::jsonb),
    'screens', coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name, 'kind', s.kind, 'centre_id', s.centre_id, 'centre', coalesce(c.name, 'All hospitals'), 'programme_id', s.programme_id, 'languages', s.languages, 'doctor_ids', s.doctor_ids, 'ward_ids', s.ward_ids, 'connected_at', s.connected_at, 'by', crm_private.staff_name(s.created_by), 'seen_at', w.seen_at, 'seen_from', w.seen_from,
        'only', (select string_agg(o.name, ', ' order by o.name) from (select d.full_name as name from crm.consultant d where d.id = any (s.doctor_ids) union all select x.name from crm.ward x where x.id = any (s.ward_ids) union all select y.name from crm.programme y where y.id = s.programme_id) o)) order by c.display_order nulls first, c.name, s.name)
      from crm.wall_screen s left join crm.centre c on c.id = s.centre_id left join crm_private.wall_seen w on w.screen_id = s.id where (s.centre_id = any (v_c) or (s.centre_id is null and v_all and p_centre is null)) and s.connected_at is not null and s.stopped_at is null and s.deleted_at is null), '[]'::jsonb),
    'hospitals', (select jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name) order by c.display_order, c.name) from crm.centre c where c.id = any (v_c) and c.active),
    'doctors', coalesce((select jsonb_agg(jsonb_build_object('id', d.id, 'name', d.full_name, 'centre_id', x.centre_id) order by d.full_name) from (select distinct y.consultant_id, y.centre_id from crm.consultant_session y where y.centre_id = any (v_c) and y.active and y.deleted_at is null) x join crm.consultant d on d.id = x.consultant_id and d.active and d.deleted_at is null), '[]'::jsonb),
    'wards', coalesce((select jsonb_agg(jsonb_build_object('id', w.id, 'name', w.name, 'centre_id', w.centre_id) order by w.display_order, w.name) from crm.ward w where w.centre_id = any (v_c) and w.active and w.deleted_at is null), '[]'::jsonb));
end $$;

create or replace function crm_private.wall_screen_save(p jsonb)
returns uuid language plpgsql security definer set search_path to ''
as $$
declare s crm.wall_screen; v_centre uuid := nullif(p ->> 'centre', '')::uuid; v_name text := btrim(coalesce(p ->> 'name', '')); v_kind text := p ->> 'kind'; v_code text := regexp_replace(coalesce(p ->> 'code', ''), '\D', '', 'g'); v_lang text[]; v_doctors uuid[]; v_wards uuid[]; v_event uuid;
begin
  if nullif(p ->> 'id', '') is not null then
    select * into s from crm.wall_screen where id = (p ->> 'id')::uuid and connected_at is not null and stopped_at is null and deleted_at is null for update;
    if s.id is null or not crm_private.can('masters.manage', s.centre_id) then raise exception 'This screen is not here any more' using errcode = 'check_violation'; end if;
  end if;
  if v_centre is null and v_kind is distinct from 'command' then raise exception 'Pick the hospital' using errcode = 'check_violation'; end if;
  if not crm_private.can('masters.manage', v_centre) then raise exception 'You are not allowed to set up screens at this hospital' using errcode = 'insufficient_privilege'; end if;
  if v_kind is null or v_kind not in ('opd', 'beds', 'stays', 'command', 'event') then raise exception 'Pick what the screen shows' using errcode = 'check_violation'; end if;
  if length(v_name) < 2 then raise exception 'Give the screen a name, for example "Waiting room, first floor"' using errcode = 'check_violation'; end if;
  select array_agg(x order by n) into v_lang from (select distinct on (x) x, n from jsonb_array_elements_text(coalesce(p -> 'languages', '["gu", "en"]'::jsonb)) with ordinality y(x, n) where x in ('gu', 'en', 'hi') order by x, n) z where n <= 2;
  if v_kind = 'opd' then select array_agg(d.id) into v_doctors from crm.consultant d where d.id::text in (select jsonb_array_elements_text(coalesce(p -> 'doctors', '[]'::jsonb)));
  elsif v_kind in ('beds', 'stays') then select array_agg(w.id) into v_wards from crm.ward w where w.centre_id = v_centre and w.id::text in (select jsonb_array_elements_text(coalesce(p -> 'wards', '[]'::jsonb)));
  elsif v_kind = 'event' then select y.id into v_event from crm.programme y where y.id::text = p ->> 'event' and y.centre_id = v_centre and y.deleted_at is null; if v_event is null then raise exception 'Pick the event' using errcode = 'check_violation'; end if; end if;
  if s.id is null then
    if length(v_code) <> 6 then raise exception 'Type the 6 digits that the screen shows' using errcode = 'check_violation'; end if;
    select * into s from crm.wall_screen where code = v_code and connected_at is null and deleted_at is null and code_until > now() for update;
    if s.id is null then raise exception 'No screen shows this number now. Look at the screen again: it gets a new number every 15 minutes.' using errcode = 'check_violation'; end if;
  end if;
  update crm.wall_screen set centre_id = v_centre, kind = v_kind, name = left(v_name, 80), languages = coalesce(v_lang, '{gu,en}'), doctor_ids = v_doctors, ward_ids = v_wards, programme_id = v_event, connected_at = coalesce(connected_at, now()), code = null, created_by = coalesce(created_by, crm_private.current_staff_id()) where id = s.id;
  perform crm_private.write_event(case when s.connected_at is null then 'wall.screen.connected' else 'wall.screen.changed' end, v_centre, 'wall_screen', s.id, jsonb_build_object('wall_screen_id', s.id, 'kind', v_kind), null, null);
  return s.id;
end $$;

create or replace function crm_private.wall_screen_stop(p_id uuid)
returns void language plpgsql security definer set search_path to ''
as $$
declare s crm.wall_screen;
begin
  select * into s from crm.wall_screen where id = p_id and connected_at is not null and stopped_at is null and deleted_at is null for update;
  if s.id is null or not crm_private.can('masters.manage', s.centre_id) then raise exception 'This screen is not here any more' using errcode = 'check_violation'; end if;
  update crm.wall_screen set stopped_at = now() where id = s.id;
  perform crm_private.write_event('wall.screen.stopped', s.centre_id, 'wall_screen', s.id, jsonb_build_object('wall_screen_id', s.id, 'kind', s.kind), null, null);
end $$;

create or replace function crm.api_wall(p jsonb) returns jsonb language sql volatile set search_path to '' as $$ select crm_private.api_wall(p) $$;
create or replace function crm.wall_now(p_kind text, p_centre uuid default null, p_programme uuid default null) returns jsonb language sql stable set search_path to '' as $$ select crm_private.wall_now(p_kind, p_centre, p_programme) $$;
create or replace function crm.wall_screens(p_centre uuid default null) returns jsonb language sql stable set search_path to '' as $$ select crm_private.wall_screens(p_centre) $$;
create or replace function crm.wall_screen_save(p jsonb) returns uuid language sql volatile set search_path to '' as $$ select crm_private.wall_screen_save(p) $$;
create or replace function crm.wall_screen_stop(p_id uuid) returns void language sql volatile set search_path to '' as $$ select crm_private.wall_screen_stop(p_id) $$;
revoke execute on function crm_private.room_of(uuid, uuid, timestamptz), crm_private.initials(text), crm_private.wall_data(text, uuid, uuid[], uuid[]), crm_private.wall_command(uuid[]), crm_private.wall_event(uuid), crm_private.wall_picture(text, uuid, uuid[], uuid[], uuid) from public, anon, authenticated;
revoke execute on function crm_private.api_wall(jsonb), crm_private.wall_now(text, uuid, uuid), crm_private.wall_screens(uuid), crm_private.wall_screen_save(jsonb), crm_private.wall_screen_stop(uuid), crm.api_wall(jsonb), crm.wall_now(text, uuid, uuid), crm.wall_screens(uuid), crm.wall_screen_save(jsonb), crm.wall_screen_stop(uuid) from public, anon;
grant execute on function crm_private.api_wall(jsonb), crm.api_wall(jsonb) to anon, authenticated, service_role;
grant execute on function crm_private.wall_now(text, uuid, uuid), crm_private.wall_screens(uuid), crm_private.wall_screen_save(jsonb), crm_private.wall_screen_stop(uuid), crm.wall_now(text, uuid, uuid), crm.wall_screens(uuid), crm.wall_screen_save(jsonb), crm.wall_screen_stop(uuid) to authenticated, service_role;

-- The room beside the doctor: at the check-in desk, on the token and on the OPD board.
select crm_private.put_in('crm_private.check_in_desk(uuid,boolean)', 'room_of', array[$a$'sid', c.speciality_id, 'hours'$a$, $b$'sid', c.speciality_id, 'room', crm_private.room_of(c.id, p_centre), 'hours'$b$]);
select crm_private.put_in('crm_private.token_card(uuid)', 'room_of', array[$a$'area', sp.name, 'centre', ce.name,$a$, $b$'area', sp.name, 'room', crm_private.room_of(v.consultant_id, v.centre_id, v.arrived_at), 'centre', ce.name,$b$]);
select crm_private.put_in('crm_private.opd_flow(uuid)', 'room_of', array[$a$'speciality', s.name, 'centre_id', dc.centre_id,$a$, $b$'speciality', s.name, 'room', crm_private.room_of(d.id, dc.centre_id), 'centre_id', dc.centre_id,$b$]);
