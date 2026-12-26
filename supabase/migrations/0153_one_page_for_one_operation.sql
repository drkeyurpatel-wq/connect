-- 0153 One page for one operation
--   The page of a surgery patient showed what is ready, the cost, the insurer and the talks on five tabs, and the theatre, room and nursing desks could not open it at all. Everybody who prepares
--   an operation needs the same picture, with the desk that has each part and by when.
--   case_page gets what the page needs in the same call: where the patient is, risk and reasons, the operation with its team, the bed that is kept, the tests, every paper with its desk, the
--   request to the insurer, the places where papers are really done, the dates of the way so far, the reader's own next step, and one timeline with the steps of all desks.
--   Desks that work on the papers (theatre, room, nursing) may open it now. They do not get the counsellor's talks, the reason a family said no, or any amount.
--   The keys that were there before are unchanged, so the screens that are live today keep working.
--   Telling the cost now also closes "Counsel and share the estimate" when that work does not hang on a journey (work given by hand or loaded): it stayed on the counsellor's list as late.
-- Touches nothing in public. Rollback: create or replace case_page without "crm_private.case_more(c) ||" and with the old first check.

-- Every step for this operation, whoever did it: dates, cost, insurer, theatre, bed, papers, calls. Built on chart_log, which already shows each reader only what the role may see.
create or replace function crm_private.case_log(c crm.admission_case) returns jsonb language plpgsql stable security definer set search_path = '' as $fn$
declare v_ot boolean := crm_private.can('ot.view', c.centre_id); v_view boolean := crm_private.can('case.view', c.centre_id); v_steps jsonb; v_chart jsonb;
begin
  select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object('at', z.at, 'kind', z.kind, 'part', z.part, 'what', z.what, 'note', z.note, 'by', z.by, 'tone', z.tone))), '[]'::jsonb) into v_steps from (
    select e.occurred_at as at, case e.name when 'admission.date.booked' then case when (e.payload ->> 'changed')::boolean then 'date_moved' else 'dated' end when 'estimate.accepted' then 'agreed' when 'ot.slot.booked' then 'op_booked' when 'ot.slot.changed' then 'op_moved' when 'bed.reserved' then 'bed_kept' when 'admission_case.preop_call' then 'told'
        when 'checklist.item.done' then 'paper_ok' when 'checklist.item.waived' then 'paper_waived' else 'paper_stuck' end as kind,
      case when e.name like 'checklist%' then 'papers' when e.name = 'estimate.accepted' then 'money' when e.name = 'admission_case.preop_call' then 'calls' else 'stay' end as part,
      case e.name when 'admission.date.booked' then e.payload ->> 'admit_on' when 'ot.slot.booked' then e.payload ->> 'slot_start' when 'ot.slot.changed' then e.payload ->> 'to_slot_start' when 'bed.reserved' then (select b.code from crm.bed b where b.id = (e.payload ->> 'bed_id')::uuid)
        when 'admission_case.preop_call' then e.payload ->> 'outcome' else (select ci.name from crm.checklist_item ci where ci.id = nullif(e.payload ->> 'item_id', '')::uuid) end as what,
      coalesce(e.payload ->> 'note', e.payload ->> 'reason') as note, s.full_name as by, case when e.name = 'checklist.item.blocked' then 'bad' when e.name = 'admission.date.booked' and (e.payload ->> 'changed')::boolean then 'warn' end as tone
    from crm.event e left join crm.staff s on e.actor_type = 'staff' and s.id = e.actor_id
    where e.person_id = c.person_id and e.occurred_at > c.advised_at - interval '1 day'
      and e.name in ('admission.date.booked', 'estimate.accepted', 'ot.slot.booked', 'ot.slot.changed', 'bed.reserved', 'admission_case.preop_call', 'checklist.item.done', 'checklist.item.waived', 'checklist.item.blocked')
      and (v_view or e.name <> 'admission_case.preop_call') and (v_view or v_ot or e.name not like 'ot.%')
      and ((e.subject_type = 'admission_case' and e.subject_id = c.id) or e.payload ->> 'admission_case_id' = c.id::text or (e.subject_type = 'ot_booking' and exists (select 1 from crm.ot_booking o where o.id = e.subject_id and o.admission_case_id = c.id)))
    order by e.occurred_at desc limit 80) z;
  select coalesce(jsonb_agg(x), '[]'::jsonb) into v_chart from jsonb_array_elements(crm_private.chart_log(c.person_id, 80)) x where (x ->> 'at')::timestamptz > c.advised_at - interval '1 day';
  return (select coalesce(jsonb_agg(y order by (y ->> 'at')::timestamptz desc), '[]'::jsonb) from jsonb_array_elements(v_steps || v_chart) y);
