-- A waiting time that counts only the people who were served looks best on the day nobody is served. The time to the first call and the wait to
-- see the doctor now also count everybody who still waits, with the time waited so far; somebody who came in the last ten minutes is not counted
-- yet. The number on the command centre, the target of the day and the warning are the same calculation. A patient who died is not counted among
-- those who went home.
-- Rollback: create or replace crm_private.day_numbers and crm_private.watch_now as in 0130.
create or replace function crm_private.day_numbers(p_centres uuid[]) returns table(centre_id uuid, code text, now_value numeric, usual numeric, usual_day numeric) language sql stable security definer set search_path = '' as $$
  with t as (select crm_private.today_ist() as d0, now() - (crm_private.today_ist()::timestamp at time zone 'Asia/Kolkata') as sofar),
  e as (
    select v.centre_id, 'OPD_SEEN' as code, v.visit_date as d, v.called_at as at, null::numeric as m from crm.opd_visit v, t where v.centre_id = any (p_centres) and v.visit_date >= t.d0 - 7 and v.deleted_at is null and not v.is_training and v.status <> 'cancelled' and v.called_at is not null
    union all select v.centre_id, 'OPD_WAIT', v.visit_date, v.called_at, extract(epoch from coalesce(v.called_at, now()) - v.arrived_at) / 60 from crm.opd_visit v, t where v.centre_id = any (p_centres) and v.visit_date >= t.d0 - 7 and v.deleted_at is null and not v.is_training
      and (v.called_at > v.arrived_at or (v.called_at is null and v.visit_date = t.d0 and v.status in ('waiting', 'vitals_done') and v.arrived_at < now() - interval '10 minutes'))
    union all select g.centre_id, 'FIRST_CALL', (g.created_at at time zone 'Asia/Kolkata')::date, g.first_response_at, extract(epoch from coalesce(g.first_response_at, g.closed_at, now()) - g.created_at) / 60 from crm.lead g, t where g.centre_id = any (p_centres) and g.created_at >= (t.d0 - 7)::timestamp at time zone 'Asia/Kolkata' and g.deleted_at is null and not g.is_training
      and (g.first_response_at is not null or g.created_at < now() - interval '10 minutes')
    union all select a.centre_id, 'ADMITTED', (a.admitted_at at time zone 'Asia/Kolkata')::date, a.admitted_at, null from crm.admission a, t where a.centre_id = any (p_centres) and a.admitted_at >= (t.d0 - 7)::timestamp at time zone 'Asia/Kolkata' and a.deleted_at is null and not a.is_training
    union all select o.centre_id, 'OPERATIONS', (o.started_at at time zone 'Asia/Kolkata')::date, o.started_at, null from crm.ot_booking o, t where o.centre_id = any (p_centres) and o.started_at >= (t.d0 - 7)::timestamp at time zone 'Asia/Kolkata' and o.deleted_at is null and not o.is_training
    union all select x.centre_id, k.code, (x.left_at at time zone 'Asia/Kolkata')::date, x.left_at, case when k.code = 'FIT_TO_HOME' then extract(epoch from x.left_at - x.fit_at) / 60 end from crm.discharge_case x cross join (values ('GONE_HOME'), ('FIT_TO_HOME')) k(code), t where x.centre_id = any (p_centres) and x.left_at >= (t.d0 - 7)::timestamp at time zone 'Asia/Kolkata' and x.discharge_type <> 'death' and x.deleted_at is null and not x.is_training and (k.code = 'GONE_HOME' or x.fit_at is not null)
    union all select k.centre_id, 'IN_TIME', (k.completed_at at time zone 'Asia/Kolkata')::date, k.completed_at, case when k.in_time then 100 else 0 end from crm.task k, t where k.centre_id = any (p_centres) and k.completed_at >= (t.d0 - 7)::timestamp at time zone 'Asia/Kolkata' and k.status = 'done' and k.deleted_at is null and k.in_time is not null
      and not exists (select 1 from crm.person p where p.id = k.person_id and (p.is_training or p.deleted_at is not null)))
  select e.centre_id, e.code, case when e.code in ('OPD_WAIT', 'FIRST_CALL', 'FIT_TO_HOME') then percentile_cont(0.5) within group (order by e.m) filter (where e.d = t.d0) when e.code = 'IN_TIME' then avg(e.m) filter (where e.d = t.d0) else count(*) filter (where e.d = t.d0) end::numeric,
    case when e.code in ('OPD_WAIT', 'FIRST_CALL', 'FIT_TO_HOME') then percentile_cont(0.5) within group (order by e.m) filter (where e.d < t.d0) when e.code = 'IN_TIME' then avg(e.m) filter (where e.d < t.d0) else count(*) filter (where e.d < t.d0 and e.at < (e.d::timestamp at time zone 'Asia/Kolkata') + t.sofar) / 7.0 end::numeric,
    case when e.code in ('OPD_WAIT', 'FIRST_CALL', 'FIT_TO_HOME', 'IN_TIME') then null else count(*) filter (where e.d < t.d0) / 7.0 end::numeric
  from e, t group by e.centre_id, e.code, t.d0
$$;

select crm_private.put_in('crm_private.watch_now(uuid[])', 'e.closed_at, now())', array[
$a$coalesce(e.first_response_at, now()) - e.created_at$a$, $b$coalesce(e.first_response_at, e.closed_at, now()) - e.created_at$b$,
$a$and e.created_at >= crm_private.today_ist()::timestamp at time zone 'Asia/Kolkata') z where r.code = 'FIRST_CALL_SLOW'$a$,
$b$and e.created_at >= crm_private.today_ist()::timestamp at time zone 'Asia/Kolkata' and (e.first_response_at is not null or e.created_at < now() - interval '10 minutes')) z where r.code = 'FIRST_CALL_SLOW'$b$]);
