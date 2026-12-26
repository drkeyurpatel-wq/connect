-- 0146 One row for each patient on a desk's list
-- When an admission date is fixed, a desk gets three to six papers for that patient. My work showed each of them as a row: the same patient six times, "6 to do"
-- for one patient, and the amount counted six times. A row of a colleague's part could also open as "finished".
--   1. crm_private.queue: My work has one row for each patient, with the step that matters most and the number of steps. All counts are patients. A row opens its
--      step, so every desk can open every row it is shown. The search of all lists finds an insurer by name.
--   2. crm_private.pulse: the number beside My work counts patients too.
--   3. crm_private.side: the panel says everything this desk has to do for the patient, papers with what ticks them; after a step is saved it says with which
--      doctor, on which day and at what time the patient's next thing is, and after a check-in the token.
--      Advice to call the patient shows only to desks that may see phone numbers (new setting risk_rule.for_callers).
--      Papers of a patient who is already in a bed say what the patient is treated for and by whom, from the stay.
--   4. crm_private.tasks_give: giving a patient to a colleague gives all the steps, so the limit counts more steps.
--   5. crm_private.side_more: an insurance request says which insurer, their number and what was approved, so the answer is recorded beside the list.
--      crm.insurance_ask_form: what a new request starts with (insurers, the patient's own one, the cost the family agreed to).
-- Touches nothing in public. Rollback: apply queue, pulse, side, side_more and tasks_give from 0129 to 0145 again; paper_places and insurance_ask_form can stay.

-- "Call today and ask what holds the family back" is no advice for a desk that does not call patients. The setting says which rules need a call.
alter table crm.risk_rule add column if not exists for_callers boolean not null default false;
comment on column crm.risk_rule.for_callers is 'What to do about it is a call to the patient: shown only to desks that may see phone numbers.';
update crm.risk_rule set for_callers = true where not for_callers and advice is not null
  and code in ('BOOKED_LONG', 'COST_NOT_TOLD', 'DATE_PASSED', 'FAR', 'HIGH_COST', 'INSURER_NO', 'MISSED_BEFORE', 'MOVED', 'NOT_CALLED', 'NO_ANSWER', 'NO_CONTACT', 'TEST_NOT_DONE', 'THINKING', 'UNCONFIRMED');

create or replace function crm_private.paper_places(c crm.admission_case) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('case', jsonb_build_object('id', c.id),
    'team', case when crm_private.can('ot.manage', c.centre_id) then (select jsonb_agg(z.anaesthetist) from (select b.anaesthetist from crm.ot_booking b where b.centre_id = c.centre_id and b.deleted_at is null and btrim(coalesce(b.anaesthetist, '')) like '% %' and b.slot_start > now() - interval '180 days' group by 1 order by count(*) desc limit 20) z) end,
    'places', jsonb_build_object(
      'theatre', (select o.id from crm.ot_booking o where o.admission_case_id = c.id and o.status <> 'cancelled' and o.deleted_at is null order by o.slot_start desc limit 1),
      'insurance', case when crm_private.can('cashless.view', c.centre_id) then (select q.id from crm.insurance_request q where q.admission_case_id = c.id and q.kind = 'preauth' and q.status <> 'withdrawn' and q.deleted_at is null order by q.created_at desc limit 1) end,
      'call', (select t.id from crm.task t join crm.task_type tt on tt.id = t.task_type_id where tt.code = 'PREOP_CALL' and t.subject_id = c.id and t.status = 'open' and t.deleted_at is null limit 1)),
    'can', jsonb_build_object('work', crm_private.can('checklist.work', c.centre_id) and c.lost_reason_id is null, 'view', crm_private.can('case.view', c.centre_id), 'case', crm_private.can('case.work', c.centre_id), 'theatre', crm_private.can('ot.manage', c.centre_id), 'insure', crm_private.can('cashless.manage', c.centre_id),
      'bed', crm_private.can('bed.manage', c.centre_id), 'admit', crm_private.can('admission.manage', c.centre_id)))
$$;
revoke execute on function crm_private.paper_places(crm.admission_case) from public, anon, authenticated;

create or replace function crm_private.side(p_kind text, p_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare l crm.line_row; k crm.task; v_code text; pe crm.person; v_centre uuid; v_case uuid; v_money boolean; v_contact boolean; v_work boolean := false; v_desk boolean := false; j jsonb; c crm.admission_case; v_mine jsonb;
begin
  if p_kind = 'task' then
    select * into k from crm.task where id = p_id and deleted_at is null;
    select r.* into l from crm.line_row r join crm.task_type tt on tt.id = k.task_type_id where r.person_id = k.person_id and r.open and (r.task_id = k.id or r.subject_id = k.subject_id or r.stop = tt.stop_code or (tt.code = 'CHECKLIST_ITEM' and r.kind in ('stay', 'theatre'))) order by (r.task_id = k.id) desc nulls last, (r.subject_id = k.subject_id) desc nulls last, (r.stop = tt.stop_code) desc nulls last, r.kind limit 1;
  else
    select * into l from crm.line_row where kind = p_kind and subject_id = p_id;
    if l.task_id is not null then select * into k from crm.task where id = l.task_id and deleted_at is null; end if;
  end if;
  v_centre := coalesce(l.centre_id, k.centre_id);
  -- The desk that finished a step today still reads what else it has to do for the patient.
  v_desk := k.id is not null and (k.status = 'open' or k.completed_at > now() - interval '12 hours') and crm_private.can_work_task(k.id); v_work := v_desk and k.status = 'open';
  if v_centre is null then return null; end if;
  if not v_desk and not exists (select 1 from crm_private.my_stops(v_centre) s where s.stop = l.stop) then return null; end if;
  if not crm_private.is_own_patient(coalesce(l.person_id, k.person_id)) then return null; end if;
  select * into pe from crm.person where id = coalesce(l.person_id, k.person_id); select code into v_code from crm.task_type where id = k.task_type_id;
  v_money := crm_private.can('financial.view', v_centre); v_contact := crm_private.can('contact.view', v_centre);
  v_case := case when l.kind = 'case' then l.subject_id when l.kind = 'insurance' then (select q.admission_case_id from crm.insurance_request q where q.id = l.subject_id) when l.kind = 'theatre' then (select o.admission_case_id from crm.ot_booking o where o.id = l.subject_id) end;
  j := jsonb_build_object(
    'person', case when pe.id is not null then jsonb_build_object('id', pe.id, 'name', pe.full_name, 'h1', pe.health1_id, 'age', crm_private.age_of(pe.date_of_birth), 'sex', pe.gender, 'lang', pe.preferred_language, 'area', pe.area, 'city', pe.city, 'phones', case when v_contact then crm_private.mobiles_of(pe.id) else '[]'::jsonb end, 'masked', pe.mobile_masked, 'ticket', crm_private.ticket_of(pe.id), 'card', crm_private.card_tier(pe.id)) end,
    'row', case when l.id is not null then jsonb_build_object('kind', l.kind, 'sid', l.subject_id, 'stop', l.stop, 'stage', l.stage, 'what', l.what, 'doctor', l.doctor, 'doctor_id', l.consultant_id, 'centre', (select name from crm.centre where id = l.centre_id), 'centre_id', l.centre_id, 'state', l.state, 'state_on', l.state_on, 'plan_on', l.plan_on, 'at', l.at, 'since', l.since, 'payer_type', l.payer_type, 'payer', (select name from crm.payer where id = l.payer_id), 'value', case when v_money then l.value_paise end, 'risk', l.risk, 'reasons', case when v_contact then l.reasons else (select jsonb_agg(case when exists (select 1 from crm.risk_rule u where u.code = x.r ->> 'code' and u.for_callers and u.deleted_at is null) then x.r - 'advice' else x.r end order by x.n) from jsonb_array_elements(l.reasons) with ordinality x(r, n)) end, 'late_from', l.late_from, 'nobody', l.nobody, 'last', l.last_contact_at, 'open', l.open, 'case_id', v_case) end,
    'task', case when k.id is not null and k.status = 'open' then jsonb_build_object('id', k.id, 'code', v_code, 'title', k.title, 'type', (select name from crm.task_type where id = k.task_type_id), 'desk', (select name from crm.role where id = k.owner_role_id), 'staff', (select full_name from crm.staff where id = k.owner_staff_id), 'due', k.due_at, 'tries', k.attempts, 'mine', v_work, 'person_id', k.person_id, 'subject_type', k.subject_type, 'subject_id', k.subject_id, 'note', k.note, 'centre_id', k.centre_id) end,
    'others', coalesce((select jsonb_agg(jsonb_build_object('kind', r.kind, 'sid', r.subject_id, 'stop', r.stop, 'stage', r.stage, 'what', r.what, 'due', r.due_at, 'late', (r.nobody or r.late_from < now()) is true, 'desk', ro.name, 'doctor', r.doctor, 'token', case when r.kind = 'opd' then (select v.token_no from crm.opd_visit v where v.id = r.subject_id) end, 'plan_on', r.plan_on, 'at', r.at) order by r.late_from nulls last) from crm.line_row r left join crm.role ro on ro.id = r.desk_id where r.person_id = pe.id and r.open and r.id is distinct from l.id and exists (select 1 from crm_private.my_stops(r.centre_id) s where s.stop = r.stop)), '[]'::jsonb),
    'ticks', case when v_case is not null then crm_private.case_ticks(v_case) end,
    'log', crm_private.chart_log(pe.id, 7));
  if v_work and k.person_id is not null then j := j || jsonb_build_object('card', crm_private.call_card(k.id)); end if;
  -- Everything this desk has to do for the patient, so that nobody opens the same patient five times. Papers are ticked right here.
  if v_desk then
    v_mine := coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'code', t2.code, 'title', x.title, 'due', x.due_at, 'staff', s2.full_name, 'subject_type', x.subject_type, 'subject_id', x.subject_id, 'paper', case when ci.id is not null then jsonb_build_object('id', ci.id, 'name', ci.name, 'status', ci.status, 'note', ci.note, 'auto', tp.auto_code) end) order by (x.id = k.id) desc, x.due_at, ci.display_order, x.id)
      from crm.task x join crm.task_type t2 on t2.id = x.task_type_id left join crm.staff s2 on s2.id = x.owner_staff_id left join crm.checklist_item ci on t2.code = 'CHECKLIST_ITEM' and ci.id = x.subject_id and ci.deleted_at is null left join crm.checklist_item_template tp on tp.id = ci.item_template_id
      where x.status = 'open' and x.deleted_at is null and x.centre_id = k.centre_id and (x.id = k.id or (x.person_id = k.person_id and x.owner_role_id = k.owner_role_id and (x.owner_staff_id is null or x.owner_staff_id = k.owner_staff_id or x.owner_staff_id = crm_private.current_staff_id() or k.owner_staff_id is null)))), '[]'::jsonb);
    j := j || jsonb_build_object('mine', v_mine);
    if exists (select 1 from jsonb_array_elements(v_mine) m where m ->> 'code' = 'CHECKLIST_ITEM') then
      select a.* into c from crm.admission_case a join crm.checklist_instance n on n.admission_case_id = a.id join crm.checklist_item ci on ci.checklist_instance_id = n.id where ci.id = (select (m ->> 'subject_id')::uuid from jsonb_array_elements(v_mine) m where m ->> 'code' = 'CHECKLIST_ITEM' limit 1);
      j := j || jsonb_build_object('papers', crm_private.paper_places(c));
    end if;
  end if;
  if l.id is not null and l.open then j := j || crm_private.side_more(l); end if;
  j := j || jsonb_build_object('ai', coalesce((select jsonb_agg(crm_private.ai_json(row(m.*)::crm.ai_action) order by m.created_at) from crm_private.ai_mine(v_centre) m where m.person_id = pe.id), '[]'::jsonb));
  perform crm_private.log_list('queue_side', array[pe.id], v_centre);
  return j;
