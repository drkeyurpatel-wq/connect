-- The remaining screens in one call each: tests, surgery patients, OPD today, one OPD visit, the doctor's day, finding a patient,
-- and where we lose patients. Also: pre-admission checklist work closes by itself when the patient is already past it, and phone
-- numbers come from the contact table.
-- Touches nothing in public.
-- Rollback: disable trigger event_tidy on crm.event; the functions are only used by the screens written with them.

-- 1. Checklist work that is no longer needed ------------------------------------------------------------------------------------------

create or replace function crm_private.checklist_tasks_off(p_case uuid, p_groups text[], p_note text)
returns int language plpgsql security definer set search_path = '' as $$
declare t record; n int := 0;
begin
  if p_case is null then return 0; end if;
  for t in select k.id from crm.checklist_instance i join crm.checklist_item ci on ci.checklist_instance_id = i.id and ci.deleted_at is null join crm.task k on k.id = ci.task_id and k.status = 'open' and k.deleted_at is null
           where i.admission_case_id = p_case and i.deleted_at is null and (p_groups is null or ci.group_code = any (p_groups)) loop
    perform crm_private.finish_task(t.id, 'cancelled', p_note, 'engine', null, null); n := n + 1;
  end loop;
  return n;
end $$;

create or replace function crm_private.event_tidy()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_case uuid; t record;
begin
  begin
    if new.name = 'daycare.booked' then
      for t in select k.id from crm.task k join crm.task_type tt on tt.id = k.task_type_id where tt.code = 'DAYCARE_MISSED' and k.person_id = new.person_id and k.status = 'open' and k.deleted_at is null loop
        perform crm_private.finish_task(t.id, 'done', 'New session booked', 'engine', null, null);
      end loop;
      return null;
    end if;
    v_case := case new.subject_type when 'admission' then (select a.admission_case_id from crm.admission a where a.id = new.subject_id) when 'ot_booking' then (select o.admission_case_id from crm.ot_booking o where o.id = new.subject_id)
                when 'discharge_case' then (select a.admission_case_id from crm.discharge_case d join crm.admission a on a.id = d.admission_id where d.id = new.subject_id) end;
    -- In bed: papers, money, room and instructions are past. In theatre, or gone home: everything is.
    perform crm_private.checklist_tasks_off(v_case, case when new.name = 'admission.completed' then array['identity', 'money', 'room', 'instructions'] end,
      case new.name when 'admission.completed' then 'The patient is already admitted' when 'ot.case.in' then 'The patient is already in theatre' else 'The patient has gone home' end);
  exception when others then
    raise warning 'event_tidy skipped % (%): %', new.name, new.subject_id, sqlerrm;
  end;
  return null;
end $$;
create or replace trigger event_tidy after insert on crm.event for each row when (new.name in ('admission.completed', 'ot.case.in', 'patient.left', 'daycare.booked')) execute function crm_private.event_tidy();

do $$ declare r record; begin
  for r in select a.admission_case_id as id, a.status, exists (select 1 from crm.ot_booking o where o.admission_case_id = a.admission_case_id and o.in_at is not null and o.deleted_at is null) as operated from crm.admission a where a.admission_case_id is not null and a.deleted_at is null and a.status in ('admitted', 'discharged') loop
    perform crm_private.checklist_tasks_off(r.id, case when r.status = 'admitted' and not r.operated then array['identity', 'money', 'room', 'instructions'] end, case when r.status = 'admitted' then 'The patient is already admitted' else 'The patient has gone home' end);
  end loop;
end $$;

-- 2. Small shared pieces ------------------------------------------------------------------------------------------------------------------

create or replace function crm_private.mobiles_of(p_person uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(x.value order by x.is_primary desc nulls last, x.created_at), '[]'::jsonb) from (select c.value, c.is_primary, c.created_at from crm.person_contact c where c.person_id = p_person and c.kind = 'mobile' and c.deleted_at is null order by c.is_primary desc nulls last, c.created_at limit 3) x
$$;

create or replace function crm_private.card_tier(p_person uuid)
returns text language sql stable security definer set search_path = '' as $$
  select t.name from crm.loyalty_card c join crm.loyalty_tier t on t.id = c.tier_id where c.id = crm_private.loyalty_card_of(p_person)
$$;

-- Desks, doctors and specialities to pick from.
create or replace function crm_private.desk_options(p_centre uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if crm_private.current_staff_id() is null or not crm_private.sees_centre(p_centre) then raise exception 'You are not allowed to do this at this centre' using errcode = 'insufficient_privilege'; end if;
  return jsonb_build_object(
    'desks', (select coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'code', r.code, 'name', r.name) order by r.display_order), '[]'::jsonb) from crm.role r where r.active and r.deleted_at is null and r.scope in ('centre', 'team') and r.code not in ('security', 'medical_director', 'call_centre_head')),
    'doctors', (select coalesce(jsonb_agg(jsonb_build_object('id', d.id, 'name', d.full_name, 'speciality', sp.name, 'speciality_id', d.speciality_id) order by d.full_name), '[]'::jsonb) from crm.consultant d left join crm.speciality sp on sp.id = d.speciality_id
      where d.active and d.deleted_at is null and exists (select 1 from crm.consultant_session cs where cs.consultant_id = d.id and cs.centre_id = p_centre and cs.active and cs.deleted_at is null)),
    'specialities', (select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name) order by s.name), '[]'::jsonb) from crm.speciality s where s.deleted_at is null and s.active));
end $$;

-- 3. The patient's page and the call page: phone numbers and the card tier from the right place ---------------------------------------------

