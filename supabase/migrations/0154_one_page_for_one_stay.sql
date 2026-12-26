-- 0154 One page for one stay
--   A patient in bed is looked after by ten desks: doctor, nursing, tests, theatre, insurer desk, kitchen and rooms, billing, pharmacy, front desk, follow-up. Their work for the patient stood on five tabs
--   and on a separate page for going home, so nobody saw that the bill waits for the returns, or that a report is ready and the doctor has not seen it.
--   stay_page gives the whole stay in one call: today's plan, the operation and its papers, tests, opinions of other doctors, the insurer, requests and complaints, the bedside round, the family, and
--   every step of going home with its desk, its time and what it waits for; plus the reader's own next step and one timeline of all desks. It also opens for a stay that is over.
--   Who may read: desks with "bed.view" at the hospital; a doctor only for own patients (also when asked for an opinion). Amounts only with "financial.view", the insurer's request only with "cashless.view".
-- Touches nothing in public. Rollback: revoke execute on crm.stay_page(uuid) from authenticated; the functions are new, nothing else uses them.

-- What happened in this stay, by all desks: the timeline of the chart since the patient came in, with the ward's own steps between.
create or replace function crm_private.stay_log(a crm.admission) returns jsonb language plpgsql stable security definer set search_path = '' as $fn$
declare v_from timestamptz := coalesce(least(a.arrived_at, a.admitted_at), a.arrived_at, a.admitted_at, a.created_at) - interval '2 hours'; v_to timestamptz := coalesce(a.discharged_at, now()) + interval '1 day'; v_steps jsonb; v_chart jsonb;
begin
  select coalesce(jsonb_agg(jsonb_strip_nulls(to_jsonb(z))), '[]'::jsonb) into v_steps from (
    select a.arrived_at as at, 'came' as kind, 'stay' as part, null::text as what, null::text as note, null::text as by, null::text as tone where a.arrived_at is not null
    union all select a.ward_accepted_at, 'ward_ok', 'stay', null, null, (select s.full_name from crm.staff s where s.id = a.ward_accepted_by), null where a.ward_accepted_at is not null
    union all select d.updated_at, 'day_plan', 'stay', null, d.plan_text, s.full_name, null from crm.daily_plan d left join crm.staff s on s.id = coalesce(d.entered_by, d.created_by) where d.admission_id = a.id and d.deleted_at is null
    union all select o.created_at, 'test_asked', 'tests', o.test_name, null, s.full_name, null from crm.care_order o left join crm.staff s on s.id = coalesce(o.ordered_by, o.created_by) where o.admission_id = a.id and o.deleted_at is null and o.status <> 'cancelled'
    union all select o.seen_at, 'test_seen', 'tests', o.test_name, o.doctor_note, s.full_name, null from crm.care_order o left join crm.staff s on s.id = o.seen_by where o.admission_id = a.id and o.deleted_at is null and o.seen_at is not null
    union all select x.created_at, 'asked_doctor', 'stay', coalesce(d.full_name, y.name), x.reason, s.full_name, null from crm.cross_consult x left join crm.consultant d on d.id = x.to_consultant_id left join crm.speciality y on y.id = x.to_speciality_id left join crm.staff s on s.id = x.requested_by where x.admission_id = a.id and x.deleted_at is null and x.status <> 'cancelled'
    union all select x.answered_at, 'doctor_said', 'stay', coalesce(d.full_name, y.name), x.answer_note, s.full_name, null from crm.cross_consult x left join crm.consultant d on d.id = x.to_consultant_id left join crm.speciality y on y.id = x.to_speciality_id left join crm.staff s on s.id = x.answered_by where x.admission_id = a.id and x.deleted_at is null and x.answered_at is not null and x.status <> 'cancelled'
    union all select r.done_at, 'round', 'calls', null, r.comment, s.full_name, case when least(r.rating_doctor, r.rating_nursing, r.rating_room, r.rating_food, r.rating_billing) <= 3 then 'warn' end from crm.round_entry r left join crm.staff s on s.id = r.done_by where r.admission_id = a.id and r.deleted_at is null
    union all select q.created_at, 'asked_for', 'calls', t.name, q.note, s.full_name, null from crm.service_request q join crm.service_request_type t on t.id = q.service_request_type_id left join crm.staff s on s.id = q.raised_by where q.admission_id = a.id and q.deleted_at is null
    union all select u.created_at, 'family_told', 'calls', null, u.note, s.full_name, null from crm.family_update u left join crm.staff s on s.id = u.created_by and u.source = 'staff' where u.admission_id = a.id and u.deleted_at is null
    union all select d.fit_at, 'fit', 'stay', null, null, (select s.full_name from crm.staff s where s.id = d.marked_by), null from crm.discharge_case d where d.admission_id = a.id and d.deleted_at is null and d.fit_at is not null and d.discharge_type <> 'death'
    union all select t.done_at, 'home_step', 'papers', t.name, t.note, s.full_name, null from crm.discharge_step t join crm.discharge_case d on d.id = t.discharge_case_id left join crm.staff s on s.id = t.done_by where d.admission_id = a.id and d.deleted_at is null and t.deleted_at is null and t.done_at is not null) z where z.at is not null and z.at <= now();
  select coalesce(jsonb_agg(x), '[]'::jsonb) into v_chart from jsonb_array_elements(crm_private.chart_log(a.person_id, 120)) x where (x ->> 'at')::timestamptz between v_from and v_to;
  return (select coalesce(jsonb_agg(y order by (y ->> 'at')::timestamptz desc), '[]'::jsonb) from jsonb_array_elements(v_steps || v_chart) y);
