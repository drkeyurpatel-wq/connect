-- 0148 The doctor's day on one screen, and what to know before the patient walks in
-- "My day" showed names and tokens. The doctor had to open the chart of every patient to learn why they came, what was said last time, and whether the tests
-- were done. Now the list says it, and the visit opens with the patient's story beside the advice.
--   1. crm_private.visit_brief: why the patient comes (in their own words, from the enquiry or the booking), first visit or return, the last visit and what was
--      advised then, tests since then with the reports nobody has seen first, operations and stays, an operation still being decided, who sent the patient, and what
--      the app would watch out for. Only from hospitals where the reader may see it.
--   2. crm_private.opd_page (one visit) carries this story and who is next in the queue, and offers first the tests this doctor asks for most.
--   3. crm.coming_page: the same story for somebody who is booked today and not here yet.
--      A patient without appointment says at the front desk what they came for (opd_visit.reason).
--   4. crm_private.doctor_day: the OPD in the order of the waiting room, for each patient why they come, first visit or return, reports ready; who was seen today; operations with their length;
--      the hours of the OPD; and "For you" as one row per patient, the same list as My work.
-- Touches nothing in public. Rollback: apply doctor_day and opd_page from 0112 (with the later changes of opd_page) again; visit_brief and coming_page can stay.

alter table crm.opd_visit add column if not exists reason text check (char_length(reason) <= 200);
comment on column crm.opd_visit.reason is 'Why the patient came, in their own words, written at the front desk. For the doctor to read before the patient walks in.';

/* What the patient said at the desk, what the booking says, or what the enquiry said: the reason for this visit in a few words. */
create or replace function crm_private.why_here(p_appointment uuid, p_lead uuid, p_reason text default null) returns text
language sql stable security definer set search_path = '' as $$
  select coalesce(nullif(btrim(p_reason), ''), (select nullif(btrim(a.note), '') from crm.appointment a where a.id = p_appointment), (select nullif(btrim(l.concern_text), '') from crm.lead l where l.id = coalesce(p_lead, (select a.lead_id from crm.appointment a where a.id = p_appointment))))
$$;