do $$ declare v text; begin
  v := pg_get_functiondef('crm_private.patient_page(uuid)'::regprocedure);
  if position('crm.person_identifier' in v) = 0 or position('loyalty_brief' in v) = 0 then raise exception 'patient_page has changed: update this step'; end if;
  v := replace(v, '(select x.value from crm.person_identifier x where x.person_id = pe.id and x.identifier_type = ''mobile'' and x.deleted_at is null order by x.created_at limit 1)', '(crm_private.mobiles_of(pe.id) ->> 0)');
  v := replace(v, '(select jsonb_build_object(''tier'', x.tier_name, ''priority'', x.priority_opd) from crm_private.loyalty_brief(pe.id) x)', 'case when crm_private.card_tier(pe.id) is not null then jsonb_build_object(''tier'', crm_private.card_tier(pe.id), ''priority'', crm_private.loyalty_priority(pe.id) is not null) end');
  if position('person_identifier' in v) > 0 or position('loyalty_brief' in v) > 0 then raise exception 'patient_page: the replacement did not match'; end if;
  execute v;
  v := pg_get_functiondef('crm_private.call_card(uuid)'::regprocedure);
  v := replace(v, '(select coalesce(jsonb_agg(x.value order by x.created_at), ''[]''::jsonb) from (select value, created_at from crm.person_identifier where person_id = k.person_id and identifier_type in (''mobile'', ''phone'') and deleted_at is null order by created_at limit 3) x)', 'crm_private.mobiles_of(k.person_id)');
  if position('person_identifier' in v) > 0 then raise exception 'call_card: the replacement did not match'; end if;
  execute v;
end $$;

-- 4. Tests ------------------------------------------------------------------------------------------------------------------------------------