end $fn$;

create or replace function crm_private.stay_page(p_id uuid) returns jsonb language plpgsql security definer set search_path = '' as $fn$
declare a crm.admission; k crm.admission_case; pe crm.person; b crm.bed; l crm.line_row; o crm.ot_booking; x crm.discharge_case; c uuid; v_money boolean; v_contact boolean; v_ins boolean; v_tests boolean; v_papers boolean; v_today date := crm_private.today_ist(); v_me uuid := crm_private.current_staff_id(); v_ids uuid[]; v jsonb;
begin
  select * into a from crm.admission where id = p_id and deleted_at is null; c := a.centre_id;
  if a.id is null or not crm_private.can('bed.view', c) or not crm_private.is_own_patient(a.person_id) then return null; end if;
  select * into k from crm.admission_case where id = a.admission_case_id; select * into pe from crm.person where id = a.person_id; select * into b from crm.bed where id = coalesce(a.current_bed_id, (select ba.bed_id from crm.bed_assignment ba where ba.admission_id = a.id and ba.deleted_at is null order by ba.from_at desc limit 1));
  select * into l from crm.line_row r where r.subject_id = a.id and r.kind = 'stay';
  select * into o from crm.ot_booking y where (y.admission_id = a.id or (y.admission_case_id = k.id and y.admission_id is null)) and y.deleted_at is null and y.status <> 'cancelled' order by y.slot_start desc limit 1;
  select * into x from crm.discharge_case d where d.admission_id = a.id and d.deleted_at is null order by d.created_at desc limit 1;
  v_money := crm_private.can('financial.view', c); v_contact := crm_private.can('contact.view', c); v_ins := crm_private.can('cashless.view', c); v_tests := crm_private.can('order.view', c) or crm_private.can('opd.view', c); v_papers := crm_private.can('checklist.work', c) or crm_private.can('case.view', c);
  -- The open work for the patient at this hospital that belongs to the stay.
  select array_agg(t.id) into v_ids from crm.task t join crm.task_type y on y.id = t.task_type_id where t.person_id = a.person_id and t.centre_id = c and t.status = 'open' and t.deleted_at is null and y.code <> 'CHECKLIST_ITEM' and y.stop_code is distinct from 'followup' and y.stop_code is distinct from 'enquiry' and y.stop_code is distinct from 'appointment';
  v := jsonb_build_object(
    'stay', jsonb_build_object('id', a.id, 'centre_id', c, 'person_id', a.person_id, 'name', pe.full_name, 'h1', pe.health1_id, 'age', crm_private.age_of(pe.date_of_birth), 'sex', pe.gender, 'language', pe.preferred_language, 'area', pe.area, 'city', pe.city, 'mobile', case when v_contact then crm_private.mobiles_of(pe.id) ->> 0 end, 'practice', a.is_training,
      'what', coalesce(nullif(k.procedure_text, ''), (select p.name from crm.procedure p where p.id = k.procedure_id), o.procedure_text), 'doctor', (select d.full_name from crm.consultant d where d.id = a.consultant_id), 'speciality', (select s.name from crm.speciality s where s.id = a.speciality_id), 'kind', a.admission_type, 'status', a.status,
      'payer_type', a.payer_type, 'payer', (select p.name from crm.payer p where p.id = coalesce((select q.payer_id from crm.insurance_request q where (q.admission_id = a.id or q.admission_case_id = k.id) and q.status <> 'withdrawn' and q.deleted_at is null order by q.created_at desc limit 1), k.payer_id)),
      'bed', b.code, 'bed_id', b.id, 'ward', (select w.name from crm.ward w where w.id = b.ward_id), 'room', b.room_type, 'arrived_at', a.arrived_at, 'admitted_at', a.admitted_at, 'accepted_at', a.ward_accepted_at, 'goes_on', a.expected_discharge_on, 'days', k.expected_stay_days,
      'day', greatest(1, coalesce((a.discharged_at at time zone 'Asia/Kolkata')::date, v_today) - (coalesce(a.admitted_at, a.arrived_at, a.created_at) at time zone 'Asia/Kolkata')::date + 1), 'left_at', a.discharged_at, 'case_id', k.id, 'needs_theatre', coalesce(k.needs_theatre, false), 'advised_at', k.advised_at, 'counsellor', (select s.full_name from crm.staff s where s.id = k.counsellor_staff_id)),
    'row', case when l.id is not null then jsonb_build_object('stage', l.stage, 'risk', l.risk, 'nobody', l.nobody, 'late', (l.nobody or l.late_from < now()) is true, 'open', l.open, 'reasons', l.reasons) end,
    'plan', jsonb_build_object('today', (select jsonb_build_object('text', d.plan_text, 'at', d.updated_at, 'by', s.full_name) from crm.daily_plan d left join crm.staff s on s.id = coalesce(d.entered_by, d.created_by) where d.admission_id = a.id and d.plan_date = v_today and d.deleted_at is null limit 1),
      'before', coalesce((select jsonb_agg(jsonb_build_object('on', z.plan_date, 'text', z.plan_text) order by z.plan_date desc) from (select d.plan_date, d.plan_text from crm.daily_plan d where d.admission_id = a.id and d.plan_date < v_today and d.deleted_at is null order by d.plan_date desc limit 20) z), '[]'::jsonb)),
    'flags', coalesce((select jsonb_agg(jsonb_build_object('id', f.id, 'code', t.code, 'name', t.name, 'note', f.note) order by t.display_order) from crm.flag f join crm.flag_type t on t.id = f.flag_type_id where f.admission_id = a.id and f.cleared_at is null and f.deleted_at is null and not t.is_automatic), '[]'::jsonb),
    'papers', case when v_papers and k.id is not null then coalesce((select jsonb_agg(jsonb_build_object('name', ci.name, 'desk', r.name, 'due', ci.due_at, 'stuck', ci.status = 'blocked') order by ci.due_at, ci.display_order) from crm.checklist_instance n join crm.checklist_item ci on ci.checklist_instance_id = n.id and ci.deleted_at is null and ci.status in ('pending', 'blocked') left join crm.role r on r.id = ci.owner_role_id where n.admission_case_id = k.id and n.deleted_at is null), '[]'::jsonb) end,
    'op', case when o.id is not null then jsonb_build_object('id', o.id, 'at', o.slot_start, 'end', o.slot_end, 'room', (select t.name from crm.theatre t where t.id = o.theatre_id), 'status', o.status, 'anaesthetist', nullif(btrim(coalesce(o.anaesthetist, '')), ''), 'implant_needed', o.implant_needed, 'implant_ready', o.implant_ready is true, 'equipment', o.equipment, 'emergency', o.is_emergency, 'in_at', o.in_at, 'out_at', o.out_at, 'out_to', o.out_to) end,
    'tests', case when v_tests then coalesce((select jsonb_agg(jsonb_build_object('id', t.id, 'name', t.test_name, 'status', t.status, 'urgency', t.urgency, 'critical', t.is_critical, 'at', coalesce(t.started_at, t.created_at), 'reported_at', t.reported_at, 'note', t.doctor_note, 'due', (select z.due_at from crm.task z where z.id = t.task_id and z.status = 'open')) order by t.created_at desc)
      from (select * from crm.care_order y where y.admission_id = a.id and y.deleted_at is null and y.status <> 'cancelled' order by y.created_at desc limit 60) t), '[]'::jsonb) end,
    'opinions', coalesce((select jsonb_agg(jsonb_build_object('id', y.id, 'reason', y.reason, 'status', y.status, 'at', y.created_at, 'answered_at', y.answered_at, 'answer', y.answer_note, 'doctor', d.full_name, 'speciality', s.name, 'due', (select z.due_at from crm.task z where z.id = y.task_id and z.status = 'open')) order by y.created_at desc)
      from crm.cross_consult y left join crm.consultant d on d.id = y.to_consultant_id left join crm.speciality s on s.id = y.to_speciality_id where y.admission_id = a.id and y.status <> 'cancelled' and y.deleted_at is null), '[]'::jsonb),
    'requests', coalesce((select jsonb_agg(jsonb_build_object('id', q.id, 'name', t.name, 'note', q.note, 'at', q.created_at, 'desk', r.name, 'staff', s.full_name, 'due', z.due_at) order by q.created_at) from crm.service_request q join crm.service_request_type t on t.id = q.service_request_type_id left join crm.task z on z.id = q.task_id and z.status = 'open' left join crm.role r on r.id = coalesce(z.owner_role_id, t.owner_role_id) left join crm.staff s on s.id = z.owner_staff_id
      where q.admission_id = a.id and q.status = 'open' and q.deleted_at is null), '[]'::jsonb),
    'complaints', coalesce((select jsonb_agg(jsonb_build_object('id', g.id, 'about', g.department, 'detail', g.detail, 'at', g.created_at, 'desk', r.name, 'staff', s.full_name, 'due', z.due_at) order by g.created_at) from crm.complaint g left join crm.task z on z.id = g.task_id and z.status = 'open' left join crm.role r on r.id = z.owner_role_id left join crm.staff s on s.id = z.owner_staff_id where g.admission_id = a.id and g.status = 'open' and g.deleted_at is null), '[]'::jsonb),
    'round', (select jsonb_build_object('at', y.done_at, 'by', s.full_name, 'doctor', y.rating_doctor, 'nursing', y.rating_nursing, 'room', y.rating_room, 'food', y.rating_food, 'billing', y.rating_billing, 'comment', y.comment) from crm.round_entry y left join crm.staff s on s.id = y.done_by where y.admission_id = a.id and y.deleted_at is null order by y.done_at desc limit 1),
    'family', jsonb_build_object('people', coalesce((select jsonb_agg(jsonb_build_object('id', f.id, 'name', f.name, 'relation', f.relation, 'mobile', 'XXXXXX' || right(regexp_replace(f.mobile, '[^0-9]', '', 'g'), 4), 'language', f.language) order by f.created_at) from crm.family_contact f where f.admission_id = a.id and f.active and f.deleted_at is null), '[]'::jsonb),
      'told', coalesce((select jsonb_agg(to_jsonb(z) order by z.at desc) from (select u.created_at as at, u.kind, u.note, u.source <> 'staff' as auto from crm.family_update u where u.admission_id = a.id and u.deleted_at is null order by u.created_at desc limit 12) z), '[]'::jsonb),
      'opened', (select f.uses from crm.family_link f where f.admission_id = a.id and f.revoked_at is null and f.expires_at > now() order by f.created_at desc limit 1),
      'passes', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'kind', p.kind, 'name', p.name, 'relation', p.relation, 'code', p.short_code, 'inside', p.inside, 'since', p.last_in_at) order by p.kind, p.created_at desc) from crm.visitor_pass p where p.admission_id = a.id and p.stopped_at is null and p.deleted_at is null and p.expires_at > now()), '[]'::jsonb)),
    'insurance', case when v_ins then coalesce((select jsonb_agg(jsonb_build_object('id', q.id, 'status', q.status, 'kind', q.kind, 'payer', (select y.name from crm.payer y where y.id = q.payer_id), 'tpa', q.tpa_name, 'ref', q.claim_ref, 'given', case when v_money then q.approved_paise end, 'asked', case when v_money then q.requested_paise end, 'note', q.note, 'sent_at', q.sent_at, 'decided_at', q.decided_at, 'query', q.query_text, 'can', crm_private.can('cashless.manage', c)) order by q.status in ('to_send', 'sent', 'query') desc, q.created_at desc)
      from crm.insurance_request q where (q.admission_id = a.id or q.admission_case_id = k.id) and q.status <> 'withdrawn' and q.deleted_at is null), '[]'::jsonb) end,
    'home', case when x.id is not null then jsonb_build_object('id', x.id, 'status', x.status, 'type', x.discharge_type, 'planned_on', x.planned_on, 'fit_at', x.fit_at, 'left_at', x.left_at, 'target', x.target_minutes, 'by', (select s.full_name from crm.staff s where s.id = x.marked_by),
      'steps', coalesce((select jsonb_agg(jsonb_build_object('id', t.id, 'code', t.code, 'name', t.name, 'desk', r.name, 'role', r.code, 'status', t.status, 'started', t.started_at, 'due', t.started_at + make_interval(mins => t.target_minutes), 'done_at', t.done_at, 'by', s.full_name, 'note', t.note, 'after', (select y.name from crm.discharge_step y where y.discharge_case_id = x.id and y.code = t.after_code and y.status = 'pending' and y.deleted_at is null), 'mine', crm_private.has_role(t.owner_role_id, c)) order by t.display_order)
        from crm.discharge_step t left join crm.role r on r.id = t.owner_role_id left join crm.staff s on s.id = t.done_by where t.discharge_case_id = x.id and t.deleted_at is null), '[]'::jsonb)) end,
    'care', (select jsonb_build_object('id', h.id, 'status', h.status, 'start_on', h.start_on, 'visits', h.visits_planned) from crm.home_care_request h where h.admission_id = a.id and h.status <> 'cancelled' and h.deleted_at is null order by h.created_at desc limit 1),
    'tasks', coalesce((select jsonb_agg(jsonb_build_object('task_id', t.id, 'code', y.code, 'name', t.title, 'desk', r.name, 'staff', s.full_name, 'due_at', t.due_at, 'mine', coalesce(t.owner_staff_id = v_me or (t.owner_staff_id is null and crm_private.has_role(t.owner_role_id, c)), false)) order by t.due_at nulls last) from crm.task t join crm.task_type y on y.id = t.task_type_id left join crm.role r on r.id = t.owner_role_id left join crm.staff s on s.id = t.owner_staff_id where t.id = any (v_ids)), '[]'::jsonb),
    -- The next step for this patient that the reader may do. Steps that are done in their own part of the page (plan, tests, going home) are found there.
    'step', (with w as materialized (select t.id, y.code, t.due_at, coalesce(t.owner_staff_id = v_me or (t.owner_staff_id is null and crm_private.has_role(t.owner_role_id, c)), false) as own from crm.task t join crm.task_type y on y.id = t.task_type_id where t.id = any (v_ids))
      select jsonb_build_object('id', w.id, 'code', w.code, 'own', w.own) from w where crm_private.can_work_task(w.id) order by w.own desc, w.due_at nulls last limit 1),
    'log', crm_private.stay_log(a),
    'ai', coalesce((select jsonb_agg(crm_private.ai_json(row(m.*)::crm.ai_action) order by m.created_at) from crm_private.ai_mine(c) m where m.person_id = a.person_id), '[]'::jsonb),
    'can', jsonb_build_object('plan', crm_private.can('stay.plan', c), 'flag', crm_private.can('stay.flag', c), 'service', crm_private.can('stay.service', c), 'order', crm_private.can('order.place', c), 'orders', crm_private.can('order.manage', c), 'see', crm_private.can('opd.outcome', c) or crm_private.can('stay.plan', c), 'mark', crm_private.can('discharge.mark', c), 'home', crm_private.can('discharge.work', c), 'survey', crm_private.can('survey.take', c),
      'bed', crm_private.can('bed.manage', c), 'admit', crm_private.can('admission.manage', c), 'insure', crm_private.can('cashless.manage', c), 'theatre', crm_private.can('ot.manage', c), 'family', crm_private.family_can(c), 'money', v_money, 'papers', v_papers));
  perform crm_private.log_list('stay_page', array[a.person_id], c);
  return v;
