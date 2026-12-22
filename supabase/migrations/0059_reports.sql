-- Phase 6, slice 3: reports. Seven reporting functions; no new tables. Each gives only the centres the caller has the cockpit right for.
-- Practice records are left out. Touches nothing in public.
-- Rollback: drop function crm.report_opd(date, date, uuid), crm.report_opd_outcomes(date, date, uuid), crm.report_conversion(date, date, uuid),
--   crm.report_lost_reasons(date, date, uuid), crm.report_discharge_steps(date, date, uuid), crm.report_tasks(date, date, uuid), crm.report_data_quality(uuid).

create function crm.report_opd(p_from date, p_to date, p_centre uuid default null)
returns table (consultant_id uuid, consultant_name text, centre_id uuid, visits int, new_patients int, walk_ins int, no_outcome int, median_wait_minutes int, appointments int, no_shows int)
language sql stable set search_path = '' as $$
  select c.id, c.full_name, c.centre_id, v.n, v.new_n, v.walk, v.no_outcome, v.wait, a.n, a.no_show
  from crm.consultant c
  cross join lateral (
    select count(*)::int as n,
      (count(*) filter (where not exists (select 1 from crm.opd_visit e where e.person_id = x.person_id and e.deleted_at is null and e.status <> 'cancelled' and e.visit_date < x.visit_date)))::int as new_n,
      (count(*) filter (where x.is_walk_in))::int as walk,
      (count(*) filter (where x.outcome_id is null and x.visit_date < (now() at time zone 'Asia/Kolkata')::date))::int as no_outcome,
      (percentile_cont(0.5) within group (order by extract(epoch from (x.called_at - x.arrived_at)) / 60) filter (where x.called_at is not null and x.arrived_at is not null))::int as wait
    from crm.opd_visit x
    where x.consultant_id = c.id and x.deleted_at is null and not x.is_training and x.status <> 'cancelled' and x.visit_date between p_from and p_to) v
  cross join lateral (
    select (count(*) filter (where x.status <> 'cancelled'))::int as n, (count(*) filter (where x.status = 'no_show'))::int as no_show
    from crm.appointment x
    where x.consultant_id = c.id and x.deleted_at is null and not x.is_training and (x.slot_start at time zone 'Asia/Kolkata')::date between p_from and p_to) a
  where c.deleted_at is null and (p_centre is null or c.centre_id = p_centre) and crm_private.can('cockpit.view', c.centre_id) and (v.n > 0 or a.n > 0)
  order by v.n desc, c.full_name
$$;

create function crm.report_opd_outcomes(p_from date, p_to date, p_centre uuid default null)
returns table (outcome_name text, visits int)
language sql stable set search_path = '' as $$
  select coalesce(o.name, 'No outcome recorded'), count(*)::int
  from crm.opd_visit x left join crm.visit_outcome o on o.id = x.outcome_id
  where x.deleted_at is null and not x.is_training and x.status <> 'cancelled' and x.visit_date between p_from and p_to
    and (p_centre is null or x.centre_id = p_centre) and crm_private.can('cockpit.view', x.centre_id)
  group by 1 order by 2 desc, 1
$$;

create function crm.report_conversion(p_from date, p_to date, p_centre uuid default null)
returns table (consultant_id uuid, consultant_name text, centre_id uuid, advised int, converted int, lost int, deciding int, value_advised bigint, value_converted bigint, value_lost bigint, median_days_to_admit numeric)
language sql stable set search_path = '' as $$
  select c.id, c.full_name, c.centre_id, s.advised, s.converted, s.lost, s.deciding, s.v_all, s.v_won, s.v_lost, s.days
  from crm.consultant c
  cross join lateral (
    select count(*)::int as advised,
      (count(*) filter (where ad.id is not null))::int as converted,
      (count(*) filter (where ad.id is null and k.closed_at is not null))::int as lost,
      (count(*) filter (where ad.id is null and k.closed_at is null))::int as deciding,
      coalesce(sum(k.estimate_amount_paise), 0)::bigint as v_all,
      coalesce(sum(k.estimate_amount_paise) filter (where ad.id is not null), 0)::bigint as v_won,
      coalesce(sum(k.estimate_amount_paise) filter (where ad.id is null and k.closed_at is not null), 0)::bigint as v_lost,
      round((percentile_cont(0.5) within group (order by extract(epoch from (ad.admitted_at - k.advised_at)) / 86400) filter (where ad.id is not null))::numeric, 1) as days
    from crm.admission_case k
    left join lateral (select a.id, a.admitted_at from crm.admission a where a.admission_case_id = k.id and a.deleted_at is null and a.admitted_at is not null limit 1) ad on true
    where k.consultant_id = c.id and k.deleted_at is null and not k.is_training and (k.advised_at at time zone 'Asia/Kolkata')::date between p_from and p_to) s
  where c.deleted_at is null and (p_centre is null or c.centre_id = p_centre) and crm_private.can('cockpit.view', c.centre_id) and s.advised > 0
  order by s.advised desc, c.full_name
$$;

create function crm.report_lost_reasons(p_from date, p_to date, p_centre uuid default null)
returns table (reason_name text, cases int, value_paise bigint)
language sql stable set search_path = '' as $$
  select coalesce(r.name, 'No reason recorded'), count(*)::int, coalesce(sum(k.estimate_amount_paise), 0)::bigint
  from crm.admission_case k left join crm.lost_reason r on r.id = k.lost_reason_id
  where k.deleted_at is null and not k.is_training and k.closed_at is not null
    and not exists (select 1 from crm.admission a where a.admission_case_id = k.id and a.deleted_at is null and a.admitted_at is not null)
    and (k.closed_at at time zone 'Asia/Kolkata')::date between p_from and p_to
    and (p_centre is null or k.centre_id = p_centre) and crm_private.can('cockpit.view', k.centre_id)
  group by 1 order by 2 desc, 1
