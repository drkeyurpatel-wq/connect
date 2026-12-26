-- 0124: what one desk finishes shows up at the next desk by itself.
--   1. The six marks of a surgery patient (cost, insurance, fitness, theatre, room, told) are worked out in one place: crm_private.case_ticks.
--   2. crm.papers_page: the papers before an admission in one call, with the place where each one is really done.
--   3. crm.surgery_needs: surgery patients with a date that still need a theatre slot, an insurance request or a bed. Shown first on those desks' screens.
--   4. crm.ot_details: anaesthetist, implant and equipment can be filled in after the booking.
--   5. A mark a person sets by hand is never taken back by the app.
-- Rollback: put back case_page, surgery_board, checklist_item_set, task_detail and desk_numbers from migrations 0113 to 0123; the new functions can stay unused.

-- 1. The six marks of a surgery patient, worked out in one place for the list and for the page.
create or replace function crm_private.case_ticks(p_case uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  with c as (select k.payer_type, k.planned_admission_on from crm.admission_case k where k.id = p_case),
  i as (select ci.group_code, ci.status, x.auto_code from crm.checklist_instance n join crm.checklist_item ci on ci.checklist_instance_id = n.id and ci.deleted_at is null left join crm.checklist_item_template x on x.id = ci.item_template_id
        where n.admission_case_id = p_case and n.deleted_at is null),
  f as (select count(*) as total, count(*) filter (where status in ('done', 'waived')) as ok, count(*) filter (where status = 'blocked') as stuck from i where group_code = 'clinical'),
  o as (select b.slot_start from crm.ot_booking b where b.admission_case_id = p_case and b.status <> 'cancelled' and b.deleted_at is null order by b.slot_start desc limit 1),
  q as (select r.status from crm.insurance_request r where r.admission_case_id = p_case and r.kind = 'preauth' and r.status <> 'withdrawn' and r.deleted_at is null order by r.created_at desc limit 1),
  e as (select t.latest_version_no, t.accepted_version_no from crm.estimate t where t.admission_case_id = p_case and t.deleted_at is null limit 1),
  hand as (select auto_code, status from i where auto_code in ('THEATRE_BOOKED', 'BED_HELD', 'PATIENT_TOLD', 'APPROVAL_RECEIVED', 'COST_ACCEPTED') and status in ('done', 'waived'))
  select jsonb_build_object(
    'estimate', case when (select e.latest_version_no > 0 and e.accepted_version_no = e.latest_version_no from e) or exists (select 1 from hand where auto_code = 'COST_ACCEPTED') then 'done' when (select e.latest_version_no > 0 from e) then 'doing' else 'open' end,
    'insurance', case when (select payer_type from c) = 'cash' then 'na' when (select status from q) in ('approved', 'partly_approved') then 'done' when (select status from q) = 'refused' then 'stop' when (select status from q) in ('sent', 'query') then 'doing'
                      when exists (select 1 from hand where auto_code = 'APPROVAL_RECEIVED' and status = 'done') then 'done' when exists (select 1 from hand where auto_code = 'APPROVAL_RECEIVED') then 'na' else 'open' end,
    'fitness', (select case when total = 0 then 'open' when stuck > 0 then 'stop' when ok = total then 'done' when ok > 0 then 'doing' else 'open' end from f),
    'theatre', case when exists (select 1 from o) then case when (select o.slot_start from o) < (select c.planned_admission_on::timestamp at time zone 'Asia/Kolkata' from c) then 'doing' else 'done' end
                    when exists (select 1 from hand where auto_code = 'THEATRE_BOOKED' and status = 'done') then 'done' when exists (select 1 from hand where auto_code = 'THEATRE_BOOKED') then 'na' else 'open' end,
    'room', case when exists (select 1 from crm.bed b where b.reserved_case_id = p_case) or exists (select 1 from crm.admission a where a.admission_case_id = p_case and a.deleted_at is null and a.current_bed_id is not null) then 'done'
                 when exists (select 1 from hand where auto_code = 'BED_HELD' and status = 'done') then 'done' when exists (select 1 from hand where auto_code = 'BED_HELD') then 'na' else 'open' end,
    'told', case when crm_private.case_told(p_case) or exists (select 1 from hand where auto_code = 'PATIENT_TOLD') then 'done' else 'open' end);
$$;

-- 2. The papers of one patient: how many are ready, and which desk still has how many.
create or replace function crm_private.case_papers(p_case uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  with i as (select ci.status, ci.due_at, ci.owner_role_id from crm.checklist_instance n join crm.checklist_item ci on ci.checklist_instance_id = n.id and ci.deleted_at is null where n.admission_case_id = p_case and n.deleted_at is null)
  select case when exists (select 1 from i) then jsonb_build_object('total', (select count(*) from i), 'ok', (select count(*) from i where status in ('done', 'waived')), 'late', (select count(*) from i where status = 'pending' and due_at < now()), 'stuck', (select count(*) from i where status = 'blocked'),
    'desks', coalesce((select jsonb_agg(jsonb_build_object('role_id', d.owner_role_id, 'desk', r.name, 'n', d.n, 'late', d.late, 'due_at', d.due_at) order by d.due_at, r.name)
      from (select owner_role_id, count(*) as n, count(*) filter (where due_at < now()) as late, min(due_at) as due_at from i where status in ('pending', 'blocked') group by 1) d join crm.role r on r.id = d.owner_role_id), '[]'::jsonb)) end;
$$;

-- 3. The papers page in one call: the patient, every paper, and where each one is really done.
create or replace function crm_private.papers_page(p_case uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare c crm.admission_case; pe crm.person; v_own uuid := crm_private.own_consultant_id(); v_view boolean; v_work boolean; a crm.admission;
begin
  select * into c from crm.admission_case where id = p_case and deleted_at is null;
  if c.id is null then return null; end if;
  v_view := crm_private.can('case.view', c.centre_id); v_work := crm_private.can('checklist.work', c.centre_id);
  if not (v_view or v_work) or (v_own is not null and c.consultant_id is distinct from v_own) then return null; end if;
  select * into pe from crm.person where id = c.person_id;
  select * into a from crm.admission x where x.admission_case_id = c.id and x.deleted_at is null and x.status <> 'cancelled' order by x.created_at desc limit 1;
  perform crm_private.log_list('papers', array[c.person_id], c.centre_id);
  return jsonb_build_object(
    'case', jsonb_build_object('id', c.id, 'person_id', c.person_id, 'name', pe.full_name, 'h1', pe.health1_id, 'age', crm_private.age_of(pe.date_of_birth), 'sex', pe.gender, 'practice', c.is_training,
      'what', coalesce(nullif(c.procedure_text, ''), (select p.name from crm.procedure p where p.id = c.procedure_id)), 'doctor', (select d.full_name from crm.consultant d where d.id = c.consultant_id), 'planned_on', c.planned_admission_on, 'lost', c.lost_reason_id is not null, 'stay_id', a.id, 'stay', a.status),
    'papers', crm_private.case_papers(c.id),
    'items', coalesce((select jsonb_agg(jsonb_build_object('id', ci.id, 'group', ci.group_code, 'name', ci.name, 'role_id', ci.owner_role_id, 'desk', r.name, 'due_at', ci.due_at, 'status', ci.status, 'note', ci.note, 'done_at', ci.done_at, 'by', s.full_name, 'by_app', ci.by_app,
        'late', ci.status = 'pending' and ci.due_at <= now(), 'auto', x.auto_code) order by ci.display_order, ci.name)
      from crm.checklist_instance n join crm.checklist_item ci on ci.checklist_instance_id = n.id and ci.deleted_at is null join crm.role r on r.id = ci.owner_role_id left join crm.staff s on s.id = ci.done_by left join crm.checklist_item_template x on x.id = ci.item_template_id
      where n.admission_case_id = c.id and n.deleted_at is null), '[]'::jsonb),
    'places', jsonb_build_object(
      'theatre', (select o.id from crm.ot_booking o where o.admission_case_id = c.id and o.status <> 'cancelled' and o.deleted_at is null order by o.slot_start desc limit 1),
      'insurance', case when crm_private.can('cashless.view', c.centre_id) then (select q.id from crm.insurance_request q where q.admission_case_id = c.id and q.kind = 'preauth' and q.status <> 'withdrawn' and q.deleted_at is null order by q.created_at desc limit 1) end,
      'call', (select t.id from crm.task t join crm.task_type tt on tt.id = t.task_type_id where tt.code = 'PREOP_CALL' and t.subject_id = c.id and t.status = 'open' and t.deleted_at is null limit 1)),
    'can', jsonb_build_object('work', v_work and c.lost_reason_id is null, 'view', v_view, 'case', crm_private.can('case.work', c.centre_id), 'theatre', crm_private.can('ot.manage', c.centre_id), 'insure', crm_private.can('cashless.manage', c.centre_id), 'bed', crm_private.can('bed.manage', c.centre_id),
      'admit', crm_private.can('admission.manage', c.centre_id)));
end $$;
create or replace function crm.papers_page(p_case uuid) returns jsonb language sql set search_path = '' as $$ select crm_private.papers_page(p_case) $$;

-- 4. What the desk before has handed over and this desk has not started: operations to book, insurers to ask, beds to keep.
create or replace function crm_private.surgery_needs(p_what text, p_centre uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_perm text := case p_what when 'theatre' then 'ot.view' when 'insurance' then 'cashless.view' when 'bed' then 'bed.view' end; v_code text := case p_what when 'theatre' then 'THEATRE_BOOKED' when 'insurance' then 'APPROVAL_ASKED' when 'bed' then 'BED_HELD' end;
  v_centres uuid[]; v_own uuid := crm_private.own_consultant_id(); v jsonb; v_today date := crm_private.today_ist(); v_people uuid[];
begin
  if v_perm is null then return '[]'::jsonb; end if;
  v_centres := crm_private.my_centres(v_perm, p_centre);
  select coalesce(jsonb_agg(jsonb_build_object('id', k.id, 'person_id', p.id, 'name', p.full_name, 'h1', p.health1_id, 'age', crm_private.age_of(p.date_of_birth), 'sex', p.gender, 'what', coalesce(nullif(k.procedure_text, ''), pr.name), 'doctor', d.full_name, 'urgency', k.urgency,
      'planned_on', k.planned_admission_on, 'room_type', k.room_type, 'bed', (select b.code from crm.admission a join crm.bed b on b.id = a.current_bed_id where a.admission_case_id = k.id and a.deleted_at is null and a.status in ('arrived', 'admitted') limit 1), 'practice', k.is_training)
      order by k.planned_admission_on, p.full_name), '[]'::jsonb), array_agg(p.id) into v, v_people
  from (select x.*, (select a.status from crm.admission a where a.admission_case_id = x.id and a.deleted_at is null and a.status <> 'cancelled' order by a.created_at desc limit 1) as stay from crm.admission_case x
        where x.centre_id = any (v_centres) and x.closed_at is null and x.deleted_at is null and x.planned_admission_on is not null and x.planned_admission_on > v_today - 60 and (v_own is null or x.consultant_id = v_own)) k
  join crm.person p on p.id = k.person_id and p.deleted_at is null left join crm.procedure pr on pr.id = k.procedure_id left join crm.consultant d on d.id = k.consultant_id
  where k.stay is distinct from 'discharged' and (k.planned_admission_on >= v_today or k.stay in ('arrived', 'admitted'))
    and not exists (select 1 from crm.checklist_instance n join crm.checklist_item ci on ci.checklist_instance_id = n.id and ci.deleted_at is null and ci.status in ('done', 'waived') join crm.checklist_item_template t on t.id = ci.item_template_id and t.auto_code = v_code
                    where n.admission_case_id = k.id and n.deleted_at is null)
    and case p_what when 'theatre' then not exists (select 1 from crm.ot_booking o where o.admission_case_id = k.id and o.status <> 'cancelled' and o.deleted_at is null)
                    when 'insurance' then k.payer_type is not null and k.payer_type <> 'cash' and not exists (select 1 from crm.insurance_request q where q.admission_case_id = k.id and q.kind = 'preauth' and q.status <> 'withdrawn' and q.deleted_at is null)
                    else k.stay is null and k.planned_admission_on <= v_today + 3 and not exists (select 1 from crm.bed b where b.reserved_case_id = k.id) end;
  perform crm_private.log_list('surgery_needs', v_people, p_centre);
  return v;
end $$;
create or replace function crm.surgery_needs(p_what text, p_centre uuid) returns jsonb language sql set search_path = '' as $$ select crm_private.surgery_needs(p_what, p_centre) $$;

-- 5. The theatre desk adds the anaesthetist, the implant and the equipment after the booking too.
create or replace function crm_private.ot_details(p_booking uuid, p jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare b crm.ot_booking;
begin
  select * into b from crm.ot_booking where id = p_booking and deleted_at is null for update;
  if b.id is null then raise exception 'Operation not found' using errcode = 'check_violation'; end if;
  if not crm_private.can('ot.manage', b.centre_id) then raise exception 'You are not allowed to change operations at this centre' using errcode = 'insufficient_privilege'; end if;
  if b.status in ('out', 'cancelled') then raise exception 'This operation is over' using errcode = 'check_violation'; end if;
  update crm.ot_booking set anaesthetist = left(nullif(btrim(coalesce(p ->> 'anaesthetist', '')), ''), 120), equipment = left(nullif(btrim(coalesce(p ->> 'equipment', '')), ''), 200), implant_ready = nullif(p ->> 'implant_ready', '')::boolean where id = b.id;
  perform crm_private.write_event('ot.details.changed', b.centre_id, 'ot_booking', b.id, jsonb_build_object('ot_booking_id', b.id, 'implant_ready', nullif(p ->> 'implant_ready', '')::boolean), b.person_id, (select health1_id from crm.person where id = b.person_id),
    null, null, null, 'screen', null, null, null, b.consultant_id);
end $$;
create or replace function crm.ot_details(p_booking uuid, p jsonb) returns void language sql set search_path = '' as $$ select crm_private.ot_details(p_booking, p) $$;

-- 6. Small changes to what is there.
do $$
declare v_def text; v_new text; v_from int; v_to int;
begin
  v_def := pg_get_functiondef('crm_private.case_page'::regproc);
  v_from := position('  v_ticks := jsonb_build_object(' in v_def); v_to := position('  perform crm_private.log_list(''surgery_patient''' in v_def);
  if v_from = 0 or v_to < v_from then raise exception 'case_page is not what this migration expects (marks)'; end if;
  v_new := left(v_def, v_from - 1) || '  v_ticks := crm_private.case_ticks(c.id);' || E'\n' || substr(v_def, v_to);
  v_def := v_new;
  v_new := replace(v_new, '''ticks'', v_ticks, ''groups'', v_groups,', '''ticks'', v_ticks, ''groups'', v_groups, ''papers'', crm_private.case_papers(c.id),');
  v_new := replace(v_new, '''code'', t.code, ''subject_id'', t.subject_id, ''name'', t.type_name', '''code'', t.code, ''subject_type'', t.subject_type, ''subject_id'', t.subject_id, ''name'', t.type_name');
  v_new := replace(v_new, 'select k.id, k.subject_id, k.title,', 'select k.id, k.subject_type, k.subject_id, k.title,');
  v_new := replace(v_new, 'and tt.stop_code = ''surgery'' order by k.due_at nulls last limit 40', 'and tt.stop_code = ''surgery'' and tt.code <> ''CHECKLIST_ITEM'' order by k.due_at nulls last limit 40');
  if v_new not like '%case_papers(c.id)%' or v_new not like '%tt.code <> ''CHECKLIST_ITEM''%' or v_new not like '%k.id, k.subject_type, k.subject_id%' or v_new not like '%''subject_type'', t.subject_type%' then raise exception 'case_page is not what this migration expects (papers)'; end if;
  execute v_new;

  v_def := pg_get_functiondef('crm_private.surgery_board'::regproc);
  v_from := position('          ''ticks'', jsonb_build_object(' in v_def); v_to := position('          ''holder'', case when h.id' in v_def);
  if v_from = 0 or v_to < v_from then raise exception 'surgery_board is not what this migration expects (marks)'; end if;
  v_new := left(v_def, v_from - 1) || '          ''ticks'', crm_private.case_ticks(c.id),' || E'\n' || '          ''papers'', (select jsonb_build_object(''total'', sum(g.total), ''ok'', sum(g.ok)) from g where g.case_id = c.id having sum(g.total) > 0),' || E'\n' || substr(v_def, v_to);
  v_def := v_new;
  v_new := replace(v_new, '''code'', h.code, ''subject_id'', h.subject_id', '''code'', h.code, ''subject_type'', h.subject_type, ''subject_id'', h.subject_id');
  v_new := replace(v_new, 'select t.id, t.subject_id, tt.code,', 'select t.id, t.subject_type, t.subject_id, tt.code,');
  if v_new not like '%''subject_type'', h.subject_type%' or v_new not like '%select t.id, t.subject_type, t.subject_id%' then raise exception 'surgery_board is not what this migration expects (holder)'; end if;
  execute v_new;

  -- What a person says about a paper stands; the app only takes back its own marks.
  v_def := pg_get_functiondef('crm_private.checklist_item_set'::regproc);
  v_new := replace(v_def, 'update crm.checklist_item set status = p_status, note =', 'update crm.checklist_item set status = p_status, by_app = false, note =');
  if v_new = v_def then raise exception 'checklist_item_set is not what this migration expects'; end if;
  execute v_new;

  -- A date that has to move says so on the list.
  v_def := pg_get_functiondef('crm_private.task_detail'::regproc);
  v_new := replace(v_def, 'if p_code = ''TEST_CALL'' then', 'if p_code in (''SURGERY_REDATE'', ''ADMIT_MISSED'') and p_title is not null then return p_title;' || E'\n  elsif p_code = ''TEST_CALL'' then');
  if v_new = v_def then raise exception 'task_detail is not what this migration expects'; end if;
  execute v_new;

  v_def := pg_get_functiondef('crm_private.desk_numbers'::regproc);
  v_new := replace(v_def, 'jsonb_build_object(''key'', ''ot_now'', ''n'', b));', 'jsonb_build_object(''key'', ''ot_now'', ''n'', b), jsonb_build_object(''key'', ''ot_to_book'', ''n'', crm_private.surgery_needs_count(''theatre'', p_centres)));');
  v_new := replace(v_new, 'jsonb_build_object(''key'', ''ins_with_them'', ''n'', b));', 'jsonb_build_object(''key'', ''ins_with_them'', ''n'', b), jsonb_build_object(''key'', ''ins_to_start'', ''n'', crm_private.surgery_needs_count(''insurance'', p_centres)));');
  if v_new not like '%ot_to_book%' or v_new not like '%ins_to_start%' then raise exception 'desk_numbers is not what this migration expects'; end if;
  execute v_new;
end $$;

create or replace function crm_private.surgery_needs_count(p_what text, p_centres uuid[]) returns int
language sql stable security definer set search_path = '' as $$
  select count(*)::int from crm.admission_case k
  where k.centre_id = any (p_centres) and k.closed_at is null and k.deleted_at is null and not k.is_training and k.planned_admission_on is not null and k.planned_admission_on > crm_private.today_ist() - 60
    and not exists (select 1 from crm.admission a where a.admission_case_id = k.id and a.deleted_at is null and a.status = 'discharged')
    and (k.planned_admission_on >= crm_private.today_ist() or exists (select 1 from crm.admission a where a.admission_case_id = k.id and a.deleted_at is null and a.status in ('arrived', 'admitted')))
    and not exists (select 1 from crm.checklist_instance n join crm.checklist_item ci on ci.checklist_instance_id = n.id and ci.deleted_at is null and ci.status in ('done', 'waived') join crm.checklist_item_template t on t.id = ci.item_template_id
                      and t.auto_code = case p_what when 'theatre' then 'THEATRE_BOOKED' else 'APPROVAL_ASKED' end where n.admission_case_id = k.id and n.deleted_at is null)
    and case p_what when 'theatre' then not exists (select 1 from crm.ot_booking o where o.admission_case_id = k.id and o.status <> 'cancelled' and o.deleted_at is null)
                    else k.payer_type is not null and k.payer_type <> 'cash' and not exists (select 1 from crm.insurance_request q where q.admission_case_id = k.id and q.kind = 'preauth' and q.status <> 'withdrawn' and q.deleted_at is null) end;
$$;

revoke execute on function crm_private.case_ticks(uuid), crm_private.case_papers(uuid), crm_private.surgery_needs_count(text, uuid[]) from public, anon, authenticated;
revoke execute on function crm_private.papers_page(uuid), crm.papers_page(uuid), crm_private.surgery_needs(text, uuid), crm.surgery_needs(text, uuid), crm_private.ot_details(uuid, jsonb), crm.ot_details(uuid, jsonb) from public, anon;
grant execute on function crm_private.papers_page(uuid), crm.papers_page(uuid), crm_private.surgery_needs(text, uuid), crm.surgery_needs(text, uuid), crm_private.ot_details(uuid, jsonb), crm.ot_details(uuid, jsonb) to authenticated, service_role;