end $fn$;
create or replace function crm.stay_page(p_id uuid) returns jsonb language sql volatile set search_path = '' as $$ select crm_private.stay_page(p_id) $$;

revoke all on function crm_private.stay_log(crm.admission) from public, anon, authenticated;
revoke all on function crm_private.stay_page(uuid), crm.stay_page(uuid) from public, anon;
grant execute on function crm_private.stay_page(uuid), crm.stay_page(uuid) to authenticated, service_role;

-- A critical report. Each one is a task of its own: until now a second one in the same stay was hidden behind the first. It also ends when the doctor has seen
-- the report: until now the ward's "tell the doctor now" stayed open and went up to the medical director for nothing.
create or replace function crm_private.critical_task(o crm.care_order, p_bed text) returns uuid language plpgsql security definer set search_path = '' as $fn$
declare v_tt uuid; v_task uuid; v_event uuid;
begin
  select id into v_tt from crm.task_type where code = 'CRITICAL_RESULT' and active and deleted_at is null;
  if v_tt is null then return null; end if;
  -- The event tells later which report the task is about. The subject stays the admission, so the links of the older screens keep working.
  select e.id into v_event from crm.event e where e.subject_type = 'order' and e.subject_id = o.id and e.name = 'order.critical' order by e.occurred_at desc limit 1;
  v_task := crm_private.create_task(v_tt, o.centre_id, o.person_id, null, 'critical_result', o.admission_id, v_event, null);
  update crm.task set title = 'Critical result (' || o.test_name || ')' || coalesce(', bed ' || p_bed, '') || ': tell the doctor now' where id = v_task;
  return v_task;
