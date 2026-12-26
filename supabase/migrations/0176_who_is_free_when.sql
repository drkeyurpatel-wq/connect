-- 0176: which doctor is free on which day, for the whole hospital at once.
--   Booking asked for the doctor first and then showed that doctor's days, so a caller who only wants "somebody this week" cost one look-up after the other.
--   One call now gives every doctor of a hospital with the number of free times on each of the next days and the first free time of each day.
--   Same rules as crm.appointment_slots (timings of the OPD, blocked times, booked places); no patient is named.
--   Reading doctor by doctor took 800 ms for 18 doctors and 8 days; this takes about 20.
-- Touches nothing in public.
-- Rollback: revoke execute on crm.booking_week(uuid, date, integer).

create index if not exists appointment_taken_idx on crm.appointment (centre_id, slot_start, consultant_id) where status in ('booked', 'arrived', 'completed') and deleted_at is null;

create or replace function crm_private.booking_week(p_centre uuid, p_from date, p_days integer)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_from date := greatest(coalesce(p_from, crm_private.today_ist()), crm_private.today_ist()); v_n int := least(greatest(coalesce(p_days, 8), 1), 14); v jsonb; v_t0 timestamptz; v_t1 timestamptz; v_own uuid := crm_private.own_consultant_id();
begin
  if not crm_private.can('appointment.manage', p_centre) and not crm_private.can('appointment.view', p_centre) then return null; end if;
  v_t0 := v_from::timestamp at time zone 'Asia/Kolkata'; v_t1 := (v_from + v_n)::timestamp at time zone 'Asia/Kolkata';
  with d as (select v_from + g as day, g as i from generate_series(0, v_n - 1) g),
  doc as materialized (select c.id, c.full_name, c.speciality_id, sp.name as speciality from crm.consultant c left join crm.speciality sp on sp.id = c.speciality_id
      where c.active and c.deleted_at is null and (v_own is null or c.id = v_own) and exists (select 1 from crm.consultant_session s where s.consultant_id = c.id and s.centre_id = p_centre and s.active and s.deleted_at is null)),
  slot as materialized (
    select cs.consultant_id, d.i, (g at time zone 'Asia/Kolkata') as st, (g + make_interval(mins => cs.slot_minutes)) at time zone 'Asia/Kolkata' as en, cs.capacity_per_slot as places
    from crm.consultant_session cs join doc on doc.id = cs.consultant_id join d on cs.weekday = extract(dow from d.day)::int and (cs.valid_from is null or cs.valid_from <= d.day) and (cs.valid_to is null or cs.valid_to >= d.day)
      cross join lateral generate_series(d.day + cs.start_time, d.day + cs.end_time - make_interval(mins => cs.slot_minutes), make_interval(mins => cs.slot_minutes)) g
    where cs.centre_id = p_centre and cs.active and cs.deleted_at is null),
  taken as materialized (select a.consultant_id, a.slot_start, count(*)::int as n from crm.appointment a where a.centre_id = p_centre and a.slot_start >= v_t0 and a.slot_start < v_t1 and a.status in ('booked', 'arrived', 'completed') and a.deleted_at is null group by 1, 2),
  blocked as materialized (select b.consultant_id, b.starts_at, b.ends_at from crm.calendar_block b where b.deleted_at is null and (b.centre_id is null or b.centre_id = p_centre) and b.starts_at < v_t1 and b.ends_at > v_t0),
  free as (select s.consultant_id, s.i, s.st from slot s left join taken t on t.consultant_id = s.consultant_id and t.slot_start = s.st
      where s.st > now() and coalesce(t.n, 0) < s.places and not exists (select 1 from blocked b where b.consultant_id = s.consultant_id and b.starts_at < s.en and b.ends_at > s.st)),
  per as (select f.consultant_id, f.i, count(distinct f.st)::int as n, min(f.st) as first_at from free f group by 1, 2),
  sat as (select distinct s.consultant_id, s.i from slot s)
  select jsonb_build_object('from', v_from, 'days', (select jsonb_agg(d.day order by d.i) from d),
    'doctors', coalesce((select jsonb_agg(jsonb_build_object('id', doc.id, 'name', doc.full_name, 'speciality', doc.speciality, 'speciality_id', doc.speciality_id,
        -- A day without OPD is null, a full day 0.
        'free', (select jsonb_agg(coalesce(p.n, case when sat.i is not null then 0 end) order by d.i) from d left join per p on p.consultant_id = doc.id and p.i = d.i left join sat on sat.consultant_id = doc.id and sat.i = d.i),
        'at', (select jsonb_agg(p.first_at order by d.i) from d left join per p on p.consultant_id = doc.id and p.i = d.i)) order by doc.speciality nulls last, doc.full_name) from doc), '[]'::jsonb)) into v;
  return v;
end $$;
create or replace function crm.booking_week(p_centre uuid, p_from date default null, p_days integer default 8) returns jsonb language sql stable security invoker set search_path = '' as $$ select crm_private.booking_week(p_centre, p_from, p_days) $$;
revoke execute on function crm_private.booking_week(uuid, date, integer), crm.booking_week(uuid, date, integer) from public, anon;
grant execute on function crm_private.booking_week(uuid, date, integer), crm.booking_week(uuid, date, integer) to authenticated, service_role;