end $fn$;

create or replace function crm_private.case_more(c crm.admission_case) returns jsonb language plpgsql stable security definer set search_path = '' as $fn$
declare l crm.line_row; o crm.ot_booking; q crm.insurance_request; v_money boolean := crm_private.can('financial.view', c.centre_id); v_contact boolean := crm_private.can('contact.view', c.centre_id); v_ins boolean := crm_private.can('cashless.view', c.centre_id); v_here jsonb := crm_private.here_of(c.person_id, c.centre_id);
begin
  select * into l from crm.line_row r where r.kind = 'case' and r.subject_id = c.id;
  select * into o from crm.ot_booking x where x.admission_case_id = c.id and x.deleted_at is null and x.status <> 'cancelled' order by x.slot_start desc limit 1;
  select * into q from crm.insurance_request x where x.admission_case_id = c.id and x.kind = 'preauth' and x.status <> 'withdrawn' and x.deleted_at is null order by x.created_at desc limit 1;
  return jsonb_build_object('here', v_here,
    'row', case when l.id is not null then jsonb_build_object('stage', l.stage, 'since', l.since, 'open', l.open, 'risk', l.risk, 'state', l.state, 'state_on', l.state_on, 'last', l.last_contact_at, 'nobody', l.nobody, 'late', (l.nobody or l.late_from < now()) is true,
      -- Why a patient may be lost is for the desks that talk to the patient, not for theatre, rooms and wards.
      'reasons', (select coalesce(jsonb_agg(case when (v_here is not null or not v_contact) and exists (select 1 from crm.risk_rule u where u.code = r ->> 'code' and u.for_callers and u.deleted_at is null) then r - 'advice' else r end), '[]'::jsonb) from jsonb_array_elements(l.reasons) r where crm_private.can('case.view', c.centre_id))) end,
    'payer', (select p.name from crm.payer p where p.id = coalesce(q.payer_id, c.payer_id)),
    -- The dates of the way so far. The agreement counts only for the estimate that is valid now.
    'dates', jsonb_build_object('told', (select min(v.shared_at) from crm.estimate_version v join crm.estimate e on e.id = v.estimate_id where e.admission_case_id = c.id and e.deleted_at is null and v.deleted_at is null),
      'agreed', (select coalesce((select max(v.occurred_at) from crm.event v where v.name = 'estimate.accepted' and v.subject_type = 'admission_case' and v.subject_id = c.id), e.updated_at) from crm.estimate e where e.admission_case_id = c.id and e.deleted_at is null and e.accepted_version_no = e.latest_version_no limit 1),
      'dated', case when c.planned_admission_on is not null then (select max(e.occurred_at) from crm.event e where e.name = 'admission.date.booked' and e.subject_type = 'admission_case' and e.subject_id = c.id) end,
      'called', (select max(e.occurred_at) from crm.event e where e.name = 'admission_case.preop_call' and e.subject_type = 'admission_case' and e.subject_id = c.id)),
    'op', case when o.id is not null then jsonb_build_object('id', o.id, 'at', o.slot_start, 'end', o.slot_end, 'room', (select t.name from crm.theatre t where t.id = o.theatre_id), 'status', o.status, 'anaesthetist', nullif(btrim(coalesce(o.anaesthetist, '')), ''), 'implant_needed', o.implant_needed, 'implant_ready', o.implant_ready is true, 'equipment', o.equipment, 'emergency', o.is_emergency) end,
    'kept', (select jsonb_build_object('bed', b.code, 'ward', w.name, 'room', b.room_type) from crm.bed b join crm.ward w on w.id = b.ward_id where b.reserved_case_id = c.id limit 1),
    'request', case when v_ins and q.id is not null then jsonb_build_object('id', q.id, 'status', q.status, 'kind', q.kind, 'payer', (select y.name from crm.payer y where y.id = q.payer_id), 'tpa', q.tpa_name, 'ref', q.claim_ref, 'given', case when v_money then q.approved_paise end, 'asked', case when v_money then q.requested_paise end, 'note', q.note, 'sent_at', q.sent_at, 'decided_at', q.decided_at, 'query', q.query_text,
      'can', crm_private.can('cashless.manage', c.centre_id)) end,
    'tests', case when crm_private.can('order.view', c.centre_id) or crm_private.can('opd.view', c.centre_id) then (select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'name', t.test_name, 'status', t.status, 'reported_at', t.reported_at, 'planned_on', t.planned_on, 'critical', t.is_critical) order by t.created_at desc), '[]'::jsonb)
      from (select * from crm.care_order y where y.person_id = c.person_id and y.centre_id = c.centre_id and y.deleted_at is null and y.status <> 'cancelled' and (y.admission_case_id = c.id or y.created_at > c.advised_at - interval '30 days') order by y.created_at desc limit 20) t) end,
    'items', coalesce((select jsonb_agg(jsonb_build_object('id', ci.id, 'group', ci.group_code, 'name', ci.name, 'role_id', ci.owner_role_id, 'role', r.code, 'desk', r.name, 'task', case when ci.status in ('pending', 'blocked') then ci.task_id end, 'due_at', ci.due_at, 'status', ci.status, 'note', ci.note, 'done_at', ci.done_at, 'by', s.full_name, 'by_app', ci.by_app, 'late', ci.status = 'pending' and ci.due_at <= now(), 'auto', x.auto_code) order by ci.display_order, ci.name)
      from crm.checklist_instance n join crm.checklist_item ci on ci.checklist_instance_id = n.id and ci.deleted_at is null join crm.role r on r.id = ci.owner_role_id left join crm.staff s on s.id = ci.done_by left join crm.checklist_item_template x on x.id = ci.item_template_id
      where n.admission_case_id = c.id and n.deleted_at is null), '[]'::jsonb),
    -- The next step for this operation that the reader may do: a call, the cost, the insurer, the theatre, the bed. Papers are ticked in their own part of the page.
    'step', (with t as materialized (select k.id, k.task_type_id, k.owner_staff_id, k.owner_role_id, k.centre_id, k.due_at from crm.task k where k.person_id = c.person_id and k.centre_id = c.centre_id and k.status = 'open' and k.deleted_at is null),
        w as materialized (select t.id, y.code, t.due_at, coalesce(t.owner_staff_id = crm_private.current_staff_id() or (t.owner_staff_id is null and crm_private.has_role(t.owner_role_id, t.centre_id)), false) as own from t join crm.task_type y on y.id = t.task_type_id where y.code <> 'CHECKLIST_ITEM' and y.stop_code in ('surgery', 'insurance', 'theatre', 'bed'))
      select jsonb_build_object('id', w.id, 'code', w.code, 'own', w.own) from w where crm_private.can_work_task(w.id) order by w.own desc, w.due_at nulls last limit 1),
    'arrive', c.closed_at is null and c.planned_admission_on <= crm_private.today_ist() and crm_private.can('admission.manage', c.centre_id) and not exists (select 1 from crm.admission a where a.admission_case_id = c.id and a.deleted_at is null and a.status <> 'cancelled'),
    'desk', crm_private.paper_places(c), 'log', crm_private.case_log(c),
    'ai', coalesce((select jsonb_agg(crm_private.ai_json(row(m.*)::crm.ai_action) order by m.created_at) from crm_private.ai_mine(c.centre_id) m where m.person_id = c.person_id), '[]'::jsonb));
