-- Phase 6, slice 1: the consultant grid and the centre cockpit. Reporting functions only; no new tables. Touches nothing in public.
-- Rollback: drop function crm.centre_cockpit(date, date, uuid), crm.consultant_grid(date, date, uuid, uuid, uuid);
--   delete permission cockpit.view with its role rows.

insert into crm.permission (code, name, permission_group, display_order) values ('cockpit.view', 'See the cockpit and every consultant''s numbers', 'general', 52) on conflict (code) do nothing;
insert into crm.role_permission (role_id, permission_id)
select r.id, p.id from crm.role r, crm.permission p
where p.code = 'cockpit.view' and r.code in ('cmd', 'unit_head', 'team_lead', 'medical_director', 'app_admin')
  and not exists (select 1 from crm.role_permission x where x.role_id = r.id and x.permission_id = p.id);

-- One row per consultant: today, the pipeline, the stay, discharge and after, for the days chosen.
-- A consultant sees their own row; roles with cockpit.view see every consultant of their centres. Practice records are left out.
create function crm.consultant_grid(p_from date, p_to date, p_centre uuid default null, p_speciality uuid default null, p_consultant uuid default null)
returns table (consultant_id uuid, consultant_name text, centre_id uuid, centre_name text, speciality_name text, is_visiting boolean,
  opd_booked_today int, opd_seen_today int, opd_waiting_now int, inpatients int, ot_today int, discharges_planned_today int, discharges_done_today int,
  appointments int, appointments_kept int, opd_visits int, advised int, advised_converted int, admitted int, open_cases int, open_estimate_paise bigint, open_over_7_days int,
  long_stay int, open_complaints int, round_score numeric,
  discharges int, discharge_median_minutes int, fit_marked int, fit_before_10 int,
  followups_missed int, feedback_score numeric, feedback_count int, review_rating numeric, review_count int)
