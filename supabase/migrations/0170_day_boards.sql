-- 0170: the day of the day-care and of the health checks as live boards, with every next step in the side panel.
--   * daycare_day: every chair with its sessions as they really run, and the patients who have to be given a new day.
--     health_day: the checks of a day and how far each one is, reports not given yet, patients who did not come, patients whose yearly check is due.
--   * A session or a health check can be moved, a session alone or with the rest of its course. The call to confirm comes again for the new day.
--   * A missed session is booked again as the same session of the same course, so that nobody loses count of a chemotherapy.
--   * Two people can no longer book the same chair, or the same theatre or surgeon, at the same moment.
--   * A patient who is here for a health check counts as in the hospital: other desks can speak to them there.
--   * The patient's chart shows day-care sessions, health checks, second opinions and visits at home.
-- Rollback: apply the function texts of 0092, 0100, 0131, 0134, 0147, 0151 and 0169 again; the new columns and functions can stay.

alter table crm.daycare_session add column if not exists confirmed_at timestamptz, add column if not exists moved_at timestamptz;
alter table crm.health_check add column if not exists moved_at timestamptz;
create index if not exists daycare_session_open_idx on crm.daycare_session (centre_id, starts_at) where status in ('booked', 'arrived', 'in_chair') and deleted_at is null;
create index if not exists health_check_open_idx on crm.health_check (centre_id, booked_for) where status in ('booked', 'arrived', 'tests_done', 'reviewed') and deleted_at is null;

create or replace view crm.daycare_session_live with (security_invoker = true) as
select s.id, s.centre_id, s.chair_id, c.code as chair_code, c.name as chair_name, c.kind as chair_kind, s.person_id, p.full_name, p.health1_id, s.consultant_id, k.full_name as consultant_name,
  s.series_id, s.cycle_no, s.cycles_total, s.purpose, s.starts_at, s.ends_at, s.status, s.arrived_at, s.started_at, s.ended_at, s.note,
  s.status = 'booked' and now() > s.starts_at + interval '15 minutes' as is_late, s.confirmed_at, s.moved_at
from crm.daycare_session s join crm.daycare_chair c on c.id = s.chair_id join crm.person p on p.id = s.person_id left join crm.consultant k on k.id = s.consultant_id
where s.deleted_at is null;

