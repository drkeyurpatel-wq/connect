-- Dashboard data: what the charts, the activity feed and the today lists on every home screen, the cockpit and the reports
-- read. Series and breakdowns read with the caller's own rights (security invoker), so a doctor's charts show only their own
-- patients and every count respects the centre rules. The activity feed reads the event log through a checked function:
-- only a short list of patient-journey events, only for centres the caller can see, a doctor only their own patients, and
-- only the patient's first name (none at all for roles without person.view). No amounts are returned.
-- Rollback: revoke execute on and remove crm.dash_series, crm.dash_breakdown, crm.dash_lists, crm.dash_feed and
-- crm_private.dash_feed.

-- One row per India day for the last p_days days (today included).
create or replace function crm.dash_series(p_centre uuid default null, p_days int default 30) returns jsonb
language sql stable security invoker set search_path = '' as $$
  with days as (
    select d::date as day, (d::date)::timestamp at time zone 'Asia/Kolkata' as t0, (d::date + 1)::timestamp at time zone 'Asia/Kolkata' as t1
    from generate_series((now() at time zone 'Asia/Kolkata')::date - (least(greatest(p_days, 7), 120) - 1), (now() at time zone 'Asia/Kolkata')::date, interval '1 day') d
  ), lo as (select min(t0) as a from days)
  select coalesce(jsonb_agg(jsonb_build_object(
      'day', days.day,
      'leads', coalesce(l.n, 0), 'appointments', coalesce(ap.n, 0), 'opd', coalesce(o.n, 0), 'advised', coalesce(k.n, 0),
      'admitted', coalesce(ad.n, 0), 'discharged', coalesce(ds.n, 0), 'theatre', coalesce(ot.n, 0)) order by days.day), '[]'::jsonb)
  from days
  left join (select (x.created_at at time zone 'Asia/Kolkata')::date as day, count(*) as n from crm.lead x, lo where x.deleted_at is null and not x.is_training and x.created_at >= lo.a and (p_centre is null or x.centre_id = p_centre) group by 1) l on l.day = days.day
  left join (select (x.slot_start at time zone 'Asia/Kolkata')::date as day, count(*) as n from crm.appointment x, lo where x.deleted_at is null and not x.is_training and x.status <> 'cancelled' and x.slot_start >= lo.a and (p_centre is null or x.centre_id = p_centre) group by 1) ap on ap.day = days.day
  left join (select x.visit_date as day, count(*) as n from crm.opd_visit x, lo where x.deleted_at is null and not x.is_training and x.status <> 'cancelled' and x.visit_date >= (lo.a at time zone 'Asia/Kolkata')::date and (p_centre is null or x.centre_id = p_centre) group by 1) o on o.day = days.day
  left join (select (x.advised_at at time zone 'Asia/Kolkata')::date as day, count(*) as n from crm.admission_case x, lo where x.deleted_at is null and not x.is_training and x.advised_at >= lo.a and (p_centre is null or x.centre_id = p_centre) group by 1) k on k.day = days.day
  left join (select (x.admitted_at at time zone 'Asia/Kolkata')::date as day, count(*) as n from crm.admission x, lo where x.deleted_at is null and not x.is_training and x.admitted_at >= lo.a and (p_centre is null or x.centre_id = p_centre) group by 1) ad on ad.day = days.day
  left join (select (x.discharged_at at time zone 'Asia/Kolkata')::date as day, count(*) as n from crm.admission x, lo where x.deleted_at is null and not x.is_training and x.discharged_at >= lo.a and (p_centre is null or x.centre_id = p_centre) group by 1) ds on ds.day = days.day
  left join (select (x.slot_start at time zone 'Asia/Kolkata')::date as day, count(*) as n from crm.ot_booking x, lo where x.deleted_at is null and not x.is_training and x.status <> 'cancelled' and x.slot_start >= lo.a and (p_centre is null or x.centre_id = p_centre) group by 1) ot on ot.day = days.day
$$;

