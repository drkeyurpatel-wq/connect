-- One meaning for every number, on every screen. "Went home" is a patient who left the hospital alive, on the day they left; a patient who died is
-- never counted there. "Operations" are those that were started, on the day they started; a booking for later today is not an operation yet. A
-- waiting time also counts who still waits (as in 0160). An appointment is judged once it is over. "Complaints" are the grievance register, where
-- every complaint from a ward is written too. The reports, the doctors' table, the cockpit, the huddle and the command centre count the same rows.
-- Rollback: create or replace the functions as in 0055, 0061 and 0064.
select crm_private.put_in('crm.report_stays(date,date,uuid)', 'x.discharge_type', array[
$a$    from crm.admission a
    left join crm.admission_case k on k.id = a.admission_case_id
    cross join lateral (select extract(epoch from (a.discharged_at - a.admitted_at)) / 86400 as days) d
    where a.centre_id = ce.id and a.deleted_at is null and not a.is_training and a.discharged_at is not null and a.admitted_at is not null
      and (a.discharged_at at time zone 'Asia/Kolkata')::date between p_from and p_to) s$a$,
$b$    from crm.discharge_case x join crm.admission a on a.id = x.admission_id
    left join crm.admission_case k on k.id = a.admission_case_id
    cross join lateral (select extract(epoch from (x.left_at - a.admitted_at)) / 86400 as days) d
    where x.centre_id = ce.id and x.deleted_at is null and not x.is_training and x.discharge_type <> 'death' and a.admitted_at is not null
      and (x.left_at at time zone 'Asia/Kolkata')::date between p_from and p_to) s$b$]);
select crm_private.put_in('crm.report_followup(date,date,uuid)', 'w.discharge_type', array[
$a$(select count(*)::int from crm.admission a where a.centre_id = ce.id and a.deleted_at is null and not a.is_training and (a.discharged_at at time zone 'Asia/Kolkata')::date between p_from and p_to)$a$,
$b$(select count(*)::int from crm.discharge_case w where w.centre_id = ce.id and w.deleted_at is null and not w.is_training and w.discharge_type <> 'death' and (w.left_at at time zone 'Asia/Kolkata')::date between p_from and p_to)$b$]);
select crm_private.put_in('crm_private.consultant_grid(date,date,uuid,uuid,uuid)', 'dc.discharge_type', array[
$a$where ad.consultant_id = c.id and dc.deleted_at is null and not dc.is_training and (dc.left_at at time zone 'Asia/Kolkata')::date between p_from and p_to) dx$a$,
$b$where ad.consultant_id = c.id and dc.deleted_at is null and not dc.is_training and dc.discharge_type <> 'death' and (dc.left_at at time zone 'Asia/Kolkata')::date between p_from and p_to) dx$b$]);
select crm_private.put_in('crm.report_theatre(date,date,uuid)', 'b.started_at', array[
$a$    select b.*, (b.slot_start at time zone 'Asia/Kolkata')::date as day,
      row_number() over (partition by b.theatre_id, (b.slot_start at time zone 'Asia/Kolkata')::date, (b.status = 'cancelled') order by b.slot_start) as nth,
      lead(b.in_at) over (partition by b.theatre_id, (b.slot_start at time zone 'Asia/Kolkata')::date order by b.slot_start) as next_in
    from crm.ot_booking b
    where b.deleted_at is null and not b.is_training and (b.slot_start at time zone 'Asia/Kolkata')::date between p_from and p_to
  )$a$,
$b$    select b.*, z.day,
      row_number() over (partition by b.theatre_id, z.day, (b.status = 'cancelled') order by b.slot_start) as nth,
      lead(b.in_at) over (partition by b.theatre_id, z.day order by b.slot_start) as next_in
    from crm.ot_booking b cross join lateral (select (coalesce(b.started_at, b.slot_start) at time zone 'Asia/Kolkata')::date as day) z
    where b.deleted_at is null and not b.is_training and z.day between p_from and p_to and (b.status = 'cancelled' or b.started_at is not null)
  )$b$]);
