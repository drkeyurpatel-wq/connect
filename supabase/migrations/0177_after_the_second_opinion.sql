-- 0177: a second opinion does not end with telling it.
--   Until now the request was closed as soon as the patient had been told. A case or a visit was then opened by rule, without asking the patient, and where our
--   doctor agreed with the operation advised elsewhere, or advised another treatment, nothing followed at all.
--   1. Telling the opinion is a call like the others: "Book the visit", "Wants the operation here", "Will come later", "Still thinking", "Does not want it". The visit to
--      come goes to the call centre as every other return visit, the operation to the counsellor; who is thinking gets a call after 3 days (new kind of work SO_ASK);
--      who does not want it is closed with the reason. Every patient has exactly one next step.
--   2. A request told the old way (without an answer) keeps the old rule, and where that rule did nothing the patient gets the call too.
--   3. The patient stays on the line until the answer is there. Booking an appointment with the same doctor or speciality settles it by itself.
--   4. The side panel gets what is needed to give a request to a doctor (same speciality first, then who has the least open and answers fastest) and to write the opinion.
-- Touches nothing in public.
-- Rollback: set task type SO_ASK inactive; revoke execute on crm.second_opinion_answer(uuid, text, jsonb); the columns may stay.

alter table crm.second_opinion add column if not exists decision text check (decision in ('comes', 'thinking', 'no')), add column if not exists decided_at timestamptz, add column if not exists decided_by uuid references crm.staff (id),
  add column if not exists decision_note text, add column if not exists decline_reason_id uuid references crm.decline_reason (id);
create index if not exists second_opinion_decided_by_idx on crm.second_opinion (decided_by) where decided_by is not null;
create index if not exists second_opinion_decline_reason_idx on crm.second_opinion (decline_reason_id) where decline_reason_id is not null;
comment on column crm.second_opinion.decision is 'What the patient wants after being told: comes, thinking, or no (with the reason in decline_reason_id).';

-- 1. The call after a few days ----------------------------------------------------------------------------------------------
insert into crm.sla_policy (code, name, target_minutes, warn_percent) select 'SO_ASK_1D', 'Second opinion: ask what the patient decided', 1440, 75 where not exists (select 1 from crm.sla_policy where code = 'SO_ASK_1D');
insert into crm.task_type (code, name, owner_role_id, sla_policy_id, active, display_order, stop_code, needs_outcome, show_at_once, with_patient, stops_at_death)
select 'SO_ASK', 'Second opinion: what the patient wants', t.owner_role_id, s.id, true, t.display_order, t.stop_code, true, false, true, true
from crm.task_type t, crm.sla_policy s where t.code = 'SO_SHARE' and s.code = 'SO_ASK_1D' and not exists (select 1 from crm.task_type x where x.code = 'SO_ASK');
insert into crm.sla_escalation_level (sla_policy_id, level, after_minutes, to_role_id)
select s.id, 1, 1440, r.id from crm.sla_policy s, crm.role r where s.code = 'SO_ASK_1D' and r.code = 'unit_head' and not exists (select 1 from crm.sla_escalation_level e where e.sla_policy_id = s.id and e.level = 1 and e.deleted_at is null);
insert into crm.kb_article (kind, desk, title, situation, body, reviewed, active, display_order, task_codes)
select 'script', 'any', 'Telling a patient the second opinion', 'Our doctor has written the second opinion, or the patient was told and is still thinking.', E'Say: "Namaste, I am <your name> from Health1 Hospital. Dr <doctor''s name> has looked at your papers."\nRead out what the doctor wrote, slowly, and nothing else. If they ask what it means for them, say: "The doctor will explain that. Shall I book a time?"\nIf an operation, tests or a visit is advised: offer two days and times. Do not ask "do you want to come?".\nIf they are still thinking: ask what would help them decide, and call again in a few days.\nIf they do not want it: ask why, kindly, and record the reason.\nNever speak badly of the other hospital or doctor.', false, true, 17, array['SO_SHARE', 'SO_ASK']
where not exists (select 1 from crm.kb_article a where 'SO_SHARE' = any (a.task_codes) and a.deleted_at is null);

create or replace function crm_private.opinion_words(p_advice text) returns text language sql immutable set search_path = '' as $$
  select case p_advice when 'agree' then 'Agrees with the advice already given' when 'surgery_advised' then 'Surgery or a procedure is advised' when 'change_treatment' then 'Try a different treatment first' when 'more_tests' then 'More tests are needed'
    when 'visit_needed' then 'The doctor needs to see the patient' when 'no_action' then 'Nothing needs doing now' end $$;

