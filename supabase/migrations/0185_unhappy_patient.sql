-- 0185: an unhappy patient is called like every other patient, and what is still wrong is not lost.
--   1. The call after a score of 6 or lower is a call with answers: put right, still has to be put right, does not want to talk, no answer, call again later, could not be reached after three tries.
--      "Still has to be put right" goes straight into the grievance register, with a person and a time limit. Before, there was one box and one button, also when nobody had picked up.
--   2. stay_troubles: what the stay itself shows (waited to go home, requests answered late, complaints, operation moved, low marks on the daily round), so whoever calls knows it before dialling
--      and whoever looks into a grievance starts from facts.
--   3. survey_page: one piece of feedback on one page. The chart shows an unhappy patient who still waits for a call.
-- Touches nothing in public. The old screen keeps working: recovery_close stays and means "put right".
-- Rollback: revoke execute on crm.survey_page(uuid), crm_private.recovery_answer(uuid, text, jsonb), crm_private.stay_troubles(uuid), crm_private.open_unhappy(uuid); call_save, call_card and chart as they stand in 0184.

alter table crm.service_recovery add column if not exists outcome text check (outcome in ('settled', 'grievance', 'declined', 'not_reached')), add column if not exists grievance_id uuid references crm.grievance (id);
create index if not exists service_recovery_waiting_idx on crm.service_recovery (person_id) where status = 'open' and deleted_at is null;
create index if not exists service_recovery_grievance_idx on crm.service_recovery (grievance_id) where grievance_id is not null;
create index if not exists survey_response_tags_idx on crm.survey_response using gin (tags) where deleted_at is null;
update crm.service_recovery set outcome = 'settled' where status = 'closed' and outcome is null;
update crm.task_type set needs_outcome = true where code = 'SERVICE_RECOVERY' and not needs_outcome;

-- What the stay itself shows. Whoever calls this function has checked that the reader may see the stay.
create or replace function crm_private.stay_troubles(p_admission uuid) returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(z.j order by z.o, z.n desc), '[]'::jsonb) from (
    select 1 as o, d.mins as n, jsonb_build_object('k', 'left_late', 'n', d.mins, 'of', d.target_minutes) as j
      from (select c.target_minutes, round(extract(epoch from c.left_at - c.fit_at) / 60)::int as mins from crm.discharge_case c where c.admission_id = p_admission and c.deleted_at is null and c.left_at is not null and c.fit_at is not null and c.target_minutes is not null) d where d.mins > d.target_minutes
    union all
    select 2, w.over, jsonb_build_object('k', 'step_late', 'what', w.name, 'n', w.over) from (
      select s.name, round(extract(epoch from s.done_at - s.started_at) / 60)::int - s.target_minutes as over from crm.discharge_step s join crm.discharge_case c on c.id = s.discharge_case_id
        where c.admission_id = p_admission and c.deleted_at is null and s.deleted_at is null and s.done_at is not null and s.started_at is not null and s.target_minutes is not null order by 2 desc limit 1) w where w.over > 15
    union all
    select 3, q.late, jsonb_build_object('k', 'requests_late', 'n', q.late, 'of', q.n) from (
      select count(*) as n, count(*) filter (where coalesce(r.closed_at, now()) > r.created_at + make_interval(mins => coalesce(t.target_minutes, 60))) as late from crm.service_request r left join crm.service_request_type t on t.id = r.service_request_type_id where r.admission_id = p_admission and r.deleted_at is null) q where q.late > 0
    union all
    select 4, 1, jsonb_build_object('k', 'complaint', 'what', c.department, 'note', left(c.detail, 160), 'at', c.created_at) from crm.complaint c where c.admission_id = p_admission and c.deleted_at is null
    union all
    select 5, 1, jsonb_build_object('k', 'grievance', 'what', g.category, 'note', left(g.detail, 160), 'at', g.received_at, 'id', g.id) from crm.grievance g where g.admission_id = p_admission and g.deleted_at is null and g.complaint_id is null
    union all
    select 6, b.n, jsonb_build_object('k', 'operation_moved', 'n', b.n) from (select count(*) as n from crm.ot_booking o where o.admission_id = p_admission and o.deleted_at is null and o.status = 'cancelled') b where b.n > 0
    union all
    select 7, i.hours, jsonb_build_object('k', 'insurer', 'n', i.hours) from (
      select round(max(extract(epoch from q.decided_at - q.sent_at)) / 3600)::int as hours from crm.insurance_request q where q.admission_id = p_admission and q.deleted_at is null and q.kind in ('final', 'enhancement') and q.decided_at is not null and q.sent_at is not null) i where i.hours >= 4
    union all
    select 8, x.days, jsonb_build_object('k', 'longer', 'n', x.days) from (select (a.discharged_at at time zone 'Asia/Kolkata')::date - a.expected_discharge_on as days from crm.admission a where a.id = p_admission and a.discharged_at is not null and a.expected_discharge_on is not null) x where x.days > 0
    union all
    select 9, b.n, jsonb_build_object('k', 'beds', 'n', b.n) from (select count(distinct b.bed_id) as n from crm.bed_assignment b where b.admission_id = p_admission and b.deleted_at is null and b.from_at is not null) b where b.n > 2
    union all
    select 10, 5 - m.mark, jsonb_build_object('k', 'round', 'what', m.what, 'n', m.mark) from (
      select v.what, min(v.mark) as mark from crm.round_entry e cross join lateral (values ('doctor', e.rating_doctor), ('nursing', e.rating_nursing), ('room', e.rating_room), ('food', e.rating_food), ('billing', e.rating_billing)) v(what, mark)
        where e.admission_id = p_admission and e.deleted_at is null and v.mark between 1 and 2 group by v.what) m) z $$;
