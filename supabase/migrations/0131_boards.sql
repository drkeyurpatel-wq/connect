-- The boards of the enterprise screens, one call each: beds as they stand on the floor, the theatre day, and the OPD flow by doctor.
-- Also what the side panel needs to do the next step where the patient is: the steps of going home, the free beds that fit, the next step in theatre.
-- Rollback: revoke execute on crm.bed_board, crm.theatre_day and crm.opd_flow; put back crm_private.side from 0129.

-- 1. What can be done for the patient in the panel, by the kind of open thing.
create or replace function crm_private.side_more(l crm.line_row) returns jsonb language plpgsql stable security definer set search_path = '' as $fn$
declare c uuid := l.centre_id; v jsonb; v_own uuid := crm_private.own_consultant_id(); v_today date := crm_private.today_ist();
begin
  if l.kind = 'theatre' then
    select jsonb_build_object('theatre', jsonb_build_object('id', b.id, 'status', b.status, 'start', b.slot_start, 'end', b.slot_end, 'room', t.name, 'late', b.status in ('booked', 'sent_for') and now() > b.slot_start + interval '15 minutes', 'implant', case when b.implant_needed is not true then null else b.implant_ready is true end,
        'emergency', b.is_emergency, 'bed', d.code, 'today', (b.slot_start at time zone 'Asia/Kolkata')::date = v_today, 'can', crm_private.can('ot.manage', c),
        'reasons', case when b.status in ('booked', 'sent_for') then (select jsonb_agg(jsonb_build_object('code', r.code, 'name', r.name) order by r.display_order, r.name) from crm.ot_reason r where r.active and r.deleted_at is null) end))
      into v from crm.ot_booking b join crm.theatre t on t.id = b.theatre_id left join crm.admission a on a.id = b.admission_id left join crm.bed d on d.id = a.current_bed_id where b.id = l.subject_id;
  elsif l.kind = 'stay' then
    select jsonb_build_object('stay', jsonb_build_object('id', a.id, 'status', a.status, 'bed', b.code, 'bed_id', b.id, 'ward', w.name, 'accepted', a.ward_accepted_at is not null, 'arrived', a.arrived_at, 'day', greatest(1, v_today - (coalesce(a.admitted_at, a.arrived_at) at time zone 'Asia/Kolkata')::date + 1), 'goes_on', a.expected_discharge_on,
        'plan', (select dp.plan_text from crm.daily_plan dp where dp.admission_id = a.id and dp.plan_date = v_today and dp.deleted_at is null limit 1), 'needs', k.room_type, 'fit', exists (select 1 from crm.discharge_case dc where dc.admission_id = a.id and dc.status <> 'planned' and dc.deleted_at is null),
        'can_admit', crm_private.can('admission.manage', c), 'can_plan', crm_private.can('stay.plan', c), 'can_fit', crm_private.can('discharge.mark', c)),
      'beds', case when a.status = 'arrived' and crm_private.can('admission.manage', c) then (select jsonb_agg(z.j) from (select jsonb_build_object('id', f.id, 'code', f.code, 'ward', fw.name, 'room', f.room_type, 'fits', f.room_type = k.room_type, 'held', f.reserved_case_id = a.admission_case_id) as j from crm.bed f join crm.ward fw on fw.id = f.ward_id
        where f.centre_id = c and f.active and f.deleted_at is null and (f.status = 'ready' or f.reserved_case_id = a.admission_case_id) order by (f.reserved_case_id = a.admission_case_id) desc nulls last, (f.room_type = k.room_type) desc nulls last, fw.display_order, f.code limit 40) z) end)
      into v from crm.admission a left join crm.bed b on b.id = a.current_bed_id left join crm.ward w on w.id = b.ward_id left join crm.admission_case k on k.id = a.admission_case_id where a.id = l.subject_id;
  elsif l.kind = 'home' then
    select jsonb_build_object('home', jsonb_build_object('id', d.id, 'admission', d.admission_id, 'status', d.status, 'planned_on', d.planned_on, 'fit_at', d.fit_at, 'target', d.target_minutes, 'can', crm_private.can('discharge.work', c), 'can_fit', crm_private.can('discharge.mark', c),
        'steps', coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name, 'desk', r.name, 'status', s.status, 'due', s.started_at + make_interval(mins => s.target_minutes), 'started', s.started_at is not null, 'done_at', s.done_at, 'after', (select x.name from crm.discharge_step x where x.discharge_case_id = d.id and x.code = s.after_code and x.status = 'pending' and x.deleted_at is null),
          'mine', crm_private.has_role(s.owner_role_id, c)) order by s.display_order) from crm.discharge_step s left join crm.role r on r.id = s.owner_role_id where s.discharge_case_id = d.id and s.deleted_at is null), '[]'::jsonb)))
      into v from crm.discharge_case d where d.id = l.subject_id;
  elsif l.kind = 'order' then
    select jsonb_build_object('order', jsonb_build_object('id', o.id, 'status', o.status, 'taken_label', q.taken_label, 'ready_label', q.ready_label, 'urgency', o.urgency, 'place', o.place, 'critical', o.is_critical, 'planned_on', o.planned_on, 'advised_at', o.created_at, 'taken_at', o.taken_at, 'reported_at', o.reported_at, 'next_step', o.next_step, 'note', o.doctor_note, 'fasting', coalesce(ti.fasting, false),
        'in_bed', o.admission_id is not null, 'own', v_own is not null and o.consultant_id = v_own, 'can_step', crm_private.can('order.manage', c), 'can_see', crm_private.can('opd.outcome', c) or crm_private.can('stay.plan', c),
        'can_plan', v_own is null and (crm_private.can('opd.manage', c) or crm_private.can('opd.outcome', c) or crm_private.can('lead.work', c) or crm_private.can('followup.work', c) or crm_private.can('case.work', c))),
      'reasons', case when o.status = 'advised' then (select jsonb_agg(jsonb_build_object('code', r.code, 'name', r.name) order by r.display_order, r.name) from crm.decline_reason r where r.active and r.deleted_at is null) end)
      into v from crm.care_order o left join crm.order_kind q on q.code = o.order_kind left join crm.test_item ti on ti.id = o.test_item_id where o.id = l.subject_id;
  elsif l.kind = 'opd' then
    select jsonb_build_object('visit', jsonb_build_object('id', x.id, 'status', x.status, 'token', x.token_no, 'arrived', x.arrived_at, 'called', x.called_at, 'advised', x.outcome_id is not null, 'can', crm_private.can('opd.manage', c), 'own', v_own is not null and x.consultant_id = v_own, 'free', not exists (select 1 from crm.opd_visit y where y.consultant_id = x.consultant_id and y.visit_date = x.visit_date and y.status = 'in_consult' and y.deleted_at is null),
        'to_plan', (select count(*) from crm.care_order o where o.opd_visit_id = x.id and o.status = 'advised' and o.planned_on is null and o.deleted_at is null) + (select count(*) from crm.followup_task f where f.opd_visit_id = x.id and f.kind = 'visit' and f.status = 'due' and f.appointment_id is null and f.call_on is null and f.deleted_at is null)))
      into v from crm.opd_visit x where x.id = l.subject_id;
  elsif l.kind = 'insurance' then
    select jsonb_build_object('insurance', jsonb_build_object('id', q.id, 'status', q.status, 'kind', q.kind, 'asked', case when crm_private.can('financial.view', c) then q.requested_paise end, 'sent_at', q.sent_at, 'query', q.query_text, 'can', crm_private.can('cashless.manage', c)))
      into v from crm.insurance_request q where q.id = l.subject_id;
  elsif l.kind = 'appointment' then
    select jsonb_build_object('appointment', jsonb_build_object('id', a.id, 'at', a.slot_start, 'confirmed', a.confirmed_at is not null, 'today', (a.slot_start at time zone 'Asia/Kolkata')::date = v_today, 'video', ty.code in ('TELECONSULT', 'SECOND_OPINION'), 'can', crm_private.can('opd.manage', c)))
      into v from crm.appointment a left join crm.appointment_type ty on ty.id = a.appointment_type_id where a.id = l.subject_id;
  elsif l.kind = 'case' then
    select jsonb_build_object('case', jsonb_build_object('id', k.id, 'planned_on', k.planned_admission_on, 'room', k.room_type, 'papers', (select jsonb_build_object('total', s.items_total, 'ok', s.items_ok, 'late', s.items_late) from crm.checklist_summary s where s.admission_case_id = k.id limit 1),
        'can_arrive', k.planned_admission_on <= v_today and crm_private.can('admission.manage', c), 'theatre', case when k.needs_theatre is not true then 'no' when exists (select 1 from crm.ot_booking o where o.admission_case_id = k.id and o.status <> 'cancelled' and o.deleted_at is null) then 'booked' else 'open' end, 'can_theatre', crm_private.can('ot.manage', c),
        'bed', (select b.code from crm.bed b where b.reserved_case_id = k.id limit 1), 'can_bed', crm_private.can('bed.manage', c)))
      into v from crm.admission_case k where k.id = l.subject_id;
  end if;
  return coalesce(v, '{}'::jsonb);