-- The call for whoever is still thinking: due in the morning of that day.
create or replace function crm_private.so_ask(o crm.second_opinion, p_on date) returns uuid language plpgsql security definer set search_path = '' as $$
declare t uuid; v_due timestamptz := (greatest(p_on, crm_private.today_ist() + 1) + time '10:30') at time zone 'Asia/Kolkata';
begin
  t := crm_private.new_task('SO_ASK', o.centre_id, o.person_id, 'second_opinion', o.id);
  update crm.task set due_at = v_due, warn_at = v_due - interval '30 minutes', warned_at = null where id = t; return t;
end $$;

create or replace function crm_private.second_opinion_answer(p_id uuid, p_answer text, p jsonb) returns void language plpgsql security definer set search_path = '' as $$
declare o crm.second_opinion; pe crm.person; v_how text := nullif(p ->> 'how', ''); v_note text := left(nullif(btrim(coalesce(p ->> 'note', '')), ''), 500); v_doc uuid := nullif(p ->> 'consultant_id', '')::uuid; v_on date := nullif(p ->> 'on', '')::date;
  v_reason uuid; v_seen boolean; v_f uuid; v_appt uuid; v_case uuid; v_decision text; v_line text; v_me uuid := crm_private.current_staff_id();
begin
  select * into o from crm.second_opinion where id = p_id and deleted_at is null for update;
  if o.id is null then raise exception 'Request not found' using errcode = 'check_violation'; end if;
  if not (crm_private.can('opinion.manage', o.centre_id) or exists (select 1 from crm.task k where k.subject_type = 'second_opinion' and k.subject_id = o.id and k.status = 'open' and k.deleted_at is null and crm_private.can_work_task(k.id))) then
    raise exception 'You are not allowed to change this request' using errcode = 'insufficient_privilege'; end if;
  if o.status not in ('opinion_given', 'shared') then raise exception 'There is no opinion to tell yet' using errcode = 'check_violation'; end if;
  if o.status = 'shared' and o.decision in ('comes', 'no') then raise exception 'Someone has already done this' using errcode = 'check_violation'; end if;
  v_how := coalesce(v_how, case when crm_private.here_of(o.person_id, o.centre_id) is not null then 'visit' else 'call' end);
  if v_how not in ('call', 'visit', 'whatsapp', 'video', 'letter') then raise exception 'Say how the patient was told' using errcode = 'check_violation'; end if;
  select * into pe from crm.person where id = o.person_id;
  v_doc := coalesce(v_doc, o.consultant_id); v_seen := exists (select 1 from crm.opd_visit v where v.person_id = o.person_id and v.consultant_id = v_doc and v.status <> 'cancelled' and v.deleted_at is null);
  if p_answer = 'book' then v_decision := 'comes'; v_line := 'Told, visit booked';
  elsif p_answer = 'later' then v_decision := 'comes'; v_line := 'Told, will come later';
    if v_on is null or v_on < crm_private.today_ist() then raise exception 'Pick around which day the patient will come' using errcode = 'check_violation'; end if;
  elsif p_answer = 'operation' then v_decision := 'comes'; v_line := 'Told, wants the operation here';
    if coalesce(o.advice, '') not in ('surgery_advised', 'agree') then raise exception 'No operation is advised in this opinion' using errcode = 'check_violation'; end if;
    if v_doc is null then raise exception 'Pick the doctor' using errcode = 'check_violation'; end if;
    if v_note is null then raise exception 'Write which operation' using errcode = 'check_violation'; end if;
  elsif p_answer = 'thinking' then v_decision := 'thinking'; v_line := 'Told, still thinking';
  elsif p_answer = 'declined' then v_decision := 'no'; v_line := 'Told, does not want it';
    select id into v_reason from crm.decline_reason where code = upper(coalesce(p ->> 'reason', '')) and for_visits and active and deleted_at is null;
    if v_reason is null then raise exception 'Pick why the patient does not want it' using errcode = 'check_violation'; end if;
  elsif p_answer = 'told' then v_line := 'Told the patient'; if coalesce(o.advice, '') <> 'no_action' then v_decision := 'thinking'; end if;
  else raise exception 'Pick what the patient said' using errcode = 'check_violation'; end if;

  if o.status = 'opinion_given' then
    update crm.second_opinion set status = 'shared', shared_how = v_how, shared_at = now() where id = o.id returning * into o;
    perform crm_private.write_event('second_opinion.shared', o.centre_id, 'second_opinion', o.id, jsonb_build_object('second_opinion_id', o.id, 'how', v_how, 'answer', p_answer), o.person_id, pe.health1_id);
  end if;
  update crm.second_opinion set decision = v_decision, decided_at = case when v_decision is not null then now() end, decided_by = case when v_decision is not null then v_me end, decision_note = v_note, decline_reason_id = v_reason where id = o.id returning * into o;
  perform crm_private.so_close_tasks(o.id, 'done', coalesce(v_line || ': ' || v_note, v_line));
  if p_answer = 'book' then
    -- booking_settles finds the decision already there and leaves it.
    v_appt := crm_private.appointment_book(o.person_id, null, v_doc, o.centre_id, nullif(p ->> 'slot', '')::timestamptz, case when v_seen then 'FOLLOW_UP' else 'NEW' end, coalesce(v_note, 'After the second opinion ' || o.ref));
    update crm.second_opinion set appointment_id = v_appt where id = o.id;
  elsif p_answer = 'later' then
    v_f := crm_private.visit_due_add(case when v_seen then 'REVIEW' else 'REFERRAL' end, o.centre_id, o.person_id, v_doc, o.speciality_id, v_on, concat_ws('. ', 'After the second opinion ' || o.ref || ': ' || crm_private.opinion_words(o.advice), v_note), null, null, null,
      greatest(crm_private.today_ist() + 1, v_on - crm_private.rule_days('VISIT_CALL_BEFORE', 2)));
  elsif p_answer = 'operation' then
    v_case := crm_private.case_open(o.centre_id, o.person_id, v_doc, v_note, 'planned');
  elsif v_decision = 'thinking' then perform crm_private.so_ask(o, coalesce(v_on, crm_private.today_ist() + case when p_answer = 'told' then 1 else 3 end));
  end if;
  if v_decision is not null then perform crm_private.write_event('second_opinion.decided', o.centre_id, 'second_opinion', o.id, jsonb_strip_nulls(jsonb_build_object('second_opinion_id', o.id, 'decision', v_decision, 'on', v_on, 'appointment_id', v_appt, 'admission_case_id', v_case, 'reason_code', upper(p ->> 'reason'))), o.person_id, pe.health1_id); end if;