create or replace function crm_private.visit_brief(p_person uuid, p_doctor uuid, p_appointment uuid, p_lead uuid, p_before timestamptz, p_visit uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_opd uuid[] := crm_private.my_centres('opd.view', null); v_case uuid[] := crm_private.my_centres('case.view', null); v_test uuid[] := crm_private.my_centres('order.view', null) || crm_private.my_centres('opd.view', null);
  v_bed uuid[] := crm_private.my_centres('bed.view', null); v_ot uuid[] := crm_private.my_centres('ot.view', null); v_enq uuid[] := crm_private.my_centres('lead.view', null) || crm_private.my_centres('appointment.view', null);
  ap crm.appointment; l crm.lead; z crm.opd_visit; k crm.admission_case;
begin
  select * into ap from crm.appointment where id = p_appointment and centre_id = any (v_opd || v_enq);
  select * into l from crm.lead x where x.id = coalesce(p_lead, ap.lead_id) and x.centre_id = any (v_enq);
  if l.id is null then select * into l from crm.lead x where x.person_id = p_person and x.deleted_at is null and x.centre_id = any (v_enq) and x.created_at between p_before - interval '60 days' and p_before order by x.created_at desc limit 1; end if;
  select * into z from crm.opd_visit x where x.person_id = p_person and x.centre_id = any (v_opd) and x.deleted_at is null and x.status <> 'cancelled' and x.arrived_at < p_before and x.id is distinct from p_visit order by x.arrived_at desc limit 1;
  select * into k from crm.admission_case x where x.person_id = p_person and x.centre_id = any (v_case) and x.deleted_at is null and x.closed_at is null and x.opd_visit_id is distinct from p_visit order by x.advised_at desc limit 1;
  return jsonb_strip_nulls(jsonb_build_object(
    'type', (select t.name from crm.appointment_type t where t.id = ap.appointment_type_id), 'reason', (select x.reason from crm.opd_visit x where x.id = p_visit), 'note', nullif(btrim(coalesce(ap.note, '')), ''), 'booked_for', ap.slot_start,
    'said', nullif(btrim(coalesce(l.concern_text, '')), ''), 'said_on', case when l.concern_text is not null then l.created_at end, 'source', (select s.name from crm.source s where s.id = l.source_id),
    'sent_by', (select jsonb_build_object('name', r.full_name, 'place', coalesce(nullif(r.clinic_name, ''), r.city)) from crm.referral f join crm.referrer r on r.id = f.referrer_id where f.person_id = p_person and f.deleted_at is null and f.centre_id = any (v_enq) order by f.created_at desc limit 1),
    'visits', (select count(*) from crm.opd_visit x where x.person_id = p_person and x.deleted_at is null and x.status <> 'cancelled' and x.arrived_at < p_before and x.id is distinct from p_visit),
    'with_me', (select count(*) from crm.opd_visit x where x.person_id = p_person and x.consultant_id = p_doctor and x.deleted_at is null and x.status <> 'cancelled' and x.arrived_at < p_before and x.id is distinct from p_visit),
    'missed', (select nullif(count(*), 0) from crm.appointment x where x.person_id = p_person and x.deleted_at is null and x.status = 'no_show' and x.slot_start > p_before - interval '1 year'),
    'last', case when z.id is not null then jsonb_strip_nulls(jsonb_build_object('id', z.id, 'day', z.visit_date, 'doctor', (select c.full_name from crm.consultant c where c.id = z.consultant_id), 'same', z.consultant_id = p_doctor, 'outcome', (select o.name from crm.visit_outcome o where o.id = z.outcome_id),
        'medicines', nullif(coalesce((z.advice ->> 'medicines')::boolean, false), false), 'tests', (select jsonb_agg(o.test_name order by o.created_at) from crm.care_order o where o.opd_visit_id = z.id and o.deleted_at is null and o.status <> 'cancelled'),
        'surgery', (select coalesce(nullif(c.procedure_text, ''), 'Admission') from crm.admission_case c where c.opd_visit_id = z.id and c.deleted_at is null order by c.created_at desc limit 1), 'back_on', z.followup_on,
        'sent_to', (select coalesce(c.full_name, sp.name) from crm.followup_task f left join crm.consultant c on c.id = f.consultant_id left join crm.speciality sp on sp.id = f.to_speciality_id where f.opd_visit_id = z.id and f.step_code = 'REFERRAL' and f.deleted_at is null limit 1), 'note', z.outcome_note)) end,
    'tests', (select jsonb_agg(jsonb_strip_nulls(jsonb_build_object('id', q.id, 'name', q.test_name, 'status', q.status, 'on', q.created_at, 'done', q.reported_at, 'plan_on', q.planned_on, 'critical', nullif(q.is_critical, false), 'seen', q.seen_at, 'note', q.doctor_note, 'reason', q.reason, 'mine', nullif(q.consultant_id = p_doctor, false))) order by q.new desc, q.at desc)
      from (select o.*, dr.name as reason, o.status = 'reported' as new, coalesce(o.reported_at, o.created_at) as at from crm.care_order o left join crm.decline_reason dr on dr.id = o.decline_reason_id
        where o.person_id = p_person and o.centre_id = any (v_test) and o.deleted_at is null and o.status <> 'cancelled' and o.opd_visit_id is distinct from p_visit and o.created_at > p_before - interval '400 days' order by (o.status = 'reported') desc, coalesce(o.reported_at, o.created_at) desc limit 8) q),
    'ops', (select jsonb_agg(jsonb_build_object('what', q.procedure_text, 'on', q.slot_start, 'doctor', q.full_name) order by q.slot_start desc) from (select o.procedure_text, o.slot_start, c.full_name from crm.ot_booking o left join crm.consultant c on c.id = o.consultant_id
        where o.person_id = p_person and o.centre_id = any (v_ot) and o.deleted_at is null and o.status = 'out' order by o.slot_start desc limit 3) q),
    'stay', (select jsonb_build_object('id', a.id, 'from', coalesce(a.admitted_at, a.arrived_at), 'to', coalesce(a.discharged_at, (select d.left_at from crm.discharge_case d where d.admission_id = a.id and d.deleted_at is null limit 1)), 'inside', a.status in ('arrived', 'admitted'), 'doctor', c.full_name, 'what', cs.procedure_text)
        from crm.admission a left join crm.consultant c on c.id = a.consultant_id left join crm.admission_case cs on cs.id = a.admission_case_id where a.person_id = p_person and a.centre_id = any (v_bed) and a.deleted_at is null and a.status in ('arrived', 'admitted', 'discharged') order by coalesce(a.admitted_at, a.arrived_at) desc limit 1),
    'case', case when k.id is not null then (select jsonb_strip_nulls(jsonb_build_object('id', k.id, 'what', coalesce(nullif(k.procedure_text, ''), 'Admission'), 'on', k.advised_at, 'plan_on', k.planned_admission_on, 'doctor', (select c.full_name from crm.consultant c where c.id = k.consultant_id), 'state', r.state, 'state_on', r.state_on)) from (select 1) one left join crm.line_row r on r.kind = 'case' and r.subject_id = k.id) end,
    'papers', case when crm_private.can_any('documents.view') then (select nullif(count(*), 0) from crm.patient_document x where x.person_id = p_person and x.deleted_at is null) end,
    'watch', (select jsonb_agg(w.r order by (w.r ->> 'points')::numeric desc) from (select distinct on (e.r ->> 'text') e.r from crm.line_row t cross join lateral jsonb_array_elements(t.reasons) e(r)
        where t.person_id = p_person and t.open and t.kind <> 'opd' and t.subject_id is distinct from p_appointment and (e.r ->> 'code') is distinct from 'FAR' and exists (select 1 from crm_private.my_stops(t.centre_id) m where m.stop = t.stop) limit 4) w)));
end $$;

/* The patient's head line on the doctor's screens. */
create or replace function crm_private.person_head(p_person uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', p.id, 'name', p.full_name, 'h1', p.health1_id, 'age', crm_private.age_of(p.date_of_birth), 'sex', p.gender, 'language', p.preferred_language, 'tier', crm_private.card_tier(p.id), 'city', coalesce(p.area, p.city)) from crm.person p where p.id = p_person and p.deleted_at is null
$$;

create or replace function crm_private.coming_page(p_appointment uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare a crm.appointment; v_own uuid := crm_private.own_consultant_id();
begin
  select * into a from crm.appointment where id = p_appointment and deleted_at is null;
  if a.id is null or not crm_private.can('appointment.view', a.centre_id) or not crm_private.can('opd.view', a.centre_id) or (v_own is not null and a.consultant_id is distinct from v_own) then return null; end if;
  if not exists (select 1 from crm.person p where p.id = a.person_id and p.deleted_at is null) then return null; end if;
  perform crm_private.log_list('coming_visit', array[a.person_id], a.centre_id);
  return jsonb_build_object('appointment', jsonb_build_object('id', a.id, 'at', a.slot_start, 'status', a.status, 'confirmed', a.confirmed_at is not null, 'doctor', (select c.full_name from crm.consultant c where c.id = a.consultant_id), 'video', (select t.code = 'TELECONSULT' from crm.appointment_type t where t.id = a.appointment_type_id)),
    'person', crm_private.person_head(a.person_id), 'brief', crm_private.visit_brief(a.person_id, a.consultant_id, a.id, a.lead_id, now(), null));
end $$;
create or replace function crm.coming_page(p_appointment uuid) returns jsonb language sql set search_path = '' as $$ select crm_private.coming_page(p_appointment) $$;

-- One visit: with the story, and first the tests this doctor asks for most.
do $$
declare v text := pg_get_functiondef('crm_private.opd_page(uuid)'::regprocedure); n text;
begin
  if position('visit_brief' in v) > 0 then return; end if;
  n := replace(v, $a$'can_advise', crm_private.can('opd.outcome', v.centre_id)$a$, $b$'brief', crm_private.visit_brief(v.person_id, v.consultant_id, v.appointment_id, v.lead_id, v.arrived_at, v.id),
    'next', (select jsonb_build_object('id', x.id, 'token', x.token_no) from crm.opd_visit x where x.consultant_id = v.consultant_id and x.centre_id = v.centre_id and x.visit_date = crm_private.today_ist() and x.status in ('waiting', 'vitals_done') and x.deleted_at is null and x.id <> v.id order by coalesce(crm_private.loyalty_priority(x.person_id), 0) desc, x.arrived_at limit 1), 'can_advise', crm_private.can('opd.outcome', v.centre_id)$b$);
  n := replace(n, $a$'own', t.speciality_id is not null) order by t.speciality_id is null, t.display_order, t.name)$a$, $b$'own', t.speciality_id is not null, 'often', nullif(u.n, 0)) order by coalesce(u.n, 0) desc, t.speciality_id is null, t.display_order, t.name)$b$);
  n := replace(n, $a$from crm.test_item t where t.active and t.deleted_at is null and (t.speciality_id is null$a$, $b$from crm.test_item t left join lateral (select count(*) as n from crm.care_order o where o.consultant_id = v.consultant_id and o.test_item_id = t.id and o.created_at > now() - interval '180 days' and o.deleted_at is null and o.status <> 'cancelled') u on true where t.active and t.deleted_at is null and (t.speciality_id is null$b$);
  if position('visit_brief' in n) = 0 or position('''often''' in n) = 0 or position('u on true' in n) = 0 then raise exception 'opd_page is not what this migration expects'; end if;
  execute n;
end $$;

-- A patient without appointment: what they came for is written down with the check-in.
do $$
declare v text := pg_get_functiondef('crm_private.opd_walk_in(jsonb)'::regprocedure); n text;
begin
  if position('set reason' in v) > 0 then return; end if;
  n := replace(v, $a$  return jsonb_build_object('visit_id', v_id,$a$, $b$  if nullif(btrim(coalesce(p ->> 'reason', '')), '') is not null then update crm.opd_visit set reason = left(btrim(p ->> 'reason'), 200) where id = v_id; end if;
  return jsonb_build_object('visit_id', v_id,$b$);
  if n = v then raise exception 'opd_walk_in is not what this migration expects'; end if;
  execute n;
end $$;

create or replace function crm_private.doctor_day() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_c uuid; v_role uuid := (select r.id from crm.role r where r.code = 'consultant'); v_today date := crm_private.today_ist(); t0 timestamptz := v_today::timestamp at time zone 'Asia/Kolkata'; v jsonb; q jsonb; v_people uuid[];
begin
  select c.id into v_c from crm.consultant c where c.staff_id = crm_private.current_staff_id() and c.deleted_at is null and c.active limit 1;
  if v_c is null then return null; end if;
  q := crm_private.queue(jsonb_build_object('stop', 'mine', 'role', v_role, 'view', 'all', 'size', 60));
  v := jsonb_build_object('at', now(), 'day', v_today, 'doctor', (select jsonb_build_object('id', c.id, 'name', c.full_name) from crm.consultant c where c.id = v_c),
    'you', jsonb_build_object('total', q -> 'total', 'late', q -> 'late', 'rows', coalesce(q -> 'rows', '[]'::jsonb)),
    'hours', coalesce((select jsonb_agg(jsonb_build_object('from', to_char(s.start_time, 'HH24:MI'), 'to', to_char(s.end_time, 'HH24:MI'), 'centre', ce.name) order by s.start_time) from crm.consultant_session s join crm.centre ce on ce.id = s.centre_id
        where s.consultant_id = v_c and s.active and s.deleted_at is null and s.weekday = extract(dow from v_today) and (s.valid_from is null or s.valid_from <= v_today) and (s.valid_to is null or s.valid_to >= v_today)), '[]'::jsonb),
    'opd', coalesce((select jsonb_agg(crm_private.person_head(x.person_id) - 'id' - 'language' - 'city' || jsonb_build_object('id', x.id, 'person_id', x.person_id, 'token', x.token_no, 'status', x.status, 'since', case when x.status = 'in_consult' then x.called_at else x.arrived_at end, 'advised', x.outcome_id is not null, 'outcome', o.name,
        'why', crm_private.why_here(x.appointment_id, x.lead_id, x.reason), 'last_on', h.last_on, 'ready', h.ready, 'pr', h.pr, 'type', (select ty.name from crm.appointment a join crm.appointment_type ty on ty.id = a.appointment_type_id where a.id = x.appointment_id))
        order by case when x.status = 'in_consult' then 1 when x.status in ('waiting', 'vitals_done') then 2 else 3 end, h.pr desc, x.arrived_at)
      from crm.opd_visit x join crm.person p on p.id = x.person_id and p.deleted_at is null left join crm.visit_outcome o on o.id = x.outcome_id
      cross join lateral (select (select max(b.visit_date) from crm.opd_visit b where b.person_id = x.person_id and b.deleted_at is null and b.status <> 'cancelled' and b.visit_date < v_today) as last_on,
        (select count(*) from crm.care_order y where y.person_id = x.person_id and y.consultant_id = v_c and y.status = 'reported' and y.deleted_at is null) as ready, coalesce(case when x.status in ('waiting', 'vitals_done') then crm_private.loyalty_priority(x.person_id) end, 0) as pr) h
      where x.consultant_id = v_c and x.visit_date = v_today and x.status not in ('left', 'cancelled') and x.deleted_at is null), '[]'::jsonb),
    'gone', coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'person_id', x.person_id, 'name', p.full_name, 'token', x.token_no, 'outcome', o.name, 'left_at', x.left_at) order by x.left_at desc) from crm.opd_visit x join crm.person p on p.id = x.person_id and p.deleted_at is null left join crm.visit_outcome o on o.id = x.outcome_id
        where x.consultant_id = v_c and x.visit_date = v_today and x.status = 'left' and x.deleted_at is null), '[]'::jsonb),
    'expected', coalesce((select jsonb_agg(crm_private.person_head(a.person_id) - 'id' - 'language' - 'city' || jsonb_build_object('id', a.id, 'person_id', a.person_id, 'at', a.slot_start, 'type', ty.name, 'type_code', ty.code, 'confirmed', a.confirmed_at is not null, 'why', crm_private.why_here(a.id, a.lead_id),
        'last_on', (select max(b.visit_date) from crm.opd_visit b where b.person_id = a.person_id and b.deleted_at is null and b.status <> 'cancelled' and b.visit_date < v_today)) order by a.slot_start)
      from crm.appointment a join crm.person p on p.id = a.person_id and p.deleted_at is null left join crm.appointment_type ty on ty.id = a.appointment_type_id
      where a.consultant_id = v_c and a.status = 'booked' and a.deleted_at is null and a.slot_start >= t0 and a.slot_start < t0 + interval '1 day'), '[]'::jsonb),
    'stays', coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'person_id', p.id, 'name', p.full_name, 'h1', p.health1_id, 'age', crm_private.age_of(p.date_of_birth), 'sex', p.gender, 'ticket', b.code, 'ward', w.name, 'what', c.procedure_text, 'day', v_today - (a.admitted_at at time zone 'Asia/Kolkata')::date + 1, 'home_on', a.expected_discharge_on,
        'no_plan', not exists (select 1 from crm.daily_plan d where d.admission_id = a.id and d.plan_date = v_today and d.deleted_at is null)) order by w.display_order, b.display_order) from crm.admission a join crm.person p on p.id = a.person_id and p.deleted_at is null left join crm.bed b on b.id = a.current_bed_id left join crm.ward w on w.id = b.ward_id left join crm.admission_case c on c.id = a.admission_case_id
        where a.consultant_id = v_c and a.status = 'admitted' and a.deleted_at is null), '[]'::jsonb),
    'theatre', coalesce((select jsonb_agg(jsonb_build_object('id', o.id, 'person_id', p.id, 'name', p.full_name, 'h1', p.health1_id, 'ticket', b.code, 'what', o.procedure_text, 'at', coalesce(o.in_at, o.slot_start), 'to', coalesce(o.out_at, greatest(coalesce(o.in_at, o.slot_start) + make_interval(mins => coalesce(o.duration_minutes, 60)), case when o.in_at is not null then now() end)), 'status', o.status, 'theatre', t.name, 'implant', case when o.implant_needed then coalesce(o.implant_ready, false) end) order by o.slot_start)
        from crm.ot_booking o join crm.person p on p.id = o.person_id and p.deleted_at is null left join crm.theatre t on t.id = o.theatre_id
        left join crm.admission a on a.id = o.admission_id left join crm.bed b on b.id = a.current_bed_id where o.consultant_id = v_c and o.deleted_at is null and o.status <> 'cancelled' and o.slot_start >= t0 and o.slot_start < t0 + interval '1 day'), '[]'::jsonb),
    'deciding', (select jsonb_build_object('n', count(*), 'late', count(*) filter (where (l.nobody or l.late_from < now()) is true)) from crm.line_row l where l.consultant_id = v_c and l.kind = 'case' and l.open));
  select array_agg(distinct (e ->> 'person_id')::uuid) into v_people from jsonb_array_elements((v -> 'opd') || (v -> 'gone') || (v -> 'expected') || (v -> 'stays') || (v -> 'theatre')) e;
  perform crm_private.log_list('my_day', v_people, null);
  return v;
end $$;

revoke execute on function crm_private.why_here(uuid, uuid, text), crm_private.visit_brief(uuid, uuid, uuid, uuid, timestamptz, uuid), crm_private.person_head(uuid) from public, anon, authenticated;
revoke execute on function crm_private.coming_page(uuid), crm.coming_page(uuid) from public, anon;
grant execute on function crm_private.coming_page(uuid), crm.coming_page(uuid) to authenticated, service_role;