-- 1. The day of every chair.
create or replace function crm_private.daycare_day(p_centre uuid, p_day date) returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_c uuid[] := crm_private.my_centres('daycare.view', p_centre); v_own uuid := crm_private.own_consultant_id(); v_mine uuid[]; v_today date := crm_private.today_ist(); v_day date := coalesce(p_day, crm_private.today_ist()); v_first date; v jsonb; v_people uuid[];
begin
  if v_day not between v_today - 400 and v_today + 400 then raise exception 'Pick a day within a year from today' using errcode = 'check_violation'; end if;
  if array_length(v_c, 1) is null then raise exception 'You are not allowed to see the day-care' using errcode = 'insufficient_privilege'; end if;
  if v_own is not null then select coalesce(array_agg(o), '{}') into v_mine from crm_private.own_patient_ids() o; end if;
  v_first := case when v_day between v_today and v_today + 6 then v_today else v_day - 3 end;
  with d as materialized (
    select s.*, (s.starts_at at time zone 'Asia/Kolkata')::date as d from crm.daycare_session s where s.centre_id = any (v_c) and s.deleted_at is null and s.status <> 'cancelled'
      and s.starts_at >= v_first::timestamp at time zone 'Asia/Kolkata' and s.starts_at < (v_first + 7)::timestamp at time zone 'Asia/Kolkata'),
  t as materialized (
    select d.*, coalesce(d.started_at, d.starts_at) as x0, coalesce(d.ended_at, case when d.started_at is not null and v_day = v_today then greatest(now(), d.started_at + (d.ends_at - d.starts_at)) end, d.ends_at) as x1,
      v_own is null or d.consultant_id = v_own or d.person_id = any (v_mine) as told from d where d.d = v_day),
  m as materialized (
    select k.id as task, k.subject_id as sid, k.person_id, k.centre_id, k.due_at, ro.name as desk, st.full_name as staff from crm.task k join crm.task_type tt on tt.id = k.task_type_id and tt.code = 'DAYCARE_MISSED'
      left join crm.role ro on ro.id = k.owner_role_id left join crm.staff st on st.id = k.owner_staff_id
    where k.status = 'open' and k.deleted_at is null and k.centre_id = any (v_c) and (v_own is null or k.person_id = any (v_mine)))
  select jsonb_build_object('at', now(), 'day', v_day, 'today', v_today, 'can', crm_private.can_any('daycare.manage'),
    'chairs', (select coalesce(jsonb_agg(r.j order by r.co, r.cn, r.ord, r.name), '[]'::jsonb) from (
        select c.display_order as co, c.name as cn, h.display_order as ord, h.name, jsonb_build_object('id', h.id, 'name', h.name, 'kind', h.kind, 'centre_id', h.centre_id, 'centre', c.name, 'list', coalesce((
          select jsonb_agg((case when t.told then jsonb_build_object('pid', t.person_id, 'name', p.full_name, 'age', crm_private.age_of(p.date_of_birth), 'sex', p.gender, 'what', t.purpose, 'n', t.cycle_no, 'of', t.cycles_total, 'sure', t.confirmed_at is not null,
              'open', case when t.status in ('booked', 'arrived', 'in_chair') then 'daycare:' || t.id else (select 'task:' || m.task from m where m.sid = t.id limit 1) end) else jsonb_build_object('hidden', true) end)
            || jsonb_build_object('id', t.id, 'from', t.x0, 'to', t.x1, 'slot', t.starts_at, 'status', t.status, 'doctor', co.full_name, 'since', t.arrived_at,
              'late', t.status = 'booked' and now() > t.starts_at + interval '15 minutes', 'over', t.status = 'in_chair' and now() > t.started_at + (t.ends_at - t.starts_at) + interval '10 minutes') order by t.x0, t.id)
          from t join crm.person p on p.id = t.person_id left join crm.consultant co on co.id = t.consultant_id where t.chair_id = h.id), '[]'::jsonb)) as j
        from crm.daycare_chair h join crm.centre c on c.id = h.centre_id where h.centre_id = any (v_c) and h.deleted_at is null and (h.active or exists (select 1 from t where t.chair_id = h.id))) r),
    'days', (select jsonb_agg(jsonb_build_object('day', x::date, 'n', (select count(*) from d where d.d = x::date and d.status <> 'no_show')) order by x) from generate_series(v_first::timestamp, v_first::timestamp + interval '6 days', interval '1 day') x),
    'numbers', (select jsonb_build_object('total', count(*) filter (where t.status <> 'no_show'), 'booked', count(*) filter (where t.status = 'booked'), 'here', count(*) filter (where t.status = 'arrived'), 'chair', count(*) filter (where t.status = 'in_chair'),
        'done', count(*) filter (where t.status = 'done'), 'missed', count(*) filter (where t.status = 'no_show'), 'late', count(*) filter (where t.status = 'booked' and now() > t.starts_at + interval '15 minutes'),
        'unsure', count(*) filter (where t.status = 'booked' and t.confirmed_at is null)) from t),
    'again', jsonb_build_object('n', (select count(*) from m), 'list', (select coalesce(jsonb_agg(z.j order by z.due), '[]'::jsonb) from (
        select m.due_at as due, jsonb_build_object('open', 'task:' || m.task, 'pid', m.person_id, 'name', p.full_name, 'what', s.purpose, 'n', s.cycle_no, 'of', s.cycles_total, 'was', s.starts_at, 'doctor', co.full_name, 'centre', c.name, 'desk', m.desk, 'staff', m.staff, 'due', m.due_at) as j
        from m join crm.person p on p.id = m.person_id left join crm.daycare_session s on s.id = m.sid left join crm.consultant co on co.id = s.consultant_id join crm.centre c on c.id = m.centre_id order by m.due_at limit 60) z))) into v;
  select array_agg(s.person_id) into v_people from crm.daycare_session s where s.centre_id = any (v_c) and s.deleted_at is null and s.status <> 'cancelled' and s.starts_at >= v_day::timestamp at time zone 'Asia/Kolkata' and s.starts_at < (v_day + 1)::timestamp at time zone 'Asia/Kolkata'
    and (v_own is null or s.consultant_id = v_own or s.person_id = any (v_mine));
  perform crm_private.log_list('daycare_day', v_people || array(select (x ->> 'pid')::uuid from jsonb_array_elements(v -> 'again' -> 'list') x), p_centre);
  return v;
end $$;