end $$;
create or replace function crm.second_opinion_answer(p_id uuid, p_answer text, p jsonb default '{}'::jsonb) returns void language sql security invoker set search_path = '' as $$ select crm_private.second_opinion_answer(p_id, p_answer, p) $$;

-- 2. Told the old way, without an answer: a case or a visit is opened by rule as before (event_loops). For the other advice the question is still open.
select crm_private.put_in('crm_private.second_opinion_step(uuid, text, uuid, text, text, text)', 'so_ask', array[
E'    perform crm_private.so_close_tasks(o.id, ''done'', ''Patient told'');\n',
E'    perform crm_private.so_close_tasks(o.id, ''done'', ''Patient told'');\n    if coalesce(o.advice, '''') in (''agree'', ''change_treatment'') then perform crm_private.so_ask(o, crm_private.today_ist() + 1); update crm.second_opinion set decision = ''thinking'' where id = o.id; end if;\n']);

select crm_private.put_in('crm_private.event_loops()', '''second_opinion.shared'' and not (new.payload ? ''answer'')', array['elsif new.name = ''second_opinion.shared'' then', 'elsif new.name = ''second_opinion.shared'' and not (new.payload ? ''answer'') then',
  -- A case that is open with this doctor already keeps the name of its operation.
  'perform crm_private.case_open(o.centre_id, o.person_id, o.consultant_id, ''Advised in a second opinion'', ''planned'');',
  'perform crm_private.case_open(o.centre_id, o.person_id, o.consultant_id, case when not exists (select 1 from crm.admission_case oc where oc.person_id = o.person_id and oc.consultant_id = o.consultant_id and oc.closed_at is null and oc.deleted_at is null) then ''Advised in a second opinion'' end, ''planned'');']);

