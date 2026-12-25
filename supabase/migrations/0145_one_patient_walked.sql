-- 0145 What one patient's walk from the landing page to the follow-up call showed (each step pressed by the desk that does it).
-- (What the panel beside the list and My work say, and the search for an insurer by name, came out of the same walk and stand in 0146.)
-- 1. A visit whose tests and next visit are all planned says that the patient can go, not that there is still something to plan.
-- 2. A report that comes in at 4 pm with a limit of 24 hours stood under "Later" until the next morning. Work that can be done now stands in "To do now"
--    from the first minute, also when its limit is tomorrow. Which kinds of work these are is a setting (Settings, Kinds of task, "Show it at once").
--    Work somebody planned for another day (a call back, the papers before an admission) stays under "Later" until its day.
-- 3. "Come back to me" on a report made the call centre phone, also when the patient already has a visit with this doctor in the next two weeks. That visit
--    is used now, and the report to discuss is written on it.
-- 4. When the family agreed to the cost, the counsellor's list was empty until the call of the next day. Now "Cost agreed: fix the admission date" stands there
--    at once, with a time limit of its own (Settings, Target times), and the patient's line says so.
-- 5. A request to an insurer says which operation or stay it is for and with which doctor; before, the insurer's name stood there twice.
-- 6. "Told" about the insurer's answer set a patient whose admission date was fixed back to "still thinking". Now the date and the decision stay. The counsellor
--    sees how much was approved and what is left for the patient (only roles that may see amounts).
-- Touches nothing in public. Rollback: undo the replacements in the do-block at the end (call_save, call_card), take the "estimate.accepted" part out of
-- crm_private.event_loops, and apply crm_private.side_more from 0131, crm_private.line_item from 0143, crm_private.my_tasks from 0129 and crm_private.order_see from 0109
-- again; the column can stay.
create or replace view crm_private.line_item as
select i.kind, i.stop, i.id, i.centre_id, i.person_id, coalesce(i.consultant_id, h.consultant_id) as consultant_id, coalesce(i.doctor, h.doctor) as doctor, case when i.kind = 'home' then h.what when i.kind = 'stay' then coalesce(i.what, h.what) when i.kind = 'insurance' then coalesce(h.what, i.what) else i.what end as what,
  case when i.kind = 'home' and i.state = 'Waiting for' and i.what is not null then 'Waiting for: ' || i.what
    when i.kind = 'opd' and i.state = 'Plan the next steps before leaving' and t.id is null then 'Everything is planned, the patient can go'
    when i.kind = 'case' and i.plan_on is null and i.state = 'Deciding' and exists (select 1 from crm.estimate e where e.admission_case_id = i.id and e.deleted_at is null and e.accepted_version_no = e.latest_version_no) then 'Cost agreed, no admission date yet' else i.state end as state, i.state_on, i.plan_on, i.at, i.since, i.ticket, i.is_training,
  t.id as task_id, tt.code as task_code, t.due_at, t.started_at as task_since, t.attempts, r.code as desk_code, r.name as desk, t.owner_staff_id, s.full_name as staff,
  coalesce(i.plan_on > crm_private.today_ist() and (t.due_at is null or t.due_at >= ((crm_private.today_ist() + 1)::timestamp at time zone 'Asia/Kolkata')), false) as later,
  (i.waiting_late or coalesce(t.due_at < now(), false) or (t.id is null and coalesce(i.plan_on < crm_private.today_ist(), false))) as late,
  (t.id is null and i.plan_on is null and i.kind in ('lead', 'order', 'case', 'insurance', 'opinion', 'review', 'referral')) as nobody,
  greatest(0, case when t.due_at is not null then floor(extract(epoch from now() - t.due_at) / 86400) when i.plan_on is not null then crm_private.today_ist() - i.plan_on
                   when i.kind in ('lead', 'order', 'case', 'insurance', 'opinion', 'opd') then floor(extract(epoch from now() - i.since) / 86400) else 0 end)::int as days_late