-- 2. The health checks of a day, and what is left over from the days before.
create or replace function crm_private.health_day(p_centre uuid, p_day date) returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_c uuid[] := crm_private.my_centres('appointment.view', p_centre); v_own uuid := crm_private.own_consultant_id(); v_mine uuid[]; v_today date := crm_private.today_ist(); v_day date := coalesce(p_day, crm_private.today_ist()); v_first date; v jsonb;
begin
  if v_day not between v_today - 400 and v_today + 400 then raise exception 'Pick a day within a year from today' using errcode = 'check_violation'; end if;
  if array_length(v_c, 1) is null then raise exception 'You are not allowed to see health checks' using errcode = 'insufficient_privilege'; end if;
  if v_own is not null then select coalesce(array_agg(o), '{}') into v_mine from crm_private.own_patient_ids() o; end if;
  v_first := case when v_day between v_today and v_today + 6 then v_today else v_day - 3 end;
  with h as materialized (
    select x.* from crm.health_check x where x.centre_id = any (v_c) and x.deleted_at is null and x.status <> 'cancelled' and (v_own is null or x.person_id = any (v_mine)) and x.booked_for between v_first and v_first + 6),
  r as materialized (
    select x.*, coalesce(x.tests_done_at, x.arrived_at) as waits from crm.health_check x where x.centre_id = any (v_c) and x.deleted_at is null and x.status in ('arrived', 'tests_done', 'reviewed') and x.booked_for <> v_day and x.booked_for < v_today and (v_own is null or x.person_id = any (v_mine))),
  m as materialized (
    select k.id as task, tt.code, k.subject_id as hid, k.person_id, k.centre_id, k.due_at, ro.name as desk, st.full_name as staff from crm.task k join crm.task_type tt on tt.id = k.task_type_id and tt.code in ('HC_MISSED', 'HC_REPEAT')
      left join crm.role ro on ro.id = k.owner_role_id left join crm.staff st on st.id = k.owner_staff_id
    where k.status = 'open' and k.deleted_at is null and k.centre_id = any (v_c) and (v_own is null or k.person_id = any (v_mine))),
  z as materialized (
    select 'day' as list, h.id, h.centre_id, h.person_id, h.plan_name, h.price_paise, h.corporate_account_id, h.booked_for, h.arrive_at, h.status, h.confirmed_at, h.arrived_at, h.tests_done_at, h.reviewed_at, h.done_at,
        case when h.status in ('booked', 'arrived', 'tests_done', 'reviewed') then 'health_check:' || h.id else (select 'task:' || m.task from m where m.hid = h.id and m.code = 'HC_MISSED' limit 1) end as open, null::timestamptz as due, null::text as desk, null::text as staff,
        row_number() over (order by h.arrive_at, h.id) as n from h where h.booked_for = v_day
    union all select 'report', r.id, r.centre_id, r.person_id, r.plan_name, r.price_paise, r.corporate_account_id, r.booked_for, r.arrive_at, r.status, r.confirmed_at, r.arrived_at, r.tests_done_at, r.reviewed_at, r.done_at, 'health_check:' || r.id, null, null, null, row_number() over (order by r.waits, r.id) from r
    union all select case m.code when 'HC_MISSED' then 'missed' else 'repeat' end, x.id, m.centre_id, m.person_id, x.plan_name, x.price_paise, x.corporate_account_id, x.booked_for, x.arrive_at, x.status, x.confirmed_at, x.arrived_at, x.tests_done_at, x.reviewed_at, x.done_at, 'task:' || m.task, m.due_at, m.desk, m.staff,
        row_number() over (partition by m.code order by m.due_at, m.task) from m join crm.health_check x on x.id = m.hid)
  select jsonb_build_object('at', now(), 'day', v_day, 'today', v_today, 'can', crm_private.can_any('appointment.manage'),
    'days', (select jsonb_agg(jsonb_build_object('day', x::date, 'n', (select count(*) from h where h.booked_for = x::date and h.status <> 'no_show')) order by x) from generate_series(v_first::timestamp, v_first::timestamp + interval '6 days', interval '1 day') x),
    'numbers', (select jsonb_build_object('total', count(*) filter (where h.status <> 'no_show'), 'booked', count(*) filter (where h.status = 'booked'), 'here', count(*) filter (where h.status = 'arrived'), 'report', count(*) filter (where h.status in ('tests_done', 'reviewed')),
        'done', count(*) filter (where h.status = 'done'), 'missed', count(*) filter (where h.status = 'no_show'), 'late', count(*) filter (where h.status = 'booked' and now() > (h.booked_for + h.arrive_at) at time zone 'Asia/Kolkata' + interval '30 minutes')) from h where h.booked_for = v_day),
    'found', (select jsonb_build_object('report', count(*) filter (where z.list = 'report'), 'missed', count(*) filter (where z.list = 'missed'), 'repeat', count(*) filter (where z.list = 'repeat')) from z),
    'rows', (select coalesce(jsonb_agg(jsonb_build_object('list', z.list, 'id', z.id, 'open', z.open, 'pid', z.person_id, 'name', p.full_name, 'h1', p.health1_id, 'age', crm_private.age_of(p.date_of_birth), 'sex', p.gender, 'plan', z.plan_name, 'price', z.price_paise, 'payer', ca.name,
        'on', z.booked_for, 'time', to_char(z.arrive_at, 'HH24:MI'), 'status', z.status, 'sure', z.confirmed_at is not null, 'arrived', z.arrived_at, 'tests', z.tests_done_at, 'seen', z.reviewed_at, 'done', z.done_at, 'centre_id', z.centre_id, 'centre', c.name,
        'late', z.list = 'day' and z.status = 'booked' and now() > (z.booked_for + z.arrive_at) at time zone 'Asia/Kolkata' + interval '30 minutes', 'due', z.due, 'desk', z.desk, 'staff', z.staff) order by z.list, z.n), '[]'::jsonb)
      from z join crm.person p on p.id = z.person_id join crm.centre c on c.id = z.centre_id left join crm.corporate_account ca on ca.id = z.corporate_account_id where z.list = 'day' and z.n <= 400 or z.n <= 60)) into v;
  perform crm_private.log_list('health_day', array(select distinct (x ->> 'pid')::uuid from jsonb_array_elements(v -> 'rows') x), p_centre);
  return v;
