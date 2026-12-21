-- Phase 6, slice 4: reports for the call centre, beds, theatre, patient experience, follow-up and the network. Reporting functions only; no new tables.
-- Each gives only the centres the caller has the cockpit right for. Practice records are left out. Touches nothing in public.
-- Rollback: drop function crm.report_calls, crm.report_calls_summary, crm.report_beds, crm.report_stays, crm.report_theatre, crm.report_theatre_reasons,
--   crm.report_experience, crm.report_followup, crm.report_referrers (each with arguments date, date, uuid).

create function crm.report_calls(p_from date, p_to date, p_centre uuid default null)
returns table (staff_name text, calls_out int, calls_in int, connected int, talk_minutes int, appointments int)
language sql stable set search_path = '' as $$
  select s.full_name, k.calls_out, k.calls_in, k.connected, k.talk, a.n
  from crm.staff s
  cross join lateral (
    select (count(*) filter (where c.direction = 'out'))::int as calls_out, (count(*) filter (where c.direction = 'in'))::int as calls_in,
      (count(*) filter (where c.status = 'answered'))::int as connected, (coalesce(sum(c.duration_seconds) filter (where c.status = 'answered'), 0) / 60)::int as talk
    from crm.call c
    where c.staff_id = s.id and c.deleted_at is null and (c.started_at at time zone 'Asia/Kolkata')::date between p_from and p_to
      and (p_centre is null or c.centre_id = p_centre) and crm_private.can('cockpit.view', c.centre_id)
      and not exists (select 1 from crm.lead l where l.id = c.lead_id and l.is_training)) k
  cross join lateral (
    select count(*)::int as n from crm.appointment x
    where x.created_by = s.id and x.deleted_at is null and not x.is_training and (x.created_at at time zone 'Asia/Kolkata')::date between p_from and p_to
      and (p_centre is null or x.centre_id = p_centre) and crm_private.can('cockpit.view', x.centre_id)) a
  where k.calls_out + k.calls_in + a.n > 0
  order by k.calls_out + k.calls_in desc, s.full_name
$$;

create function crm.report_calls_summary(p_from date, p_to date, p_centre uuid default null)
returns table (leads int, first_response_median_minutes int, answered_in_5_minutes int, missed_calls int, missed_returned int, return_median_minutes int)
language sql stable set search_path = '' as $$
  select l.n, l.med, l.fast, m.n, m.returned, m.med
  from (
    select count(*)::int as n,
      (percentile_cont(0.5) within group (order by extract(epoch from (x.first_response_at - x.created_at)) / 60) filter (where x.first_response_at is not null))::int as med,
      (count(*) filter (where x.first_response_at is not null and x.first_response_at <= x.created_at + interval '5 minutes'))::int as fast
    from crm.lead x
    where x.deleted_at is null and not x.is_training and (x.created_at at time zone 'Asia/Kolkata')::date between p_from and p_to
      and (p_centre is null or x.centre_id = p_centre) and crm_private.can('cockpit.view', x.centre_id)) l
  cross join (
    select count(*)::int as n, (count(*) filter (where c.returned_by_call_id is not null))::int as returned,
      (percentile_cont(0.5) within group (order by extract(epoch from (r.started_at - c.started_at)) / 60) filter (where r.id is not null))::int as med
    from crm.call c left join crm.call r on r.id = c.returned_by_call_id
    where c.deleted_at is null and c.direction = 'in' and c.status = 'missed' and (c.started_at at time zone 'Asia/Kolkata')::date between p_from and p_to
      and (p_centre is null or c.centre_id = p_centre) and crm_private.can('cockpit.view', c.centre_id)
      and not exists (select 1 from crm.lead le where le.id = c.lead_id and le.is_training)) m
$$;