-- 3. The call page and its answers.
select crm_private.put_in('crm_private.call_card(uuid)', 'SO_ASK', array[
E'''CASE_FOLLOW_UP'', ''ADMIT_MISSED'', ''SURGERY_REDATE'');\n  j := jsonb_build_object(', E'''CASE_FOLLOW_UP'', ''ADMIT_MISSED'', ''SURGERY_REDATE'', ''SO_SHARE'', ''SO_ASK'');\n  j := jsonb_build_object(',
E'  if v_code in (''TEST_CALL'', ''TEST_TELL'') then\n', E'  if k.subject_type = ''second_opinion'' then
    j := j || jsonb_build_object(''opinion'', (select jsonb_build_object(''id'', so.id, ''ref'', so.ref, ''question'', so.question, ''text'', so.opinion, ''advice'', so.advice, ''consultant_id'', so.consultant_id, ''speciality_id'', so.speciality_id, ''doctor'', (select full_name from crm.consultant where id = so.consultant_id), ''told_at'', so.shared_at, ''said'', so.decision_note) from crm.second_opinion so where so.id = k.subject_id));
  end if;
  if v_code in (''TEST_CALL'', ''TEST_TELL'') then\n']);
select crm_private.put_in('crm_private.call_save(uuid, text, jsonb)', 'SO_ASK', array[
E'  elsif v_code = ''DESK_ASK'' then\n', E'  elsif v_code in (''SO_SHARE'', ''SO_ASK'') then
    if p_answer in (''book'', ''operation'', ''later'', ''thinking'', ''declined'', ''told'') then perform crm_private.second_opinion_answer(k.subject_id, p_answer, p); return; end if;

  elsif v_code = ''DESK_ASK'' then\n']);

-- A visit booked with that doctor or speciality in any other way settles it too.
select crm_private.put_in('crm_private.booking_settles(uuid)', 'second_opinion', array[
E'  perform crm_private.no_show_settled(a.person_id, a.consultant_id, a.speciality_id, ''Booked again'');\n',
E'  perform crm_private.no_show_settled(a.person_id, a.consultant_id, a.speciality_id, ''Booked again'');
  perform crm_private.so_close_tasks(o.id, ''done'', ''Visit booked'') from crm.second_opinion o where o.person_id = a.person_id and o.status = ''shared'' and o.decision = ''thinking'' and o.deleted_at is null and (o.consultant_id = a.consultant_id or o.speciality_id = a.speciality_id);
  update crm.second_opinion o set decision = ''comes'', decided_at = now(), appointment_id = a.id where o.person_id = a.person_id and o.status = ''shared'' and o.decision = ''thinking'' and o.deleted_at is null and (o.consultant_id = a.consultant_id or o.speciality_id = a.speciality_id);\n']);

-- 4. The patient line: told, but the answer is still open.
do $do$
declare v text := pg_get_viewdef('crm_private.open_item'::regclass); i int := 1; n int; a text[] := array[
  E'            ELSE ''Opinion ready, tell the patient''::text\n        END AS state,\n    NULL::date AS state_on,\n    NULL::date AS plan_on,',
  E'            WHEN ''shared''::text THEN ''Told the opinion, still thinking''::text\n            ELSE ''Opinion ready, tell the patient''::text\n        END AS state,\n    NULL::date AS state_on,\n    NULL::date AS plan_on,',
  E'WHERE ((o.status = ANY (ARRAY[''received''::text, ''with_doctor''::text, ''opinion_given''::text])) AND (o.deleted_at IS NULL))',
  E'WHERE (((o.status = ANY (ARRAY[''received''::text, ''with_doctor''::text, ''opinion_given''::text])) OR ((o.status = ''shared''::text) AND (o.decision = ''thinking''::text))) AND (o.deleted_at IS NULL))'];
begin
  if position('still thinking''::text' in v) > 0 and position('Told the opinion' in v) > 0 then return; end if;
  while i < array_length(a, 1) loop
    n := (length(v) - length(replace(v, a[i], ''))) / length(a[i]); if n <> 1 then raise exception 'crm_private.open_item is not what this migration expects (% times): %', n, left(a[i], 80); end if;
    v := replace(v, a[i], a[i + 1]); i := i + 2;
  end loop;
  execute 'create or replace view crm_private.open_item as ' || v;
end $do$;

-- What the patient wants, in the list and on the page.
create or replace view crm.second_opinion_live with (security_invoker = true) as
select o.id, o.centre_id, o.ref, o.person_id, p.full_name, p.health1_id, o.speciality_id, sp.name as speciality_name, o.consultant_id, k.full_name as consultant_name, o.source, o.question, o.current_advice, o.status, o.opinion, o.advice, o.opinion_at,
  crm_private.staff_name(o.opinion_by) as opinion_by_name, o.shared_how, o.shared_at, o.appointment_id, o.cancel_note, o.created_at, o.decision, o.decided_at, crm_private.staff_name(o.decided_by) as decided_by_name, o.decision_note, r.name as decline_reason, o.decline_reason_id
from crm.second_opinion o join crm.person p on p.id = o.person_id left join crm.speciality sp on sp.id = o.speciality_id left join crm.consultant k on k.id = o.consultant_id left join crm.decline_reason r on r.id = o.decline_reason_id
where o.deleted_at is null;

-- 5. The side panel: whom to give it to, and the opinion itself.
create or replace function crm_private.opinion_doctors(p_centre uuid, p_speciality uuid) returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'name', x.full_name, 'speciality', x.speciality, 'same', x.same, 'open', x.open, 'hours', x.hours) order by x.same desc, x.open, x.hours nulls last, x.full_name), '[]'::jsonb)
  from (select c.id, c.full_name, sp.name as speciality, coalesce(c.speciality_id = p_speciality, false) as same,
      (select count(*) from crm.second_opinion o where o.consultant_id = c.id and o.status = 'with_doctor' and o.deleted_at is null) as open,
      (select round((percentile_cont(0.5) within group (order by extract(epoch from o.opinion_at - o.created_at)) / 3600)::numeric) from crm.second_opinion o where o.consultant_id = c.id and o.opinion_at > now() - interval '180 days' and o.deleted_at is null) as hours
    from crm.consultant c left join crm.speciality sp on sp.id = c.speciality_id where c.centre_id = p_centre and c.active and c.deleted_at is null) x
$$;
select crm_private.put_in('crm_private.side_more(crm.line_row)', '''opinion''', array[E'  elsif l.kind = ''homecare'' then\n',
E'  elsif l.kind = ''opinion'' then
    select jsonb_build_object(''opinion'', jsonb_build_object(''id'', so.id, ''person'', so.person_id, ''ref'', so.ref, ''status'', so.status, ''question'', so.question, ''told'', so.current_advice, ''speciality'', (select name from crm.speciality where id = so.speciality_id), ''doctor'', (select full_name from crm.consultant where id = so.consultant_id), ''since'', so.created_at,
        ''papers'', case when crm_private.can(''documents.view'', c) then (select count(*) from crm.patient_document d where d.person_id = so.person_id and d.deleted_at is null) end,
        ''mine'', exists (select 1 from crm.consultant m where m.id = so.consultant_id and m.staff_id = crm_private.current_staff_id()), ''can'', crm_private.can(''opinion.manage'', c),
        ''doctors'', case when so.status in (''received'', ''with_doctor'') and crm_private.can(''opinion.manage'', c) then crm_private.opinion_doctors(so.centre_id, so.speciality_id) end))
      into v from crm.second_opinion so where so.id = l.subject_id;
  elsif l.kind = ''homecare'' then\n']);

revoke execute on function crm_private.opinion_words(text), crm_private.so_ask(crm.second_opinion, date), crm_private.second_opinion_answer(uuid, text, jsonb), crm_private.opinion_doctors(uuid, uuid), crm.second_opinion_answer(uuid, text, jsonb) from public, anon;
grant execute on function crm_private.second_opinion_answer(uuid, text, jsonb), crm.second_opinion_answer(uuid, text, jsonb) to authenticated, service_role;

-- 6. "Lives in another town" is a reason for visits to the hospital. Care at home comes to the patient.
do $do$
declare v text := pg_get_viewdef('crm_private.line_calc'::regclass); a text := '(NULLIF(btrim(p.city), ''''::text) IS NOT NULL) AND'; begin
  if position('(i.kind <> ''homecare''::text) AND ' || a in v) > 0 then return; end if;
  if (length(v) - length(replace(v, a, ''))) / length(a) <> 1 then raise exception 'crm_private.line_calc is not what this migration expects'; end if;
  execute 'create or replace view crm_private.line_calc as ' || replace(v, a, '(i.kind <> ''homecare''::text) AND ' || a);
end $do$;