create or replace function crm_private.tests_board(p_centre uuid, p_tab text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_centres uuid[]; v_own uuid := crm_private.own_consultant_id(); v jsonb; v_people uuid[];
begin
  select coalesce(array_agg(distinct x), '{}') into v_centres from unnest(crm_private.my_centres('order.view', p_centre) || crm_private.my_centres('opd.view', p_centre)) x;
  if array_length(v_centres, 1) is null then raise exception 'You are not allowed to see tests' using errcode = 'insufficient_privilege'; end if;
  with o as materialized (
    select x.*, case x.status when 'ordered' then 'todo' when 'taken' then 'waiting' when 'reported' then 'see' when 'seen' then 'tell' when 'advised' then 'not_done' else 'done' end as tab
    from crm.care_order x join crm.person p on p.id = x.person_id and p.deleted_at is null
    where x.centre_id = any (v_centres) and x.deleted_at is null and (v_own is null or x.consultant_id = v_own)
      and (x.status in ('advised', 'ordered', 'taken', 'reported', 'seen') or (x.status in ('closed', 'declined') and x.closed_at > now() - interval '2 days'))
  )
  select jsonb_build_object(
    'counts', (select jsonb_object_agg(c.tab, jsonb_build_object('n', (select count(*) from o where o.tab = c.tab and not o.is_training), 'late', (select count(*) from o left join crm.task k on k.id = o.task_id where o.tab = c.tab and not o.is_training and k.status = 'open' and k.due_at < now()))) from unnest(array['todo', 'waiting', 'see', 'tell', 'not_done', 'done']) c(tab)),
    'kinds', (select jsonb_agg(jsonb_build_object('code', k.code, 'name', k.name, 'taken_label', k.taken_label, 'ready_label', k.ready_label) order by k.display_order) from crm.order_kind k where k.active and k.deleted_at is null),
    'reasons', (select coalesce(jsonb_agg(jsonb_build_object('code', r.code, 'name', r.name) order by r.display_order), '[]'::jsonb) from crm.decline_reason r where r.active and r.deleted_at is null and r.for_tests),
    'rows', coalesce((select jsonb_agg(z.j) from (
      select jsonb_build_object('id', o.id, 'person_id', p.id, 'name', p.full_name, 'h1', p.health1_id, 'age', crm_private.age_of(p.date_of_birth), 'sex', p.gender, 'ticket', coalesce(b.code, crm_private.ticket_of(p.id)), 'centre_id', o.centre_id,
          'test', o.test_name, 'kind', o.order_kind, 'urgency', o.urgency, 'fasting', coalesce(ti.fasting, false), 'doctor', co.full_name, 'status', o.status, 'place', o.place, 'planned_on', o.planned_on, 'since', coalesce(o.reported_at, o.taken_at, o.started_at, o.created_at), 'advised_at', o.created_at,
          'taken_at', o.taken_at, 'reported_at', o.reported_at, 'critical', o.is_critical, 'next_step', o.next_step, 'doctor_note', o.doctor_note, 'due_at', k.due_at, 'task_id', k.id, 'task_code', tt.code, 'desk', r.name, 'in_bed', o.admission_id is not null, 'visit_id', o.opd_visit_id, 'practice', o.is_training,
          'reason', dr.name) as j
      from o join crm.person p on p.id = o.person_id left join crm.consultant co on co.id = o.consultant_id left join crm.test_item ti on ti.id = o.test_item_id left join crm.decline_reason dr on dr.id = o.decline_reason_id
      left join crm.admission ad on ad.id = o.admission_id and ad.status = 'admitted' left join crm.bed b on b.id = ad.current_bed_id
      left join lateral (select t.* from crm.task t where t.id = coalesce((select t1.id from crm.task t1 where t1.id = o.task_id and t1.status = 'open' and t1.deleted_at is null),
           case when o.status = 'advised' then (select t2.id from crm.task t2 join crm.task_type y on y.id = t2.task_type_id where t2.person_id = o.person_id and y.code = 'TEST_CALL' and t2.status = 'open' and t2.deleted_at is null limit 1) end)) k on true
      left join crm.task_type tt on tt.id = k.task_type_id left join crm.role r on r.id = k.owner_role_id
      where o.tab = p_tab order by o.is_critical desc, case o.urgency when 'stat' then 1 when 'urgent' then 2 else 3 end, k.due_at nulls last, o.planned_on nulls first, o.created_at limit 200) z), '[]'::jsonb))
  into v;
  select array_agg(distinct (x ->> 'person_id')::uuid) into v_people from jsonb_array_elements(v -> 'rows') x;
  perform crm_private.log_list('tests', v_people, p_centre);
  return v;
end $$;

-- 5. Surgery patients ---------------------------------------------------------------------------------------------------------------------------

create or replace function crm_private.surgery_board(p_centre uuid, p_tab text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_centres uuid[]; v_own uuid := crm_private.own_consultant_id(); v jsonb; v_people uuid[]; v_today date := crm_private.today_ist();
begin
  select coalesce(array_agg(distinct x), '{}') into v_centres from unnest(crm_private.my_centres('case.view', p_centre) || crm_private.my_centres('checklist.work', p_centre) || crm_private.my_centres('ot.view', p_centre) || crm_private.my_centres('cashless.view', p_centre)) x;
  if array_length(v_centres, 1) is null then raise exception 'You are not allowed to see surgery patients' using errcode = 'insufficient_privilege'; end if;
  with c as materialized (
    select k.*, case when k.lost_reason_id is not null then 'lost' when k.planned_admission_on is not null then 'dated' else 'open' end as tab
    from crm.admission_case k join crm.person p on p.id = k.person_id and p.deleted_at is null
    where k.centre_id = any (v_centres) and k.deleted_at is null and (v_own is null or k.consultant_id = v_own)
      and not exists (select 1 from crm.admission a where a.admission_case_id = k.id and a.deleted_at is null and a.status <> 'cancelled')
      and (k.closed_at is null or (k.lost_reason_id is not null and k.closed_at > now() - interval '60 days'))
  ), g as (
    select i.admission_case_id as case_id, ci.group_code, count(*) as total, count(*) filter (where ci.status in ('done', 'waived')) as ok from c join crm.checklist_instance i on i.admission_case_id = c.id and i.deleted_at is null
    join crm.checklist_item ci on ci.checklist_instance_id = i.id and ci.deleted_at is null group by 1, 2
  )
  select jsonb_build_object(
    'counts', (select jsonb_object_agg(t.tab, (select count(*) from c where c.tab = t.tab and not c.is_training)) from unnest(array['open', 'dated', 'lost']) t(tab)),
    'rows', coalesce((select jsonb_agg(z.j order by z.late desc, z.on_date nulls last, z.due nulls last, z.adv desc) from (
      select (h.due_at < now()) is true as late, c.planned_admission_on as on_date, h.due_at as due, c.advised_at as adv,
        jsonb_build_object('id', c.id, 'person_id', p.id, 'name', p.full_name, 'h1', p.health1_id, 'age', crm_private.age_of(p.date_of_birth), 'sex', p.gender, 'what', coalesce(nullif(c.procedure_text, ''), pr.name), 'doctor', co.full_name, 'urgency', c.urgency,
          'advised_at', c.advised_at, 'planned_on', c.planned_admission_on, 'missed', coalesce(c.planned_admission_on < v_today, false), 'decision', c.decision, 'practice', c.is_training, 'counsellor', cs.full_name, 'lost_reason', lr.name, 'lost_to', c.lost_to, 'closed_at', c.closed_at,
          'last_contact', (select max(y.contacted_at) from crm.case_contact y where y.admission_case_id = c.id and y.deleted_at is null),
          'ticks', jsonb_build_object(
            'estimate', case when e.accepted_version_no is not null then 'done' when exists (select 1 from crm.estimate_version ev where ev.estimate_id = e.id and ev.shared_at is not null) then 'doing' else 'open' end,
            'insurance', case when c.payer_type = 'cash' then 'na' when q.status in ('approved', 'partly_approved') then 'done' when q.status = 'refused' then 'stop' when q.status is not null then 'doing' else 'open' end,
            'fitness', coalesce((select case when g.ok = g.total then 'done' when g.ok > 0 then 'doing' else 'open' end from g where g.case_id = c.id and g.group_code = 'clinical'), 'open'),
            'theatre', case when exists (select 1 from crm.ot_booking o where o.admission_case_id = c.id and o.status <> 'cancelled' and o.deleted_at is null) then 'done' else 'open' end,
            'room', case when exists (select 1 from crm.bed b where b.reserved_case_id = c.id) then 'done' else coalesce((select case when g.ok = g.total then 'done' when g.ok > 0 then 'doing' else 'open' end from g where g.case_id = c.id and g.group_code = 'room'), 'open') end,
            'told', case when exists (select 1 from crm.task t join crm.task_type tt on tt.id = t.task_type_id where tt.code = 'PREOP_CALL' and t.subject_id = c.id and t.status = 'done' and t.deleted_at is null) then 'done'
                         else coalesce((select case when g.ok = g.total then 'done' when g.ok > 0 then 'doing' else 'open' end from g where g.case_id = c.id and g.group_code = 'instructions'), 'open') end),
          'holder', case when h.id is not null then jsonb_build_object('task_id', h.id, 'code', h.code, 'desk', h.desk, 'staff', h.staff, 'since', h.started_at, 'due_at', h.due_at, 'late', (h.due_at < now()) is true, 'detail', h.title, 'mine', crm_private.can_work_task(h.id)) end) as j
      from c join crm.person p on p.id = c.person_id left join crm.consultant co on co.id = c.consultant_id left join crm.procedure pr on pr.id = c.procedure_id left join crm.staff cs on cs.id = c.counsellor_staff_id left join crm.lost_reason lr on lr.id = c.lost_reason_id
      left join lateral (select x.* from crm.estimate x where x.admission_case_id = c.id and x.deleted_at is null limit 1) e on true
      left join lateral (select x.status from crm.insurance_request x where x.admission_case_id = c.id and x.kind = 'preauth' and x.status <> 'withdrawn' and x.deleted_at is null order by x.created_at desc limit 1) q on true
      left join lateral (select t.id, tt.code, r.name as desk, s.full_name as staff, t.started_at, t.due_at, t.title from crm.task t join crm.task_type tt on tt.id = t.task_type_id join crm.role r on r.id = t.owner_role_id left join crm.staff s on s.id = t.owner_staff_id
           where t.person_id = c.person_id and t.status = 'open' and t.deleted_at is null and tt.stop_code = 'surgery' order by t.due_at nulls last limit 1) h on true
      where c.tab = p_tab limit 200) z), '[]'::jsonb))
  into v;
  select array_agg(distinct (x ->> 'person_id')::uuid) into v_people from jsonb_array_elements(v -> 'rows') x;
  perform crm_private.log_list('surgery_patients', v_people, p_centre);
  return v;
end $$;

-- 6. OPD today, and one visit ----------------------------------------------------------------------------------------------------------------------

create or replace function crm_private.opd_board(p_centre uuid, p_consultant uuid default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_centres uuid[] := crm_private.my_centres('opd.view', p_centre); v_own uuid := crm_private.own_consultant_id(); v_today date := crm_private.today_ist(); t0 timestamptz := v_today::timestamp at time zone 'Asia/Kolkata'; v_doc uuid; v jsonb; v_people uuid[];
begin
  if array_length(v_centres, 1) is null then raise exception 'You are not allowed to see the OPD list' using errcode = 'insufficient_privilege'; end if;
  v_doc := coalesce(v_own, p_consultant);
  with v as materialized (
    select x.*, p.full_name, p.health1_id, p.date_of_birth, p.gender, co.full_name as doctor from crm.opd_visit x join crm.person p on p.id = x.person_id and p.deleted_at is null left join crm.consultant co on co.id = x.consultant_id
    where x.centre_id = any (v_centres) and x.deleted_at is null and x.status <> 'cancelled' and (x.visit_date = v_today or (x.visit_date < v_today and x.status <> 'left')) and (v_doc is null or x.consultant_id = v_doc)
  ), a as materialized (
    select x.*, p.full_name, p.health1_id, p.date_of_birth, p.gender, co.full_name as doctor, ty.name as type_name, ty.code as type_code from crm.appointment x join crm.person p on p.id = x.person_id and p.deleted_at is null left join crm.consultant co on co.id = x.consultant_id left join crm.appointment_type ty on ty.id = x.appointment_type_id
    where x.centre_id = any (v_centres) and x.deleted_at is null and x.status = 'booked' and x.slot_start >= t0 and x.slot_start < t0 + interval '1 day' and (v_doc is null or x.consultant_id = v_doc)
  )
  select jsonb_build_object(
    'here', coalesce((select jsonb_agg(z.j order by z.pr desc, z.arrived_at) from (select case when v.status in ('waiting', 'vitals_done') then coalesce(crm_private.loyalty_priority(v.person_id), 0) else 0 end as pr, v.arrived_at,
        jsonb_build_object('id', v.id, 'person_id', v.person_id, 'name', v.full_name, 'h1', v.health1_id, 'age', crm_private.age_of(v.date_of_birth), 'sex', v.gender, 'token', v.token_no, 'doctor', v.doctor, 'status', v.status, 'since', case when v.status = 'consult_done' then v.consult_ended_at when v.status = 'in_consult' then v.called_at else v.arrived_at end,
          'walk_in', v.is_walk_in, 'practice', v.is_training, 'tier', crm_private.card_tier(v.person_id), 'advised', v.outcome_id is not null, 'old', v.visit_date < v_today, 'day', v.visit_date,
          'to_plan', (select count(*) from crm.care_order o where o.opd_visit_id = v.id and o.status = 'advised' and o.planned_on is null and o.deleted_at is null) + (select count(*) from crm.followup_task f where f.opd_visit_id = v.id and f.kind = 'visit' and f.status = 'due' and f.appointment_id is null and f.call_on is null and f.deleted_at is null)) as j
      from v where v.status <> 'left') z), '[]'::jsonb),
    'expected', coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'person_id', a.person_id, 'name', a.full_name, 'h1', a.health1_id, 'age', crm_private.age_of(a.date_of_birth), 'sex', a.gender, 'at', a.slot_start, 'doctor', a.doctor, 'type', a.type_name, 'type_code', a.type_code, 'confirmed', a.confirmed_at is not null, 'practice', a.is_training) order by a.slot_start) from a), '[]'::jsonb),
    'gone', coalesce((select jsonb_agg(jsonb_build_object('id', v.id, 'person_id', v.person_id, 'name', v.full_name, 'h1', v.health1_id, 'token', v.token_no, 'doctor', v.doctor, 'outcome', o.name, 'left_at', v.left_at) order by v.left_at desc) from v left join crm.visit_outcome o on o.id = v.outcome_id where v.status = 'left'), '[]'::jsonb),
    'doctors', coalesce((select jsonb_agg(jsonb_build_object('id', d.id, 'name', d.name, 'n', d.n) order by d.name) from (select y.consultant_id as id, max(y.doctor) as name, count(*) as n from (select consultant_id, doctor from v where status <> 'left' union all select consultant_id, doctor from a) y group by 1) d), '[]'::jsonb))
  into v;
  select array_agg(distinct x) into v_people from (select (e ->> 'person_id')::uuid as x from jsonb_array_elements((v -> 'here') || (v -> 'expected') || (v -> 'gone')) e) y;
  perform crm_private.log_list('opd', v_people, p_centre);
  return v;