create function crm.report_beds(p_from date, p_to date, p_centre uuid default null)
returns table (ward_id uuid, ward_name text, centre_id uuid, beds int, occupied int, cleaning int, ready int, held_or_blocked int, cleans int, clean_median_minutes int)
language sql stable set search_path = '' as $$
  select w.id, w.name, w.centre_id, b.n, b.occupied, b.cleaning, b.ready, b.other, t.n, t.med
  from crm.ward w
  cross join lateral (
    select count(*)::int as n, (count(*) filter (where x.status = 'occupied'))::int as occupied, (count(*) filter (where x.status = 'cleaning'))::int as cleaning,
      (count(*) filter (where x.status = 'ready'))::int as ready, (count(*) filter (where x.status not in ('occupied', 'cleaning', 'ready')))::int as other
    from crm.bed x where x.ward_id = w.id and x.deleted_at is null and x.active) b
  cross join lateral (
    select count(*)::int as n, (percentile_cont(0.5) within group (order by extract(epoch from (d.ready_at - g.changed_at)) / 60))::int as med
    from crm.bed_status_log g
    join crm.bed x on x.id = g.bed_id and x.ward_id = w.id
    cross join lateral (select min(n2.changed_at) as ready_at from crm.bed_status_log n2 where n2.bed_id = g.bed_id and n2.to_status = 'ready' and n2.changed_at > g.changed_at) d
    where g.to_status = 'cleaning' and d.ready_at is not null and (g.changed_at at time zone 'Asia/Kolkata')::date between p_from and p_to) t
  where w.deleted_at is null and w.active and (p_centre is null or w.centre_id = p_centre) and crm_private.can('cockpit.view', w.centre_id)
  order by w.display_order, w.name
$$;

create function crm.report_stays(p_from date, p_to date, p_centre uuid default null)
returns table (centre_id uuid, centre_name text, went_home int, average_stay_days numeric, average_expected_days numeric, stayed_longer int, inpatients_now int, long_stay_now int)
language sql stable set search_path = '' as $$
  select ce.id, ce.name, s.n, s.actual, s.expected, s.longer,
    (select count(*)::int from crm.inpatient_live i where i.centre_id = ce.id and not i.is_training),
    (select count(*)::int from crm.inpatient_live i where i.centre_id = ce.id and not i.is_training and i.long_stay)
  from crm.centre ce
  cross join lateral (
    select count(*)::int as n, round(avg(d.days)::numeric, 1) as actual, round(avg(k.expected_stay_days)::numeric, 1) as expected,
      (count(*) filter (where k.expected_stay_days is not null and d.days > k.expected_stay_days))::int as longer
    from crm.admission a
    left join crm.admission_case k on k.id = a.admission_case_id
    cross join lateral (select extract(epoch from (a.discharged_at - a.admitted_at)) / 86400 as days) d
    where a.centre_id = ce.id and a.deleted_at is null and not a.is_training and a.discharged_at is not null and a.admitted_at is not null
      and (a.discharged_at at time zone 'Asia/Kolkata')::date between p_from and p_to) s
  where ce.deleted_at is null and ce.active and (p_centre is null or ce.id = p_centre) and crm_private.can('cockpit.view', ce.id)
  order by ce.display_order
$$;

create function crm.report_theatre(p_from date, p_to date, p_centre uuid default null)
returns table (theatre_id uuid, theatre_name text, centre_id uuid, cases int, cancelled int, emergencies int, first_cases int, first_cases_on_time int, turnaround_median_minutes int, used_minutes int)
language sql stable set search_path = '' as $$
  with o as (
    select b.*, (b.slot_start at time zone 'Asia/Kolkata')::date as day,
      row_number() over (partition by b.theatre_id, (b.slot_start at time zone 'Asia/Kolkata')::date, (b.status = 'cancelled') order by b.slot_start) as nth,
      lead(b.in_at) over (partition by b.theatre_id, (b.slot_start at time zone 'Asia/Kolkata')::date order by b.slot_start) as next_in
    from crm.ot_booking b
    where b.deleted_at is null and not b.is_training and (b.slot_start at time zone 'Asia/Kolkata')::date between p_from and p_to
  )
  select t.id, t.name, t.centre_id,
    (count(o.id) filter (where o.status <> 'cancelled'))::int, (count(o.id) filter (where o.status = 'cancelled'))::int, (count(o.id) filter (where o.is_emergency and o.status <> 'cancelled'))::int,
    (count(o.id) filter (where o.nth = 1 and o.status <> 'cancelled' and o.in_at is not null))::int,
    (count(o.id) filter (where o.nth = 1 and o.status <> 'cancelled' and o.in_at is not null and o.in_at <= o.slot_start + interval '15 minutes'))::int,
    (percentile_cont(0.5) within group (order by extract(epoch from (o.next_in - o.out_at)) / 60) filter (where o.out_at is not null and o.next_in is not null and o.next_in > o.out_at))::int,
    (coalesce(sum(extract(epoch from (o.out_at - o.in_at)) / 60) filter (where o.in_at is not null and o.out_at is not null), 0))::int
  from crm.theatre t left join o on o.theatre_id = t.id
  where t.deleted_at is null and t.active and (p_centre is null or t.centre_id = p_centre) and crm_private.can('cockpit.view', t.centre_id)
  group by t.id, t.name, t.centre_id, t.display_order
  order by t.display_order, t.name
