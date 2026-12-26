-- 0171: day-care and health checks are booked with the day in view, like an operation.
--   1. crm.daycare_plan(p): the patient, the missed session that is booked again, what is given at this hospital with its usual length, chair
--      and course (worked out from the last 12 months), the doctors, and the day of every chair.
--      With `move` it is the same for a session that gets another day. crm.daycare_busy(centre, days, series): what stands on every chair on the
--      days of a course, so that only a chair and a time that are free on all of them are offered.
--   2. crm.check_plan(p): the patient, every plan with what it checks and whether it suits this patient, how many come at which time on that
--      day, and the companies that can pay. Until now only managers saw the companies, so the front desk could not say that a company pays.
--   3. crm.beside(kind, id): what stands beside one thing on its page. For things that are over it still names age, sex, language and phone.
--   4. A chair is free again as soon as the session on it is done, not only when its planned time is over.
--   5. Nobody is called to confirm a session that is confirmed already. What is booked or moved for today or tomorrow counts as confirmed, like an
--      appointment: the desk has just spoken with the patient, and the morning's calls are out by then.
--   6. Two patients can no longer be put in the same chair at the same moment. crm.daycare_seat(session, chair) puts a patient on any free chair, for
--      when the one before is still sitting on the booked chair.
--   7. A missed session, a missed health check and an operation that needs a new time say on the line what they are about, with the doctor and the day.
-- Every look-up is written to the audit log. Touches nothing in public.
-- Rollback: revoke execute on the three crm functions; the pages before this one read tables and views that are still there.

-- How long a session keeps its chair: as planned until it begins, from its real beginning while the patient sits there (also past the planned end),
-- and only until its real end once it is done.
create or replace function crm_private.chair_span(s crm.daycare_session)
returns tstzrange language sql stable set search_path = '' as $$
  select tstzrange(least(coalesce(s.started_at, s.starts_at), x.till), x.till)
    from (select case s.status when 'done' then coalesce(s.ended_at, s.ends_at) when 'in_chair' then greatest(s.ends_at, now()) else s.ends_at end as till) x $$;