end $fn$;
create or replace function crm_private.critical_done(o crm.care_order, p_note text) returns void language plpgsql security definer set search_path = '' as $fn$
declare t record;
begin
  if not o.is_critical or o.admission_id is null then return; end if;
  for t in select k.id from crm.task k join crm.task_type y on y.id = k.task_type_id where y.code = 'CRITICAL_RESULT' and k.subject_type = 'critical_result' and k.subject_id = o.admission_id and k.status = 'open' and k.deleted_at is null
      and (exists (select 1 from crm.event e where e.id = k.source_event_id and e.subject_id = o.id)
        or (k.source_event_id is null and not exists (select 1 from crm.care_order x where x.admission_id = o.admission_id and x.is_critical and x.status = 'reported' and x.deleted_at is null))) loop
    perform crm_private.finish_task(t.id, 'done', p_note, 'screen', null, null);
  end loop;
end $fn$;
revoke all on function crm_private.critical_task(crm.care_order, text), crm_private.critical_done(crm.care_order, text) from public, anon, authenticated;

select crm_private.put_in('crm_private.order_step(uuid,text,boolean)', 'critical_task', array[
$a$perform crm_private.new_task('CRITICAL_RESULT', o.centre_id, o.person_id, 'critical_result', o.admission_id,
          'Critical result (' || o.test_name || ')' || coalesce(', bed ' || v_bed, '') || ': tell the doctor now');$a$, $b$perform crm_private.critical_task(o, v_bed);$b$]);
select crm_private.put_in('crm_private.order_see(uuid,text,text,date,text)', 'critical_done', array[
$a$perform crm_private.order_event(o, 'order.seen', jsonb_build_object('next_step', p_next));$a$, $b$perform crm_private.order_event(o, 'order.seen', jsonb_build_object('next_step', p_next));
  perform crm_private.critical_done(o, 'The doctor has seen the report');$b$]);

-- The ones that are open although every critical report of the stay has been seen.
do $do$
declare o crm.care_order;
begin
  for o in select x.* from crm.care_order x where x.is_critical and x.admission_id is not null and x.seen_at is not null and x.deleted_at is null
      and exists (select 1 from crm.task k where k.subject_type = 'critical_result' and k.subject_id = x.admission_id and k.status = 'open' and k.deleted_at is null) loop
    perform crm_private.critical_done(o, 'The doctor has seen the report');
  end loop;
end $do$;
