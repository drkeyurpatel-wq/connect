-- 0212: what to expect in the next two weeks.
-- For OPD visits, admissions and operations: the same weekday of the last four weeks says what a day will bring (the middle of the four; the lowest and the highest of them are shown as the range). Beside it stand what is booked already and, for the OPD, how many appointment times the doctors have open.
-- The same reckoning is done for the last two weeks as if they were still to come, and the page says by how much it was wrong. With less than two weeks on record it says nothing: a guess would be worse than none.
-- Nothing further ahead than two weeks: seasons need a year of numbers. Practice patients do not count.
-- Read by the tab "Next two weeks" of Reports (cockpit.view). Safe to run twice. Rollback: revoke execute on crm.outlook.

create or replace function crm_private.outlook(p_centre uuid)
returns jsonb language plpgsql stable security definer set search_path to ''
as $$
declare v_c uuid[] := crm_private.my_centres('cockpit.view', p_centre); d0 date := crm_private.today_ist(); t0 timestamptz := d0::timestamp at time zone 'Asia/Kolkata'; v jsonb;
begin
  if array_length(v_c, 1) is null then raise exception 'You are not allowed to see these numbers' using errcode = 'insufficient_privilege'; end if;
  with h as materialized (select c.id, c.name from crm.centre c where c.id = any (v_c)),
  -- What happened, day by day, in the last seven weeks.
  b as materialized (
    select 'opd' as kind, x.centre_id, coalesce(x.speciality_id, co.speciality_id) as area, x.visit_date as d from crm.opd_visit x left join crm.consultant co on co.id = x.consultant_id where x.centre_id = any (v_c) and x.visit_date between d0 - 49 and d0 - 1 and x.deleted_at is null and not x.is_training and x.status <> 'cancelled' and x.called_at is not null
    union all select 'admitted', x.centre_id, null, (x.admitted_at at time zone 'Asia/Kolkata')::date from crm.admission x where x.centre_id = any (v_c) and x.admitted_at >= t0 - interval '49 days' and x.admitted_at < t0 and x.deleted_at is null and not x.is_training
    union all select 'operated', x.centre_id, null, (x.started_at at time zone 'Asia/Kolkata')::date from crm.ot_booking x where x.centre_id = any (v_c) and x.started_at >= t0 - interval '49 days' and x.started_at < t0 and x.deleted_at is null and not x.is_training),
  k as (select unnest(array['opd', 'admitted', 'operated']) as kind),
  -- A hospital counts from the first day it has anything on record. Every day since then has a number, also when it is none.
  f as materialized (select b.centre_id, min(b.d) as first from b group by 1),
  n as materialized (select k.kind, f.centre_id, g.d::date as d, coalesce(c.n, 0) as n from f cross join k cross join lateral generate_series(f.first, d0 - 1, interval '1 day') g(d) left join (select b.kind, b.centre_id, b.d, count(*)::int as n from b group by 1, 2, 3) c on c.kind = k.kind and c.centre_id = f.centre_id and c.d = g.d::date),
  -- The day to be guessed, and the last four days of the same name that were known by then.
  w as (select g.d::date as d, g.d::date <= d0 as past from generate_series(d0 - 14, d0 + 14, interval '1 day') g(d) where g.d::date <> d0),
  s as materialized (select w.d, n.kind, n.centre_id, n.d as was, n.n from w join n on extract(dow from n.d) = extract(dow from w.d) and n.d < least(w.d, d0) and n.d >= least(w.d, d0) - 28),
  one as materialized (select s.d, s.kind, s.centre_id, percentile_cont(0.5) within group (order by s.n) as mid, count(*) as k from s group by 1, 2, 3),
  al as materialized (select z.d, z.kind, percentile_cont(0.5) within group (order by z.n) as mid, min(z.n) as low, max(z.n) as high, count(*) as k from (select s.d, s.kind, s.was, sum(s.n) as n from s group by 1, 2, 3) z group by 1, 2),
  p as materialized ( -- What is fixed already.
    select 'opd' as kind, x.centre_id, coalesce(x.speciality_id, co.speciality_id) as area, (x.slot_start at time zone 'Asia/Kolkata')::date as d from crm.appointment x left join crm.consultant co on co.id = x.consultant_id where x.centre_id = any (v_c) and x.status = 'booked' and x.deleted_at is null and not x.is_training and x.slot_start >= t0 + interval '1 day' and x.slot_start < t0 + interval '15 days'
    union all select 'admitted', x.centre_id, null, x.planned_admission_on from crm.admission_case x where x.centre_id = any (v_c) and x.closed_at is null and x.deleted_at is null and not x.is_training and x.planned_admission_on between d0 + 1 and d0 + 14 and not exists (select 1 from crm.admission y where y.admission_case_id = x.id and y.deleted_at is null and y.status in ('arrived', 'admitted', 'discharged'))
    union all select 'operated', x.centre_id, null, (x.slot_start at time zone 'Asia/Kolkata')::date from crm.ot_booking x where x.centre_id = any (v_c) and x.status = 'booked' and x.deleted_at is null and not x.is_training and x.slot_start >= t0 + interval '1 day' and x.slot_start < t0 + interval '15 days'),
  o as materialized ( -- The appointment times of the doctors, without the ones who are away that day.
    select x.centre_id, co.speciality_id as area, w.d, sum(floor(extract(epoch from x.end_time - x.start_time) / 60 / greatest(x.slot_minutes, 1)) * greatest(coalesce(x.capacity_per_slot, 1), 1))::int as places
    from crm.consultant_session x join crm.consultant co on co.id = x.consultant_id and co.active and co.deleted_at is null join w on w.d > d0 and extract(dow from w.d) = x.weekday
    where x.centre_id = any (v_c) and x.active and x.deleted_at is null and (x.valid_from is null or x.valid_from <= w.d) and (x.valid_to is null or x.valid_to >= w.d)
      and not exists (select 1 from crm.calendar_block y where y.consultant_id = x.consultant_id and (y.centre_id is null or y.centre_id = x.centre_id) and y.deleted_at is null and y.starts_at < ((w.d + x.end_time) at time zone 'Asia/Kolkata') and y.ends_at > ((w.d + x.start_time) at time zone 'Asia/Kolkata'))
    group by 1, 2, 3)
  select jsonb_build_object(
    'day', d0,
    'days', coalesce((select jsonb_agg(jsonb_build_object('on', w.d) || coalesce((select jsonb_object_agg(k.kind, jsonb_build_object('mid', case when al.k >= 2 then round(al.mid) end, 'low', al.low, 'high', al.high, 'booked', (select count(*) from p where p.kind = k.kind and p.d = w.d), 'places', case when k.kind = 'opd' then (select sum(o.places) from o where o.d = w.d) end)) from k left join al on al.kind = k.kind and al.d = w.d), '{}'::jsonb) order by w.d) from w where w.d > d0), '[]'::jsonb),
    -- How far off it would have been, day by day, in the last two weeks: in percent of what came.
    'off', coalesce((select jsonb_object_agg(z.kind, z.off) from (select al.kind, case when count(*) >= 7 and sum(r.n) > 0 then round(100.0 * sum(abs(r.n - al.mid)) / sum(r.n)) end as off from al join (select n.kind, n.d, sum(n.n) as n from n group by 1, 2) r on r.kind = al.kind and r.d = al.d where al.d < d0 and al.k >= 2 group by 1) z), '{}'::jsonb),
    'weeks', (select greatest(0, floor((d0 - min(f.first)) / 7.0)) from f),
    'week', (select jsonb_object_agg(k.kind, jsonb_build_object('next', (select round(sum(al.mid)) from al where al.kind = k.kind and al.d between d0 + 1 and d0 + 7 and al.k >= 2), 'last', (select sum(n.n) from n where n.kind = k.kind and n.d >= d0 - 7), 'booked', (select count(*) from p where p.kind = k.kind and p.d <= d0 + 7))) from k),
    'hospitals', coalesce((select jsonb_agg(jsonb_build_object('id', h.id, 'name', h.name) || (select jsonb_object_agg(k.kind, jsonb_build_object('next', (select round(sum(one.mid)) from one where one.kind = k.kind and one.centre_id = h.id and one.d between d0 + 1 and d0 + 7 and one.k >= 2), 'last', (select sum(n.n) from n where n.kind = k.kind and n.centre_id = h.id and n.d >= d0 - 7), 'booked', (select count(*) from p where p.kind = k.kind and p.centre_id = h.id and p.d <= d0 + 7))) from k)
      || jsonb_build_object('places', (select sum(o.places) from o where o.centre_id = h.id and o.d <= d0 + 7)) order by h.name) from h), '[]'::jsonb),
    -- One speciality has too few patients a day for a middle of four: the average week of the last four, and the times its doctors have.
    'areas', coalesce((select jsonb_agg(to_jsonb(z) order by case when z.places > 0 then z.week / z.places else 99 end desc, z.week desc) from (
        select sp.id, sp.name, round(coalesce(a.k, 0) / greatest(1, least(4, (d0 - (select min(f.first) from f)) / 7.0)))::int as week, coalesce(q.places, 0)::int as places, coalesce(m.booked, 0)::int as booked
        from crm.speciality sp left join (select b.area, count(*) as k from b where b.kind = 'opd' and b.d >= d0 - 28 group by 1) a on a.area = sp.id left join (select o.area, sum(o.places) as places from o where o.d <= d0 + 7 group by 1) q on q.area = sp.id left join (select p.area, count(*) as booked from p where p.kind = 'opd' and p.d <= d0 + 7 group by 1) m on m.area = sp.id
        where coalesce(a.k, 0) + coalesce(m.booked, 0) > 0) z), '[]'::jsonb))
  into v;
  return v;
end $$;
create or replace function crm.outlook(p_centre uuid default null) returns jsonb language sql stable set search_path to '' as $$ select crm_private.outlook(p_centre) $$;
revoke execute on function crm_private.outlook(uuid), crm.outlook(uuid) from public, anon;
grant execute on function crm_private.outlook(uuid), crm.outlook(uuid) to authenticated;
notify pgrst, 'reload schema';