language sql stable set search_path = '' as $$
  select c.id, c.full_name, c.centre_id, ce.name, s.name, c.is_visiting,
    (select count(*)::int from crm.appointment a where a.consultant_id = c.id and a.deleted_at is null and not a.is_training and a.status <> 'cancelled' and (a.slot_start at time zone 'Asia/Kolkata')::date = d.today),
    (select count(*)::int from crm.opd_visit v where v.consultant_id = c.id and v.deleted_at is null and not v.is_training and v.status <> 'cancelled' and v.visit_date = d.today and v.consult_ended_at is not null),
    (select count(*)::int from crm.opd_visit v where v.consultant_id = c.id and v.deleted_at is null and not v.is_training and v.status not in ('cancelled', 'left') and v.visit_date = d.today and v.consult_ended_at is null),
    (select count(*)::int from crm.inpatient_live i where i.consultant_id = c.id and not i.is_training),
    (select count(*)::int from crm.ot_booking o where o.consultant_id = c.id and o.deleted_at is null and not o.is_training and o.status <> 'cancelled' and (o.slot_start at time zone 'Asia/Kolkata')::date = d.today),
    (select count(*)::int from crm.discharge_case dc join crm.admission ad on ad.id = dc.admission_id where ad.consultant_id = c.id and dc.deleted_at is null and not dc.is_training and dc.status <> 'left'
       and (dc.planned_on = d.today or (dc.fit_at at time zone 'Asia/Kolkata')::date = d.today)),
    (select count(*)::int from crm.discharge_case dc join crm.admission ad on ad.id = dc.admission_id where ad.consultant_id = c.id and dc.deleted_at is null and not dc.is_training and (dc.left_at at time zone 'Asia/Kolkata')::date = d.today),
    (select count(*)::int from crm.appointment a where a.consultant_id = c.id and a.deleted_at is null and not a.is_training and a.status <> 'cancelled' and (a.slot_start at time zone 'Asia/Kolkata')::date between p_from and p_to),
    (select count(*)::int from crm.appointment a where a.consultant_id = c.id and a.deleted_at is null and not a.is_training and (a.slot_start at time zone 'Asia/Kolkata')::date between p_from and p_to
       and (a.status in ('arrived', 'completed') or exists (select 1 from crm.opd_visit v where v.appointment_id = a.id and v.deleted_at is null and v.status <> 'cancelled'))),
    (select count(*)::int from crm.opd_visit v where v.consultant_id = c.id and v.deleted_at is null and not v.is_training and v.status <> 'cancelled' and v.visit_date between p_from and p_to),
    (select count(*)::int from crm.admission_case k where k.consultant_id = c.id and k.deleted_at is null and not k.is_training and (k.advised_at at time zone 'Asia/Kolkata')::date between p_from and p_to),
    (select count(*)::int from crm.admission_case k where k.consultant_id = c.id and k.deleted_at is null and not k.is_training and (k.advised_at at time zone 'Asia/Kolkata')::date between p_from and p_to
       and exists (select 1 from crm.admission ad where ad.admission_case_id = k.id and ad.deleted_at is null and ad.admitted_at is not null)),
    (select count(*)::int from crm.admission ad where ad.consultant_id = c.id and ad.deleted_at is null and not ad.is_training and (ad.admitted_at at time zone 'Asia/Kolkata')::date between p_from and p_to),
    oc.n, oc.value, oc.old,
    (select count(*)::int from crm.inpatient_live i where i.consultant_id = c.id and not i.is_training and i.long_stay),
    (select count(*)::int from crm.complaint co join crm.admission ad on ad.id = co.admission_id where ad.consultant_id = c.id and co.deleted_at is null and co.status = 'open' and not ad.is_training),
    (select round(avg((r.rating_doctor + r.rating_nursing + r.rating_room + r.rating_food + r.rating_billing) / 5.0), 1) from crm.round_entry r join crm.admission ad on ad.id = r.admission_id
       where ad.consultant_id = c.id and r.deleted_at is null and not ad.is_training and (r.done_at at time zone 'Asia/Kolkata')::date between p_from and p_to),
    dx.n, dx.median, fx.marked, fx.early,
    (select count(*)::int from crm.followup_task f where f.consultant_id = c.id and f.deleted_at is null and not f.is_training and f.status = 'missed' and f.due_on between p_from and p_to),
    sv.score, sv.n, rv.rating, rv.n
  from crm.consultant c
  join crm.centre ce on ce.id = c.centre_id
  join crm.speciality s on s.id = c.speciality_id
  cross join (select (now() at time zone 'Asia/Kolkata')::date as today) d
  cross join lateral (
    select count(*)::int as n, coalesce(sum(k.estimate_amount_paise), 0)::bigint as value, (count(*) filter (where k.advised_at < now() - interval '7 days'))::int as old
    from crm.admission_case k
    where k.consultant_id = c.id and k.deleted_at is null and not k.is_training and k.closed_at is null
      and not exists (select 1 from crm.admission ad where ad.admission_case_id = k.id and ad.deleted_at is null and ad.admitted_at is not null)) oc
  cross join lateral (
    select count(*)::int as n, (percentile_cont(0.5) within group (order by extract(epoch from (dc.left_at - dc.fit_at)) / 60) filter (where dc.fit_at is not null))::int as median
    from crm.discharge_case dc join crm.admission ad on ad.id = dc.admission_id
    where ad.consultant_id = c.id and dc.deleted_at is null and not dc.is_training and (dc.left_at at time zone 'Asia/Kolkata')::date between p_from and p_to) dx
  cross join lateral (
    select count(*)::int as marked, (count(*) filter (where (dc.fit_at at time zone 'Asia/Kolkata')::time < time '10:00'))::int as early
    from crm.discharge_case dc join crm.admission ad on ad.id = dc.admission_id
    where ad.consultant_id = c.id and dc.deleted_at is null and not dc.is_training and (dc.fit_at at time zone 'Asia/Kolkata')::date between p_from and p_to) fx
  cross join lateral (
    select round(avg(x.score), 1) as score, count(*)::int as n from crm.survey_response x
    where x.consultant_id = c.id and x.deleted_at is null and not x.is_training and (x.created_at at time zone 'Asia/Kolkata')::date between p_from and p_to) sv
  cross join lateral (
    select round(avg(x.rating), 1) as rating, count(*)::int as n from crm.review x
    where x.consultant_id = c.id and x.deleted_at is null and x.reviewed_on between p_from and p_to) rv
  where c.deleted_at is null and c.active
    and (p_centre is null or c.centre_id = p_centre)
    and (p_speciality is null or c.speciality_id = p_speciality)
    and (p_consultant is null or c.id = p_consultant)
    and (crm_private.can('cockpit.view', c.centre_id) or c.staff_id = (select crm_private.current_staff_id()))
  order by ce.display_order, c.full_name
$$;