create or replace function crm_private.daycare_plan(p jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_person uuid := nullif(p ->> 'person', '')::uuid; v_day date := nullif(p ->> 'day', '')::date; v_today date := crm_private.today_ist(); v_now time := (now() at time zone 'Asia/Kolkata')::time; pe crm.person; s crm.daycare_session; mv crm.daycare_session; v_centre uuid; v jsonb;
begin
  if nullif(p ->> 'move', '') is not null then
    select * into mv from crm.daycare_session x where x.id = (p ->> 'move')::uuid and x.deleted_at is null and x.status = 'booked';
    if mv.id is null then return null; end if;
    v_person := mv.person_id;
  end if;
  if mv.id is null and nullif(p ->> 'again', '') is not null then
    select * into s from crm.daycare_session x where x.id = (p ->> 'again')::uuid and x.deleted_at is null and x.status in ('no_show', 'cancelled') and (v_person is null or x.person_id = v_person)
      -- Booked again already: then this is an ordinary booking.
      and not exists (select 1 from crm.daycare_session y where y.series_id = x.series_id and y.cycle_no = x.cycle_no and y.status not in ('cancelled', 'no_show') and y.deleted_at is null);
  end if;
  select * into pe from crm.person where id = coalesce(v_person, s.person_id) and deleted_at is null and merged_into_id is null;
  v_centre := coalesce(mv.centre_id, s.centre_id, nullif(p ->> 'centre', '')::uuid, pe.centre_id, (crm_private.my_centres('daycare.manage', null))[1]);
  if v_centre is null or not crm_private.can('daycare.manage', v_centre) then return null; end if;
  if pe.id is not null and not crm_private.is_own_patient(pe.id) then return null; end if;
  -- In the afternoon the first day offered is the next one that is not a Sunday.
  if v_day is null and mv.id is not null then v_day := (mv.starts_at at time zone 'Asia/Kolkata')::date; end if;
  if v_day is null then v_day := case when v_now >= '15:00' then v_today + 1 else v_today end; if extract(isodow from v_day) = 7 then v_day := v_day + 1; end if; end if;
  v_day := least(greatest(v_day, v_today), v_today + 365);
  with r as materialized (
    select x.series_id, x.person_id, x.consultant_id, x.cycle_no, x.cycles_total, x.purpose, lower(btrim(x.purpose)) as k, h.kind, x.starts_at, extract(epoch from x.ends_at - x.starts_at) / 60 as m
      from crm.daycare_session x join crm.daycare_chair h on h.id = x.chair_id where x.centre_id = v_centre and x.deleted_at is null and x.starts_at > now() - interval '12 months' and x.starts_at < now() + interval '6 months'),
  c as (select r.k, r.series_id, max(r.cycles_total) as total, round(extract(epoch from max(r.starts_at) - min(r.starts_at)) / 86400 / nullif(max(r.cycle_no) - min(r.cycle_no), 0)) as every from r group by 1, 2),
  g as (select c.k, mode() within group (order by c.total) as total, percentile_disc(0.5) within group (order by c.every) as every from c group by 1),
  u as (select r.k, mode() within group (order by r.purpose) as what, mode() within group (order by r.kind) as kind, mode() within group (order by r.consultant_id) as doctor, greatest(15, 15 * round(percentile_cont(0.5) within group (order by r.m) / 15))::int as minutes, count(*)::int as n from r group by 1)
  select jsonb_build_object('at', now(), 'day', v_day, 'today', v_today, 'centre', v_centre,
    'patient', case when pe.id is not null then crm_private.person_head(pe.id) || jsonb_build_object('practice', pe.is_training, 'here', crm_private.here_of(pe.id, v_centre)) end,
    'again', case when s.id is not null then jsonb_build_object('id', s.id, 'what', s.purpose, 'n', s.cycle_no, 'of', s.cycles_total, 'minutes', round(extract(epoch from s.ends_at - s.starts_at) / 60), 'chair_id', s.chair_id, 'kind', (select h.kind from crm.daycare_chair h where h.id = s.chair_id), 'doctor_id', s.consultant_id, 'was', s.starts_at, 'missed', s.status = 'no_show',
        'next', (select min(y.starts_at) from crm.daycare_session y where y.series_id = s.series_id and y.cycle_no > s.cycle_no and y.status = 'booked' and y.deleted_at is null)) end,
    'moving', case when mv.id is not null then jsonb_build_object('id', mv.id, 'series', mv.series_id, 'what', mv.purpose, 'n', mv.cycle_no, 'of', mv.cycles_total, 'minutes', round(extract(epoch from mv.ends_at - mv.starts_at) / 60), 'chair_id', mv.chair_id, 'kind', (select h.kind from crm.daycare_chair h where h.id = mv.chair_id), 'doctor_id', mv.consultant_id, 'at', mv.starts_at,
        'before', (select max(y.starts_at) from crm.daycare_session y where y.series_id = mv.series_id and y.cycle_no < mv.cycle_no and y.status in ('booked', 'arrived', 'in_chair', 'done') and y.deleted_at is null),
        'rest', coalesce((select jsonb_agg(y.starts_at order by y.starts_at) from crm.daycare_session y where y.series_id = mv.series_id and y.starts_at > mv.starts_at and y.status = 'booked' and y.deleted_at is null), '[]'::jsonb)) end,
    'ahead', coalesce((select jsonb_agg(z.j order by z.at) from (select y.starts_at as at, jsonb_build_object('id', y.id, 'at', y.starts_at, 'what', y.purpose, 'n', y.cycle_no, 'of', y.cycles_total) as j from crm.daycare_session y
        where y.person_id = pe.id and y.id is distinct from mv.id and y.deleted_at is null and y.status in ('booked', 'arrived', 'in_chair') and y.starts_at > now() - interval '12 hours' order by y.starts_at limit 5) z), '[]'::jsonb),
    'usual', coalesce((select jsonb_agg(jsonb_build_object('what', z.what, 'kind', z.kind, 'minutes', z.minutes, 'sessions', z.total, 'every', z.every, 'doctor', z.doctor, 'n', z.n) order by z.n desc, z.what) from (select u.*, g.total, g.every from u join g on g.k = u.k order by u.n desc, u.what limit 16) z), '[]'::jsonb),
    'doctors', coalesce((select jsonb_agg(jsonb_build_object('id', d.id, 'name', d.full_name, 'speciality', sp.name) order by d.full_name) from crm.consultant d left join crm.speciality sp on sp.id = d.speciality_id where d.centre_id = v_centre and d.active and d.deleted_at is null), '[]'::jsonb),
    'board', crm_private.daycare_day(v_centre, v_day)) into v;
  if pe.id is not null then perform crm_private.log_list('daycare_plan', array[pe.id], v_centre); end if;
  return v;
end $$;

-- What stands on the chairs on the days of a course, in hours of the day. A session of the same course that is moved with it does not count.
create or replace function crm_private.daycare_busy(p_centre uuid, p_days date[], p_series uuid default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not crm_private.can('daycare.manage', p_centre) then raise exception 'You are not allowed to book day-care here' using errcode = 'insufficient_privilege'; end if;
  if coalesce(array_length(p_days, 1), 0) not between 1 and 24 then raise exception 'From 1 to 24 days' using errcode = 'check_violation'; end if;
  return coalesce((select jsonb_object_agg(z.chair_id, z.list) from (
    select s.chair_id, jsonb_agg(jsonb_build_object('d', x.d, 'f', round(extract(epoch from lower(k.span) - x.d::timestamp at time zone 'Asia/Kolkata') / 3600, 2),
        't', round(extract(epoch from upper(k.span) - x.d::timestamp at time zone 'Asia/Kolkata') / 3600, 2)) order by s.starts_at) as list
      from unnest(p_days) x(d) join crm.daycare_session s on s.centre_id = p_centre and s.deleted_at is null and s.status not in ('cancelled', 'no_show') and s.starts_at >= x.d::timestamp at time zone 'Asia/Kolkata' and s.starts_at < (x.d + 1)::timestamp at time zone 'Asia/Kolkata'
      cross join lateral (select crm_private.chair_span(s) as span) k
     where not isempty(k.span) and not (p_series is not null and s.series_id = p_series and s.status = 'booked') group by s.chair_id) z), '{}'::jsonb);
end $$;

create or replace function crm_private.check_plan(p jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_person uuid := nullif(p ->> 'person', '')::uuid; v_day date := nullif(p ->> 'day', '')::date; v_today date := crm_private.today_ist(); pe crm.person; h crm.health_check; v_centre uuid; v_age int; v_first date; v jsonb;
begin
  if nullif(p ->> 'again', '') is not null then
    select * into h from crm.health_check x where x.id = (p ->> 'again')::uuid and x.deleted_at is null and x.status in ('no_show', 'cancelled', 'done') and (v_person is null or x.person_id = v_person);
  end if;
  select * into pe from crm.person where id = coalesce(v_person, h.person_id) and deleted_at is null and merged_into_id is null;
  v_centre := coalesce(h.centre_id, nullif(p ->> 'centre', '')::uuid, pe.centre_id, (crm_private.my_centres('appointment.manage', null))[1]);
  if v_centre is null or not crm_private.can('appointment.manage', v_centre) then return null; end if;
  if pe.id is not null and not crm_private.is_own_patient(pe.id) then return null; end if;
  v_age := crm_private.age_of(pe.date_of_birth);
  -- Most checks need an empty stomach: the first day offered is tomorrow, or Monday.
  if v_day is null then v_day := v_today + 1; if extract(isodow from v_day) = 7 then v_day := v_day + 1; end if; end if;
  v_day := least(greatest(v_day, v_today), v_today + 365);
  v_first := case when v_day between v_today and v_today + 6 then v_today else v_day - 3 end;
  select jsonb_build_object('at', now(), 'day', v_day, 'today', v_today, 'centre', v_centre,
    'patient', case when pe.id is not null then crm_private.person_head(pe.id) || jsonb_build_object('practice', pe.is_training, 'here', crm_private.here_of(pe.id, v_centre)) end,
    'again', case when h.id is not null then jsonb_build_object('id', h.id, 'plan_id', h.plan_id, 'plan', h.plan_name, 'payer_id', h.corporate_account_id, 'on', h.booked_for, 'missed', h.status <> 'done') end,
    'ahead', (select jsonb_build_object('id', y.id, 'on', y.booked_for, 'plan', y.plan_name) from crm.health_check y where y.person_id = pe.id and y.deleted_at is null and y.status in ('booked', 'arrived', 'tests_done', 'reviewed') order by y.booked_for desc limit 1),
    'plans', coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'name', x.name, 'price', x.price_paise, 'tests', to_jsonb(array(select btrim(t) from regexp_split_to_table(coalesce(x.tests, ''), '\n') t where btrim(t) <> '')), 'includes', x.includes, 'fasting', x.fasting, 'minutes', x.minutes, 'from_age', x.min_age, 'only', nullif(x.for_gender, 'any'),
        'sex_ok', x.for_gender = 'any' or pe.gender is null or x.for_gender = pe.gender, 'age_ok', x.min_age is null or v_age is null or v_age >= x.min_age, 'n', (select count(*) from crm.health_check y where y.plan_id = x.id and y.centre_id = v_centre and y.deleted_at is null and y.status <> 'cancelled' and y.booked_for > v_today - 365)) order by x.display_order, x.name)
      from crm.health_plan x where x.active and x.deleted_at is null and (x.centre_id is null or x.centre_id = v_centre)), '[]'::jsonb),
    'payers', coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'name', a.name, 'contract', exists (select 1 from crm.corporate_contract k where k.corporate_account_id = a.id and k.deleted_at is null and (k.starts_on is null or k.starts_on <= v_day) and (k.ends_on is null or k.ends_on >= v_day))) order by a.name) from crm.corporate_account a where a.active and a.deleted_at is null and a.centre_id = v_centre), '[]'::jsonb),
    'days', (select jsonb_agg(jsonb_build_object('day', x::date, 'n', (select count(*) from crm.health_check y where y.centre_id = v_centre and y.deleted_at is null and y.status not in ('cancelled', 'no_show') and y.booked_for = x::date)) order by x) from generate_series(v_first::timestamp, v_first::timestamp + interval '6 days', interval '1 day') x),
    'times', coalesce((select jsonb_object_agg(to_char(z.arrive_at, 'HH24:MI'), z.n) from (select y.arrive_at, count(*) as n from crm.health_check y where y.centre_id = v_centre and y.deleted_at is null and y.status not in ('cancelled', 'no_show') and y.booked_for = v_day group by 1) z), '{}'::jsonb)) into v;
  if pe.id is not null then perform crm_private.log_list('check_plan', array[pe.id], v_centre); end if;
  return v;
