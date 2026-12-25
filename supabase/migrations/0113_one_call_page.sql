-- The call page saves in one step: whatever the patient said, one function records it, books what has to be booked and closes the call,
-- all together or not at all. Also: free times for the next days in one call, the word list in one call, a note on late work, and a few
-- more facts for the call page and My work.
-- Touches nothing in public.
-- Rollback: revoke execute on the new functions; call_card, my_list and case_book_date can be put back from 0111, 0112 and the live copy in git.

-- 1. Free times of a doctor for the next days ------------------------------------------------------------------------------------------------

create or replace function crm.slots_ahead(p_consultant uuid, p_centre uuid, p_from date default null, p_days int default 10)
returns jsonb language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('day', d.day, 'free', coalesce((select jsonb_agg(s.slot_start order by s.slot_start) from crm.appointment_slots(p_consultant, p_centre, d.day) s where s.booked < s.capacity and s.slot_start > now()), '[]'::jsonb)) order by d.day), '[]'::jsonb)
  from (select (greatest(coalesce(p_from, crm_private.today_ist()), crm_private.today_ist()) + g.n)::date as day from generate_series(0, least(greatest(coalesce(p_days, 10), 1), 21) - 1) as g(n)) d
$$;

-- 2. The word list of one language -------------------------------------------------------------------------------------------------------------

create or replace function crm.screen_words(p_lang text)
returns jsonb language sql stable set search_path = '' as $$
  select coalesce(jsonb_object_agg(x.en, x.word), '{}'::jsonb) from (
    select distinct on (t.en) t.en, case p_lang when 'gu' then t.gu when 'hi' then t.hi end as word from crm.translation t where t.deleted_at is null and p_lang in ('gu', 'hi') order by t.en, t.reviewed desc, t.key) x
  where x.word is not null and x.word <> '' and x.word <> x.en
$$;

-- 3. A note on late work that was sent up ---------------------------------------------------------------------------------------------------------

create or replace function crm_private.escalation_note(p_task uuid, p_note text)
returns void language plpgsql security definer set search_path = '' as $$
declare e record; n int := 0;
begin
  for e in select x.id from crm.escalation x where x.task_id = p_task and x.closed_at is null and crm_private.has_role(x.to_role_id, x.centre_id) loop
    perform crm_private.escalation_close(e.id, p_note); n := n + 1;
  end loop;
  if n = 0 then raise exception 'Somebody has already dealt with this' using errcode = 'check_violation'; end if;
end $$;

-- 4. An admission date, set by whoever is allowed to move it ----------------------------------------------------------------------------------------

create or replace function crm_private.case_set_date(p_case uuid, p_on date)
returns void language plpgsql security definer set search_path = '' as $$
declare c crm.admission_case; v_h1 text;
begin
  select * into c from crm.admission_case where id = p_case and deleted_at is null for update;
  if c.id is null then raise exception 'Case not found'; end if;
  if c.closed_at is not null then raise exception 'This case is closed'; end if;
  if p_on is null or p_on < crm_private.today_ist() then raise exception 'Pick the admission date, today or later' using errcode = 'check_violation'; end if;
  update crm.admission_case set planned_admission_on = p_on, decision = 'date_given' where id = c.id;
  select health1_id into v_h1 from crm.person where id = c.person_id;
  if c.decision is distinct from 'date_given' then
    perform crm_private.write_event('decision.captured', c.centre_id, 'admission_case', c.id,
      jsonb_build_object('admission_case_id', c.id, 'decision_code', 'date_given'), c.person_id, v_h1, null, null, null, 'screen', null, null, c.speciality_id, c.consultant_id);
  end if;
  perform crm_private.write_event('admission.date.booked', c.centre_id, 'admission_case', c.id,
    jsonb_build_object('admission_case_id', c.id, 'admit_on', p_on, 'changed', c.planned_admission_on is not null),
    c.person_id, v_h1, null, null, null, 'screen', null, null, c.speciality_id, c.consultant_id);
end $$;
create or replace function crm_private.case_book_date(p_case uuid, p_on date)
returns void language plpgsql security definer set search_path = '' as $$
declare c crm.admission_case := crm_private.case_for_work(p_case);
begin
  perform crm_private.case_set_date(c.id, p_on);
end $$;

-- 5. Saving a call -----------------------------------------------------------------------------------------------------------------------------------