$$;

create function crm.report_theatre_reasons(p_from date, p_to date, p_centre uuid default null)
returns table (kind text, reason_name text, cases int)
language sql stable set search_path = '' as $$
  select x.kind, coalesce(r.name, 'No reason recorded'), count(*)::int
  from (
    select 'late' as kind, b.delay_reason_id as reason_id, b.centre_id from crm.ot_booking b
      where b.deleted_at is null and not b.is_training and b.status <> 'cancelled' and b.delay_reason_id is not null and (b.slot_start at time zone 'Asia/Kolkata')::date between p_from and p_to
    union all
    select 'cancelled', b.cancel_reason_id, b.centre_id from crm.ot_booking b
      where b.deleted_at is null and not b.is_training and b.status = 'cancelled' and (b.slot_start at time zone 'Asia/Kolkata')::date between p_from and p_to
  ) x left join crm.ot_reason r on r.id = x.reason_id
  where (p_centre is null or x.centre_id = p_centre) and crm_private.can('cockpit.view', x.centre_id)
  group by 1, 2 order by 1, 3 desc, 2
$$;

create function crm.report_experience(p_from date, p_to date, p_centre uuid default null)
returns table (centre_id uuid, centre_name text, rounds int, doctor numeric, nursing numeric, room numeric, food numeric, billing numeric,
  complaints_opened int, complaints_closed int, complaints_closed_in_time int, complaints_open_now int,
  discharge_score numeric, discharge_answers int, day30_score numeric, day30_answers int, low_scores int, review_rating numeric, reviews int)
language sql stable set search_path = '' as $$
  select ce.id, ce.name, r.n, r.d, r.nu, r.ro, r.fo, r.bi, c.opened, c.closed, c.in_time,
    (select count(*)::int from crm.complaint x where x.centre_id = ce.id and x.deleted_at is null and x.status = 'open'),
    s.d_score, s.d_n, s.m_score, s.m_n, s.low, v.rating, v.n
  from crm.centre ce
  cross join lateral (
    select count(*)::int as n, round(avg(x.rating_doctor), 1) as d, round(avg(x.rating_nursing), 1) as nu, round(avg(x.rating_room), 1) as ro, round(avg(x.rating_food), 1) as fo, round(avg(x.rating_billing), 1) as bi
    from crm.round_entry x join crm.admission a on a.id = x.admission_id
    where x.centre_id = ce.id and x.deleted_at is null and not a.is_training and (x.done_at at time zone 'Asia/Kolkata')::date between p_from and p_to) r
  cross join lateral (
    select count(*)::int as opened, (count(*) filter (where x.status = 'closed'))::int as closed, (count(*) filter (where x.status = 'closed' and t.in_time))::int as in_time
    from crm.complaint x left join crm.task t on t.id = x.task_id
    where x.centre_id = ce.id and x.deleted_at is null and (x.created_at at time zone 'Asia/Kolkata')::date between p_from and p_to
      and not exists (select 1 from crm.person p where p.id = x.person_id and p.is_training)) c
  cross join lateral (
    select round(avg(x.score) filter (where x.moment = 'discharge'), 1) as d_score, (count(*) filter (where x.moment = 'discharge'))::int as d_n,
      round(avg(x.score) filter (where x.moment = 'day30'), 1) as m_score, (count(*) filter (where x.moment = 'day30'))::int as m_n, (count(*) filter (where x.score <= 6))::int as low
    from crm.survey_response x
    where x.centre_id = ce.id and x.deleted_at is null and not x.is_training and (x.created_at at time zone 'Asia/Kolkata')::date between p_from and p_to) s
  cross join lateral (
    select round(avg(x.rating), 1) as rating, count(*)::int as n from crm.review x where x.centre_id = ce.id and x.deleted_at is null and x.reviewed_on between p_from and p_to) v
  where ce.deleted_at is null and ce.active and (p_centre is null or ce.id = p_centre) and crm_private.can('cockpit.view', ce.id)
  order by ce.display_order