from crm_private.open_item i
left join lateral (select k.* from crm.task k where k.id = coalesce(i.task_id, (select n.id from crm.task n where n.subject_type = 'open_item' and n.subject_id = i.id and n.status = 'open' and n.deleted_at is null limit 1))) t on true
left join lateral (
  select coalesce(nullif(c.procedure_text, ''), case a.admission_type when 'emergency' then 'Emergency admission' when 'direct' then 'Direct admission' else 'Admission' end || coalesce(': ' || sp.name, '')) as what, null::uuid as consultant_id, null::text as doctor
  from crm.admission a left join crm.admission_case c on c.id = a.admission_case_id left join crm.speciality sp on sp.id = a.speciality_id
  where i.kind in ('stay', 'home') and a.id = case i.kind when 'stay' then i.id else (select d.admission_id from crm.discharge_case d where d.id = i.id) end
  union all
  select coalesce(nullif(c.procedure_text, ''), case a.admission_type when 'emergency' then 'Emergency admission' when 'direct' then 'Direct admission' else 'Admission' end || coalesce(': ' || sp.name, '')), d.id, d.full_name
  from crm.insurance_request q left join crm.admission a on a.id = q.admission_id left join crm.admission_case c on c.id = coalesce(q.admission_case_id, a.admission_case_id)
    left join crm.speciality sp on sp.id = coalesce(a.speciality_id, c.speciality_id) left join crm.consultant d on d.id = coalesce(a.consultant_id, c.consultant_id)
  where i.kind = 'insurance' and q.id = i.id) h on i.kind in ('stay', 'home', 'insurance')
left join crm.task_type tt on tt.id = t.task_type_id left join crm.role r on r.id = t.owner_role_id left join crm.staff s on s.id = t.owner_staff_id;

alter table crm.task_type add column if not exists show_at_once boolean not null default false;
comment on column crm.task_type.show_at_once is 'Stands in "To do now" from the first minute, also when its time limit is tomorrow or later.';
update crm.task_type set show_at_once = true where code in ('TEST_SEE', 'SO_OPINION', 'GRIEVANCE_ACK', 'GRIEVANCE_RESOLVE_CRITICAL', 'SERVICE_RECOVERY', 'READMISSION_REVIEW', 'REVIEW_LOW', 'OPD_INVESTIGATION_CHECK', 'HC_REPORT', 'DESK_ANSWER', 'FOLLOWUP_UNREACHED', 'HOMECARE_CALL') and not show_at_once;

create or replace function crm_private.my_tasks(p_role uuid, p_centre uuid)
 RETURNS TABLE(id uuid, tab text, up_from text, own boolean)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  with me as (select crm_private.current_staff_id() as id), ro as (select r.id, r.code, r.code in ('patient_coordinator', 'unit_head') as net from crm.role r where r.id = p_role and r.deleted_at is null),
  -- A manager may open the list of any desk of the hospital: there everything counts, not only what the manager has.
  cs as (select array_agg(c.id) as ids, not bool_or(c.mine) as looks from (select x.id, crm_private.has_role(p_role, x.id) as mine from crm.centre x where x.deleted_at is null and (p_centre is null or x.id = p_centre)) c where c.mine or crm_private.can('journey.manage', c.id))
  select k.id, case when e.id is not null and k.owner_role_id <> p_role and k.owner_staff_id is distinct from me.id then 'up' when k.due_at >= (crm_private.today_ist() + 1)::timestamp at time zone 'Asia/Kolkata' and not tt.show_at_once then 'later' else 'now' end,
    case when k.owner_role_id <> p_role and k.owner_staff_id is distinct from me.id then o.name end, cs.looks or k.owner_role_id <> p_role or k.owner_staff_id is null or k.owner_staff_id = me.id
  from me, ro, cs, crm.task k join crm.role o on o.id = k.owner_role_id join crm.task_type tt on tt.id = k.task_type_id
  left join lateral (select x.id from crm.escalation x where x.task_id = k.id and x.to_role_id = p_role and x.closed_at is null limit 1) e on true
  where k.status = 'open' and k.deleted_at is null and k.centre_id = any (cs.ids)
    and (k.owner_role_id = p_role or (k.owner_staff_id = me.id and not crm_private.has_role(k.owner_role_id, k.centre_id)) or e.id is not null
      or (ro.net and k.owner_staff_id is null and tt.code = 'NO_OWNER')
      or (ro.net and k.owner_staff_id is null and k.owner_role_id <> p_role and not exists (select 1 from crm.staff_role sr join crm.staff s on s.id = sr.staff_id and s.active and s.deleted_at is null and s.exited_at is null where sr.role_id = k.owner_role_id and sr.active and sr.deleted_at is null and (sr.centre_id is null or sr.centre_id = k.centre_id))))
    -- A doctor's list holds the doctor's own patients, never those of a colleague.
    and ((select crm_private.own_consultant_id()) is null or k.person_id is null or k.owner_staff_id = me.id or k.person_id in (select crm_private.own_patient_ids()))
$function$;