select crm_private.put_in('crm_private.consultant_grid(date,date,uuid,uuid,uuid)', 'a.status in (''arrived'', ''completed'', ''no_show'')', array[
$a$(select count(*)::int from crm.appointment a where a.consultant_id = c.id and a.deleted_at is null and not a.is_training and a.status <> 'cancelled' and (a.slot_start at time zone 'Asia/Kolkata')::date between p_from and p_to),$a$,
$b$(select count(*)::int from crm.appointment a where a.consultant_id = c.id and a.deleted_at is null and not a.is_training and a.status in ('arrived', 'completed', 'no_show') and (a.slot_start at time zone 'Asia/Kolkata')::date between p_from and p_to),$b$,
$a$and (a.status in ('arrived', 'completed') or exists (select 1 from crm.opd_visit v where v.appointment_id = a.id and v.deleted_at is null and v.status <> 'cancelled'))),$a$,
$b$and a.status in ('arrived', 'completed')),$b$]);
select crm_private.put_in('crm.report_opd(date,date,uuid)', 'still wait', array[
$a$      (percentile_cont(0.5) within group (order by extract(epoch from (x.called_at - x.arrived_at)) / 60) filter (where x.called_at is not null and x.arrived_at is not null))::int as wait$a$,
$b$      -- with those who still wait today
      (percentile_cont(0.5) within group (order by extract(epoch from (coalesce(x.called_at, now()) - x.arrived_at)) / 60) filter (where x.called_at > x.arrived_at or (x.called_at is null and x.visit_date = crm_private.today_ist() and x.status in ('waiting', 'vitals_done') and x.arrived_at < now() - interval '10 minutes')))::int as wait$b$,
$a$(count(*) filter (where x.status <> 'cancelled'))::int as n, (count(*) filter (where x.status = 'no_show'))::int as no_show$a$,
$b$(count(*) filter (where x.status in ('arrived', 'completed', 'no_show')))::int as n, (count(*) filter (where x.status = 'no_show'))::int as no_show$b$]);
select crm_private.put_in('crm.report_calls_summary(date,date,uuid)', 'x.closed_at', array[
$a$      (percentile_cont(0.5) within group (order by extract(epoch from (x.first_response_at - x.created_at)) / 60) filter (where x.first_response_at is not null))::int as med,$a$,
$b$      (percentile_cont(0.5) within group (order by extract(epoch from (coalesce(x.first_response_at, x.closed_at, now()) - x.created_at)) / 60) filter (where x.first_response_at is not null or x.created_at < now() - interval '10 minutes'))::int as med,$b$]);

-- The grievance register in numbers, for managers who may see the reports. Only numbers, no names.
create or replace function crm_private.grievance_counts(p_from date, p_to date) returns table(centre_id uuid, opened int, closed int, in_time int, open_now int) language sql stable security definer set search_path = '' as $$
  select g.centre_id, count(*) filter (where z.here)::int, count(*) filter (where z.here and g.resolved_at is not null)::int, count(*) filter (where z.here and g.resolved_at <= g.target_at)::int, count(*) filter (where g.status in ('open', 'acknowledged', 'investigating'))::int
  from crm.grievance g cross join lateral (select (g.received_at at time zone 'Asia/Kolkata')::date between p_from and p_to as here) z
  where g.deleted_at is null and g.centre_id = any ((select crm_private.centres_with('cockpit.view'))::uuid[]) group by g.centre_id
$$;
revoke execute on function crm_private.grievance_counts(date, date) from public, anon;
grant execute on function crm_private.grievance_counts(date, date) to authenticated, service_role;
select crm_private.put_in('crm.report_experience(date,date,uuid)', 'grievance_counts', array[
$a$c.opened, c.closed, c.in_time,
    (select count(*)::int from crm.complaint x where x.centre_id = ce.id and x.deleted_at is null and x.status = 'open'),$a$,
$b$coalesce(c.opened, 0), coalesce(c.closed, 0), coalesce(c.in_time, 0), coalesce(c.open_now, 0),$b$,
$a$  cross join lateral (
    select count(*)::int as opened, (count(*) filter (where x.status = 'closed'))::int as closed, (count(*) filter (where x.status = 'closed' and t.in_time))::int as in_time
    from crm.complaint x left join crm.task t on t.id = x.task_id
    where x.centre_id = ce.id and x.deleted_at is null and (x.created_at at time zone 'Asia/Kolkata')::date between p_from and p_to
      and not exists (select 1 from crm.person p where p.id = x.person_id and p.is_training)) c$a$,
$b$  left join crm_private.grievance_counts(p_from, p_to) c on c.centre_id = ce.id$b$]);