end $$;

create or replace function crm_private.opd_page(p_visit uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v crm.opd_visit; pe crm.person; v_own uuid := crm_private.own_consultant_id();
begin
  select * into v from crm.opd_visit where id = p_visit and deleted_at is null;
  if v.id is null or not crm_private.can('opd.view', v.centre_id) or (v_own is not null and v.consultant_id is distinct from v_own) then return null; end if;
  select * into pe from crm.person where id = v.person_id and deleted_at is null;
  if pe.id is null then return null; end if;
  perform crm_private.log_list('opd_visit', array[pe.id], v.centre_id);
  return jsonb_build_object(
    'visit', jsonb_build_object('id', v.id, 'centre_id', v.centre_id, 'token', v.token_no, 'status', v.status, 'day', v.visit_date, 'today', v.visit_date = crm_private.today_ist(), 'walk_in', v.is_walk_in, 'practice', v.is_training, 'consultant_id', v.consultant_id, 'doctor', (select full_name from crm.consultant where id = v.consultant_id),
      'speciality_id', v.speciality_id, 'speciality', (select name from crm.speciality where id = v.speciality_id), 'arrived_at', v.arrived_at, 'vitals_at', v.vitals_at, 'called_at', v.called_at, 'consult_ended_at', v.consult_ended_at, 'left_at', v.left_at, 'appointment_id', v.appointment_id,
      'advised', v.outcome_id is not null, 'outcome', (select name from crm.visit_outcome where id = v.outcome_id), 'advice', v.advice, 'note', v.outcome_note, 'review_on', v.followup_on, 'advised_by', (select full_name from crm.staff where id = v.outcome_by), 'advised_at', v.outcome_at),
    'person', jsonb_build_object('id', pe.id, 'name', pe.full_name, 'h1', pe.health1_id, 'age', crm_private.age_of(pe.date_of_birth), 'sex', pe.gender, 'language', pe.preferred_language, 'tier', crm_private.card_tier(pe.id)),
    'tests', coalesce((select jsonb_agg(jsonb_build_object('id', o.id, 'name', o.test_name, 'kind', o.order_kind, 'item_id', o.test_item_id, 'urgency', o.urgency, 'status', o.status, 'place', o.place, 'planned_on', o.planned_on, 'fasting', coalesce(ti.fasting, false), 'reason', dr.name) order by o.created_at, o.test_name)
      from crm.care_order o left join crm.test_item ti on ti.id = o.test_item_id left join crm.decline_reason dr on dr.id = o.decline_reason_id where o.opd_visit_id = v.id and o.status <> 'cancelled' and o.deleted_at is null), '[]'::jsonb),
    'visits', coalesce((select jsonb_agg(jsonb_build_object('id', f.id, 'step', f.step_code, 'title', f.title, 'status', f.status, 'outcome', f.outcome, 'due_on', f.due_on, 'call_on', f.call_on, 'visit_on', f.visit_on, 'consultant_id', f.consultant_id, 'doctor', co.full_name, 'speciality_id', f.to_speciality_id, 'speciality', sp.name, 'note', f.note,
        'appointment_at', ap.slot_start, 'reason', dr.name) order by f.step_code desc) from crm.followup_task f left join crm.consultant co on co.id = f.consultant_id left join crm.speciality sp on sp.id = f.to_speciality_id left join crm.appointment ap on ap.id = f.appointment_id left join crm.decline_reason dr on dr.id = f.decline_reason_id
      where f.opd_visit_id = v.id and f.step_code in ('REVIEW', 'REFERRAL') and f.deleted_at is null), '[]'::jsonb),
    'case', (select jsonb_build_object('id', c.id, 'what', c.procedure_text, 'urgency', c.urgency, 'counsellor', s.full_name, 'open', c.closed_at is null) from crm.admission_case c left join crm.staff s on s.id = c.counsellor_staff_id where c.opd_visit_id = v.id and c.deleted_at is null order by c.created_at desc limit 1),
    'common_tests', coalesce((select jsonb_agg(jsonb_build_object('id', t.id, 'name', t.name, 'kind', t.order_kind, 'fasting', t.fasting, 'own', t.speciality_id is not null) order by t.speciality_id is null, t.display_order, t.name) from crm.test_item t where t.active and t.deleted_at is null and (t.speciality_id is null or t.speciality_id = v.speciality_id) and (t.centre_id is null or t.centre_id = v.centre_id)), '[]'::jsonb),
    'kinds', (select jsonb_agg(jsonb_build_object('code', k.code, 'name', k.name) order by k.display_order) from crm.order_kind k where k.active and k.deleted_at is null),
    'reasons', (select coalesce(jsonb_agg(jsonb_build_object('code', r.code, 'name', r.name, 'tests', r.for_tests, 'visits', r.for_visits) order by r.display_order), '[]'::jsonb) from crm.decline_reason r where r.active and r.deleted_at is null),
    'doctors', (select coalesce(jsonb_agg(jsonb_build_object('id', d.id, 'name', d.full_name, 'speciality', sp.name, 'speciality_id', d.speciality_id) order by d.full_name), '[]'::jsonb) from crm.consultant d left join crm.speciality sp on sp.id = d.speciality_id where d.active and d.deleted_at is null
        and exists (select 1 from crm.consultant_session cs where cs.consultant_id = d.id and cs.centre_id = v.centre_id and cs.active and cs.deleted_at is null)),
    'before', coalesce((select jsonb_agg(to_jsonb(b)) from (select i.kind, i.what, i.doctor, i.state, i.state_on, i.stop from crm_private.line_item i where i.person_id = pe.id and i.id <> v.id and not exists (select 1 from crm.care_order o where o.id = i.id and o.opd_visit_id = v.id)
        and not exists (select 1 from crm.followup_task f where f.id = i.id and f.opd_visit_id = v.id) and not exists (select 1 from crm.admission_case c where c.id = i.id and c.opd_visit_id = v.id) order by i.late desc, i.since limit 5) b), '[]'::jsonb),
    'can_advise', crm_private.can('opd.outcome', v.centre_id), 'can_manage', crm_private.can('opd.manage', v.centre_id), 'can_plan', crm_private.can_plan(v.centre_id));
end $$;

-- 7. The doctor's day ---------------------------------------------------------------------------------------------------------------------------------

create or replace function crm_private.doctor_day()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_c uuid; v_today date := crm_private.today_ist(); t0 timestamptz := v_today::timestamp at time zone 'Asia/Kolkata'; v jsonb; v_people uuid[];
begin
  select c.id into v_c from crm.consultant c where c.staff_id = crm_private.current_staff_id() and c.deleted_at is null and c.active limit 1;
  if v_c is null then return null; end if;
  v := jsonb_build_object('doctor', (select jsonb_build_object('id', c.id, 'name', c.full_name) from crm.consultant c where c.id = v_c),
    'reports', coalesce((select jsonb_agg(jsonb_build_object('id', o.id, 'person_id', p.id, 'name', p.full_name, 'h1', p.health1_id, 'age', crm_private.age_of(p.date_of_birth), 'sex', p.gender, 'ticket', crm_private.ticket_of(p.id), 'test', o.test_name, 'reported_at', o.reported_at, 'critical', o.is_critical, 'in_bed', exists (select 1 from crm.admission a where a.id = o.admission_id and a.status = 'admitted'),
        'visit_id', o.opd_visit_id) order by o.is_critical desc, o.reported_at) from crm.care_order o join crm.person p on p.id = o.person_id and p.deleted_at is null where o.consultant_id = v_c and o.status = 'reported' and o.deleted_at is null), '[]'::jsonb),
    'opd', coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'person_id', p.id, 'name', p.full_name, 'h1', p.health1_id, 'age', crm_private.age_of(p.date_of_birth), 'sex', p.gender, 'token', x.token_no, 'status', x.status, 'since', case when x.status = 'in_consult' then x.called_at else x.arrived_at end, 'advised', x.outcome_id is not null, 'tier', crm_private.card_tier(p.id))
        order by case x.status when 'in_consult' then 1 when 'vitals_done' then 2 when 'waiting' then 3 else 4 end, x.arrived_at) from crm.opd_visit x join crm.person p on p.id = x.person_id and p.deleted_at is null where x.consultant_id = v_c and x.visit_date = v_today and x.status not in ('left', 'cancelled') and x.deleted_at is null), '[]'::jsonb),
    'seen', (select count(*) from crm.opd_visit x where x.consultant_id = v_c and x.visit_date = v_today and x.status = 'left' and x.deleted_at is null),
    'expected', coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'person_id', p.id, 'name', p.full_name, 'h1', p.health1_id, 'at', a.slot_start, 'type', ty.name, 'type_code', ty.code) order by a.slot_start) from crm.appointment a join crm.person p on p.id = a.person_id and p.deleted_at is null left join crm.appointment_type ty on ty.id = a.appointment_type_id
        where a.consultant_id = v_c and a.status = 'booked' and a.deleted_at is null and a.slot_start >= t0 and a.slot_start < t0 + interval '1 day'), '[]'::jsonb),
    'stays', coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'person_id', p.id, 'name', p.full_name, 'h1', p.health1_id, 'age', crm_private.age_of(p.date_of_birth), 'sex', p.gender, 'ticket', b.code, 'ward', w.name, 'what', c.procedure_text, 'day', v_today - (a.admitted_at at time zone 'Asia/Kolkata')::date + 1, 'home_on', a.expected_discharge_on,
        'no_plan', not exists (select 1 from crm.daily_plan d where d.admission_id = a.id and d.plan_date = v_today and d.deleted_at is null)) order by w.display_order, b.display_order) from crm.admission a join crm.person p on p.id = a.person_id and p.deleted_at is null left join crm.bed b on b.id = a.current_bed_id left join crm.ward w on w.id = b.ward_id left join crm.admission_case c on c.id = a.admission_case_id
        where a.consultant_id = v_c and a.status = 'admitted' and a.deleted_at is null), '[]'::jsonb),
    'theatre', coalesce((select jsonb_agg(jsonb_build_object('id', o.id, 'person_id', p.id, 'name', p.full_name, 'h1', p.health1_id, 'ticket', b.code, 'what', o.procedure_text, 'at', o.slot_start, 'status', o.status, 'theatre', t.name) order by o.slot_start) from crm.ot_booking o join crm.person p on p.id = o.person_id and p.deleted_at is null left join crm.theatre t on t.id = o.theatre_id
        left join crm.admission a on a.id = o.admission_id left join crm.bed b on b.id = a.current_bed_id where o.consultant_id = v_c and o.deleted_at is null and o.status <> 'cancelled' and o.slot_start >= t0 and o.slot_start < t0 + interval '1 day'), '[]'::jsonb),
    'deciding', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'person_id', p.id, 'name', p.full_name, 'h1', p.health1_id, 'what', c.procedure_text, 'planned_on', c.planned_admission_on, 'days', v_today - (c.advised_at at time zone 'Asia/Kolkata')::date) order by c.planned_admission_on nulls last, c.advised_at) from crm.admission_case c join crm.person p on p.id = c.person_id and p.deleted_at is null
        where c.consultant_id = v_c and c.closed_at is null and c.deleted_at is null and not exists (select 1 from crm.admission a where a.admission_case_id = c.id and a.deleted_at is null and a.status <> 'cancelled')), '[]'::jsonb),
    'asked', coalesce((select jsonb_agg(jsonb_build_object('task_id', k.id, 'code', tt.code, 'subject_type', k.subject_type, 'subject_id', k.subject_id, 'person_id', p.id, 'name', p.full_name, 'h1', p.health1_id, 'ticket', crm_private.ticket_of(p.id), 'detail', crm_private.task_detail(tt.code, k.subject_type, k.subject_id, k.person_id, k.title), 'due_at', k.due_at) order by k.due_at)
        from crm.task k join crm.task_type tt on tt.id = k.task_type_id join crm.person p on p.id = k.person_id and p.deleted_at is null where k.owner_staff_id = crm_private.current_staff_id() and k.status = 'open' and k.deleted_at is null and tt.code <> 'TEST_SEE'), '[]'::jsonb)
      || coalesce((select jsonb_agg(jsonb_build_object('task_id', k.id, 'code', tt.code, 'subject_type', k.subject_type, 'subject_id', k.subject_id, 'person_id', p.id, 'name', p.full_name, 'h1', p.health1_id, 'ticket', crm_private.ticket_of(p.id), 'detail', crm_private.task_detail(tt.code, k.subject_type, k.subject_id, k.person_id, k.title), 'due_at', k.due_at) order by k.due_at)
        from crm.task k join crm.task_type tt on tt.id = k.task_type_id and tt.code in ('CROSS_CONSULT', 'SO_OPINION') join crm.person p on p.id = k.person_id and p.deleted_at is null where k.owner_staff_id is null and k.status = 'open' and k.deleted_at is null
          and ((k.subject_type = 'cross_consult' and exists (select 1 from crm.cross_consult x where x.id = k.subject_id and x.to_consultant_id = v_c)) or (k.subject_type = 'second_opinion' and exists (select 1 from crm.second_opinion x where x.id = k.subject_id and x.consultant_id = v_c)))), '[]'::jsonb));
  select array_agg(distinct (e ->> 'person_id')::uuid) into v_people from jsonb_array_elements((v -> 'reports') || (v -> 'opd') || (v -> 'expected') || (v -> 'stays') || (v -> 'theatre') || (v -> 'deciding') || (v -> 'asked')) e;
  perform crm_private.log_list('my_day', v_people, null);
  return v;