end $fn$;

-- 2. Beds: every ward and bed, who needs one and which bed fits, and how full each hospital is.
create or replace function crm_private.bed_board(p_centre uuid) returns jsonb language plpgsql security definer set search_path = '' as $fn$
declare v_c uuid[] := crm_private.my_centres('bed.view', p_centre); v_all uuid[] := crm_private.my_centres('bed.view', null); v_own uuid := crm_private.own_consultant_id(); v_today date := crm_private.today_ist(); v jsonb; v_people uuid[]; v_keep jsonb;
begin
  if array_length(v_c, 1) is null then raise exception 'You are not allowed to see the beds' using errcode = 'insufficient_privilege'; end if;
  v_keep := case when v_own is null then crm_private.surgery_needs('bed', p_centre) else '[]'::jsonb end;
  with b as materialized (
    select b.id, b.centre_id, b.ward_id, b.code, b.room_type, b.status, b.status_since, b.status_note, b.display_order, b.reserved_case_id, w.name as ward, w.kind, w.floor, w.display_order as word, a.id as adm, a.person_id, a.consultant_id, a.admitted_at, a.arrived_at, a.expected_discharge_on, a.ward_accepted_at,
      (select dc.status from crm.discharge_case dc where dc.admission_id = a.id and dc.deleted_at is null limit 1) as leaving, (select dc.id from crm.discharge_case dc where dc.admission_id = a.id and dc.deleted_at is null and dc.status = 'in_progress' limit 1) as leaving_id,
      (select k.due_at from crm.task k join crm.task_type tt on tt.id = k.task_type_id and tt.code = 'BED_CLEAN' where k.subject_id = b.id and k.status = 'open' and k.deleted_at is null order by k.due_at limit 1) as clean_due
    from crm.bed b join crm.ward w on w.id = b.ward_id and w.deleted_at is null left join crm.admission a on a.current_bed_id = b.id and a.status = 'admitted' and a.deleted_at is null
    where b.centre_id = any (v_all) and b.active and b.deleted_at is null),
  wants as materialized (
    select a.id as sid, 'arrived' as why, a.centre_id, a.person_id, a.admission_case_id, coalesce(k.room_type, 'General') as needs, a.arrived_at as since, a.admission_type, a.consultant_id, coalesce(nullif(k.procedure_text, ''), pr.name) as what,
      (select t.due_at from crm.task t join crm.task_type tt on tt.id = t.task_type_id and tt.code = 'ADMIT_TO_BED' where t.subject_id = a.id and t.status = 'open' and t.deleted_at is null limit 1) as due
    from crm.admission a left join crm.admission_case k on k.id = a.admission_case_id left join crm.procedure pr on pr.id = k.procedure_id where a.centre_id = any (v_c) and a.status = 'arrived' and a.deleted_at is null and (v_own is null or a.consultant_id = v_own)),
  fr as (select b.id, b.code, b.centre_id, b.room_type, row_number() over (partition by b.centre_id, b.room_type order by b.word, b.code) as n from b where b.status = 'ready'),
  wr as (select w.*, row_number() over (partition by w.centre_id, w.needs order by w.since) as n from wants w)
  select jsonb_build_object('at', now(),
    'hospitals', (select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name, 'total', z.total, 'taken', z.taken, 'free', z.free, 'cleaning', z.cleaning, 'icu_free', z.icu) order by c.display_order, c.name), '[]'::jsonb) from (select b.centre_id, count(*) filter (where b.status not in ('blocked', 'maintenance')) as total, count(*) filter (where b.status = 'occupied') as taken, count(*) filter (where b.status = 'ready') as free, count(*) filter (where b.status = 'cleaning') as cleaning, count(*) filter (where b.status = 'ready' and b.kind = 'icu') as icu from b group by 1) z join crm.centre c on c.id = z.centre_id),
    'numbers', (select jsonb_build_object('free', count(*) filter (where b.status = 'ready'), 'taken', count(*) filter (where b.status = 'occupied'), 'cleaning', count(*) filter (where b.status = 'cleaning'), 'kept', count(*) filter (where b.status = 'reserved'), 'out', count(*) filter (where b.status in ('blocked', 'maintenance')), 'home_today', count(*) filter (where b.expected_discharge_on = v_today or b.leaving = 'in_progress'),
        'coming', (select count(*) from crm.admission_case k where k.centre_id = any (v_c) and k.planned_admission_on = v_today and k.closed_at is null and k.deleted_at is null)) from b where b.centre_id = any (v_c)),
    'wards', (select coalesce(jsonb_agg(w.j order by w.co, w.word, w.name), '[]'::jsonb) from (select max(c.display_order) as co, max(b.word) as word, max(b.ward) as name, jsonb_build_object('id', b.ward_id, 'name', max(b.ward), 'kind', max(b.kind), 'floor', max(b.floor), 'centre_id', b.centre_id, 'centre', max(c.name),
        'beds', jsonb_agg(jsonb_strip_nulls(jsonb_build_object('id', b.id, 'code', b.code, 'room', b.room_type, 's', b.status, 'since', b.status_since, 'note', b.status_note, 'adm', b.adm, 'go', b.leaving_id, 'who', case when b.adm is null then rp.full_name when v_own is null or b.consultant_id = v_own then p.full_name end, 'age', case when v_own is null or b.consultant_id = v_own then crm_private.age_of(p.date_of_birth) end, 'sex', case when v_own is null or b.consultant_id = v_own then p.gender end, 'doctor', case when b.adm is not null then d.full_name end,
          'day', case when b.adm is not null then greatest(1, v_today - (coalesce(b.admitted_at, b.arrived_at) at time zone 'Asia/Kolkata')::date + 1) end, 'home', b.expected_discharge_on, 'leaving', case when b.leaving = 'in_progress' then true end, 'to_receive', case when b.adm is not null and b.ward_accepted_at is null then true end, 'risk', lr.risk, 'late', case when b.status = 'cleaning' then b.clean_due < now() else (lr.nobody or lr.late_from < now()) end, 'on', rk.planned_admission_on, 'kase', b.reserved_case_id)) order by b.display_order, b.code)) as j
      from b join crm.centre c on c.id = b.centre_id left join crm.person p on p.id = b.person_id left join crm.consultant d on d.id = b.consultant_id left join crm.line_row lr on lr.kind = 'stay' and lr.subject_id = b.adm and lr.open left join crm.admission_case rk on rk.id = b.reserved_case_id left join crm.person rp on rp.id = rk.person_id and v_own is null
      where b.centre_id = any (v_c) group by b.ward_id, b.centre_id) w),
    'wants', (select coalesce(jsonb_agg(jsonb_build_object('id', 'stay:' || w.sid, 'adm', w.sid, 'pid', w.person_id, 'name', p.full_name, 'age', crm_private.age_of(p.date_of_birth), 'sex', p.gender, 'what', w.what, 'doctor', d.full_name, 'type', w.admission_type, 'needs', w.needs, 'since', w.since, 'late', w.due < now(), 'centre', c.name, 'bed', coalesce(h.id, f.id), 'code', coalesce(h.code, f.code), 'held', h.id is not null) order by w.since), '[]'::jsonb)
      from wr w join crm.person p on p.id = w.person_id left join crm.consultant d on d.id = w.consultant_id join crm.centre c on c.id = w.centre_id left join fr f on f.centre_id = w.centre_id and f.room_type = w.needs and f.n = w.n left join b h on h.reserved_case_id = w.admission_case_id and w.admission_case_id is not null),
    'keep', v_keep, 'can', jsonb_build_object('admit', crm_private.can_any('admission.manage'), 'beds', crm_private.can_any('bed.manage'))) into v;
  select array_agg(z.person_id) into v_people from (select a.person_id from crm.admission a where a.centre_id = any (v_c) and a.status in ('arrived', 'admitted') and a.deleted_at is null and (v_own is null or a.consultant_id = v_own)
    union select k.person_id from crm.bed b join crm.admission_case k on k.id = b.reserved_case_id where v_own is null and b.centre_id = any (v_c) and b.active and b.deleted_at is null) z;
  perform crm_private.log_list('bed_board', v_people, p_centre);
  return v;
