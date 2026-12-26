-- Touches nothing in public. Rollback: revoke execute on crm.case_page; the page then has to go back to the version before it.
-- One surgery patient in one call: what was advised, the six marks, who has each open step, the cost, the insurer, the talks.
create or replace function crm_private.case_page(p_case uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare c crm.admission_case; pe crm.person; v_own uuid := crm_private.own_consultant_id(); v_ins boolean; v_today date := crm_private.today_ist(); v_est crm.estimate; v_groups jsonb; v_pre text; v_ticks jsonb; v_open boolean; a crm.admission; o crm.ot_booking; v_bed text;
begin
  select * into c from crm.admission_case where id = p_case and deleted_at is null;
  if c.id is null or not crm_private.can('case.view', c.centre_id) or (v_own is not null and c.consultant_id is distinct from v_own) then return null; end if;
  select * into pe from crm.person where id = c.person_id;
  v_ins := crm_private.can('cashless.view', c.centre_id);
  select * into a from crm.admission x where x.admission_case_id = c.id and x.deleted_at is null and x.status <> 'cancelled' order by x.created_at desc limit 1;
  select * into o from crm.ot_booking x where x.admission_case_id = c.id and x.deleted_at is null and x.status <> 'cancelled' order by x.slot_start desc limit 1;
  select b.code into v_bed from crm.bed b where b.reserved_case_id = c.id limit 1;
  select * into v_est from crm.estimate x where x.admission_case_id = c.id and x.deleted_at is null limit 1;
  v_open := c.closed_at is null and a.id is null;
  select coalesce(jsonb_object_agg(g.group_code, jsonb_build_object('total', g.total, 'ok', g.ok, 'late', g.late, 'stuck', g.stuck)), '{}'::jsonb) into v_groups from (
    select ci.group_code, count(*) as total, count(*) filter (where ci.status in ('done', 'waived')) as ok, count(*) filter (where ci.status = 'pending' and ci.due_at < now()) as late, count(*) filter (where ci.status = 'blocked') as stuck
    from crm.checklist_instance i join crm.checklist_item ci on ci.checklist_instance_id = i.id and ci.deleted_at is null where i.admission_case_id = c.id and i.deleted_at is null group by 1) g;
  select x.status into v_pre from crm.insurance_request x where x.admission_case_id = c.id and x.kind = 'preauth' and x.status <> 'withdrawn' and x.deleted_at is null order by x.created_at desc limit 1;
  v_ticks := jsonb_build_object(
    'estimate', case when v_est.accepted_version_no is not null then 'done' when exists (select 1 from crm.estimate_version ev where ev.estimate_id = v_est.id and ev.shared_at is not null) then 'doing' else 'open' end,
    'insurance', case when c.payer_type = 'cash' then 'na' when v_pre in ('approved', 'partly_approved') then 'done' when v_pre = 'refused' then 'stop' when v_pre is not null then 'doing' else 'open' end,
    'fitness', crm_private.group_tick(v_groups -> 'clinical'),
    'theatre', case when o.id is not null then 'done' else 'open' end,
    'room', case when v_bed is not null or a.id is not null then 'done' else crm_private.group_tick(v_groups -> 'room') end,
    'told', case when exists (select 1 from crm.task t join crm.task_type tt on tt.id = t.task_type_id where tt.code = 'PREOP_CALL' and t.subject_id = c.id and t.status = 'done' and t.deleted_at is null) then 'done' else crm_private.group_tick(v_groups -> 'instructions') end);
  perform crm_private.log_list('surgery_patient', array[c.person_id], c.centre_id);
  return jsonb_build_object(
    'case', jsonb_build_object('id', c.id, 'centre_id', c.centre_id, 'person_id', c.person_id, 'name', pe.full_name, 'h1', pe.health1_id, 'age', crm_private.age_of(pe.date_of_birth), 'sex', pe.gender, 'language', pe.preferred_language,
      'mobile', case when crm_private.can('contact.view', c.centre_id) then crm_private.mobiles_of(pe.id) ->> 0 end, 'mobile_masked', pe.mobile_masked, 'practice', c.is_training,
      'what', coalesce(nullif(c.procedure_text, ''), (select p.name from crm.procedure p where p.id = c.procedure_id)), 'procedure_id', c.procedure_id, 'procedure_text', c.procedure_text, 'urgency', c.urgency,
      'doctor', (select x.full_name from crm.consultant x where x.id = c.consultant_id), 'speciality', (select s.name from crm.speciality s where s.id = c.speciality_id), 'visit_id', c.opd_visit_id,
      'stay_days', c.expected_stay_days, 'room_type', c.room_type, 'special_items', c.special_items, 'payer_type', c.payer_type, 'advised_at', c.advised_at, 'planned_on', c.planned_admission_on, 'missed', coalesce(c.planned_admission_on < v_today, false) and v_open,
      'decision', c.decision, 'counsellor_id', c.counsellor_staff_id, 'counsellor', (select s.full_name from crm.staff s where s.id = c.counsellor_staff_id), 'open', v_open,
      'lost_reason', (select l.name from crm.lost_reason l where l.id = c.lost_reason_id), 'lost_to', c.lost_to, 'close_note', c.close_note, 'closed_at', c.closed_at, 'estimate_paise', c.estimate_amount_paise, 'discount_paise', c.discount_approved_paise),
    'ticks', v_ticks, 'groups', v_groups,
    'stay', case when a.id is not null then jsonb_build_object('id', a.id, 'status', a.status, 'admitted_at', a.admitted_at, 'discharged_at', a.discharged_at) end,
    'theatre', case when o.id is not null then jsonb_build_object('id', o.id, 'at', o.slot_start, 'name', (select t.name from crm.theatre t where t.id = o.theatre_id), 'status', o.status) end,
    'bed', v_bed,
    'tasks', case when v_open then coalesce((select jsonb_agg(jsonb_build_object('task_id', t.id, 'code', t.code, 'subject_id', t.subject_id, 'name', t.type_name, 'detail', t.title, 'desk', t.desk, 'staff', t.staff, 'due_at', t.due_at, 'attempts', t.attempts, 'mine', crm_private.can_work_task(t.id)) order by t.due_at nulls last)
        from (select k.id, k.subject_id, k.title, k.due_at, k.attempts, tt.code, tt.name as type_name, r.name as desk, s.full_name as staff from crm.task k join crm.task_type tt on tt.id = k.task_type_id join crm.role r on r.id = k.owner_role_id left join crm.staff s on s.id = k.owner_staff_id
              where k.person_id = c.person_id and k.status = 'open' and k.deleted_at is null and tt.stop_code = 'surgery' order by k.due_at nulls last limit 40) t), '[]'::jsonb) else '[]'::jsonb end,
    'estimates', coalesce((select jsonb_agg(jsonb_build_object('no', e.version_no, 'kind', e.kind, 'room_type', e.room_type, 'payer_type', e.payer_type, 'lines', e.lines, 'total_paise', e.total_paise, 'change', e.change_percent, 'note', e.note, 'at', e.shared_at, 'by', s.full_name, 'accepted', e.version_no = v_est.accepted_version_no) order by e.version_no desc)
        from crm.estimate_version e left join crm.staff s on s.id = e.shared_by where e.estimate_id = v_est.id and e.deleted_at is null), '[]'::jsonb),
    'discounts', coalesce((select jsonb_agg(jsonb_build_object('id', d.id, 'amount_paise', d.amount_paise, 'reason', d.reason, 'status', d.status, 'approved_paise', d.approved_paise, 'note', d.decision_note, 'at', d.created_at, 'by', s.full_name) order by d.created_at desc)
        from crm.discount_request d left join crm.staff s on s.id = d.requested_by where d.admission_case_id = c.id and d.deleted_at is null), '[]'::jsonb),
    'talks', coalesce((select jsonb_agg(jsonb_build_object('kind', t.kind, 'note', t.note, 'decision', t.decision, 'at', t.contacted_at, 'by', s.full_name) order by t.contacted_at desc)
        from (select * from crm.case_contact y where y.admission_case_id = c.id and y.deleted_at is null order by y.contacted_at desc limit 40) t left join crm.staff s on s.id = t.staff_id), '[]'::jsonb),
    'insurance', case when v_ins then coalesce((select jsonb_agg(jsonb_build_object('id', q.id, 'kind', q.kind, 'status', q.status, 'payer', py.name, 'asked_paise', q.requested_paise, 'approved_paise', q.approved_paise, 'sent_at', q.sent_at, 'decided_at', q.decided_at) order by q.created_at desc)
        from crm.insurance_request q left join crm.payer py on py.id = q.payer_id where q.admission_case_id = c.id and q.deleted_at is null), '[]'::jsonb) end,
    'reasons', case when v_open and crm_private.can('case.work', c.centre_id) then (select coalesce(jsonb_agg(jsonb_build_object('code', l.code, 'name', l.name, 'needs_date', false) order by l.display_order), '[]'::jsonb) from crm.lost_reason l where l.applies_to = 'admission_case' and l.active and l.deleted_at is null) else '[]'::jsonb end,
    'can', jsonb_build_object('work', v_open and crm_private.can('case.work', c.centre_id), 'approve', v_open and crm_private.can('discount.approve', c.centre_id), 'insure', v_open and crm_private.can('cashless.manage', c.centre_id), 'theatre', crm_private.can('ot.manage', c.centre_id), 'checklist', crm_private.can('checklist.work', c.centre_id)));
end $$;

create or replace function crm_private.group_tick(p jsonb) returns text language sql immutable set search_path = '' as $$
  select case when p is null then 'open' when (p ->> 'stuck')::int > 0 then 'stop' when (p ->> 'ok')::int = (p ->> 'total')::int then 'done' when (p ->> 'ok')::int > 0 then 'doing' else 'open' end $$;
create or replace function crm.case_page(p_case uuid) returns jsonb language sql set search_path = '' as $$ select crm_private.case_page(p_case) $$;
revoke execute on function crm.case_page(uuid), crm_private.case_page(uuid), crm_private.group_tick(jsonb) from public, anon;
grant execute on function crm.case_page(uuid), crm_private.case_page(uuid), crm_private.group_tick(jsonb) to authenticated, service_role;