revoke execute on function crm_private.stay_troubles(uuid) from public, anon, authenticated;

-- The answer of an unhappy patient.
create or replace function crm_private.recovery_answer(p_recovery uuid, p_answer text, p jsonb) returns uuid language plpgsql security definer set search_path = '' as $$
declare r crm.service_recovery; s crm.survey_response; v_note text := left(nullif(btrim(coalesce(p ->> 'note', '')), ''), 1000); v_me uuid := crm_private.current_staff_id(); v_done jsonb; v_g uuid; v_say text; v_tries int;
begin
  select * into r from crm.service_recovery where id = p_recovery and deleted_at is null for update;
  if r.id is null then raise exception 'Case not found'; end if;
  if not crm_private.can('recovery.close', r.centre_id) then raise exception 'You are not allowed to close this case' using errcode = 'insufficient_privilege'; end if;
  if r.status = 'closed' then raise exception 'Someone has already done this' using errcode = 'check_violation'; end if;
  select * into s from crm.survey_response where id = r.survey_response_id;
  if p_answer = 'settled' then
    if v_note is null or char_length(v_note) < 5 then raise exception 'Write what the patient said and what was done' using errcode = 'check_violation'; end if;
    v_say := v_note;
  elsif p_answer = 'grievance' then
    if v_note is null or char_length(v_note) < 5 then raise exception 'Write what has to be put right' using errcode = 'check_violation'; end if;
    -- Said on the phone who looks into it, so it is acknowledged with that. Whoever called has it until it is given to somebody else.
    v_done := crm_private.grievance_take(jsonb_build_object('person_id', r.person_id, 'centre_id', r.centre_id, 'complainant_relation', 'patient', 'channel', 'feedback', 'category', p ->> 'category', 'severity', coalesce(nullif(p ->> 'severity', ''), 'minor'),
      'detail', v_note || case when s.comment is not null then E'\nIn the feedback (' || s.score || ' of 10): ' || s.comment else E'\nFeedback: ' || s.score || ' of 10' end, 'stay', false, 'told', true, 'owner_staff_id', v_me));
    v_g := (v_done ->> 'id')::uuid; v_say := v_note;
    if s.admission_id is not null then update crm.grievance set admission_id = s.admission_id where id = v_g and admission_id is null; end if;
  elsif p_answer = 'declined' then v_say := coalesce(v_note, 'Does not want to talk about it');
  elsif p_answer = 'not_reached' then
    select k.attempts into v_tries from crm.task k where k.id = r.task_id;
    if coalesce(v_tries, 0) < 3 then raise exception 'Try three times before you give up on the patient' using errcode = 'check_violation'; end if;
    if v_note is null then raise exception 'Write what you tried' using errcode = 'check_violation'; end if;
    v_say := v_note;
  else raise exception 'Pick what happened on the call' using errcode = 'check_violation'; end if;
  update crm.service_recovery set status = 'closed', closed_at = now(), closed_by = v_me, close_note = v_say, outcome = p_answer, grievance_id = v_g where id = r.id;
  if r.task_id is not null then perform crm_private.finish_task(r.task_id, 'done', left(v_say, 500), 'screen', null, null); end if;
  perform crm_private.write_event('service_recovery.closed', r.centre_id, 'service_recovery', r.id, jsonb_build_object('case_id', r.id, 'outcome', p_answer, 'grievance_id', v_g), r.person_id, (select health1_id from crm.person where id = r.person_id), null, null, null, 'screen');
  return v_g;