create or replace function crm_private.order_see(p_order uuid, p_next text, p_note text DEFAULT NULL::text, p_on date DEFAULT NULL::date, p_text text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare o crm.care_order; v_in boolean; v_note text := left(nullif(btrim(coalesce(p_note, '')), ''), 500); v_f uuid; v_booked crm.appointment;
begin
  select * into o from crm.care_order where id = p_order and deleted_at is null for update;
  if o.id is null or not crm_private.is_own_patient(o.person_id) then raise exception 'Report not found'; end if;
  if not (crm_private.can('opd.outcome', o.centre_id) or crm_private.can('stay.plan', o.centre_id)) then
    raise exception 'You are not allowed to record that a report was seen' using errcode = 'insufficient_privilege';
  end if;
  if o.status <> 'reported' then raise exception 'This report is already seen or not ready' using errcode = 'check_violation'; end if;
  if p_next is null or p_next not in ('fine', 'come_back', 'surgery', 'call_now') then raise exception 'Pick what is next for the patient' using errcode = 'check_violation'; end if;
  select a.status = 'admitted' into v_in from crm.admission a where a.id = o.admission_id;
  update crm.care_order set seen_at = now(), seen_by = crm_private.current_staff_id(), next_step = p_next, doctor_note = v_note,
    status = case when coalesce(v_in, false) or p_next in ('come_back', 'surgery') then 'closed' else 'seen' end,
    closed_at = case when coalesce(v_in, false) or p_next in ('come_back', 'surgery') then now() end
  where id = o.id returning * into o;
  perform crm_private.order_next_task(o.id);
  perform crm_private.order_event(o, 'order.seen', jsonb_build_object('next_step', p_next));
  if p_next = 'come_back' and not coalesce(v_in, false) then
    -- The patient comes to this doctor anyway: that visit is used, and nobody has to phone. An earlier day picked by the doctor still makes the call.
    select x.* into v_booked from crm.appointment x where x.person_id = o.person_id and x.consultant_id = o.consultant_id and x.status = 'booked' and x.deleted_at is null and x.slot_start > now()
      and (x.slot_start at time zone 'Asia/Kolkata')::date <= coalesce(p_on, crm_private.today_ist() + 14) order by x.slot_start limit 1;
    if v_booked.id is not null then
      update crm.appointment set note = left(concat_ws(' ', nullif(btrim(note), ''), 'Report to discuss: ' || o.test_name || '.', v_note), 500) where id = v_booked.id;
      return;
    end if;
    v_f := crm_private.visit_due_add('REVIEW', o.centre_id, o.person_id, o.consultant_id, null, coalesce(p_on, crm_private.today_ist() + 2), coalesce(v_note, 'After the report of ' || o.test_name), o.consultant_id, null, null, crm_private.today_ist());
    perform crm_private.new_task('VISIT_BOOK', o.centre_id, o.person_id, 'followup', v_f, 'Call: the doctor wants to see the patient after the report');
  elsif p_next = 'surgery' then
    perform crm_private.case_open(o.centre_id, o.person_id, o.consultant_id, coalesce(p_text, v_note), 'planned', o.opd_visit_id);
  end if;
end $function$;

create or replace function crm_private.side_more(l crm.line_row)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
        'in_bed', o.admission_id is not null, 'own', v_own is not null and o.consultant_id = v_own, 'booked', case when o.status = 'reported' then (select x.slot_start from crm.appointment x where x.person_id = o.person_id and x.consultant_id = o.consultant_id and x.status = 'booked' and x.deleted_at is null and x.slot_start > now() and (x.slot_start at time zone 'Asia/Kolkata')::date <= v_today + 14 order by x.slot_start limit 1) end, 'can_step', crm_private.can('order.manage', c), 'can_see', crm_private.can('opd.outcome', c) or crm_private.can('stay.plan', c),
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
end $function$;

insert into crm.sla_policy (code, name, target_minutes, warn_percent, display_order)
select 'CASE_DATE_2H', 'Cost agreed: fix the admission date', 120, 75, (select coalesce(max(display_order), 0) + 1 from crm.sla_policy) where not exists (select 1 from crm.sla_policy where code = 'CASE_DATE_2H');

create or replace function crm_private.event_loops()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare b crm.ot_booking; q crm.insurance_request; s crm.daycare_session; f crm.followup_task; o crm.second_opinion; a crm.appointment; v_in boolean; v_bed text; v_case uuid; v_id uuid; t record; v_payer text; v_due timestamptz;
begin
  begin
    if new.name = 'ot.slot.cancelled' then
      select * into b from crm.ot_booking where id = new.subject_id;
      select ad.status = 'admitted', bd.code into v_in, v_bed from crm.admission ad left join crm.bed bd on bd.id = ad.current_bed_id where ad.id = b.admission_id;
      if coalesce(v_in, false) then
        perform crm_private.new_task('SURGERY_REDATE', b.centre_id, b.person_id, 'ot_booking', b.id, 'Operation cancelled: fix a new time' || coalesce(' for bed ' || v_bed, ''), (select id from crm.role where code = 'ot_coordinator'));
      elsif exists (select 1 from crm.admission_case c where c.id = b.admission_case_id and c.closed_at is null and c.deleted_at is null) then
        perform crm_private.new_task('SURGERY_REDATE', b.centre_id, b.person_id, 'admission_case', b.admission_case_id, 'Operation cancelled: give the patient a new date', null,
          (select counsellor_staff_id from crm.admission_case where id = b.admission_case_id));
      end if;
    elsif new.name = 'ot.slot.booked' then
      select * into b from crm.ot_booking where id = new.subject_id;
      for t in select k.id from crm.task k join crm.task_type tt on tt.id = k.task_type_id where tt.code = 'SURGERY_REDATE' and k.person_id = b.person_id and k.status = 'open' and k.deleted_at is null loop
        perform crm_private.finish_task(t.id, 'done', 'New time fixed', 'engine', null, null);
      end loop;
    elsif new.name = 'admission.date.booked' then
      perform crm_private.close_tasks('ADMIT_MISSED', 'admission_case', new.subject_id, 'done', 'New date fixed');
      perform crm_private.close_tasks('SURGERY_REDATE', 'admission_case', new.subject_id, 'done', 'New date fixed');
    elsif new.name = 'estimate.accepted' then
      -- The family said yes to the cost and has no date yet: the call of tomorrow becomes today's step.
      select c.id into v_case from crm.admission_case c where c.id = new.subject_id and c.closed_at is null and c.deleted_at is null and coalesce(c.planned_admission_on < crm_private.today_ist(), true);
      if v_case is not null then
        update crm.admission_case set decision = null where id = v_case and decision in ('thinking', 'comparing');
        v_id := crm_private.new_task('CASE_FOLLOW_UP', new.centre_id, new.person_id, 'admission_case', v_case, null, null, (select counsellor_staff_id from crm.admission_case where id = v_case));
        select crm_private.work_time(k.owner_role_id, k.centre_id, now(), coalesce((select p.target_minutes from crm.sla_policy p where p.code = 'CASE_DATE_2H' and p.active and p.deleted_at is null), 120)) into v_due from crm.task k where k.id = v_id;
        update crm.task set title = 'Cost agreed: fix the admission date', due_at = least(due_at, v_due), warn_at = now() + (least(due_at, v_due) - now()) * 0.75, missed_at = null where id = v_id;
      end if;
    elsif new.name = 'patient.arrived' then
      v_case := nullif(new.payload ->> 'admission_case_id', '')::uuid;
      perform crm_private.close_tasks('ADMIT_MISSED', 'admission_case', v_case, 'done', 'The patient came');
      perform crm_private.close_tasks('CASE_FOLLOW_UP', 'admission_case', v_case, 'done', 'The patient came');
      perform crm_private.close_tasks('SURGERY_REDATE', 'admission_case', v_case, 'done', 'The patient came');
      perform crm_private.close_tasks('PREOP_CALL', 'admission_case', v_case, 'cancelled', 'The patient came');
    elsif new.name = 'insurance.request.decided' then
      select * into q from crm.insurance_request where id = new.subject_id;
      if q.kind in ('preauth', 'enhancement') then
        select name into v_payer from crm.payer where id = q.payer_id;
        perform crm_private.new_task('INSURANCE_TELL', q.centre_id, q.person_id, 'insurance_request', q.id,
          case q.status when 'approved' then v_payer || ' approved: tell the patient' || case when q.kind = 'preauth' then ' and fix the date' else '' end
                        when 'partly_approved' then v_payer || ' approved a part: explain the rest to the patient'
                        else v_payer || ' said no: call the patient and talk about paying another way' end,
          null, (select counsellor_staff_id from crm.admission_case where id = q.admission_case_id));
      end if;
    elsif new.name = 'daycare.no_show' then
      select * into s from crm.daycare_session where id = new.subject_id;
      perform crm_private.new_task('DAYCARE_MISSED', s.centre_id, s.person_id, 'daycare_session', s.id, 'Missed a day-care session: ' || s.purpose || case when s.cycles_total > 1 then ', ' || s.cycle_no || ' of ' || s.cycles_total else '' end);
    elsif new.name = 'followup.missed' then
      select * into f from crm.followup_task where id = new.subject_id;
      perform crm_private.new_task('FOLLOWUP_UNREACHED', f.centre_id, f.person_id, 'followup', f.id, 'Three calls, no answer: ' || f.title);
    elsif new.name = 'second_opinion.shared' then
      select * into o from crm.second_opinion where id = new.subject_id;
      if o.advice = 'surgery_advised' and o.consultant_id is not null then
        perform crm_private.case_open(o.centre_id, o.person_id, o.consultant_id, 'Advised in a second opinion', 'planned');
      elsif o.advice in ('visit_needed', 'more_tests') and o.consultant_id is not null then
        v_id := crm_private.visit_due_add('REVIEW', o.centre_id, o.person_id, o.consultant_id, null, crm_private.today_ist() + 3, 'Asked for in a second opinion', o.consultant_id, null, null, crm_private.today_ist());
        perform crm_private.new_task('VISIT_BOOK', o.centre_id, o.person_id, 'followup', v_id, 'Call to book the visit the second opinion asked for');
      end if;
    elsif new.name = 'appointment.booked' then
      perform crm_private.booking_settles(new.subject_id);
    elsif new.name = 'appointment.cancelled' then
      update crm.followup_task set appointment_id = null, outcome = null, visit_on = null, call_on = crm_private.today_ist() where appointment_id = new.subject_id and status = 'due' and deleted_at is null;
    elsif new.name = 'appointment.rescheduled' then
      update crm.followup_task x set visit_on = (ap.slot_start at time zone 'Asia/Kolkata')::date from crm.appointment ap where ap.id = new.subject_id and x.appointment_id = ap.id and x.status = 'due';
    elsif new.name = 'opd.visit.arrived' then
      perform crm_private.no_show_settled(o2.person_id, o2.consultant_id, o2.speciality_id, 'The patient came') from crm.opd_visit o2 where o2.id = new.subject_id;
      perform crm_private.close_tasks('APPT_CONFIRM', 'appointment', nullif(new.payload ->> 'appointment_id', '')::uuid, 'done', 'The patient came');
    end if;
  exception when others then
    -- The step the staff member took must never fail because of a follow-on task; the 15-minute sweep catches what is missing.
    raise warning 'event_loops skipped % (%): %', new.name, new.subject_id, sqlerrm;
  end;
  return null;
end $function$;

create or replace trigger event_loops after insert on crm.event for each row
  when (new.name in ('ot.slot.cancelled', 'ot.slot.booked', 'admission.date.booked', 'patient.arrived', 'insurance.request.decided', 'daycare.no_show', 'followup.missed', 'second_opinion.shared',
    'appointment.booked', 'appointment.cancelled', 'appointment.rescheduled', 'opd.visit.arrived', 'estimate.accepted')) execute function crm_private.event_loops();

do $$
declare v_def text; v_new text;
begin
  v_def := pg_get_functiondef('crm_private.call_save(uuid,text,jsonb)'::regprocedure);
  v_new := replace(v_def, E'      if p_answer in (''told'', ''date'', ''thinking'') then v_done := coalesce(v_note, ''Told the patient''); end if;\n', E'      if p_answer in (''told'', ''date'', ''thinking'') then v_done := coalesce(v_note, ''Told the patient''); end if;\n    elsif v_code = ''INSURANCE_TELL'' and p_answer = ''told'' and c.planned_admission_on >= crm_private.today_ist() then\n      -- The date is fixed and stays. The talk is written down, the decision is not touched.\n      perform crm_private.case_for_work(v_case);\n      perform crm_private.case_log_contact(v_case, ''counselling'', coalesce(v_note, ''Told what the insurer decided, the date stays''), null); v_done := ''Told the patient, the date stays'';\n');
  if position('the date stays' in v_def) = 0 then if v_new = v_def then raise exception 'call_save is not what this migration expects'; end if; execute v_new; end if;
  v_def := pg_get_functiondef('crm_private.call_card(uuid)'::regprocedure);
  v_new := replace(v_def, '''status'', q.status, ''note'', q.note)); end if;', '''status'', q.status, ''note'', q.note, ''asked'', case when crm_private.can(''financial.view'', k.centre_id) then q.requested_paise end, ''given'', case when crm_private.can(''financial.view'', k.centre_id) then q.approved_paise end)); end if;');
  if position('q.approved_paise' in v_def) = 0 then if v_new = v_def then raise exception 'call_card is not what this migration expects'; end if; execute v_new; end if;
end $$;