end $function$;

create or replace function crm_private.queue(p jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_stop text := coalesce(p ->> 'stop', 'late'); v_view text := coalesce(nullif(p ->> 'view', ''), case when p ->> 'stop' = 'mine' then 'now' else 'all' end); v_stage text := nullif(p ->> 'stage', ''); v_centre uuid := nullif(p ->> 'centre', '')::uuid; v_role uuid := nullif(p ->> 'role', '')::uuid;
  v_doctor uuid := nullif(p ->> 'doctor', '')::uuid; v_payer text := nullif(p ->> 'payer', ''); v_staff uuid := nullif(p ->> 'staff', '')::uuid; v_spec uuid := nullif(p ->> 'speciality', '')::uuid; v_q text := left(nullif(btrim(p ->> 'q'), ''), 80); v_quiet int := nullif(p ->> 'quiet', '')::int; v_day text := nullif(p ->> 'day', ''); v_d0 date := crm_private.today_ist();
  v_sort text := coalesce(nullif(p ->> 'sort', ''), 'ai'); v_up boolean := coalesce((p ->> 'up')::boolean, false); v_size int := least(greatest(coalesce((p ->> 'size')::int, 50), 1), 200); v_page int := greatest(coalesce((p ->> 'page')::int, 0), 0);
  v_me uuid := crm_private.current_staff_id(); v_own uuid := crm_private.own_consultant_id(); v_end timestamptz := (crm_private.today_ist() + 1)::timestamp at time zone 'Asia/Kolkata'; v jsonb; v_people uuid[]; v_ids uuid[]; v_export boolean := coalesce((p ->> 'export')::boolean, false); v_only uuid[]; v_money uuid[]; v_num text;
begin
  if v_me is null then raise exception 'Sign in first' using errcode = 'insufficient_privilege'; end if;
  if v_stop <> 'mine' and not exists (select 1 from crm_private.my_stops(v_centre) s where s.stop = case when v_stop = 'arrivals' then 'bed' else v_stop end or (v_stop in ('late', 'risk') and s.stop not in ('money', 'contact'))) then raise exception 'You are not allowed to see this list' using errcode = 'insufficient_privilege'; end if;
  if v_stop = 'mine' and not exists (select 1 from crm.centre c where c.deleted_at is null and (v_centre is null or c.id = v_centre) and (crm_private.has_role(v_role, c.id) or crm_private.can('journey.manage', c.id))) then raise exception 'You do not have this role here' using errcode = 'insufficient_privilege'; end if;
  -- A download holds only the hospitals where the person may download, and amounts are sorted only where they may be seen.
  if v_export then v_only := crm_private.my_centres('export.bulk', v_centre); if cardinality(v_only) = 0 then raise exception 'You are not allowed to download lists' using errcode = 'insufficient_privilege'; end if; v_size := 5000; v_page := 0; end if;
  v_money := crm_private.my_centres('financial.view', v_centre); if v_sort = 'value' and cardinality(v_money) = 0 then v_sort := 'ai'; end if;
  if v_q is not null then
    v_num := regexp_replace(v_q, '\D', '', 'g');
    select coalesce(array_agg(x.id), '{}') into v_ids from (select pe.id from crm.person pe where pe.deleted_at is null and (pe.full_name ilike '%' || v_q || '%' or pe.health1_id ilike '%' || v_q 
      or (length(v_num) >= 4 and exists (select 1 from crm.person_contact k where k.person_id = pe.id and k.deleted_at is null and case when crm_private.can_any('contact.view') then k.value like '%' || v_num || '%' when length(v_num) = 4 then right(k.value, 4) = v_num else length(v_num) >= 10 and right(k.value, 10) = right(v_num, 10) end))) limit 2000) x;
  end if;
  with st as materialized (select * from crm_private.my_stops(v_centre)),
  src as materialized (
    select l.kind, l.subject_id, l.person_id, l.centre_id, l.stop, l.stage, l.what, l.consultant_id, l.doctor, l.speciality_id, l.payer_type, l.payer_id, l.value_paise, l.state, l.state_on, l.plan_on, l.at, l.since, l.stage_since, l.ticket, l.task_id, l.task_code, l.desk_id, l.staff_id, l.due_at, l.late_from, l.nobody, l.attempts, l.last_contact_at, l.risk, l.reasons, null::text as tab, null::text as up_from, true as own, l.kind || l.subject_id as grp, false as waits
    from crm.line_row l join st on st.stop = case when v_stop = 'arrivals' then 'bed' else l.stop end and l.centre_id = any (st.centres)
    where v_stop <> 'mine' and l.open and not l.is_training and (l.stop = v_stop
        or (v_stop = 'arrivals' and ((l.stop = 'bed' and l.stage in ('arrived', 'to_ward')) or (l.stop = 'surgery' and l.stage in ('dated', 'ready', 'missed') and l.plan_on <= v_d0 + 2))) or (v_stop = 'late' and (l.nobody or l.late_from < now())) or (v_stop = 'risk' and l.risk >= 60)) and (v_own is null or l.person_id in (select crm_private.own_patient_ids()))
    union all
    select coalesce(l.kind, 'task'), case when l.id is null then k.id else l.subject_id end, k.person_id, k.centre_id, coalesce(l.stop, tt.stop_code, 'other'), coalesce(l.stage, tt.code), coalesce(l.what, crm_private.task_detail(tt.code, k.subject_type, k.subject_id, k.person_id, k.title)), l.consultant_id, l.doctor, l.speciality_id, l.payer_type, l.payer_id, l.value_paise, l.state, l.state_on, l.plan_on, l.at, l.since, l.stage_since, l.ticket,
      k.id, tt.code, k.owner_role_id, k.owner_staff_id, k.due_at, k.due_at, false, k.attempts, l.last_contact_at, coalesce(l.risk, 0), coalesce(l.reasons, '[]'::jsonb), m.tab, m.up_from, m.own, coalesce(k.person_id, k.id)::text,
      tt.code = 'CHECKLIST_ITEM' and exists (select 1 from crm.checklist_item ci join crm.checklist_item_template tp on tp.id = ci.item_template_id where ci.id = k.subject_id and tp.auto_code is not null)
    from crm_private.my_tasks(case when v_stop = 'mine' then v_role end, v_centre) m join crm.task k on k.id = m.id join crm.task_type tt on tt.id = k.task_type_id
    left join lateral (select r.* from crm.line_row r where r.person_id = k.person_id and r.open and (r.task_id = k.id or r.subject_id = k.subject_id or r.stop = tt.stop_code or (tt.code = 'CHECKLIST_ITEM' and r.kind in ('stay', 'theatre'))) order by (r.task_id = k.id) desc nulls last, (r.subject_id = k.subject_id) desc nulls last, (r.stop = tt.stop_code) desc nulls last, r.kind limit 1) l on true
    where v_stop = 'mine'),
  b as materialized (
    select src.*, (src.nobody or src.late_from < now()) is true as late, (src.nobody or src.late_from < now() or src.due_at < v_end) is true as today, crm_private.queue_score(src.risk, src.nobody, src.late_from, src.due_at, src.value_paise) as score from src
    where (v_only is null or src.centre_id = any (v_only)) and (v_doctor is null or src.consultant_id = v_doctor) and (v_payer is null or src.payer_type = v_payer) and (v_staff is null or src.staff_id = v_staff) and (v_spec is null or src.speciality_id = v_spec) and (v_ids is null or src.person_id = any (v_ids) or src.what ilike '%' || v_q || '%' or src.payer_id in (select y.id from crm.payer y where y.name ilike '%' || v_q || '%'))
      and (v_quiet is null or coalesce(src.last_contact_at, src.since) < now() - v_quiet * interval '1 day')
      and (v_day is null or case v_day when 'today' then coalesce((src.at at time zone 'Asia/Kolkata')::date, src.plan_on) = v_d0 when 'tomorrow' then coalesce((src.at at time zone 'Asia/Kolkata')::date, src.plan_on) = v_d0 + 1 when 'week' then coalesce((src.at at time zone 'Asia/Kolkata')::date, src.plan_on) between v_d0 and v_d0 + 6 when 'past' then coalesce((src.at at time zone 'Asia/Kolkata')::date, src.plan_on) < v_d0 else true end)),
  w as materialized (
    select * from b where case v_view when 'all' then true when 'now' then case when v_stop = 'mine' then b.tab = 'now' and b.own else b.today end when 'late' then b.late and b.own when 'high' then b.risk >= 70 when 'nobody' then b.nobody or (b.staff_id is null and b.task_id is not null) when 'me' then b.staff_id = v_me when 'desk' then b.tab = 'now' when 'later' then b.tab = 'later' and b.own when 'up' then b.tab = 'up' else true end),
  -- A desk's list has one row for each patient, with the step that matters most; the row knows how many steps there are.
  -- A paper that ticks itself comes after the step that ticks it: "Send it to the insurer" says what to do, "Approval asked for" only what is missing.
  f as materialized (select * from (select w.*, count(*) over (partition by w.grp) as steps, bool_or(w.late) over (partition by w.grp) as any_late, array_agg(w.task_id) over (partition by w.grp) as tasks, row_number() over (partition by w.grp order by w.waits, w.score desc nulls last, w.due_at nulls last, w.task_id) as rn
      from w where v_stage is null or w.stage = any (string_to_array(v_stage, ',')) or w.stop = v_stage) z where z.rn = 1),
  pg as materialized (
    select f.*, pe.full_name, pe.health1_id, pe.date_of_birth, pe.gender, pe.preferred_language from f left join crm.person pe on pe.id = f.person_id
    order by case when v_sort = 'flow' then case f.stage when 'arrived' then 0 when 'to_ward' then 1 when 'missed' then 3 else 2 end end, case when v_sort = 'flow' and f.stop <> 'bed' then f.plan_on end, case when v_sort = 'flow' then f.since end, case when v_sort = 'ai' then f.score end desc nulls last, case when v_sort = 'risk' and not v_up then f.risk end desc nulls last, case when v_sort = 'risk' and v_up then f.risk end, case when v_sort = 'name' and not v_up then pe.full_name end desc nulls last, case when v_sort = 'name' and v_up then pe.full_name end,
      case when v_sort = 'due' and v_up then coalesce(f.due_at, f.late_from) end nulls last, case when v_sort = 'due' and not v_up then coalesce(f.due_at, f.late_from) end desc nulls last, case when v_sort = 'value' and not v_up and f.centre_id = any (v_money) then f.value_paise end desc nulls last, case when v_sort = 'value' and v_up and f.centre_id = any (v_money) then f.value_paise end nulls last,
      case when v_sort = 'stage' and v_up then f.stage end, case when v_sort = 'stage' and not v_up then f.stage end desc, case when v_sort = 'since' and v_up then f.since end nulls last, case when v_sort = 'since' and not v_up then f.since end desc nulls last, case when v_sort = 'plan' and v_up then coalesce(f.at, f.plan_on::timestamptz) end nulls last, case when v_sort = 'plan' and not v_up then coalesce(f.at, f.plan_on::timestamptz) end desc nulls last, f.risk desc, f.subject_id
    limit v_size offset v_page * v_size)
  select jsonb_build_object('total', (select count(*) from f), 'people', (select count(distinct f.person_id) from f), 'late', (select count(*) from f where f.any_late), 'value', (select sum(f.value_paise) from f join st on st.stop = 'money' and f.centre_id = any (st.centres)), 'page', v_page, 'size', v_size,
    'views', (select jsonb_build_object('all', count(distinct b.grp), 'now', count(distinct b.grp) filter (where case when v_stop = 'mine' then b.tab = 'now' and b.own else b.today end), 'late', count(distinct b.grp) filter (where b.late and b.own), 'high', count(distinct b.grp) filter (where b.risk >= 70), 'nobody', count(distinct b.grp) filter (where b.nobody or (b.staff_id is null and b.task_id is not null)), 'me', count(distinct b.grp) filter (where b.staff_id = v_me),
        'desk', count(distinct b.grp) filter (where b.tab = 'now'), 'later', count(distinct b.grp) filter (where b.tab = 'later' and b.own), 'up', count(distinct b.grp) filter (where b.tab = 'up')) from b),
    'stages', coalesce((select jsonb_object_agg(z.k, jsonb_build_object('n', z.n, 'late', z.late, 'value', z.value, 'days', z.days)) from (select y.k, count(*) as n, count(*) filter (where y.late) as late, sum(y.value) as value, round((extract(epoch from avg(now() - y.since)) / 86400)::numeric, 1) as days
        from (select case when v_stop in ('mine', 'late', 'risk') then w.stop else w.stage end as k, w.grp, bool_or(w.late) as late, max(case when m.stop is not null then w.value_paise end) as value, min(coalesce(w.stage_since, w.since)) as since from w left join st m on m.stop = 'money' and w.centre_id = any (m.centres) group by 1, 2) y group by 1) z), '{}'::jsonb),
    'facets', case when coalesce((p ->> 'facets')::boolean, false) then jsonb_build_object(
      'doctors', (select coalesce(jsonb_agg(jsonb_build_object('id', z.id, 'name', z.name, 'n', z.n) order by z.n desc, z.name), '[]'::jsonb) from (select src.consultant_id as id, c.full_name as name, count(distinct src.grp) as n from src join crm.consultant c on c.id = src.consultant_id group by 1, 2 order by 3 desc limit 80) z),
      'payers', (select coalesce(jsonb_agg(jsonb_build_object('id', z.id, 'n', z.n) order by z.n desc), '[]'::jsonb) from (select src.payer_type as id, count(distinct src.grp) as n from src where src.payer_type is not null group by 1) z),
      'staff', (select coalesce(jsonb_agg(jsonb_build_object('id', z.id, 'name', z.name, 'n', z.n) order by z.n desc, z.name), '[]'::jsonb) from (select src.staff_id as id, s.full_name as name, count(distinct src.grp) as n from src join crm.staff s on s.id = src.staff_id group by 1, 2 order by 3 desc limit 80) z),
      'specialities', (select coalesce(jsonb_agg(jsonb_build_object('id', z.id, 'name', z.name, 'n', z.n) order by z.n desc, z.name), '[]'::jsonb) from (select src.speciality_id as id, s.name, count(distinct src.grp) as n from src join crm.speciality s on s.id = src.speciality_id group by 1, 2 order by 3 desc limit 40) z)) end,
    'rows', coalesce((select jsonb_agg(jsonb_build_object('id', case when v_stop = 'mine' then 'task:' || x.task_id else x.kind || ':' || x.subject_id end, 'kind', x.kind, 'steps', x.steps, 'tasks', case when v_stop = 'mine' then to_jsonb(x.tasks) end, 'pid', x.person_id, 'name', x.full_name, 'h1', x.health1_id, 'age', crm_private.age_of(x.date_of_birth), 'sex', x.gender, 'lang', x.preferred_language, 'centre_id', x.centre_id, 'centre', ce.name, 'what', x.what, 'doctor', x.doctor, 'stop', x.stop, 'stage', x.stage,
        'state', x.state, 'state_on', x.state_on, 'plan_on', x.plan_on, 'at', x.at, 'since', x.since, 'ticket', x.ticket, 'task', x.task_id, 'code', x.task_code, 'title', coalesce(k.title, tt.name), 'type', tt.name, 'subject_type', k.subject_type, 'subject_id', coalesce(k.subject_id, x.subject_id), 'desk', ro.name, 'staff', sf.full_name, 'due', x.due_at, 'late', x.any_late, 'late_from', x.late_from, 'nobody', x.nobody, 'tries', x.attempts,
        'payer_type', x.payer_type, 'payer', py.name, 'value', case when mo.stop is not null then x.value_paise end, 'risk', x.risk, 'why', x.reasons -> 0 ->> 'text', 'last', x.last_contact_at, 'up_from', x.up_from) order by x.ord)
      from (select pg.*, row_number() over () as ord from pg) x join crm.centre ce on ce.id = x.centre_id left join crm.task k on k.id = x.task_id left join crm.task_type tt on tt.id = k.task_type_id left join crm.role ro on ro.id = x.desk_id left join crm.staff sf on sf.id = x.staff_id left join crm.payer py on py.id = x.payer_id left join st mo on mo.stop = 'money' and x.centre_id = any (mo.centres)), '[]'::jsonb),
    'at', now()) into v;
  select array_agg(distinct (r ->> 'pid')::uuid) into v_people from jsonb_array_elements(v -> 'rows') r where r ->> 'pid' is not null;
  if v_export then perform crm_private.log_download('queue_download_' || v_stop, v_people, v_centre); else perform crm_private.log_list('queue_' || v_stop, v_people, v_centre); end if;
  return v;
end $function$;

create or replace function crm_private.pulse(p_role uuid, p_centre uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v jsonb; v_own uuid := crm_private.own_consultant_id();
begin
  if crm_private.current_staff_id() is null then return null; end if;
  with st as materialized (select * from crm_private.my_stops(p_centre)),
  l as materialized (select r.stop, r.person_id, (r.nobody or r.late_from < now()) is true as late from crm.line_row r join st on st.stop = r.stop and r.centre_id = any (st.centres) where r.open and not r.is_training and (v_own is null or r.person_id in (select crm_private.own_patient_ids()))),
  t as materialized (select m.tab, m.own, (k.due_at < now()) is true as late, coalesce(k.person_id, k.id) as grp from crm_private.my_tasks(p_role, p_centre) m join crm.task k on k.id = m.id)
  select jsonb_build_object('stops', coalesce((select jsonb_object_agg(z.stop, jsonb_build_object('n', z.n, 'late', z.late)) from (select l.stop, count(*) as n, count(*) filter (where l.late) as late from l group by 1) z), '{}'::jsonb),
    'late', (select count(distinct l.person_id) from l where l.late), 'mine', (select jsonb_build_object('now', count(distinct t.grp) filter (where t.tab = 'now' and t.own), 'late', count(distinct t.grp) filter (where t.late and t.own), 'up', count(distinct t.grp) filter (where t.tab = 'up')) from t), 'prepared', (select count(*) from crm_private.ai_mine(p_centre)), 'at', now()) into v;
  return v;
end $function$;

create or replace function crm_private.tasks_give(p_tasks uuid[], p_staff uuid, p_rows text[] DEFAULT '{}'::text[])
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare t uuid; k crm.task; l crm.line_row; v_code text; n int := 0;
begin
  if coalesce(cardinality(p_tasks), 0) + coalesce(cardinality(p_rows), 0) not between 1 and 2000 then raise exception 'Choose up to 200 patients' using errcode = 'check_violation'; end if;
  if not exists (select 1 from jsonb_array_elements(crm_private.staff_for(p_tasks, p_rows)) x where (x ->> 'id')::uuid = p_staff) then raise exception 'This person does not work at that desk' using errcode = 'check_violation'; end if;
  foreach t in array coalesce(p_tasks, '{}') loop
    select * into k from crm.task x where x.id = t and x.status = 'open' and x.deleted_at is null;
    continue when k.id is null or k.owner_staff_id is not distinct from p_staff;
    -- An enquiry or a surgery patient goes over whole, so that the next step lands with the same person.
    if k.subject_type = 'lead' and crm_private.can('lead.assign', k.centre_id) then perform crm_private.lead_assign(k.subject_id, p_staff);
    elsif k.subject_type = 'admission_case' and crm_private.can('case.work', k.centre_id) and exists (select 1 from crm.task_type tt where tt.id = k.task_type_id and tt.code in ('CASE_ESTIMATE', 'CASE_FOLLOW_UP')) then perform crm_private.case_assign(k.subject_id, p_staff);
    else perform crm_private.task_assign(t, p_staff); end if;
    n := n + 1;
  end loop;
  for l in select * from crm_private.rows_to_give(p_rows) loop
    v_code := crm_private.give_code(l.kind);
    if l.kind = 'lead' and crm_private.can('lead.assign', l.centre_id) then perform crm_private.lead_assign(l.subject_id, p_staff);
    elsif l.kind = 'case' and crm_private.can('case.work', l.centre_id) then perform crm_private.case_assign(l.subject_id, p_staff); end if;
    -- Several tests of one patient are one call.
    continue when v_code = 'TEST_CALL' and exists (select 1 from crm.task x join crm.task_type tt on tt.id = x.task_type_id and tt.code = 'TEST_CALL' where x.person_id = l.person_id and x.centre_id = l.centre_id and x.status = 'open' and x.deleted_at is null);
    if crm_private.new_task(v_code, l.centre_id, l.person_id, case l.kind when 'lead' then 'lead' when 'case' then 'admission_case' when 'order' then 'order' else 'open_item' end, l.subject_id,
      case when v_code = 'NO_OWNER' then 'Nobody has this patient: ' || coalesce(l.what, l.kind) end, null, p_staff) is not null then n := n + 1; end if;
  end loop;
  return n;
end $function$;

do $$
declare v_def text; v_new text;
begin
  v_def := pg_get_functiondef('crm_private.side_more(crm.line_row)'::regprocedure);
  if position($x$'ref', q.claim_ref$x$ in v_def) > 0 then return; end if; -- applied before
  v_new := replace(v_def, $x$jsonb_build_object('id', q.id, 'status', q.status, 'kind', q.kind, 'asked', case when crm_private.can('financial.view', c) then q.requested_paise end, 'sent_at'$x$,
    $x$jsonb_build_object('id', q.id, 'status', q.status, 'kind', q.kind, 'payer', (select y.name from crm.payer y where y.id = q.payer_id), 'tpa', q.tpa_name, 'ref', q.claim_ref, 'given', case when crm_private.can('financial.view', c) then q.approved_paise end, 'note', q.note, 'asked', case when crm_private.can('financial.view', c) then q.requested_paise end, 'sent_at'$x$);
  if v_new = v_def then raise exception 'side_more is not what this migration expects'; end if;
  execute v_new;
end $$;

create or replace function crm_private.insurance_ask_form(p_case uuid, p_stay uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare c crm.admission_case; a crm.admission; v_centre uuid; v_person uuid;
begin
  if p_stay is not null then select * into a from crm.admission where id = p_stay and deleted_at is null; select * into c from crm.admission_case where id = a.admission_case_id;
  else select * into c from crm.admission_case where id = p_case and deleted_at is null; end if;
  v_centre := coalesce(a.centre_id, c.centre_id); v_person := coalesce(a.person_id, c.person_id);
  if v_centre is null or not crm_private.can_for('cashless.manage', v_centre, v_person) then return null; end if;
  perform crm_private.log_list('insurance_ask', array[v_person], v_centre);
  return jsonb_build_object('payer', c.payer_id, 'amount', case when crm_private.can('financial.view', v_centre) and c.estimate_amount_paise > 0 then c.estimate_amount_paise - coalesce(c.discount_approved_paise, 0) end,
    'payers', coalesce((select jsonb_agg(jsonb_build_object('id', y.id, 'name', y.name, 'kind', y.kind) order by y.display_order, y.name) from crm.payer y where y.active and y.deleted_at is null and y.payer_type <> 'cash'), '[]'::jsonb));
end $$;
create or replace function crm.insurance_ask_form(p_case uuid, p_stay uuid) returns jsonb language sql set search_path = '' as $$ select crm_private.insurance_ask_form(p_case, p_stay) $$;
revoke execute on function crm_private.insurance_ask_form(uuid, uuid) from public, anon;
grant execute on function crm_private.insurance_ask_form(uuid, uuid) to authenticated, service_role;
revoke execute on function crm.insurance_ask_form(uuid, uuid) from public, anon;
grant execute on function crm.insurance_ask_form(uuid, uuid) to authenticated, service_role;

-- The desks on the command centre are counted the same way as the lists they open: patients, and with the kinds of work that show at once.
do $$
declare v_def text; v_new text;
begin
  v_def := pg_get_functiondef('crm_private.command(uuid)'::regprocedure);
  if position('count(distinct coalesce(k.person_id, k.id)) as n' in v_def) > 0 then return; end if; -- applied before
  v_new := replace(replace(v_def, $x$select r.code, r.name, count(*) as n, count(*) filter (where k.due_at < now()) as late,$x$, $x$select r.code, r.name, count(distinct coalesce(k.person_id, k.id)) as n, count(distinct coalesce(k.person_id, k.id)) filter (where k.due_at < now()) as late,$x$),
    $x$from crm.task k join crm.role r on r.id = k.owner_role_id where k.centre_id = v_c[1] and k.status = 'open' and k.deleted_at is null and k.due_at < (d0 + 1)::timestamp at time zone 'Asia/Kolkata' group by r.id, r.code, r.name) z) end,$x$,
    $x$from crm.task k join crm.role r on r.id = k.owner_role_id join crm.task_type tt on tt.id = k.task_type_id where k.centre_id = v_c[1] and k.status = 'open' and k.deleted_at is null and (k.due_at < (d0 + 1)::timestamp at time zone 'Asia/Kolkata' or tt.show_at_once) group by r.id, r.code, r.name) z) end,$x$);
  if v_new = v_def or position('tt.show_at_once' in v_new) = 0 then raise exception 'command is not what this migration expects'; end if;
  execute v_new;
end $$;