end $$;

-- 8. Find a patient, with where they are now ------------------------------------------------------------------------------------------------------------

create or replace function crm_private.patient_find(p_q text, p_centre uuid default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_t text := nullif(btrim(coalesce(p_q, '')), ''); v_m text := crm_private.normalise_mobile(p_q); v_n text := crm_private.normalise_name(p_q); v_ids uuid[]; v_own uuid := crm_private.own_consultant_id(); v jsonb;
begin
  if not crm_private.can_any('person.view') then raise exception 'You are not allowed to see patients' using errcode = 'insufficient_privilege'; end if;
  if v_t is null then
    -- Nothing typed: the patients this person opened last.
    select array_agg(y.person_id order by y.last desc) into v_ids from (select a.person_id, max(a.occurred_at) as last from crm.audit_log a where a.actor_staff_id = crm_private.current_staff_id() and a.table_name = 'person' and a.action = 'read' and a.person_id is not null and a.occurred_at > now() - interval '7 days' group by 1 order by 2 desc limit 10) y;
  else
    if v_t ~ '[0-9]' or length(v_n) < 2 then v_n := null; end if;
    select array_agg(z.id order by z.score desc, z.created_at desc) into v_ids from (
      select p.id, p.created_at, case when v_n is not null then public.similarity(p.name_normalised, v_n) else 1 end as score from crm.person p
      where p.deleted_at is null and p.merged_into_id is null
        and (upper(p.health1_id) = upper(v_t) or p.health1_id = 'H1-' || lpad(v_t, 8, '0')
          or (v_n is not null and (p.name_normalised like '%' || v_n || '%' or public.similarity(p.name_normalised, v_n) >= 0.45))
          or (v_m is not null and exists (select 1 from crm.person_contact c where c.person_id = p.id and c.kind = 'mobile' and c.value = v_m and c.deleted_at is null))
          or (v_t ~ '^[0-9]{4}$' and p.mobile_masked = 'XXXXXX' || v_t))
        and (v_own is null or crm_private.is_own_patient(p.id))
      order by 3 desc, p.created_at desc limit 30) z;
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('person_id', p.id, 'name', p.full_name, 'h1', p.health1_id, 'age', crm_private.age_of(p.date_of_birth), 'sex', p.gender, 'city', p.city, 'mobile_masked', p.mobile_masked, 'practice', p.is_training, 'ticket', crm_private.ticket_of(p.id),
      'now', (select jsonb_build_object('stop', s.name, 'kind', i.kind, 'state', i.state, 'state_on', i.state_on, 'doctor', i.doctor, 'desk', i.desk, 'late', i.late or i.nobody) from crm_private.line_item i join crm.line_stop s on s.code = i.stop where i.person_id = p.id
              order by i.later, (i.stop in ('opd', 'bed', 'theatre', 'home')) desc, i.late desc, i.due_at nulls last limit 1)) order by x.ord), '[]'::jsonb)
  into v from unnest(coalesce(v_ids, '{}')) with ordinality x(id, ord) join crm.person p on p.id = x.id and p.deleted_at is null and (v_own is null or crm_private.is_own_patient(p.id));
  perform crm_private.log_list('patient_search', v_ids, p_centre);
  return jsonb_build_object('rows', v, 'recent', v_t is null);