-- Breakdowns for the last p_days days: enquiries by source, OPD by doctor, admissions by speciality and by payer, and the
-- enquiry-to-admission funnel.
create or replace function crm.dash_breakdown(p_centre uuid default null, p_days int default 30) returns jsonb
language sql stable security invoker set search_path = '' as $$
  with b as (select (((now() at time zone 'Asia/Kolkata')::date - (least(greatest(p_days, 7), 120) - 1))::timestamp at time zone 'Asia/Kolkata') as t0)
  select jsonb_build_object(
    'by_source', (select coalesce(jsonb_agg(jsonb_build_object('label', q.label, 'n', q.n) order by q.n desc), '[]') from (
        select s.name as label, count(*) as n from crm.lead x join crm.source s on s.id = x.source_id, b
        where x.deleted_at is null and not x.is_training and x.created_at >= b.t0 and (p_centre is null or x.centre_id = p_centre) group by s.name) q),
    'opd_by_doctor', (select coalesce(jsonb_agg(jsonb_build_object('label', q.label, 'n', q.n) order by q.n desc), '[]') from (
        select c.full_name as label, count(*) as n from crm.opd_visit x join crm.consultant c on c.id = x.consultant_id, b
        where x.deleted_at is null and not x.is_training and x.status <> 'cancelled' and x.visit_date >= (b.t0 at time zone 'Asia/Kolkata')::date and (p_centre is null or x.centre_id = p_centre) group by c.full_name) q),
    'adm_by_speciality', (select coalesce(jsonb_agg(jsonb_build_object('label', q.label, 'n', q.n) order by q.n desc), '[]') from (
        select coalesce(sp.name, 'Not set') as label, count(*) as n from crm.admission x left join crm.speciality sp on sp.id = x.speciality_id, b
        where x.deleted_at is null and not x.is_training and x.admitted_at >= b.t0 and (p_centre is null or x.centre_id = p_centre) group by 1) q),
    'by_payer', (select coalesce(jsonb_agg(jsonb_build_object('label', q.label, 'n', q.n) order by q.n desc), '[]') from (
        select case x.payer_type when 'cash' then 'Self-pay' when 'insurance' then 'Insurance' when 'pmjay' then 'PMJAY / MA' when 'corporate' then 'Company' when 'other_scheme' then 'Other scheme' else 'Not set' end as label, count(*) as n
        from crm.admission x, b where x.deleted_at is null and not x.is_training and x.admitted_at >= b.t0 and (p_centre is null or x.centre_id = p_centre) group by 1) q),
    'funnel', jsonb_build_object(
      'leads', (select count(*) from crm.lead x, b where x.deleted_at is null and not x.is_training and x.created_at >= b.t0 and (p_centre is null or x.centre_id = p_centre)),
      'booked', (select count(*) from crm.lead x, b where x.deleted_at is null and not x.is_training and x.created_at >= b.t0 and (p_centre is null or x.centre_id = p_centre)
                 and exists (select 1 from crm.appointment a where a.lead_id = x.id and a.deleted_at is null)),
      'came', (select count(*) from crm.lead x, b where x.deleted_at is null and not x.is_training and x.created_at >= b.t0 and (p_centre is null or x.centre_id = p_centre)
               and exists (select 1 from crm.opd_visit v where v.lead_id = x.id and v.deleted_at is null and v.status <> 'cancelled')),
      'advised', (select count(*) from crm.lead x, b where x.deleted_at is null and not x.is_training and x.created_at >= b.t0 and (p_centre is null or x.centre_id = p_centre)
                  and exists (select 1 from crm.admission_case k where k.lead_id = x.id and k.deleted_at is null)),
      'admitted', (select count(*) from crm.lead x, b where x.deleted_at is null and not x.is_training and x.created_at >= b.t0 and (p_centre is null or x.centre_id = p_centre)
                   and exists (select 1 from crm.admission_case k join crm.admission d on d.admission_case_id = k.id where k.lead_id = x.id and k.deleted_at is null and d.deleted_at is null and d.admitted_at is not null)))
  )
$$;