end $$;
revoke execute on function crm_private.recovery_answer(uuid, text, jsonb) from public, anon, authenticated;

create or replace function crm_private.recovery_close(p_recovery uuid, p_note text) returns void language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from crm.service_recovery r where r.id = p_recovery and r.status = 'closed' and r.deleted_at is null) then return; end if;
  perform crm_private.recovery_answer(p_recovery, 'settled', jsonb_build_object('note', p_note));
end $$;

-- The call itself: what the patient gave, what it was about, what the stay shows, and whether the caller may write into the grievance register.
create or replace function crm_private.feedback_card(p_recovery uuid) returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', s.id, 'score', s.score, 'codes', to_jsonb(s.tags), 'tags', (select coalesce(jsonb_agg(t.name order by t.display_order), '[]'::jsonb) from crm.survey_reason_tag t where t.code = any (s.tags)), 'comment', s.comment, 'at', s.created_at, 'moment', s.moment,
      'doctor', (select c.full_name from crm.consultant c where c.id = s.consultant_id), 'register', crm_private.can('grievance.manage', r.centre_id), 'troubles', crm_private.stay_troubles(s.admission_id))
    from crm.service_recovery r join crm.survey_response s on s.id = r.survey_response_id where r.id = p_recovery $$;
revoke execute on function crm_private.feedback_card(uuid) from public, anon, authenticated;
select crm_private.put_in('crm_private.call_card(uuid)', '''feedback''', array[
  '  if k.subject_type = ''second_opinion'' then
    j := j || jsonb_build_object(''opinion'',', '  if k.subject_type = ''service_recovery'' then j := j || jsonb_build_object(''feedback'', crm_private.feedback_card(k.subject_id)); end if;
  if k.subject_type = ''second_opinion'' then
    j := j || jsonb_build_object(''opinion'',']);
select crm_private.put_in('crm_private.call_save(uuid,text,jsonb)', 'recovery_answer', array[
  '  elsif v_code = ''DESK_ASK'' then', '  elsif v_code = ''SERVICE_RECOVERY'' then
    perform crm_private.recovery_answer(k.subject_id, p_answer, p); return;

  elsif v_code = ''DESK_ASK'' then']);

-- One piece of feedback on one page.
create or replace function crm_private.survey_page(p_id uuid) returns jsonb language plpgsql security definer set search_path = '' as $$
declare s crm.survey_response; r crm.service_recovery; a crm.admission; k crm.task; v_own uuid := crm_private.own_consultant_id(); v_contact boolean;
begin
  select * into s from crm.survey_response where id = p_id and deleted_at is null;
  if s.id is null or not crm_private.can('survey.view', s.centre_id) or (v_own is not null and s.consultant_id is distinct from v_own) then return null; end if;
  select * into r from crm.service_recovery where survey_response_id = s.id and deleted_at is null;
  select * into a from crm.admission where id = s.admission_id;
  if r.task_id is not null then select * into k from crm.task where id = r.task_id and deleted_at is null; end if;
  v_contact := crm_private.can('contact.view', s.centre_id);
  perform crm_private.log_list('survey_response', array[s.person_id], s.centre_id);
  return jsonb_build_object('at', now(),
    'survey', jsonb_build_object('id', s.id, 'centre_id', s.centre_id, 'centre', (select c.name from crm.centre c where c.id = s.centre_id), 'score', s.score, 'moment', s.moment, 'comment', s.comment, 'at', s.created_at, 'by', crm_private.staff_name(s.taken_by), 'doctor', (select c.full_name from crm.consultant c where c.id = s.consultant_id), 'review_url', s.review_url,
      -- What it was about, and how many unhappy patients of this hospital said the same in 90 days.
      'tags', (select coalesce(jsonb_agg(jsonb_build_object('code', t.code, 'name', t.name, 'low', (select count(*) from crm.survey_response x where x.centre_id = s.centre_id and x.tags @> array[t.code] and x.score <= 6 and x.deleted_at is null and not x.is_training and x.created_at > now() - interval '90 days')) order by t.display_order), '[]'::jsonb) from crm.survey_reason_tag t where t.code = any (s.tags))),
    'person', crm_private.person_head(s.person_id) || jsonb_build_object('here', crm_private.here_of(s.person_id, s.centre_id), 'practice', s.is_training, 'phone', case when v_contact then crm_private.mobiles_of(s.person_id) ->> 0 end),
    'stay', case when a.id is not null then jsonb_build_object('id', a.id, 'from', a.admitted_at, 'to', a.discharged_at, 'type', a.admission_type, 'procedure', (select c.procedure_text from crm.admission_case c where c.id = a.admission_case_id),
      'ward', (select w.name from crm.bed_assignment b join crm.bed bd on bd.id = b.bed_id join crm.ward w on w.id = bd.ward_id where b.admission_id = a.id and b.deleted_at is null order by b.from_at desc limit 1),
      'operation', (select jsonb_build_object('what', o.procedure_text, 'at', coalesce(o.started_at, o.slot_start)) from crm.ot_booking o where o.admission_id = a.id and o.status = 'out' and o.deleted_at is null order by o.slot_start desc limit 1),
      -- Going home step by step, and what was asked for from the bed: how long it took, and how long it should take.
      'left', (select jsonb_build_object('fit_at', d.fit_at, 'left_at', d.left_at, 'target', d.target_minutes, 'steps', (select coalesce(jsonb_agg(jsonb_build_object('name', st.name, 'took', round(extract(epoch from st.done_at - st.started_at) / 60)::int, 'target', st.target_minutes) order by st.display_order), '[]'::jsonb) from crm.discharge_step st where st.discharge_case_id = d.id and st.deleted_at is null and st.done_at is not null and st.started_at is not null)) from crm.discharge_case d where d.admission_id = a.id and d.deleted_at is null order by d.created_at desc limit 1),
      'requests', (select coalesce(jsonb_agg(z.j order by z.at), '[]'::jsonb) from (select q.created_at as at, jsonb_build_object('id', q.id, 'name', t.name, 'note', q.note, 'at', q.created_at, 'took', round(extract(epoch from coalesce(q.closed_at, now()) - q.created_at) / 60)::int, 'target', t.target_minutes, 'open', q.status = 'open') as j from crm.service_request q join crm.service_request_type t on t.id = q.service_request_type_id where q.admission_id = a.id and q.deleted_at is null order by q.created_at desc limit 12) z),
      'rounds', (select coalesce(jsonb_agg(z.j order by z.at), '[]'::jsonb) from (select e.done_at as at, jsonb_build_object('at', e.done_at, 'doctor', e.rating_doctor, 'nursing', e.rating_nursing, 'room', e.rating_room, 'food', e.rating_food, 'billing', e.rating_billing, 'comment', e.comment) as j from crm.round_entry e where e.admission_id = a.id and e.deleted_at is null order by e.done_at desc limit 5) z)) end,
    'troubles', crm_private.stay_troubles(s.admission_id),
    'recovery', case when r.id is not null then jsonb_build_object('id', r.id, 'status', r.status, 'opened_at', r.created_at, 'task', case when k.status = 'open' then k.id end, 'mine', k.status = 'open' and crm_private.can_work_task(k.id), 'desk', (select ro.name from crm.role ro where ro.id = k.owner_role_id), 'staff', crm_private.staff_name(k.owner_staff_id), 'due_at', k.due_at, 'tries', k.attempts, 'tried', k.note,
      'outcome', r.outcome, 'note', r.close_note, 'closed_at', r.closed_at, 'closed_by', crm_private.staff_name(r.closed_by), 'grievance', (select jsonb_build_object('id', g.id, 'ref', g.ref_no, 'status', g.status) from crm.grievance g where g.id = r.grievance_id and g.deleted_at is null)) end,
    -- What the same patient said before: scores and grievances.
    'before', (select coalesce(jsonb_agg(z.j order by z.at desc), '[]'::jsonb) from (select * from (
        select x.created_at as at, jsonb_build_object('kind', 'survey', 'id', x.id, 'at', x.created_at, 'score', x.score, 'note', left(x.comment, 160)) as j from crm.survey_response x where x.person_id = s.person_id and x.id <> s.id and x.deleted_at is null and crm_private.can('survey.view', x.centre_id)
        union all select g.received_at, jsonb_build_object('kind', 'grievance', 'id', g.id, 'at', g.received_at, 'what', g.category, 'status', g.status, 'note', left(g.detail, 160)) from crm.grievance g where g.person_id = s.person_id and g.id is distinct from r.grievance_id and g.deleted_at is null and crm_private.can('grievance.view', g.centre_id)) y order by y.at desc limit 5) z),
    'open', coalesce(crm_private.patient_aside(s.person_id, s.centre_id) -> 'open', '[]'::jsonb));
end $$;
create or replace function crm.survey_page(p_id uuid) returns jsonb language sql volatile security invoker set search_path = '' as $$ select crm_private.survey_page(p_id) $$;
revoke execute on function crm_private.survey_page(uuid), crm.survey_page(uuid) from public, anon;
grant execute on function crm_private.survey_page(uuid), crm.survey_page(uuid) to authenticated, service_role;

-- The chart says that the patient is unhappy and still waits for a call.
create or replace function crm_private.open_unhappy(p_person uuid) returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', s.id, 'score', s.score, 'at', r.created_at) from crm.service_recovery r join crm.survey_response s on s.id = r.survey_response_id
    where r.person_id = p_person and r.status = 'open' and r.deleted_at is null and crm_private.can('survey.view', r.centre_id) order by r.created_at desc limit 1 $$;
revoke execute on function crm_private.open_unhappy(uuid) from public, anon, authenticated;
select crm_private.put_in('crm_private.chart(uuid)', 'open_unhappy', array['''complaint'', crm_private.open_grievance(p_person),', '''complaint'', crm_private.open_grievance(p_person), ''unhappy'', crm_private.open_unhappy(p_person),']);
-- Whoever looks into a grievance of a stay sees what the stay shows.
select crm_private.put_in('crm_private.grievance_page(uuid)', 'stay_troubles', array['    -- What the same patient, or the same number, said before.', '    ''troubles'', case when g.admission_id is not null then crm_private.stay_troubles(g.admission_id) else ''[]''::jsonb end,
    -- What the same patient, or the same number, said before.']);

insert into crm.kb_article (kind, desk, title, situation, body, reviewed, active, display_order, task_codes)
select 'script', 'any', 'Calling an unhappy patient', 'A patient gave 6 or less out of 10.', 'Read what the patient said and what the stay shows before you dial.
Say: "Namaste, I am <your name>, I look after Health1 <hospital>. You told us that something was not right. I want to hear it from you."
Listen to the end. Do not explain, do not argue, do not blame anybody.
Say: "I am sorry this happened to you. Thank you for telling me."
If it can be put right now: do it, and say what you did.
If it takes longer: say who looks into it and by when, and pick "Still has to be put right". It goes into the grievance register.
Never promise money back on the phone, and never ask the patient to change the score.
If the patient is ill or in pain: ask what help is needed now, before anything else.', false, true, 7, array['SERVICE_RECOVERY']
where not exists (select 1 from crm.kb_article x where 'SERVICE_RECOVERY' = any (x.task_codes) and x.deleted_at is null);