end $fn$;

select crm_private.put_in('crm_private.case_page(uuid)', 'case_more', array[
  $a$  if c.id is null or not crm_private.can('case.view', c.centre_id) or (v_own$a$, $b$  v_view := c.id is not null and crm_private.can('case.view', c.centre_id);
  if c.id is null or not (v_view or crm_private.can('checklist.work', c.centre_id)) or (v_own$b$,
  $a$v_open boolean; a crm.admission;$a$, $b$v_open boolean; v_view boolean; a crm.admission;$b$,
  $a$  return jsonb_build_object(
    'case', jsonb_build_object('id', c.id,$a$, $b$  return crm_private.case_more(c) || jsonb_build_object(
    'case', jsonb_build_object('id', c.id, 'area', pe.area, 'city', pe.city,$b$,
  $a$'decision', c.decision,$a$, $b$'decision', case when v_view then c.decision end,$b$,
  $a$'lost_reason', (select l.name from crm.lost_reason l where l.id = c.lost_reason_id), 'lost_to', c.lost_to, 'close_note', c.close_note,$a$, $b$'lost', c.lost_reason_id is not null, 'lost_reason', case when v_view then (select l.name from crm.lost_reason l where l.id = c.lost_reason_id) end, 'lost_to', case when v_view then c.lost_to end, 'close_note', case when v_view then c.close_note end,$b$,
  $a$where y.admission_case_id = c.id and y.deleted_at is null order by y.contacted_at desc limit 40) t$a$, $b$where y.admission_case_id = c.id and v_view and y.deleted_at is null order by y.contacted_at desc limit 40) t$b$]);

revoke all on function crm_private.case_log(crm.admission_case), crm_private.case_more(crm.admission_case) from public, anon, authenticated;

-- The cost is told: the counsellor's work "share the estimate" is done, whoever gave it.
select crm_private.put_in('crm_private.event_loops()', 'estimate.shared', array[$a$    elsif new.name = 'estimate.accepted' then$a$, $b$    elsif new.name in ('estimate.shared', 'estimate.revised') then
      perform crm_private.close_tasks('CASE_ESTIMATE', 'admission_case', new.subject_id, 'done', null);
    elsif new.name = 'estimate.accepted' then$b$]);
create or replace trigger event_loops after insert on crm.event for each row
  when (new.name in ('ot.slot.cancelled', 'ot.slot.booked', 'admission.date.booked', 'patient.arrived', 'insurance.request.decided', 'daycare.no_show', 'followup.missed', 'second_opinion.shared', 'appointment.booked', 'appointment.cancelled', 'appointment.rescheduled', 'opd.visit.arrived', 'estimate.accepted', 'estimate.shared', 'estimate.revised', 'discharge.step.completed', 'patient.left'))
  execute function crm_private.event_loops();

-- What is ready for an operation, the same on the chart, beside a list and on the page of the operation: a part is only "done" when no paper of it is left.
-- case_ticks says what happened (theatre booked, insurer said yes); case_ready says whether the desks are finished with it.
create or replace function crm_private.case_ready(p_case uuid) returns jsonb language sql stable security definer set search_path = '' as $$
  with c as (select k.needs_theatre from crm.admission_case k where k.id = p_case),
  t as (select e.key, e.value #>> '{}' as state from jsonb_each(crm_private.case_ticks(p_case)) e),
  i as (select case ci.group_code when 'clinical' then 'fitness' when 'theatre' then 'theatre' when 'room' then 'room' when 'instructions' then 'told'
          when 'money' then case when x.auto_code ~ '^(PAYER|APPROVAL)' or r.code = 'cashless_desk' then 'insurance' else 'estimate' end else 'papers' end as part, ci.status
        from crm.checklist_instance n join crm.checklist_item ci on ci.checklist_instance_id = n.id and ci.deleted_at is null
          left join crm.checklist_item_template x on x.id = ci.item_template_id left join crm.role r on r.id = ci.owner_role_id
        where n.admission_case_id = p_case and n.deleted_at is null and ((select c.needs_theatre from c) or not coalesce(x.only_operation, false))),
  n as (select i.part, count(*) as total, count(*) filter (where i.status in ('pending', 'blocked')) as open_, count(*) filter (where i.status = 'blocked') as stuck from i group by i.part),
  p as (select t.key as part, t.state from t union all select 'papers', case when (select n.open_ from n where n.part = 'papers') = 0 then 'done' else 'open' end)
  select jsonb_object_agg(p.part, case when p.state = 'stop' or coalesce(n.stuck, 0) > 0 then 'stop' when coalesce(n.open_, 0) = 0 then p.state when p.state in ('done', 'doing') or n.open_ < n.total then 'doing' else 'open' end)
  from p left join n on n.part = p.part;
$$;
revoke all on function crm_private.case_ready(uuid) from public, anon, authenticated;
select crm_private.put_in('crm_private.chart(uuid)', 'case_ready', array['crm_private.case_ticks(', 'crm_private.case_ready(']);
select crm_private.put_in('crm_private.side(text,uuid)', 'case_ready', array['crm_private.case_ticks(', 'crm_private.case_ready(']);