create or replace function crm_private.call_save(p_task uuid, p_answer text, p jsonb default '{}'::jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare
  k crm.task; v_code text; v_note text := left(nullif(btrim(coalesce(p ->> 'note', '')), ''), 500); v_slot timestamptz := nullif(p ->> 'slot', '')::timestamptz; v_doc uuid := nullif(p ->> 'consultant_id', '')::uuid;
  v_on date := nullif(p ->> 'on', '')::date; v_at timestamptz := nullif(p ->> 'at', '')::timestamptz; v_reason text := nullif(btrim(coalesce(p ->> 'reason', '')), ''); v_case uuid; c crm.admission_case; v_lead uuid; a crm.appointment; t uuid; n int := 0; v_done text;
begin
  select * into k from crm.task where id = p_task and deleted_at is null for update;
  if k.id is null or not crm_private.can_work_task(k.id) then raise exception 'This is not on your list' using errcode = 'insufficient_privilege'; end if;
  if k.status <> 'open' then raise exception 'Someone has already done this' using errcode = 'check_violation'; end if;
  select code into v_code from crm.task_type where id = k.task_type_id;

  if p_answer in ('no_answer', 'again') then perform crm_private.task_answer(k.id, p_answer, v_note, v_at, v_reason); return; end if;

  if k.subject_type = 'lead' then
    if p_answer = 'book' then
      perform crm_private.lead_log_call(k.subject_id, 'spoke', v_note);
      perform crm_private.appointment_book(null, k.subject_id, v_doc, k.centre_id, v_slot, 'NEW', v_note);
      v_done := 'Appointment booked';
    elsif p_answer = 'not_interested' then perform crm_private.lead_close(k.subject_id, v_reason, v_note, v_on); v_done := 'Not interested';
    elsif p_answer = 'wrong' then perform crm_private.lead_log_call(k.subject_id, 'wrong_number', v_note); v_done := 'Wrong number'; end if;

  elsif v_code = 'APPT_CONFIRM' then
    if p_answer = 'coming' then perform crm_private.appointment_confirm(k.subject_id, 'confirmed', v_note); v_done := 'Coming';
    elsif p_answer = 'move' then perform crm_private.appointment_reschedule(k.subject_id, v_slot); v_done := 'Moved to another time';
    elsif p_answer = 'cancel' then perform crm_private.appointment_cancel(k.subject_id, v_reason, v_note); v_done := 'Not coming'; end if;

  elsif v_code = 'NO_SHOW_CALLBACK' then
    if p_answer = 'book' then
      select * into a from crm.appointment where id = k.subject_id;
      select l.id into v_lead from crm.lead l where l.id = a.lead_id and l.closed_at is null and l.deleted_at is null;
      perform crm_private.appointment_book(k.person_id, v_lead, coalesce(v_doc, a.consultant_id), k.centre_id, v_slot, coalesce((select code from crm.appointment_type where id = a.appointment_type_id), 'NEW'), v_note);
      v_done := 'Booked again';
    elsif p_answer = 'declined' then perform crm_private.task_answer(k.id, 'declined', v_note, null, v_reason); return; end if;

  elsif v_code = 'VISIT_BOOK' or (v_code = 'FOLLOWUP' and p_answer in ('book', 'later', 'declined')) then
    if p_answer in ('book', 'later', 'declined') then perform crm_private.visit_due_plan(k.subject_id, p_answer, v_doc, v_slot, v_on, v_reason, v_note); v_done := 'Planned'; end if;

  elsif v_code = 'FOLLOWUP' then
    if p_answer in ('fine', 'concern') then perform crm_private.followup_log(k.subject_id, p_answer, v_note, null); v_done := 'Spoken to'; end if;

  elsif v_code = 'TEST_CALL' then
    if p_answer in ('later', 'outside', 'declined') then
      for t in select o.id from crm.care_order o where o.person_id = k.person_id and o.centre_id = k.centre_id and o.status = 'advised' and o.deleted_at is null
                 and (jsonb_array_length(coalesce(p -> 'tests', '[]'::jsonb)) = 0 or o.id::text in (select jsonb_array_elements_text(p -> 'tests'))) order by o.created_at loop
        perform crm_private.order_plan(t, p_answer, v_on, v_reason, v_note); n := n + 1;
        if p_answer = 'outside' and coalesce((p ->> 'have_report')::boolean, false) then perform crm_private.order_step(t, 'reported', false); end if;
      end loop;
      if n = 0 then raise exception 'Tick the tests you spoke about' using errcode = 'check_violation'; end if;
      v_done := case p_answer when 'later' then 'Will come for the test' when 'outside' then 'Did it outside' else 'Not doing it' end;
    end if;

  elsif v_code = 'TEST_TELL' then
    if p_answer in ('told', 'told_book') then
      if p_answer = 'told_book' then perform crm_private.appointment_book(k.person_id, null, v_doc, k.centre_id, v_slot, 'FOLLOW_UP', v_note); end if;
      perform crm_private.order_told(k.person_id, k.centre_id, v_note); v_done := 'Patient told';
    end if;

  elsif v_code in ('CASE_FOLLOW_UP', 'ADMIT_MISSED', 'SURGERY_REDATE', 'INSURANCE_TELL', 'PREOP_CALL') then
    v_case := case k.subject_type when 'admission_case' then k.subject_id when 'insurance_request' then (select admission_case_id from crm.insurance_request where id = k.subject_id) when 'ot_booking' then (select admission_case_id from crm.ot_booking where id = k.subject_id) end;
    select * into c from crm.admission_case where id = v_case and deleted_at is null;
    if v_code = 'PREOP_CALL' then
      if p_answer = 'ready' then perform crm_private.preop_call(v_case, 'ready', v_note); v_done := 'Ready to come';
      elsif p_answer = 'date' then
        if v_on is null or v_on <= crm_private.today_ist() then raise exception 'Pick the new day' using errcode = 'check_violation'; end if;
        perform crm_private.preop_call(v_case, 'needs_change', coalesce(v_note, 'Wants another date'));
        perform crm_private.case_set_date(v_case, v_on); v_done := 'New date fixed';
      elsif p_answer = 'problem' then
        if v_note is null then raise exception 'Write what is not ready' using errcode = 'check_violation'; end if;
        perform crm_private.preop_call(v_case, 'needs_change', v_note);
        perform crm_private.desk_ask_new(k.person_id, k.centre_id, (select id from crm.role where code = 'counsellor'), 'Admission tomorrow, not ready: ' || v_note, k.owner_role_id, false);
        -- The call stays open: the desk rings the patient again once the counsellor has answered.
        perform crm_private.task_answer(k.id, 'again', null, now() + interval '2 hours', null); return;
      end if;
    elsif v_code = 'INSURANCE_TELL' and (c.id is null or c.closed_at is not null or exists (select 1 from crm.admission ad where ad.admission_case_id = c.id and ad.deleted_at is null and ad.status <> 'cancelled')) then
      -- The patient is already in a bed, or the case is over: telling them is all there is to do.
      if p_answer in ('told', 'date', 'thinking') then v_done := coalesce(v_note, 'Told the patient'); end if;
    elsif p_answer in ('date', 'thinking', 'comparing', 'told', 'see_doctor') then
      perform crm_private.case_for_work(v_case);
      -- This call is over; the next one is set by what the patient said.
      perform crm_private.finish_task(k.id, 'done', coalesce(v_note, case p_answer when 'date' then 'Gave a date' when 'comparing' then 'Comparing hospitals' when 'see_doctor' then 'Will see the doctor again' else 'Still thinking' end), 'screen', null, null);
      if p_answer <> 'date' then update crm.admission_case set planned_admission_on = null where id = v_case and planned_admission_on is not null and (v_code = 'SURGERY_REDATE' or planned_admission_on < crm_private.today_ist()); end if;
      if p_answer = 'date' then
        if v_on is null then raise exception 'Pick the admission date' using errcode = 'check_violation'; end if;
        perform crm_private.case_set_date(v_case, v_on);
        perform crm_private.case_log_contact(v_case, 'follow_up', coalesce(v_note, 'Gave a date: ' || to_char(v_on, 'FMDD Mon')), null);
      elsif p_answer = 'see_doctor' then
        perform crm_private.appointment_book(k.person_id, null, coalesce(v_doc, c.consultant_id), k.centre_id, v_slot, 'FOLLOW_UP', v_note);
        perform crm_private.case_log_contact(v_case, 'follow_up', coalesce(v_note, 'Will see the doctor again'), 'thinking');
      else
        perform crm_private.case_log_contact(v_case, 'follow_up', coalesce(v_note, case when v_code = 'INSURANCE_TELL' then 'Told what the insurer decided' end), case when p_answer = 'comparing' then 'comparing' else 'thinking' end);
      end if;
      return;
    elsif p_answer = 'lost' then
      perform crm_private.case_close_lost(v_case, v_reason, p ->> 'lost_to', nullif(p ->> 'quoted_paise', '')::bigint, v_note); v_done := 'Not going ahead';
    end if;

  elsif v_code = 'DAYCARE_CONFIRM' then
    if p_answer = 'coming' then v_done := 'Coming';
    elsif p_answer = 'not_coming' then
      perform crm_private.daycare_step(k.subject_id, 'cancel', v_note);
      -- A session that is off still has to be booked again.
      perform crm_private.new_task('DAYCARE_MISSED', k.centre_id, k.person_id, 'daycare_session', k.subject_id, 'Not coming for day-care: fix another day', null, null, 1440);
      v_done := 'Not coming';
    end if;

  elsif v_code = 'HC_CONFIRM' then
    if p_answer = 'coming' then perform crm_private.health_check_step(k.subject_id, 'confirm', v_note); v_done := 'Coming';
    elsif p_answer = 'not_coming' then perform crm_private.health_check_step(k.subject_id, 'cancel', v_note); v_done := 'Not coming'; end if;

  elsif v_code = 'DESK_ASK' then
    if p_answer = 'reply' then perform crm_private.desk_ask_answer(k.subject_id, v_note); return; end if;

  elsif v_code in ('HC_REPEAT', 'DAYCARE_MISSED', 'FOLLOWUP_UNREACHED') then
    if p_answer <> 'done' then perform crm_private.task_answer(k.id, p_answer, v_note, v_at, v_reason); return; end if;

  elsif p_answer = 'done' then
    if v_note is null then raise exception 'Write what was done' using errcode = 'check_violation'; end if;
    v_done := v_note;
  end if;

  if v_done is null then raise exception 'Pick what happened on the call' using errcode = 'check_violation'; end if;
  -- Most answers close the call themselves; the rest is closed here.
  if exists (select 1 from crm.task x where x.id = k.id and x.status = 'open') then perform crm_private.finish_task(k.id, 'done', coalesce(v_note, v_done), 'screen', null, null); end if;
end $$;

-- 6. More on the call page and on My work ----------------------------------------------------------------------------------------------------------------

do $$ declare v text; v_line text := '  perform crm_private.log_list(''call_page'', array[k.person_id], k.centre_id);'; begin
  v := pg_get_functiondef('crm_private.call_card(uuid)'::regprocedure);
  if position(v_line in v) = 0 then raise exception 'call_card has changed: update this step'; end if;
  v := replace(v, v_line, $x$  if k.subject_type = 'desk_ask' then
    j := j || jsonb_build_object('ask', (select jsonb_build_object('id', d.id, 'question', d.question, 'answer', d.answer, 'from_desk', rf.name, 'from_name', sf.full_name, 'at', d.created_at) from crm.desk_ask d left join crm.role rf on rf.id = d.from_role_id join crm.staff sf on sf.id = d.from_staff_id where d.id = k.subject_id));
  end if;
  if v_code = 'TEST_SEE' then
    j := j || jsonb_build_object('report', (select jsonb_build_object('id', o.id, 'test', o.test_name, 'reported_at', o.reported_at, 'critical', o.is_critical, 'place', o.place, 'in_bed', exists (select 1 from crm.admission ad where ad.id = o.admission_id and ad.status = 'admitted'), 'doctor', cs.full_name) from crm.care_order o left join crm.consultant cs on cs.id = o.consultant_id where o.id = k.subject_id));
  end if;
  -- What else is open for this patient, so one call can deal with all of it.
  j := j || jsonb_build_object('also', (select coalesce(jsonb_agg(to_jsonb(z)), '[]'::jsonb) from (select i.kind, i.what, i.doctor, i.state, i.state_on, i.desk from crm_private.line_item i where i.person_id = k.person_id and i.task_id is distinct from k.id and i.id is distinct from k.subject_id order by i.later, i.late desc, i.due_at nulls last limit 4) z));
$x$ || v_line);
  execute v;
  v := pg_get_functiondef('crm_private.my_list(uuid, uuid, text)'::regprocedure);
  v_line := '''numbers'', crm_private.desk_numbers(v_role.code, v_centres))';
  if position(v_line in v) = 0 then raise exception 'my_list has changed: update this step'; end if;
  v := replace(v, v_line, '''numbers'', case when p_tab = ''none'' then ''[]''::jsonb else crm_private.desk_numbers(v_role.code, v_centres) end, ''done_today'', (select count(*) from crm.task d where d.completed_by = v_me and d.status = ''done'' and d.completed_at >= v_end - interval ''1 day''))');
  execute v;
end $$;

-- 7. Wrappers and rights -----------------------------------------------------------------------------------------------------------------------------------

create or replace function crm.escalation_note(p_task uuid, p_note text) returns void language sql set search_path = '' as $$ select crm_private.escalation_note(p_task, p_note) $$;
create or replace function crm.call_save(p_task uuid, p_answer text, p jsonb default '{}'::jsonb) returns void language sql set search_path = '' as $$ select crm_private.call_save(p_task, p_answer, p) $$;

do $$ declare f record; begin
  for f in select p.oid::regprocedure as sig, p.proname, n.nspname from pg_catalog.pg_proc p join pg_catalog.pg_namespace n on n.oid = p.pronamespace
           where n.nspname in ('crm', 'crm_private') and p.proname in ('slots_ahead', 'screen_words', 'escalation_note', 'case_set_date', 'case_book_date', 'call_save', 'call_card', 'my_list') loop
    execute format('revoke execute on function %s from public, anon, authenticated', f.sig);
    execute format('grant execute on function %s to service_role', f.sig);
    if f.proname <> 'case_set_date' then execute format('grant execute on function %s to authenticated', f.sig); end if;
  end loop;
end $$;