-- Today's short lists: next appointments, theatre today, going home, and the oldest late work.
create or replace function crm.dash_lists(p_centre uuid default null) returns jsonb
language sql stable security invoker set search_path = '' as $$
  with b as (select ((now() at time zone 'Asia/Kolkata')::date)::timestamp at time zone 'Asia/Kolkata' as t0, (((now() at time zone 'Asia/Kolkata')::date) + 1)::timestamp at time zone 'Asia/Kolkata' as t1)
  select jsonb_build_object(
    'appointments', (select coalesce(jsonb_agg(q), '[]') from (
        select a.id, a.slot_start as at, p.full_name as name, c.full_name as doctor, a.status from crm.appointment a join crm.person p on p.id = a.person_id join crm.consultant c on c.id = a.consultant_id, b
        where a.deleted_at is null and not a.is_training and a.status in ('booked', 'arrived') and a.slot_start >= greatest(b.t0, now() - interval '30 minutes') and a.slot_start < b.t1 and (p_centre is null or a.centre_id = p_centre)
        order by a.slot_start limit 6) q),
    'theatre', (select coalesce(jsonb_agg(q), '[]') from (
        select o.id, o.slot_start as at, p.full_name as name, o.procedure_text as what, c.full_name as doctor, o.status from crm.ot_booking o join crm.person p on p.id = o.person_id join crm.consultant c on c.id = o.consultant_id, b
        where o.deleted_at is null and not o.is_training and o.status <> 'cancelled' and o.slot_start >= b.t0 and o.slot_start < b.t1 and (p_centre is null or o.centre_id = p_centre)
        order by o.slot_start limit 6) q),
    'going_home', (select coalesce(jsonb_agg(q), '[]') from (
        select x.admission_id as id, x.fit_at as at, p.full_name as name, x.status from crm.discharge_case x join crm.person p on p.id = x.person_id
        where x.deleted_at is null and not x.is_training and x.left_at is null and x.fit_at is not null and (p_centre is null or x.centre_id = p_centre)
        order by x.fit_at limit 6) q),
    'late', (select coalesce(jsonb_agg(q), '[]') from (
        select t.id, t.due_at as at, t.title as name, r.name as role from crm.task t join crm.role r on r.id = t.owner_role_id
        where t.status = 'open' and t.deleted_at is null and t.missed_at is not null and (p_centre is null or t.centre_id = p_centre)
        order by t.due_at limit 6) q)
  )
$$;

-- The activity feed.
create or replace function crm_private.dash_feed(p_centre uuid, p_limit int) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(q order by q.at desc), '[]') from (
    select e.id, e.name, e.occurred_at as at, e.person_id,
      case when crm_private.can('person.view', e.centre_id) then split_part(p.full_name, ' ', 1) end as first_name
    from crm.event e left join crm.person p on p.id = e.person_id
    where e.occurred_at > now() - interval '7 days'
      and e.name in ('lead.created', 'appointment.booked', 'opd.visit.arrived', 'opd.visit.completed', 'admission.advised', 'admission.completed', 'patient.arrived',
                     'ot.case.in', 'ot.case.ended', 'discharge.marked', 'patient.left', 'feedback.received', 'grievance.received', 'complaint.opened', 'health_check.booked',
                     'daycare.in_chair', 'camp.screened', 'review.received', 'loyalty.card.issued', 'followup.red_flag', 'insurance.request.created', 'readmission.detected')
      and (p_centre is null or e.centre_id = p_centre)
      and crm_private.sees_centre(e.centre_id)
      and ((select crm_private.own_consultant_id()) is null or e.person_id in (select crm_private.own_patient_ids()))
    order by e.occurred_at desc
    limit least(greatest(coalesce(p_limit, 12), 1), 30)
  ) q
$$;
create or replace function crm.dash_feed(p_centre uuid default null, p_limit int default 12) returns jsonb
language sql stable set search_path = '' as $$ select crm_private.dash_feed(p_centre, p_limit) $$;

revoke execute on function crm.dash_series(uuid, int), crm.dash_breakdown(uuid, int), crm.dash_lists(uuid), crm_private.dash_feed(uuid, int), crm.dash_feed(uuid, int) from public, anon;
grant execute on function crm.dash_series(uuid, int), crm.dash_breakdown(uuid, int), crm.dash_lists(uuid), crm_private.dash_feed(uuid, int), crm.dash_feed(uuid, int) to authenticated, service_role;
