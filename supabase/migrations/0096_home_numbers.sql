-- Today's numbers for the home-screen tiles, for one centre (or every centre the caller sees when p_centre is null).
-- Read with the caller's own rights (security invoker): each count only includes what that person may see.
-- Rollback: revoke execute on and remove crm.home_numbers(uuid).

create or replace function crm.home_numbers(p_centre uuid default null) returns jsonb
language sql stable security invoker set search_path = '' as $$
  with b as (select ((now() at time zone 'Asia/Kolkata')::date)::timestamp at time zone 'Asia/Kolkata' as t0,
                    (((now() at time zone 'Asia/Kolkata')::date) + 1)::timestamp at time zone 'Asia/Kolkata' as t1,
                    (((now() at time zone 'Asia/Kolkata')::date) + 2)::timestamp at time zone 'Asia/Kolkata' as t2),
  open_tasks as (select tt.code, t.missed_at, t.due_at from crm.task t join crm.task_type tt on tt.id = t.task_type_id
                 where t.status = 'open' and t.deleted_at is null and (p_centre is null or t.centre_id = p_centre))
  select jsonb_build_object(
    -- Enquiries
    'leads_today', (select count(*) from crm.lead l, b where l.deleted_at is null and not l.is_training and l.created_at >= b.t0 and (p_centre is null or l.centre_id = p_centre)),
    'leads_not_called', (select count(*) from crm.lead l where l.deleted_at is null and not l.is_training and l.closed_at is null and l.first_response_at is null and (p_centre is null or l.centre_id = p_centre)),
    'lead_calls_due', (select count(*) from open_tasks where code in ('LEAD_FIRST_CONTACT', 'LEAD_RETRY', 'LEAD_CALLBACK', 'MISSED_CALLBACK')),
    'lead_calls_late', (select count(*) from open_tasks where code in ('LEAD_FIRST_CONTACT', 'LEAD_RETRY', 'LEAD_CALLBACK', 'MISSED_CALLBACK') and missed_at is not null),
    'confirm_calls', (select count(*) from open_tasks where code = 'APPT_CONFIRM'),
    'no_show_calls', (select count(*) from open_tasks where code = 'NO_SHOW_CALLBACK'),
    'booked_today', (select count(*) from crm.appointment a, b where a.deleted_at is null and not a.is_training and a.created_at >= b.t0 and (p_centre is null or a.centre_id = p_centre)),
    -- OPD
    'appts_today', (select count(*) from crm.appointment a, b where a.deleted_at is null and not a.is_training and a.status <> 'cancelled' and a.slot_start >= b.t0 and a.slot_start < b.t1 and (p_centre is null or a.centre_id = p_centre)),
    'appts_to_arrive', (select count(*) from crm.appointment a, b where a.deleted_at is null and not a.is_training and a.status = 'booked' and a.slot_start >= b.t0 and a.slot_start < b.t1 and (p_centre is null or a.centre_id = p_centre)),
    'appts_tomorrow', (select count(*) from crm.appointment a, b where a.deleted_at is null and not a.is_training and a.status = 'booked' and a.slot_start >= b.t1 and a.slot_start < b.t2 and (p_centre is null or a.centre_id = p_centre)),
    'opd_waiting', (select count(*) from crm.opd_visit v where v.deleted_at is null and not v.is_training and v.visit_date = (now() at time zone 'Asia/Kolkata')::date and v.status in ('waiting', 'vitals_done') and (p_centre is null or v.centre_id = p_centre)),
    'opd_with_doctor', (select count(*) from crm.opd_visit v where v.deleted_at is null and not v.is_training and v.visit_date = (now() at time zone 'Asia/Kolkata')::date and v.status = 'in_consult' and (p_centre is null or v.centre_id = p_centre)),
    'opd_seen', (select count(*) from crm.opd_visit v where v.deleted_at is null and not v.is_training and v.visit_date = (now() at time zone 'Asia/Kolkata')::date and v.outcome_at is not null and (p_centre is null or v.centre_id = p_centre)),
    'advised_today', (select count(*) from crm.admission_case k, b where k.deleted_at is null and not k.is_training and k.advised_at >= b.t0 and (p_centre is null or k.centre_id = p_centre)),
    'cases_deciding', (select count(*) from crm.admission_case k where k.deleted_at is null and not k.is_training and k.closed_at is null and k.planned_admission_on is null and (p_centre is null or k.centre_id = p_centre)),
    -- Beds and stay
    'beds_free', (select count(*) from crm.bed x where x.deleted_at is null and x.active and x.status = 'ready' and (p_centre is null or x.centre_id = p_centre)),
    'beds_total', (select count(*) from crm.bed x where x.deleted_at is null and x.active and (p_centre is null or x.centre_id = p_centre)),
    'inpatients', (select count(*) from crm.admission d where d.deleted_at is null and not d.is_training and d.discharged_at is null and d.admitted_at is not null and (p_centre is null or d.centre_id = p_centre)),
    'admissions_today', (select count(*) from crm.admission d, b where d.deleted_at is null and not d.is_training and d.admitted_at >= b.t0 and (p_centre is null or d.centre_id = p_centre)),
    'admissions_tomorrow', (select count(*) from crm.admission_case k where k.deleted_at is null and not k.is_training and k.closed_at is null and k.planned_admission_on = (now() at time zone 'Asia/Kolkata')::date + 1 and (p_centre is null or k.centre_id = p_centre)),
    'preop_calls', (select count(*) from open_tasks where code = 'PREOP_CALL'),
    'ot_today', (select count(*) from crm.ot_booking o, b where o.deleted_at is null and not o.is_training and o.status <> 'cancelled' and o.slot_start >= b.t0 and o.slot_start < b.t1 and (p_centre is null or o.centre_id = p_centre)),
    'going_home', (select count(*) from crm.discharge_case x where x.deleted_at is null and not x.is_training and x.left_at is null and x.fit_at is not null and (p_centre is null or x.centre_id = p_centre)),
    'daycare_today', (select count(*) from crm.daycare_session s, b where s.deleted_at is null and s.status not in ('cancelled') and s.starts_at >= b.t0 and s.starts_at < b.t1 and (p_centre is null or s.centre_id = p_centre)),
    'daycare_in_chair', (select count(*) from crm.daycare_session s, b where s.deleted_at is null and s.status = 'in_chair' and s.starts_at >= b.t0 and s.starts_at < b.t1 and (p_centre is null or s.centre_id = p_centre)),
    -- Money desk, quality, after
    'insurance_waiting', (select count(*) from crm.insurance_request r where r.deleted_at is null and not r.is_training and r.status in ('to_send', 'sent', 'query') and (p_centre is null or r.centre_id = p_centre)),
    'followups_due', (select count(*) from crm.followup_task f where f.deleted_at is null and not f.is_training and f.done_at is null and f.status not in ('cancelled') and f.due_on <= (now() at time zone 'Asia/Kolkata')::date and (p_centre is null or f.centre_id = p_centre)),
    'grievances_open', (select count(*) from crm.grievance g where g.deleted_at is null and g.status not in ('closed') and (p_centre is null or g.centre_id = p_centre)),
    'opinions_open', (select count(*) from crm.second_opinion o where o.deleted_at is null and o.status in ('received', 'with_doctor', 'opinion_given') and (p_centre is null or o.centre_id = p_centre)),
    'tasks_late', (select count(*) from open_tasks where missed_at is not null),
    'tasks_open', (select count(*) from open_tasks)
  )
$$;
revoke execute on function crm.home_numbers(uuid) from public, anon;
grant execute on function crm.home_numbers(uuid) to authenticated, service_role;