end $$;

-- What stands beside one thing on its page. Things that are over have no row on the line; the page still has to say who the patient is.
create or replace function crm_private.beside(p_kind text, p_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare j jsonb := crm_private.side(p_kind, p_id); v_person uuid; v_centre uuid; pe crm.person; v_payer text;
begin
  -- Who pays for a health check: the company's name only. The company's own record stays with those who look after companies.
  if p_kind = 'health_check' then
    select a.name into v_payer from crm.health_check h join crm.corporate_account a on a.id = h.corporate_account_id where h.id = p_id and h.deleted_at is null and crm_private.can('appointment.view', h.centre_id) and crm_private.is_own_patient(h.person_id);
    if v_payer is not null then j := coalesce(j, '{}'::jsonb) || jsonb_build_object('payer', v_payer); end if;
  end if;
  if j -> 'person' ->> 'id' is not null then return j; end if;
  select x.person_id, x.centre_id into v_person, v_centre from (
    select a.person_id, a.centre_id from crm.appointment a where p_kind = 'appointment' and a.id = p_id and a.deleted_at is null and crm_private.can('appointment.view', a.centre_id)
    union all select a.person_id, a.centre_id from crm.lead a where p_kind = 'lead' and a.id = p_id and a.deleted_at is null and crm_private.can('lead.view', a.centre_id)
    union all select a.person_id, a.centre_id from crm.followup_task a where p_kind = 'followup' and a.id = p_id and a.deleted_at is null and crm_private.can('followup.view', a.centre_id)
    union all select a.person_id, a.centre_id from crm.daycare_session a where p_kind = 'daycare' and a.id = p_id and a.deleted_at is null and crm_private.can('daycare.view', a.centre_id)
    union all select a.person_id, a.centre_id from crm.health_check a where p_kind = 'health_check' and a.id = p_id and a.deleted_at is null and crm_private.can('appointment.view', a.centre_id)) x limit 1;
  if v_person is null or not crm_private.is_own_patient(v_person) then return j; end if;
  select * into pe from crm.person where id = v_person and deleted_at is null;
  if pe.id is null then return j; end if;
  perform crm_private.log_list('queue_side', array[pe.id], v_centre);
  return coalesce(j, '{}'::jsonb) || jsonb_build_object('person', jsonb_build_object('id', pe.id, 'name', pe.full_name, 'h1', pe.health1_id, 'age', crm_private.age_of(pe.date_of_birth), 'sex', pe.gender, 'lang', pe.preferred_language,
    'phones', case when crm_private.can('contact.view', v_centre) then crm_private.mobiles_of(pe.id) else '[]'::jsonb end, 'here', crm_private.here_of(pe.id, v_centre), 'died_on', pe.died_on));
end $$;

select crm_private.put_in('crm_private.daycare_book(jsonb)', 'free once done', array[
  'tstzrange(s.starts_at, s.ends_at) && tstzrange(v_from, v_to)', 'crm_private.chair_span(s) /* free once done */ && tstzrange(v_from, v_to)']);
select crm_private.put_in('crm_private.daycare_move(uuid,jsonb)', 'free once done', array[
  'tstzrange(o.starts_at, o.ends_at) && tstzrange(r.f,', 'crm_private.chair_span(o) /* free once done */ && tstzrange(r.f,']);

-- One patient on a chair at a time.
select crm_private.put_in('crm_private.daycare_step(uuid,text,text)', 'still taken', array[
  'if v_next = ''cancelled'' and v_note is null then', 'if v_next = ''in_chair'' and exists (select 1 from crm.daycare_session x where x.chair_id = s.chair_id and x.id <> s.id and x.status = ''in_chair'' and x.deleted_at is null) then
    raise exception ''This chair is still taken by another patient. Press Done for that patient first, or pick another chair.'' using errcode = ''check_violation''; end if;
  if v_next = ''cancelled'' and v_note is null then']);
create or replace function crm_private.daycare_seat(p_session uuid, p_chair uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare s crm.daycare_session; ch crm.daycare_chair;
begin
  select * into s from crm.daycare_session where id = p_session and deleted_at is null for update;
  if s.id is null then raise exception 'Session not found' using errcode = 'check_violation'; end if;
  if not crm_private.can('daycare.manage', s.centre_id) then raise exception 'You are not allowed to change day-care here' using errcode = 'insufficient_privilege'; end if;
  if s.status not in ('booked', 'arrived') or (s.starts_at at time zone 'Asia/Kolkata')::date <> crm_private.today_ist() then raise exception 'Only a patient who is booked for today can be put in a chair' using errcode = 'check_violation'; end if;
  select * into ch from crm.daycare_chair where id = coalesce(p_chair, s.chair_id) and centre_id = s.centre_id and active and deleted_at is null for update;
  if ch.id is null then raise exception 'Pick a chair' using errcode = 'check_violation'; end if;
  if ch.id <> s.chair_id then update crm.daycare_session set chair_id = ch.id where id = s.id; end if;
  perform crm_private.daycare_step(s.id, 'in_chair', null);
end $$;
select crm_private.put_in('crm_private.side_more(crm.line_row)', '''seats''', array[
  '''later'', (select count(*) from crm.daycare_session y where y.series_id', '''taken'', case when s.status in (''booked'', ''arrived'') and (s.starts_at at time zone ''Asia/Kolkata'')::date = v_today then (select case when crm_private.is_own_patient(z.person_id) then zp.full_name else ''-'' end from crm.daycare_session z join crm.person zp on zp.id = z.person_id where z.chair_id = s.chair_id and z.id <> s.id and z.status = ''in_chair'' and z.deleted_at is null limit 1) end,
        ''seats'', case when s.status in (''booked'', ''arrived'') and (s.starts_at at time zone ''Asia/Kolkata'')::date = v_today and crm_private.can(''daycare.manage'', c) then (select coalesce(jsonb_agg(jsonb_build_object(''id'', o.id, ''name'', o.name) order by (o.id = s.chair_id) desc, (o.kind = ch.kind) desc, o.display_order, o.name), ''[]''::jsonb) from crm.daycare_chair o where o.centre_id = c and o.active and o.deleted_at is null
          and not exists (select 1 from crm.daycare_session z where z.chair_id = o.id and z.status = ''in_chair'' and z.deleted_at is null)) end,
        ''later'', (select count(*) from crm.daycare_session y where y.series_id']);
-- What a missed session, a missed check or an operation without a time is about.
do $$
declare w text := pg_get_viewdef('crm_private.open_item'::regclass); n text; i int; a text[] := array[
  E'k.person_id,\n    ap.consultant_id,\n    co.full_name AS doctor,\n    NULL::text AS what,\n        CASE tt.code\n            WHEN ''NO_SHOW_CALLBACK''::text',
  E'k.person_id,\n    COALESCE(ap.consultant_id, ds.consultant_id, ob.consultant_id) AS consultant_id,\n    co.full_name AS doctor,\n    CASE tt.code WHEN ''DAYCARE_MISSED''::text THEN ds.purpose || CASE WHEN ds.cycles_total > 1 THEN '', '' || ds.cycle_no || '' of '' || ds.cycles_total ELSE '''' END WHEN ''HC_MISSED''::text THEN hk.plan_name WHEN ''SURGERY_REDATE''::text THEN ob.procedure_text END AS what,\n        CASE tt.code\n            WHEN ''NO_SHOW_CALLBACK''::text',
  'WHEN ''DAYCARE_MISSED''::text THEN ''Missed a day-care session''::text', 'WHEN ''DAYCARE_MISSED''::text THEN CASE WHEN ds.status = ''cancelled'' THEN ''Session cancelled, was on''::text ELSE ''Missed the day-care on''::text END',
  'WHEN ''HC_MISSED''::text THEN ''Did not come for the health check''::text', 'WHEN ''HC_MISSED''::text THEN ''Missed the health check on''::text',
  '((ap.slot_start AT TIME ZONE ''Asia/Kolkata''::text))::date AS state_on', 'COALESCE(((ap.slot_start AT TIME ZONE ''Asia/Kolkata''::text))::date, ((ds.starts_at AT TIME ZONE ''Asia/Kolkata''::text))::date, hk.booked_for) AS state_on',
  'LEFT JOIN crm.consultant co ON ((co.id = ap.consultant_id)))
  WHERE ((k.status = ''open''::text)', 'LEFT JOIN crm.daycare_session ds ON tt.code = ''DAYCARE_MISSED''::text AND ds.id = k.subject_id LEFT JOIN crm.health_check hk ON tt.code = ''HC_MISSED''::text AND hk.id = k.subject_id LEFT JOIN crm.ot_booking ob ON tt.code = ''SURGERY_REDATE''::text AND ob.id = k.subject_id LEFT JOIN crm.consultant co ON co.id = COALESCE(ap.consultant_id, ds.consultant_id, ob.consultant_id))
  WHERE ((k.status = ''open''::text)'];
begin
  if position('Missed the day-care on' in w) = 0 then
    n := w;
    for i in 1 .. array_length(a, 1) by 2 loop
      if (length(n) - length(replace(n, a[i], ''))) / length(a[i]) <> 1 then raise exception 'open_item is not what this migration expects: %', left(a[i], 90); end if;
      n := replace(n, a[i], a[i + 1]);
    end loop;
    execute 'create or replace view crm_private.open_item as ' || n;
  end if;
end $$;
select crm_private.line_refresh(null);

select crm_private.put_in('crm_private.daycare_daily()', 's.confirmed_at is null', array[
  'where s.deleted_at is null and s.status = ''booked''
             and s.starts_at >= (v_today + 1)', 'where s.deleted_at is null and s.status = ''booked'' and s.confirmed_at is null
             and s.starts_at >= (v_today + 1)']);
select crm_private.put_in('crm_private.daycare_book(jsonb)', 'confirmed_at', array[
  'purpose, starts_at, ends_at, created_by)', 'purpose, starts_at, ends_at, created_by, confirmed_at)',
  'v_from + make_interval(mins => v_minutes), crm_private.current_staff_id())', 'v_from + make_interval(mins => v_minutes), crm_private.current_staff_id(), case when v_day + i * v_every <= crm_private.today_ist() + 1 then now() end)']);
select crm_private.put_in('crm_private.daycare_move(uuid,jsonb)', 'today_ist() + 1 then now()', array[
  'confirmed_at = null, moved_at = now()', 'confirmed_at = case when (x.starts_at at time zone ''Asia/Kolkata'')::date + v_shift <= crm_private.today_ist() + 1 then now() end, moved_at = now()']);
select crm_private.put_in('crm_private.health_check_book(jsonb)', 'confirmed_at', array[
  'booked_for, arrive_at, note, created_by)', 'booked_for, arrive_at, note, created_by, confirmed_at)',
  'left(nullif(btrim(coalesce(p ->> ''note'', '''')), ''''), 300), crm_private.current_staff_id())', 'left(nullif(btrim(coalesce(p ->> ''note'', '''')), ''''), 300), crm_private.current_staff_id(), case when v_day <= crm_private.today_ist() + 1 then now() end)']);
select crm_private.put_in('crm_private.health_check_move(uuid,date,time)', 'today_ist() + 1 then now()', array[
  'confirmed_at = null', 'confirmed_at = case when p_day <= crm_private.today_ist() + 1 then now() end']);

create or replace function crm.daycare_plan(p jsonb) returns jsonb language sql set search_path = '' as $$ select crm_private.daycare_plan(p) $$;
create or replace function crm.daycare_seat(p_session uuid, p_chair uuid) returns void language sql set search_path = '' as $$ select crm_private.daycare_seat(p_session, p_chair) $$;
create or replace function crm.daycare_busy(p_centre uuid, p_days date[], p_series uuid default null) returns jsonb language sql stable set search_path = '' as $$ select crm_private.daycare_busy(p_centre, p_days, p_series) $$;
create or replace function crm.check_plan(p jsonb) returns jsonb language sql set search_path = '' as $$ select crm_private.check_plan(p) $$;
create or replace function crm.beside(p_kind text, p_id uuid) returns jsonb language sql set search_path = '' as $$ select crm_private.beside(p_kind, p_id) $$;
revoke all on function crm_private.chair_span(crm.daycare_session) from public, anon, authenticated;
revoke all on function crm_private.daycare_seat(uuid, uuid), crm.daycare_seat(uuid, uuid), crm_private.daycare_busy(uuid, date[], uuid), crm.daycare_busy(uuid, date[], uuid), crm_private.daycare_plan(jsonb), crm_private.check_plan(jsonb), crm_private.beside(text, uuid), crm.daycare_plan(jsonb), crm.check_plan(jsonb), crm.beside(text, uuid) from public, anon;
grant execute on function crm_private.daycare_seat(uuid, uuid), crm.daycare_seat(uuid, uuid), crm_private.daycare_busy(uuid, date[], uuid), crm.daycare_busy(uuid, date[], uuid), crm_private.daycare_plan(jsonb), crm_private.check_plan(jsonb), crm_private.beside(text, uuid), crm.daycare_plan(jsonb), crm.check_plan(jsonb), crm.beside(text, uuid) to authenticated, service_role;