end $fn$;

-- 3. The theatre day: every room with its operations, what is late, and who still has to be booked.
create or replace function crm_private.theatre_day(p_centre uuid, p_day date) returns jsonb language plpgsql security definer set search_path = '' as $fn$
declare v_c uuid[] := crm_private.my_centres('ot.view', p_centre); v_own uuid := crm_private.own_consultant_id(); v_today date := crm_private.today_ist(); v_day date := coalesce(p_day, crm_private.today_ist()); v jsonb; v_people uuid[];
begin
  if v_day not between v_today - 400 and v_today + 400 then raise exception 'Pick a day within a year from today' using errcode = 'check_violation'; end if;
  if array_length(v_c, 1) is null then raise exception 'You are not allowed to see the theatre' using errcode = 'insufficient_privilege'; end if;
  with o as materialized (
    select b.*, (b.slot_start at time zone 'Asia/Kolkata')::date as d from crm.ot_booking b where b.centre_id = any (v_c) and b.deleted_at is null and b.status <> 'cancelled' and b.slot_start >= (least(v_day, v_today))::timestamp at time zone 'Asia/Kolkata' and b.slot_start < (greatest(v_day, v_today) + 7)::timestamp at time zone 'Asia/Kolkata'),
  t as materialized (select o.*, coalesce(o.in_at, o.slot_start) as x0, coalesce(o.out_at, case when o.in_at is not null then greatest(now(), o.in_at + make_interval(mins => o.duration_minutes)) end, o.slot_end) as x1 from o where o.d = v_day)
  select jsonb_build_object('at', now(), 'day', v_day, 'today', v_today,
    'rooms', (select coalesce(jsonb_agg(r.j order by r.co, r.cn, r.ord, r.name), '[]'::jsonb) from (select c.display_order as co, c.name as cn, h.display_order as ord, h.name, jsonb_build_object('id', h.id, 'name', h.name, 'kind', h.kind, 'centre_id', h.centre_id, 'centre', c.name, 'use', (select round(coalesce(sum(extract(epoch from t.x1 - t.x0)) / 60, 0) / 7.2) from t where t.theatre_id = h.id),
        'ops', coalesce((select jsonb_agg((case when v_own is null or t.consultant_id = v_own then jsonb_build_object('pid', t.person_id, 'name', p.full_name, 'age', crm_private.age_of(p.date_of_birth), 'sex', p.gender, 'what', t.procedure_text, 'bed', bd.code, 'implant', case when t.implant_needed is true then t.implant_ready is true end, 'ready', cs.readiness_percent) else jsonb_build_object('hidden', true) end) || jsonb_build_object('id', t.id, 'from', t.x0, 'to', t.x1, 'slot', t.slot_start, 'status', t.status, 'doctor', d.full_name, 'emergency', t.is_emergency,
            'late', t.status in ('booked', 'sent_for') and now() > t.slot_start + interval '15 minutes', 'over', t.status in ('in_ot', 'anaesthesia', 'started', 'ended') and now() > t.in_at + make_interval(mins => t.duration_minutes)) order by t.x0)
          from t join crm.person p on p.id = t.person_id left join crm.consultant d on d.id = t.consultant_id left join crm.admission a on a.id = t.admission_id left join crm.bed bd on bd.id = a.current_bed_id left join crm.checklist_summary cs on cs.admission_case_id = t.admission_case_id where t.theatre_id = h.id), '[]'::jsonb)) as j
      from crm.theatre h join crm.centre c on c.id = h.centre_id where h.centre_id = any (v_c) and h.active and h.deleted_at is null) r),
    'days', (select jsonb_agg(jsonb_build_object('day', x::date, 'n', (select count(*) from o where o.d = x::date)) order by x) from generate_series(least(v_day, v_today)::timestamp, least(v_day, v_today)::timestamp + interval '6 days', interval '1 day') x),
    'numbers', (select jsonb_build_object('total', count(*), 'done', count(*) filter (where t.status = 'out'), 'running', count(*) filter (where t.status in ('in_ot', 'anaesthesia', 'started', 'ended')), 'late', count(*) filter (where t.status in ('booked', 'sent_for') and now() > t.slot_start + interval '15 minutes'), 'not_ready', count(*) filter (where t.status = 'booked' and ((t.implant_needed and t.implant_ready is not true) or t.admission_id is null and v_day <= v_today))) from t),
    'to_book', crm_private.surgery_needs('theatre', p_centre), 'can', crm_private.can_any('ot.manage')) into v;
  select array_agg(b.person_id) into v_people from crm.ot_booking b where b.centre_id = any (v_c) and b.deleted_at is null and b.slot_start >= v_day::timestamp at time zone 'Asia/Kolkata' and b.slot_start < (v_day + 1)::timestamp at time zone 'Asia/Kolkata' and (v_own is null or b.consultant_id = v_own);
  perform crm_private.log_list('theatre_day', v_people, p_centre);
  return v;