end $$;

-- 9. Where we lose patients --------------------------------------------------------------------------------------------------------------------------------

-- One row per thing that was started in the period, and how it ended. Every number on the screen counts these rows, so it always matches its list.
create or replace function crm_private.leak_rows(p_centres uuid[], p_from date, p_to date)
returns table (link text, part text, person_id uuid, item_id uuid, kind text, what text, doctor text, on_day date, reason text)
language sql stable security definer set search_path = '' as $$
  with b as (select p_from::timestamp at time zone 'Asia/Kolkata' as t0, (p_to + 1)::timestamp at time zone 'Asia/Kolkata' as t1)
  select 'enquiry', case when exists (select 1 from crm.appointment a where a.person_id = l.person_id and a.deleted_at is null and a.created_at >= l.created_at) or exists (select 1 from crm.opd_visit v where v.person_id = l.person_id and v.deleted_at is null and v.status <> 'cancelled' and v.created_at >= l.created_at) then 'done'
      when l.closed_at is not null then 'lost' else 'open' end, l.person_id, l.id, 'lead', coalesce(left(nullif(btrim(l.concern_text), ''), 80), sp.name), null::text, (l.created_at at time zone 'Asia/Kolkata')::date, lr.name
  from b, crm.lead l left join crm.speciality sp on sp.id = l.speciality_id left join crm.lost_reason lr on lr.id = l.lost_reason_id where l.centre_id = any (p_centres) and l.deleted_at is null and not l.is_training and l.created_at >= b.t0 and l.created_at < b.t1
  union all
  select 'appointment', case a.status when 'arrived' then 'done' when 'completed' then 'done' when 'booked' then 'open' else 'lost' end, a.person_id, a.id, 'appointment', ty.name, co.full_name, (a.slot_start at time zone 'Asia/Kolkata')::date,
    case a.status when 'no_show' then 'Did not come' when 'cancelled' then coalesce(lr.name, 'Cancelled') end
  from b, crm.appointment a left join crm.consultant co on co.id = a.consultant_id left join crm.appointment_type ty on ty.id = a.appointment_type_id left join crm.lost_reason lr on lr.id = a.cancel_reason_id
  where a.centre_id = any (p_centres) and a.deleted_at is null and not a.is_training and a.slot_start >= b.t0 and a.slot_start < least(b.t1, now())
  union all
  select 'tests', case when o.status = 'declined' then 'lost' when o.place = 'outside' and o.status in ('reported', 'seen', 'closed') then 'elsewhere' when o.status in ('taken', 'reported', 'seen', 'closed') then 'done' else 'open' end,
    o.person_id, o.id, 'order', o.test_name, co.full_name, (o.created_at at time zone 'Asia/Kolkata')::date, dr.name
  from b, crm.care_order o left join crm.consultant co on co.id = o.consultant_id left join crm.decline_reason dr on dr.id = o.decline_reason_id
  where o.centre_id = any (p_centres) and o.deleted_at is null and not o.is_training and o.status <> 'cancelled' and o.created_at >= b.t0 and o.created_at < b.t1
  union all
  select 'surgery', case when exists (select 1 from crm.admission ad where ad.admission_case_id = c.id and ad.deleted_at is null and ad.status <> 'cancelled') then 'done' when lr.code = 'CASE_OTHER_HOSPITAL' then 'elsewhere' when c.closed_at is not null then 'lost' else 'open' end,
    c.person_id, c.id, 'case', coalesce(nullif(c.procedure_text, ''), 'Admission'), co.full_name, (c.advised_at at time zone 'Asia/Kolkata')::date, lr.name
  from b, crm.admission_case c left join crm.consultant co on co.id = c.consultant_id left join crm.lost_reason lr on lr.id = c.lost_reason_id where c.centre_id = any (p_centres) and c.deleted_at is null and not c.is_training and c.advised_at >= b.t0 and c.advised_at < b.t1
  union all
  select 'visits', case f.status when 'done' then 'done' when 'cancelled' then 'lost' when 'missed' then 'lost' else 'open' end, f.person_id, f.id, case f.step_code when 'REVIEW' then 'review' else 'referral' end, null, coalesce(co.full_name, sp.name), f.due_on, dr.name
  from b, crm.followup_task f left join crm.consultant co on co.id = f.consultant_id left join crm.speciality sp on sp.id = f.to_speciality_id left join crm.decline_reason dr on dr.id = f.decline_reason_id
  where f.centre_id = any (p_centres) and f.deleted_at is null and not f.is_training and f.step_code in ('REVIEW', 'REFERRAL') and f.created_at >= b.t0 and f.created_at < b.t1
  union all
  select 'calls', case f.status when 'done' then 'done' when 'due' then 'open' else 'lost' end, f.person_id, f.id, 'followup', f.title, co.full_name, f.due_on, case when f.status = 'missed' then 'Could not be reached' when f.status = 'cancelled' then 'Not needed or refused' end
  from crm.followup_task f left join crm.consultant co on co.id = f.consultant_id
  where f.centre_id = any (p_centres) and f.deleted_at is null and not f.is_training and f.step_code not in ('REVIEW', 'REFERRAL') and f.due_on between p_from and least(p_to, crm_private.today_ist())