$$;

create function crm.report_followup(p_from date, p_to date, p_centre uuid default null)
returns table (centre_id uuid, centre_name text, day1_due int, day1_done int, visits_due int, visits_booked int, missed int, concerns int, recalls_due int, recalls_booked int, went_home int, came_back_in_30_days int)
language sql stable set search_path = '' as $$
  select ce.id, ce.name, f.d1, f.d1_done, f.visits, f.visits_booked, f.missed, f.concerns, f.recalls, f.recalls_booked,
    (select count(*)::int from crm.admission a where a.centre_id = ce.id and a.deleted_at is null and not a.is_training and (a.discharged_at at time zone 'Asia/Kolkata')::date between p_from and p_to),
    (select count(*)::int from crm.flag g join crm.flag_type ft on ft.id = g.flag_type_id and ft.code = 'READMISSION_30' join crm.admission a on a.id = g.admission_id
       where g.centre_id = ce.id and g.deleted_at is null and not a.is_training and (g.raised_at at time zone 'Asia/Kolkata')::date between p_from and p_to)
  from crm.centre ce
  cross join lateral (
    select (count(*) filter (where x.step_code = 'DAY1_CALL'))::int as d1, (count(*) filter (where x.step_code = 'DAY1_CALL' and x.status = 'done'))::int as d1_done,
      (count(*) filter (where x.kind = 'visit' and x.step_code not like 'RECALL:%'))::int as visits, (count(*) filter (where x.kind = 'visit' and x.step_code not like 'RECALL:%' and x.outcome = 'booked'))::int as visits_booked,
      (count(*) filter (where x.status = 'missed'))::int as missed, (count(*) filter (where x.red_flag))::int as concerns,
      (count(*) filter (where x.step_code like 'RECALL:%'))::int as recalls, (count(*) filter (where x.step_code like 'RECALL:%' and x.outcome = 'booked'))::int as recalls_booked
    from crm.followup_task x
    where x.centre_id = ce.id and x.deleted_at is null and not x.is_training and x.status <> 'cancelled' and x.due_on between p_from and p_to) f
  where ce.deleted_at is null and ce.active and (p_centre is null or ce.id = p_centre) and crm_private.can('cockpit.view', ce.id)
  order by ce.display_order
$$;

create function crm.report_referrers(p_from date, p_to date, p_centre uuid default null)
returns table (referrer_id uuid, referrer_name text, area text, tier text, referred int, seen int, admitted int, visits int)
language sql stable set search_path = '' as $$
  select r.id, r.full_name, r.area, r.tier, f.n, f.seen, f.admitted,
    (select count(*)::int from crm.referrer_visit v where v.referrer_id = r.id and v.deleted_at is null and (v.visited_at at time zone 'Asia/Kolkata')::date between p_from and p_to)
  from crm.referrer r
  cross join lateral (
    select count(*)::int as n, (count(*) filter (where x.seen_on is not null))::int as seen, (count(*) filter (where x.admitted_at is not null))::int as admitted
    from crm.referral_live x where x.referrer_id = r.id and not x.is_training and x.referred_on between p_from and p_to) f
  where r.deleted_at is null and (p_centre is null or r.centre_id = p_centre) and crm_private.can('cockpit.view', r.centre_id)
  order by f.n desc, r.full_name
$$;

revoke execute on function crm.report_calls(date, date, uuid), crm.report_calls_summary(date, date, uuid), crm.report_beds(date, date, uuid), crm.report_stays(date, date, uuid),
  crm.report_theatre(date, date, uuid), crm.report_theatre_reasons(date, date, uuid), crm.report_experience(date, date, uuid), crm.report_followup(date, date, uuid),
  crm.report_referrers(date, date, uuid) from public, anon;
grant execute on function crm.report_calls(date, date, uuid), crm.report_calls_summary(date, date, uuid), crm.report_beds(date, date, uuid), crm.report_stays(date, date, uuid),
  crm.report_theatre(date, date, uuid), crm.report_theatre_reasons(date, date, uuid), crm.report_experience(date, date, uuid), crm.report_followup(date, date, uuid),
  crm.report_referrers(date, date, uuid) to authenticated, service_role;