end $fn$;

-- 4. The OPD flow: one row a doctor, from who is still to come to who has left.
create or replace function crm_private.opd_flow(p_centre uuid) returns jsonb language plpgsql security definer set search_path = '' as $fn$
declare v_c uuid[] := crm_private.my_centres('opd.view', p_centre); v_own uuid := crm_private.own_consultant_id(); v_today date := crm_private.today_ist(); t0 timestamptz := crm_private.today_ist()::timestamp at time zone 'Asia/Kolkata'; v jsonb; v_people uuid[];
begin
  if array_length(v_c, 1) is null then raise exception 'You are not allowed to see the OPD list' using errcode = 'insufficient_privilege'; end if;
  with v as materialized (
    select x.*, p.full_name, p.health1_id, p.date_of_birth, p.gender, case when x.status in ('waiting', 'vitals_done') then coalesce(crm_private.loyalty_priority(x.person_id), 0) else 0 end as pr,
      (select count(*) from crm.care_order o where o.opd_visit_id = x.id and o.status = 'advised' and o.planned_on is null and o.deleted_at is null) + (select count(*) from crm.followup_task f where f.opd_visit_id = x.id and f.kind = 'visit' and f.status = 'due' and f.appointment_id is null and f.call_on is null and f.deleted_at is null) as to_plan
    from crm.opd_visit x join crm.person p on p.id = x.person_id and p.deleted_at is null where x.centre_id = any (v_c) and x.deleted_at is null and x.status <> 'cancelled' and x.visit_date = v_today and (v_own is null or x.consultant_id = v_own)),
  a as materialized (
    select x.*, p.full_name, p.health1_id, p.date_of_birth, p.gender, ty.name as type_name, ty.code as type_code from crm.appointment x join crm.person p on p.id = x.person_id and p.deleted_at is null left join crm.appointment_type ty on ty.id = x.appointment_type_id
    where x.centre_id = any (v_c) and x.deleted_at is null and x.status in ('booked', 'no_show') and x.slot_start >= t0 and x.slot_start < t0 + interval '1 day' and (v_own is null or x.consultant_id = v_own)),
  dc as (select distinct z.centre_id, z.consultant_id from (select centre_id, consultant_id from v union select centre_id, consultant_id from a) z)
  select jsonb_build_object('at', now(), 'goal', (select m.target from crm.measure_target m where m.code = 'OPD_WAIT' and m.active and m.deleted_at is null and (m.centre_id is null or m.centre_id = p_centre) order by m.centre_id nulls last limit 1),
    'numbers', jsonb_build_object('waiting', (select count(*) from v where status in ('waiting', 'vitals_done')), 'with_doctor', (select count(*) from v where status = 'in_consult'), 'leaving', (select count(*) from v where status = 'consult_done'), 'seen', (select count(*) from v where called_at is not null), 'gone', (select count(*) from v where status = 'left'), 'to_come', (select count(*) from a where status = 'booked'), 'late_to_come', (select count(*) from a where status = 'booked' and slot_start < now() - interval '15 minutes'),
      'wait', (select round(percentile_cont(0.5) within group (order by extract(epoch from called_at - arrived_at) / 60)) from v where called_at > arrived_at), 'longest', (select round(max(extract(epoch from now() - arrived_at)) / 60) from v where status in ('waiting', 'vitals_done'))),
    'doctors', (select coalesce(jsonb_agg(jsonb_build_object('id', d.id, 'name', d.full_name, 'speciality', s.name, 'centre_id', dc.centre_id, 'centre', c.name,
        'visits', coalesce((select jsonb_agg(jsonb_strip_nulls(jsonb_build_object('id', v.id, 'pid', v.person_id, 'token', v.token_no, 'name', v.full_name, 'age', crm_private.age_of(v.date_of_birth), 'sex', v.gender, 's', v.status, 'at', case when v.status = 'consult_done' then v.consult_ended_at when v.status = 'in_consult' then v.called_at else v.arrived_at end, 'pr', nullif(v.pr, 0), 'plan', nullif(v.to_plan, 0), 'blank', case when v.status = 'consult_done' and v.outcome_id is null then true end)) order by v.pr desc, v.arrived_at) from v where v.consultant_id = d.id and v.centre_id = dc.centre_id and v.status <> 'left'), '[]'::jsonb),
        'gone', (select count(*) from v where v.consultant_id = d.id and v.centre_id = dc.centre_id and v.status = 'left'), 'to_come', (select count(*) from a where a.consultant_id = d.id and a.centre_id = dc.centre_id and a.status = 'booked'), 'missed', (select count(*) from a where a.consultant_id = d.id and a.centre_id = dc.centre_id and a.status = 'no_show'), 'next', (select min(a.slot_start) from a where a.consultant_id = d.id and a.centre_id = dc.centre_id and a.status = 'booked' and a.slot_start >= now()),
        'each', (select round(avg(extract(epoch from v.consult_ended_at - v.called_at) / 60)) from v where v.consultant_id = d.id and v.centre_id = dc.centre_id and v.consult_ended_at > v.called_at)) order by c.display_order, c.name, d.full_name), '[]'::jsonb)
      from dc join crm.consultant d on d.id = dc.consultant_id left join crm.speciality s on s.id = d.speciality_id join crm.centre c on c.id = dc.centre_id),
    'expected', (select coalesce(jsonb_agg(jsonb_build_object('id', a.id, 'pid', a.person_id, 'name', a.full_name, 'h1', a.health1_id, 'age', crm_private.age_of(a.date_of_birth), 'sex', a.gender, 'at', a.slot_start, 'doctor', d.full_name, 'type', a.type_name, 'video', a.type_code in ('TELECONSULT', 'SECOND_OPINION'), 'confirmed', a.confirmed_at is not null, 'late', a.slot_start < now() - interval '15 minutes', 'centre', c.name) order by a.slot_start), '[]'::jsonb) from a left join crm.consultant d on d.id = a.consultant_id join crm.centre c on c.id = a.centre_id where a.status = 'booked'),
    'can', jsonb_build_object('manage', crm_private.can_any('opd.manage'), 'own', v_own is not null)) into v;
  select array_agg(distinct z.person_id) into v_people from (select x.person_id from crm.opd_visit x where x.centre_id = any (v_c) and x.visit_date = v_today and x.deleted_at is null and (v_own is null or x.consultant_id = v_own) union select y.person_id from crm.appointment y where y.centre_id = any (v_c) and y.slot_start >= t0 and y.slot_start < t0 + interval '1 day' and y.deleted_at is null and (v_own is null or y.consultant_id = v_own)) z;
  perform crm_private.log_list('opd_flow', v_people, p_centre);
  return v;