$$;

create or replace function crm_private.leaks(p_from date, p_to date, p_centre uuid default null, p_link text default null, p_part text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_centres uuid[] := crm_private.my_centres('leak.view', p_centre); v jsonb; v_people uuid[]; v_link text := nullif(p_link, ''); v_part text := coalesce(nullif(p_part, ''), 'open');
begin
  if array_length(v_centres, 1) is null then raise exception 'You are not allowed to see this report' using errcode = 'insufficient_privilege'; end if;
  if p_from is null or p_to is null or p_to < p_from or p_to - p_from > 400 then raise exception 'Pick a period of up to a year' using errcode = 'check_violation'; end if;
  with r as materialized (select x.* from crm_private.leak_rows(v_centres, p_from, p_to) x join crm.person p on p.id = x.person_id and p.deleted_at is null)
  select jsonb_build_object(
    'links', (select jsonb_agg(jsonb_build_object('link', k.link, 'total', (select count(*) from r where r.link = k.link), 'done', (select count(*) from r where r.link = k.link and r.part = 'done'), 'elsewhere', (select count(*) from r where r.link = k.link and r.part = 'elsewhere'),
        'lost', (select count(*) from r where r.link = k.link and r.part = 'lost'), 'open', (select count(*) from r where r.link = k.link and r.part = 'open'),
        'reasons', coalesce((select jsonb_agg(jsonb_build_object('name', q.reason, 'n', q.n) order by q.n desc) from (select r.reason, count(*) as n from r where r.link = k.link and r.part in ('lost', 'elsewhere') and r.reason is not null group by 1 order by 2 desc limit case when v_link is null then 3 else 12 end) q), '[]'::jsonb)) order by k.ord)
      from unnest(array['enquiry', 'appointment', 'tests', 'surgery', 'visits', 'calls']) with ordinality k(link, ord)),
    'doctors', case when v_link is null then null else coalesce((select jsonb_agg(jsonb_build_object('name', d.doctor, 'total', d.total, 'done', d.done, 'lost', d.lost, 'open', d.open) order by d.total desc) from (select r.doctor, count(*) as total, count(*) filter (where r.part = 'done') as done, count(*) filter (where r.part in ('lost', 'elsewhere')) as lost, count(*) filter (where r.part = 'open') as open from r where r.link = v_link and r.doctor is not null group by 1 order by 2 desc limit 20) d), '[]'::jsonb) end,
    'rows', case when v_link is null then null else coalesce((select jsonb_agg(z.j) from (select jsonb_build_object('person_id', p.id, 'name', p.full_name, 'h1', p.health1_id, 'age', crm_private.age_of(p.date_of_birth), 'sex', p.gender, 'kind', r.kind, 'id', r.item_id, 'what', r.what, 'doctor', r.doctor, 'on', r.on_day, 'reason', r.reason) as j
        from r join crm.person p on p.id = r.person_id where r.link = v_link and r.part = v_part order by r.on_day desc limit 200) z), '[]'::jsonb) end)
  into v;
  if v_link is not null then
    select array_agg(distinct (x ->> 'person_id')::uuid) into v_people from jsonb_array_elements(v -> 'rows') x;
    perform crm_private.log_list('where_we_lose', v_people, p_centre);
  end if;
  return v;
end $$;

-- 10. Wrappers and rights ------------------------------------------------------------------------------------------------------------------------------------

create or replace function crm.desk_options(p_centre uuid) returns jsonb language sql stable set search_path = '' as $$ select crm_private.desk_options(p_centre) $$;
create or replace function crm.tests_board(p_centre uuid, p_tab text) returns jsonb language sql set search_path = '' as $$ select crm_private.tests_board(p_centre, p_tab) $$;
create or replace function crm.surgery_board(p_centre uuid, p_tab text) returns jsonb language sql set search_path = '' as $$ select crm_private.surgery_board(p_centre, p_tab) $$;
create or replace function crm.opd_board(p_centre uuid, p_consultant uuid default null) returns jsonb language sql set search_path = '' as $$ select crm_private.opd_board(p_centre, p_consultant) $$;
create or replace function crm.opd_page(p_visit uuid) returns jsonb language sql set search_path = '' as $$ select crm_private.opd_page(p_visit) $$;
create or replace function crm.doctor_day() returns jsonb language sql set search_path = '' as $$ select crm_private.doctor_day() $$;
create or replace function crm.patient_find(p_q text, p_centre uuid default null) returns jsonb language sql set search_path = '' as $$ select crm_private.patient_find(p_q, p_centre) $$;
create or replace function crm.leaks(p_from date, p_to date, p_centre uuid default null, p_link text default null, p_part text default null) returns jsonb language sql set search_path = '' as $$ select crm_private.leaks(p_from, p_to, p_centre, p_link, p_part) $$;

do $$ declare f record; begin
  for f in select p.oid::regprocedure as sig, p.proname, n.nspname from pg_catalog.pg_proc p join pg_catalog.pg_namespace n on n.oid = p.pronamespace
           where n.nspname in ('crm', 'crm_private') and p.proname in ('checklist_tasks_off', 'event_tidy', 'mobiles_of', 'card_tier', 'desk_options', 'tests_board', 'surgery_board', 'opd_board', 'opd_page', 'doctor_day', 'patient_find', 'leak_rows', 'leaks', 'patient_page', 'call_card') loop
    execute format('revoke execute on function %s from public, anon, authenticated', f.sig);
    execute format('grant execute on function %s to service_role', f.sig);
    if f.proname in ('desk_options', 'tests_board', 'surgery_board', 'opd_board', 'opd_page', 'doctor_day', 'patient_find', 'leaks', 'patient_page', 'call_card') then execute format('grant execute on function %s to authenticated', f.sig); end if;
  end loop;
end $$;