-- One row per centre the caller may see: the funnel for the days chosen, beds and stay now, discharge, and what needs attention.
create function crm.centre_cockpit(p_from date, p_to date, p_centre uuid default null)
returns table (centre_id uuid, centre_name text,
  leads int, leads_contacted int, appointments int, opd_visits int, advised int, admitted int,
  beds int, beds_occupied int, inpatients int, long_stay int,
  discharges_due_today int, discharges_in_progress int, discharges int, discharge_median_minutes int,
  late_tasks int, escalated_tasks int, open_complaints int, low_reviews_waiting int, feedback_score numeric, feedback_count int)
language sql stable set search_path = '' as $$
  select ce.id, ce.name,
    (select count(*)::int from crm.lead l where l.centre_id = ce.id and l.deleted_at is null and not l.is_training and (l.created_at at time zone 'Asia/Kolkata')::date between p_from and p_to),
    (select count(*)::int from crm.lead l where l.centre_id = ce.id and l.deleted_at is null and not l.is_training and (l.created_at at time zone 'Asia/Kolkata')::date between p_from and p_to and l.first_response_at is not null),
    (select count(*)::int from crm.appointment a where a.centre_id = ce.id and a.deleted_at is null and not a.is_training and a.status <> 'cancelled' and (a.slot_start at time zone 'Asia/Kolkata')::date between p_from and p_to),
    (select count(*)::int from crm.opd_visit v where v.centre_id = ce.id and v.deleted_at is null and not v.is_training and v.status <> 'cancelled' and v.visit_date between p_from and p_to),
    (select count(*)::int from crm.admission_case k where k.centre_id = ce.id and k.deleted_at is null and not k.is_training and (k.advised_at at time zone 'Asia/Kolkata')::date between p_from and p_to),
    (select count(*)::int from crm.admission ad where ad.centre_id = ce.id and ad.deleted_at is null and not ad.is_training and (ad.admitted_at at time zone 'Asia/Kolkata')::date between p_from and p_to),
    (select count(*)::int from crm.bed b where b.centre_id = ce.id and b.deleted_at is null and b.active),
    (select count(*)::int from crm.bed b where b.centre_id = ce.id and b.deleted_at is null and b.active and b.status = 'occupied'),
    (select count(*)::int from crm.inpatient_live i where i.centre_id = ce.id and not i.is_training),
    (select count(*)::int from crm.inpatient_live i where i.centre_id = ce.id and not i.is_training and i.long_stay),
    (select count(*)::int from crm.inpatient_live i where i.centre_id = ce.id and not i.is_training and i.expected_discharge_on = d.today),
    (select count(*)::int from crm.discharge_case dc where dc.centre_id = ce.id and dc.deleted_at is null and not dc.is_training and dc.status = 'in_progress'),
    dx.n, dx.median,
    (select count(*)::int from crm.task t where t.centre_id = ce.id and t.deleted_at is null and t.status = 'open' and t.due_at < now()),
    (select count(*)::int from crm.task t where t.centre_id = ce.id and t.deleted_at is null and t.status = 'open' and t.escalation_level > 0),
    (select count(*)::int from crm.complaint co where co.centre_id = ce.id and co.deleted_at is null and co.status = 'open'),
    (select count(*)::int from crm.review r where r.centre_id = ce.id and r.deleted_at is null and r.rating <= 3 and r.replied_at is null),
    sv.score, sv.n
  from crm.centre ce
  cross join (select (now() at time zone 'Asia/Kolkata')::date as today) d
  cross join lateral (
    select count(*)::int as n, (percentile_cont(0.5) within group (order by extract(epoch from (dc.left_at - dc.fit_at)) / 60) filter (where dc.fit_at is not null))::int as median
    from crm.discharge_case dc
    where dc.centre_id = ce.id and dc.deleted_at is null and not dc.is_training and (dc.left_at at time zone 'Asia/Kolkata')::date between p_from and p_to) dx
  cross join lateral (
    select round(avg(x.score), 1) as score, count(*)::int as n from crm.survey_response x
    where x.centre_id = ce.id and x.deleted_at is null and not x.is_training and (x.created_at at time zone 'Asia/Kolkata')::date between p_from and p_to) sv
  where ce.deleted_at is null and ce.active and (p_centre is null or ce.id = p_centre) and crm_private.can('cockpit.view', ce.id)
  order by ce.display_order
$$;

revoke execute on function crm.consultant_grid(date, date, uuid, uuid, uuid), crm.centre_cockpit(date, date, uuid) from public, anon;
grant execute on function crm.consultant_grid(date, date, uuid, uuid, uuid), crm.centre_cockpit(date, date, uuid) to authenticated, service_role;