end $fn$;

create or replace function crm.bed_board(p_centre uuid default null) returns jsonb language sql set search_path = '' as $$ select crm_private.bed_board(p_centre) $$;
create or replace function crm.theatre_day(p_centre uuid default null, p_day date default null) returns jsonb language sql set search_path = '' as $$ select crm_private.theatre_day(p_centre, p_day) $$;
create or replace function crm.opd_flow(p_centre uuid default null) returns jsonb language sql set search_path = '' as $$ select crm_private.opd_flow(p_centre) $$;
revoke execute on function crm_private.side_more(crm.line_row), crm_private.bed_board(uuid), crm_private.theatre_day(uuid, date), crm_private.opd_flow(uuid), crm.bed_board(uuid), crm.theatre_day(uuid, date), crm.opd_flow(uuid) from public, anon;
grant execute on function crm_private.bed_board(uuid), crm_private.theatre_day(uuid, date), crm_private.opd_flow(uuid), crm.bed_board(uuid), crm.theatre_day(uuid, date), crm.opd_flow(uuid) to authenticated, service_role;

-- 5. The side panel also brings what can be done for the patient.
do $$
declare v text := pg_get_functiondef('crm_private.side(text, uuid)'::regprocedure); a text := '  perform crm_private.log_list(''queue_side'''; 
begin
  if position('side_more' in v) > 0 then return; end if;
  if position(a in v) = 0 then raise exception 'crm_private.side has changed: add side_more by hand'; end if;
  execute replace(replace(v, 'r.id <> l.id', 'r.id is distinct from l.id'), a, E'  if l.id is not null and l.open then j := j || crm_private.side_more(l); end if;\n' || a);
end $$;