end $$;

-- 3. Another day. The patient keeps the place in the course; whoever confirmed the old day is asked again.
create or replace function crm_private.daycare_move(p_session uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare s crm.daycare_session; ch crm.daycare_chair; r record; v_day date := nullif(p ->> 'day', '')::date; v_start time := nullif(p ->> 'start', '')::time; v_rest boolean := coalesce((p ->> 'rest')::boolean, false); v_shift int; v_from timestamptz; v_clash text := ''; v_ids uuid[]; tk record;
begin
  select * into s from crm.daycare_session where id = p_session and deleted_at is null for update;
  if s.id is null then raise exception 'Session not found' using errcode = 'check_violation'; end if;
  if not crm_private.can('daycare.manage', s.centre_id) then raise exception 'You are not allowed to change day-care here' using errcode = 'insufficient_privilege'; end if;
  if s.status <> 'booked' then raise exception 'Only a session that is still booked can be moved' using errcode = 'check_violation'; end if;
  select * into ch from crm.daycare_chair where id = coalesce(nullif(p ->> 'chair_id', '')::uuid, s.chair_id) and centre_id = s.centre_id and deleted_at is null and active for update;
  if ch.id is null then raise exception 'Pick a chair' using errcode = 'check_violation'; end if;
  if v_day is null then raise exception 'Pick the day' using errcode = 'check_violation'; end if;
  v_start := coalesce(v_start, (s.starts_at at time zone 'Asia/Kolkata')::time); v_from := (v_day + v_start) at time zone 'Asia/Kolkata';
  if v_from < now() - interval '1 hour' then raise exception 'That time has passed' using errcode = 'check_violation'; end if;
  if v_day > crm_private.today_ist() + 400 then raise exception 'Pick a day within a year from today' using errcode = 'check_violation'; end if;
  v_shift := v_day - (s.starts_at at time zone 'Asia/Kolkata')::date;
  select array_agg(x.id) into v_ids from crm.daycare_session x where x.id = s.id or (v_rest and x.series_id = s.series_id and x.starts_at > s.starts_at and x.status = 'booked' and x.deleted_at is null);
  -- Alone, a session has to stay between its neighbours: the third cycle cannot come before the second.
  if not v_rest and exists (select 1 from crm.daycare_session x where x.series_id = s.series_id and x.id <> s.id and x.deleted_at is null and x.status in ('booked', 'arrived', 'in_chair', 'done')
      and ((x.cycle_no < s.cycle_no and x.starts_at >= v_from) or (x.cycle_no > s.cycle_no and x.starts_at <= v_from))) then
    raise exception 'That day is before the session before it or after the next one. Move the rest of the course too, or pick another day.' using errcode = 'check_violation';
  end if;
  for r in select x.id, x.starts_at, x.ends_at, ((x.starts_at at time zone 'Asia/Kolkata')::date + v_shift + v_start) at time zone 'Asia/Kolkata' as f from crm.daycare_session x where x.id = any (v_ids) order by x.starts_at loop
    if exists (select 1 from crm.daycare_session o where o.chair_id = ch.id and o.deleted_at is null and o.status not in ('cancelled', 'no_show') and not o.id = any (v_ids) and tstzrange(o.starts_at, o.ends_at) && tstzrange(r.f, r.f + (r.ends_at - r.starts_at))) then
      v_clash := v_clash || case when v_clash = '' then '' else ', ' end || to_char(r.f at time zone 'Asia/Kolkata', 'FMDD Mon');
    end if;
  end loop;
  if v_clash <> '' then raise exception 'The chair is already booked at that time on %. Pick another chair or time.', v_clash using errcode = 'check_violation'; end if;
  update crm.daycare_session x set chair_id = ch.id, starts_at = ((x.starts_at at time zone 'Asia/Kolkata')::date + v_shift + v_start) at time zone 'Asia/Kolkata',
    ends_at = (((x.starts_at at time zone 'Asia/Kolkata')::date + v_shift + v_start) at time zone 'Asia/Kolkata') + (x.ends_at - x.starts_at), confirmed_at = null, moved_at = now() where x.id = any (v_ids);
  for tk in select k.id from crm.task k join crm.task_type tt on tt.id = k.task_type_id where tt.code = 'DAYCARE_CONFIRM' and k.status = 'open' and k.deleted_at is null and k.subject_type = 'daycare_session' and k.subject_id = any (v_ids) loop
    perform crm_private.finish_task(tk.id, 'cancelled', 'Moved to another day', 'screen', null, null);
  end loop;
  perform crm_private.write_event('daycare.moved', s.centre_id, 'daycare_session', s.id, jsonb_build_object('session_id', s.id, 'series_id', s.series_id, 'cycle_no', s.cycle_no, 'from', s.starts_at, 'to', v_from, 'chair', ch.code, 'sessions', array_length(v_ids, 1)),
    s.person_id, (select health1_id from crm.person where id = s.person_id));
  return jsonb_build_object('session_id', s.id, 'moved', array_length(v_ids, 1));
end $$;

create or replace function crm_private.health_check_move(p_check uuid, p_day date, p_time time) returns void language plpgsql security definer set search_path = '' as $$
declare h crm.health_check; begin
  select * into h from crm.health_check where id = p_check and deleted_at is null for update;
  if h.id is null then raise exception 'Health check not found' using errcode = 'check_violation'; end if;
  if not crm_private.can('appointment.manage', h.centre_id) then raise exception 'You are not allowed to change this health check' using errcode = 'insufficient_privilege'; end if;
  if h.status <> 'booked' then raise exception 'Only a check that is still booked can be moved' using errcode = 'check_violation'; end if;
  if p_day is null or p_day < crm_private.today_ist() or p_day > crm_private.today_ist() + 400 then raise exception 'Pick today or a later day' using errcode = 'check_violation'; end if;
  update crm.health_check set booked_for = p_day, arrive_at = coalesce(p_time, arrive_at), confirmed_at = null, moved_at = now() where id = h.id;
  perform crm_private.hc_close_tasks(h.id, 'HC_CONFIRM', 'done', 'Moved to another day');
  perform crm_private.write_event('health_check.moved', h.centre_id, 'health_check', h.id, jsonb_build_object('health_check_id', h.id, 'from', h.booked_for, 'to', p_day), h.person_id, (select health1_id from crm.person where id = h.person_id));
end $$;

-- 4. Booking: one at a time for each chair, and a missed session comes back as the same session of its course.
select crm_private.put_in('crm_private.daycare_book(jsonb)', 'v_again', array[
  'v_clash text := ''''; v_first uuid; v_id uuid; v_h1 text;', 'v_clash text := ''''; v_first uuid; v_id uuid; v_h1 text; v_again crm.daycare_session;',
  'where id = nullif(p ->> ''chair_id'', '''')::uuid and deleted_at is null and active;', 'where id = nullif(p ->> ''chair_id'', '''')::uuid and deleted_at is null and active for update;',
  '  for i in 0 .. v_cycles - 1 loop
    v_from := (v_day + i * v_every + v_start) at time zone ''Asia/Kolkata''; v_to := v_from + make_interval(mins => v_minutes);',
  '  if nullif(p ->> ''again'', '''') is not null then
    select * into v_again from crm.daycare_session where id = (p ->> ''again'')::uuid and person_id = v_person and status in (''no_show'', ''cancelled'') and deleted_at is null;
    if v_again.id is null then raise exception ''That session is not one that was missed or cancelled'' using errcode = ''check_violation''; end if;
    if v_again.cycle_no + v_cycles - 1 > v_again.cycles_total then raise exception ''The course has only % sessions'', v_again.cycles_total using errcode = ''check_violation''; end if;
    if exists (select 1 from crm.daycare_session s where s.series_id = v_again.series_id and s.cycle_no between v_again.cycle_no and v_again.cycle_no + v_cycles - 1 and s.status not in (''cancelled'', ''no_show'') and s.deleted_at is null) then
      raise exception ''This session is booked again already'' using errcode = ''check_violation''; end if;
    v_series := v_again.series_id;
  end if;
  for i in 0 .. v_cycles - 1 loop
    v_from := (v_day + i * v_every + v_start) at time zone ''Asia/Kolkata''; v_to := v_from + make_interval(mins => v_minutes);',
  'v_person, v_cons, v_series, i + 1, v_cycles,', 'v_person, v_cons, v_series, coalesce(v_again.cycle_no, 1) + i, coalesce(v_again.cycles_total, v_cycles),']);
select crm_private.put_in('crm_private.ot_book(jsonb)', 'ot-day:', array['v_clash := crm_private.ot_clash(v_centre,', 'perform pg_advisory_xact_lock(hashtextextended(''ot-day:'' || v_centre::text, 0));
    v_clash := crm_private.ot_clash(v_centre,']);
select crm_private.put_in('crm_private.ot_place(uuid, uuid, timestamptz, integer, boolean)', 'ot-day:', array['v_clash := crm_private.ot_clash(b.centre_id,', 'perform pg_advisory_xact_lock(hashtextextended(''ot-day:'' || b.centre_id::text, 0));
    v_clash := crm_private.ot_clash(b.centre_id,']);

-- 5. The calls to confirm: "coming" is kept on the session, and a moved session or check is confirmed again.
select crm_private.put_in('crm_private.call_save(uuid, text, jsonb)', 'health_check_move', array[
  'elsif v_code = ''DAYCARE_CONFIRM'' then
    if p_answer = ''coming'' then v_done := ''Coming'';', 'elsif v_code = ''DAYCARE_CONFIRM'' then
    if p_answer = ''coming'' then update crm.daycare_session set confirmed_at = now() where id = k.subject_id; v_done := ''Coming'';',
  'elsif p_answer = ''not_coming'' then perform crm_private.health_check_step(k.subject_id, ''cancel'', v_note); v_done := ''Not coming''; end if;',
  'elsif p_answer = ''move'' then perform crm_private.health_check_move(k.subject_id, v_on, null); v_done := ''Wants another day'';
    elsif p_answer = ''not_coming'' then perform crm_private.health_check_step(k.subject_id, ''cancel'', v_note); v_done := ''Not coming''; end if;']);
select crm_private.put_in('crm_private.daycare_daily()', 'moved_at', array['t.subject_type = ''daycare_session'' and t.subject_id = s.id)', 't.subject_type = ''daycare_session'' and t.subject_id = s.id and t.created_at >= coalesce(s.moved_at, ''-infinity''::timestamptz))']);
select crm_private.put_in('crm_private.health_check_daily()', 'moved_at', array['t.task_type_id = v_conf and t.subject_type = ''health_check'' and t.subject_id = h.id)', 't.task_type_id = v_conf and t.subject_type = ''health_check'' and t.subject_id = h.id and t.created_at >= coalesce(h.moved_at, ''-infinity''::timestamptz))']);

-- 6. The side panel: what can be done for a session or a check. Whoever may open the board may open its patients.
select crm_private.put_in('crm_private.side(text, uuid)', 'daycare.view', array['not exists (select 1 from crm_private.my_stops(v_centre) s where s.stop = l.stop) then return null;',
  'not exists (select 1 from crm_private.my_stops(v_centre) s where s.stop = l.stop) and not (l.kind = ''daycare'' and crm_private.can(''daycare.view'', v_centre)) and not (l.kind = ''health_check'' and crm_private.can(''appointment.view'', v_centre)) then return null;']);
select crm_private.put_in('crm_private.side_more(crm.line_row)', '''chair''', array['elsif l.kind = ''case'' then', 'elsif l.kind = ''daycare'' then
    select jsonb_build_object(''chair'', jsonb_build_object(''id'', s.id, ''status'', s.status, ''start'', s.starts_at, ''end'', s.ends_at, ''chair'', ch.name, ''chair_id'', ch.id, ''n'', s.cycle_no, ''of'', s.cycles_total, ''arrived'', s.arrived_at, ''started'', s.started_at, ''sure'', s.confirmed_at is not null, ''note'', s.note,
        ''today'', (s.starts_at at time zone ''Asia/Kolkata'')::date = v_today, ''late'', s.status = ''booked'' and now() > s.starts_at + interval ''15 minutes'', ''over'', s.status = ''in_chair'' and now() > s.started_at + (s.ends_at - s.starts_at) + interval ''10 minutes'',
        ''later'', (select count(*) from crm.daycare_session y where y.series_id = s.series_id and y.starts_at > s.starts_at and y.status = ''booked'' and y.deleted_at is null), ''can'', crm_private.can(''daycare.manage'', c)))
      into v from crm.daycare_session s join crm.daycare_chair ch on ch.id = s.chair_id where s.id = l.subject_id;
  elsif l.kind = ''health_check'' then
    select jsonb_build_object(''check'', jsonb_build_object(''id'', h.id, ''status'', h.status, ''on'', h.booked_for, ''time'', to_char(h.arrive_at, ''HH24:MI''), ''price'', h.price_paise, ''payer'', ca.name, ''fasting'', hp.fasting, ''sure'', h.confirmed_at is not null, ''arrived'', h.arrived_at, ''tests'', h.tests_done_at, ''seen'', h.reviewed_at,
        ''today'', h.booked_for = v_today, ''can'', crm_private.can(''appointment.manage'', c), ''can_see'', crm_private.can_for(''opd.outcome'', c, h.person_id)))
      into v from crm.health_check h left join crm.health_plan hp on hp.id = h.plan_id left join crm.corporate_account ca on ca.id = h.corporate_account_id where h.id = l.subject_id;
  elsif l.kind = ''case'' then']);

-- 7. In the hospital now: also the patients who are here for a health check.
select crm_private.put_in('crm_private.here_now(uuid[])', '''check''', array['s.starts_at > now() - interval ''1 day'' and s.centre_id = any (p_centres)) h', 's.starts_at > now() - interval ''1 day'' and s.centre_id = any (p_centres)
    union all select k.person_id, k.centre_id, ''check'', k.plan_name, null, null, k.arrived_at, 5 from crm.health_check k where k.status = ''arrived'' and k.booked_for = crm_private.today_ist() and k.deleted_at is null and k.centre_id = any (p_centres)) h']);

-- 8. The chart tells what happened in day-care, at the health check, with the second opinion and at home.
select crm_private.put_in('crm_private.chart_log(uuid, integer)', 'session_done', array['v_money uuid[] := crm_private.my_centres(''financial.view'', null); v jsonb;', 'v_money uuid[] := crm_private.my_centres(''financial.view'', null); v_chair uuid[] := crm_private.my_centres(''daycare.view'', null); v_view uuid[] := crm_private.my_centres(''appointment.view'', null); v_op uuid[] := crm_private.my_centres(''opinion.view'', null); v jsonb;',
  '    union all select pd.created_at, ''paper'', ''papers'', pd.title,', '    union all select case s.status when ''done'' then s.ended_at else s.starts_at end, case s.status when ''done'' then ''session_done'' else ''session_missed'' end, ''visits'', s.purpose || case when s.cycles_total > 1 then '', '' || s.cycle_no || '' / '' || s.cycles_total else '''' end, null, d.full_name, ''/daycare/'' || s.id, case s.status when ''no_show'' then ''bad'' end
      from crm.daycare_session s left join crm.consultant d on d.id = s.consultant_id where s.centre_id = any (v_chair) and s.person_id = p_person and s.deleted_at is null and s.status in (''done'', ''no_show'')
    union all select case h.status when ''no_show'' then (h.booked_for + h.arrive_at) at time zone ''Asia/Kolkata'' else coalesce(h.done_at, h.reviewed_at, h.tests_done_at) end, case h.status when ''no_show'' then ''check_missed'' else ''check_done'' end, ''visits'', h.plan_name, null, null, ''/health-checks/'' || h.id, case h.status when ''no_show'' then ''bad'' end
      from crm.health_check h where h.centre_id = any (v_view) and h.person_id = p_person and h.deleted_at is null and h.status in (''tests_done'', ''reviewed'', ''done'', ''no_show'')
    union all select o.opinion_at, ''opinion'', ''visits'', coalesce(d.full_name, sp.name), null, null, ''/opinions/'' || o.id, null from crm.second_opinion o left join crm.consultant d on d.id = o.consultant_id left join crm.speciality sp on sp.id = o.speciality_id where o.centre_id = any (v_op) and o.person_id = p_person and o.deleted_at is null and o.opinion_at is not null
    union all select w.done_at, ''home_visit'', ''visits'', null, w.note, st.full_name, ''/home-care/'' || w.request_id, null from crm.home_care_visit w left join crm.staff st on st.id = w.done_by where w.centre_id = any (v_fu) and w.person_id = p_person and w.deleted_at is null and w.status = ''done'' and w.done_at is not null
    union all select pd.created_at, ''paper'', ''papers'', pd.title,']);

-- 9. On the line a session or a check is "confirmed" or "not here" like an appointment, and a check has its time of day.
do $$
declare v text := pg_get_viewdef('crm_private.line_calc'::regclass); w text := pg_get_viewdef('crm_private.open_item'::regclass); n text; a text := 'WHEN (i.stop = ''appointment''::text) THEN ''booked''::text'; b text := '(i.kind = ANY (ARRAY[''appointment''::text, ''daycare''::text]))';
begin
  if position('h.arrive_at' in w) = 0 then
    n := regexp_replace(w, 'NULL::timestamp with time zone AS at,(\s+)COALESCE\(h\.arrived_at, h\.created_at\) AS since', '((h.booked_for + h.arrive_at) AT TIME ZONE ''Asia/Kolkata''::text) AS at,\1COALESCE(h.arrived_at, h.created_at) AS since');
    if n = w then raise exception 'open_item is not what this migration expects'; end if;
    execute 'create or replace view crm_private.open_item as ' || n;
  end if;
  if position('daycare_session' in v) = 0 then
    if (length(v) - length(replace(v, a, ''))) / length(a) <> 2 or (length(v) - length(replace(v, b, ''))) / length(b) <> 1 then raise exception 'line_calc is not what this migration expects'; end if;
    v := replace(v, a, 'WHEN (i.stop = ''appointment''::text) THEN CASE WHEN i.at < now() - interval ''30 minutes'' THEN ''not_here''::text WHEN EXISTS (SELECT 1 FROM crm.daycare_session y WHERE y.id = i.id AND y.confirmed_at IS NOT NULL UNION ALL SELECT 1 FROM crm.health_check y WHERE y.id = i.id AND y.confirmed_at IS NOT NULL) THEN ''confirmed''::text ELSE ''booked''::text END');
    v := replace(v, b, '(i.kind = ANY (ARRAY[''appointment''::text, ''daycare''::text, ''health_check''::text]))');
    execute 'create or replace view crm_private.line_calc as ' || v;
  end if;
end $$;
select crm_private.line_refresh(null);

-- 10. What the app may call.
create or replace function crm.daycare_day(p_centre uuid default null, p_day date default null) returns jsonb language sql set search_path = '' as $$ select crm_private.daycare_day(p_centre, p_day) $$;
create or replace function crm.health_day(p_centre uuid default null, p_day date default null) returns jsonb language sql set search_path = '' as $$ select crm_private.health_day(p_centre, p_day) $$;
create or replace function crm.daycare_move(p_session uuid, p jsonb) returns jsonb language sql set search_path = '' as $$ select crm_private.daycare_move(p_session, p) $$;
create or replace function crm.health_check_move(p_check uuid, p_day date, p_time time default null) returns void language sql set search_path = '' as $$ select crm_private.health_check_move(p_check, p_day, p_time) $$;
revoke execute on function crm_private.daycare_day(uuid, date), crm_private.health_day(uuid, date), crm_private.daycare_move(uuid, jsonb), crm_private.health_check_move(uuid, date, time), crm.daycare_day(uuid, date), crm.health_day(uuid, date), crm.daycare_move(uuid, jsonb), crm.health_check_move(uuid, date, time) from public, anon;
grant execute on function crm_private.daycare_day(uuid, date), crm_private.health_day(uuid, date), crm_private.daycare_move(uuid, jsonb), crm_private.health_check_move(uuid, date, time), crm.daycare_day(uuid, date), crm.health_day(uuid, date), crm.daycare_move(uuid, jsonb), crm.health_check_move(uuid, date, time) to authenticated, service_role;