$$;

create function crm.report_discharge_steps(p_from date, p_to date, p_centre uuid default null)
returns table (step_name text, step_order int, done int, median_minutes int, p90_minutes int, late int)
language sql stable set search_path = '' as $$
  select s.name, min(s.display_order)::int, count(*)::int,
    (percentile_cont(0.5) within group (order by m.mins))::int, (percentile_cont(0.9) within group (order by m.mins))::int,
    (count(*) filter (where s.target_minutes is not null and m.mins > s.target_minutes))::int
  from crm.discharge_step s
  join crm.discharge_case dc on dc.id = s.discharge_case_id
  cross join lateral (select extract(epoch from (s.done_at - s.started_at)) / 60 as mins) m
  where s.deleted_at is null and s.status = 'done' and s.started_at is not null and s.done_at is not null and not dc.is_training
    and (s.done_at at time zone 'Asia/Kolkata')::date between p_from and p_to
    and (p_centre is null or s.centre_id = p_centre) and crm_private.can('cockpit.view', s.centre_id)
  group by s.name order by 2, 1
$$;

create function crm.report_tasks(p_from date, p_to date, p_centre uuid default null)
returns table (role_name text, staff_name text, closed int, in_time int, late_closed int, open_late int)
language sql stable set search_path = '' as $$
  select coalesce(r.name, 'No desk'), coalesce(st.full_name, 'Anyone at the desk'),
    (count(*) filter (where t.status = 'done'))::int,
    (count(*) filter (where t.status = 'done' and t.in_time))::int,
    (count(*) filter (where t.status = 'done' and t.in_time is false))::int,
    (count(*) filter (where t.status = 'open'))::int
  from crm.task t
  left join crm.role r on r.id = t.owner_role_id
  left join crm.staff st on st.id = coalesce(t.completed_by, t.owner_staff_id)
  where t.deleted_at is null and (p_centre is null or t.centre_id = p_centre) and crm_private.can('cockpit.view', t.centre_id)
    and ((t.status = 'done' and (t.completed_at at time zone 'Asia/Kolkata')::date between p_from and p_to) or (t.status = 'open' and t.due_at < now()))
  group by 1, 2 order by 1, 2
$$;

create function crm.report_data_quality(p_centre uuid default null)
returns table (code text, items int)
language sql stable set search_path = '' as $$
  select 'leads_unowned', count(*)::int from crm.lead l
    where l.deleted_at is null and not l.is_training and l.closed_at is null and l.owner_staff_id is null and (p_centre is null or l.centre_id = p_centre) and crm_private.can('cockpit.view', l.centre_id)
  union all
  select 'leads_no_first_call', count(*)::int from crm.lead l
    where l.deleted_at is null and not l.is_training and l.closed_at is null and l.first_response_at is null and l.created_at < now() - interval '1 day' and (p_centre is null or l.centre_id = p_centre) and crm_private.can('cockpit.view', l.centre_id)
  union all
  select 'appointments_not_closed', count(*)::int from crm.appointment a
    where a.deleted_at is null and not a.is_training and a.status = 'booked' and a.slot_start < now() - interval '1 day' and (p_centre is null or a.centre_id = p_centre) and crm_private.can('cockpit.view', a.centre_id)
  union all
  select 'visits_no_outcome', count(*)::int from crm.opd_visit v
    where v.deleted_at is null and not v.is_training and v.status <> 'cancelled' and v.outcome_id is null and v.visit_date < (now() at time zone 'Asia/Kolkata')::date and (p_centre is null or v.centre_id = p_centre) and crm_private.can('cockpit.view', v.centre_id)
  union all
  select 'cases_no_estimate', count(*)::int from crm.admission_case k
    where k.deleted_at is null and not k.is_training and k.closed_at is null and k.estimate_amount_paise is null and k.advised_at < now() - interval '1 day'
      and not exists (select 1 from crm.admission a where a.admission_case_id = k.id and a.deleted_at is null and a.admitted_at is not null)
      and (p_centre is null or k.centre_id = p_centre) and crm_private.can('cockpit.view', k.centre_id)
  union all
  select 'stays_no_discharge_date', count(*)::int from crm.inpatient_live i
    where not i.is_training and i.no_discharge_date and (p_centre is null or i.centre_id = p_centre) and crm_private.can('cockpit.view', i.centre_id)
$$;

revoke execute on function crm.report_opd(date, date, uuid), crm.report_opd_outcomes(date, date, uuid), crm.report_conversion(date, date, uuid), crm.report_lost_reasons(date, date, uuid),
  crm.report_discharge_steps(date, date, uuid), crm.report_tasks(date, date, uuid), crm.report_data_quality(uuid) from public, anon;
grant execute on function crm.report_opd(date, date, uuid), crm.report_opd_outcomes(date, date, uuid), crm.report_conversion(date, date, uuid), crm.report_lost_reasons(date, date, uuid),
  crm.report_discharge_steps(date, date, uuid), crm.report_tasks(date, date, uuid), crm.report_data_quality(uuid) to authenticated, service_role;
