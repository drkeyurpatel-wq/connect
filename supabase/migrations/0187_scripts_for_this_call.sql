-- 0187: what to say on a call fits the call.
--   1. call_card gives the script that fits best: one written for this step of the follow-up (task code and step, "FOLLOWUP:DAY3_CHECK"), then one for its kind ("FOLLOWUP:visit"), then the one for the kind of
--      task. It also says who is calling and from which hospital, so that the screen can fill the gaps of the script.
--   2. Three more scripts for the calls after going home. Until now the day-1 script stood beside all of them, also beside "book the follow-up visit". All of them are drafts until a doctor has read them.
-- Touches nothing in public.
-- Rollback: put the old piece of call_card back (0111 and later files); set deleted_at on the three articles.
select crm_private.put_in('crm_private.call_card(uuid)', '''hospital'', (select x.name', array[
  $f$    'script', (select jsonb_build_object('title', s.title, 'body', s.body) from crm.kb_article s where v_code = any (s.task_codes) and s.active and s.deleted_at is null and (s.centre_id is null or s.centre_id = k.centre_id) order by s.display_order limit 1),$f$,
  $t$    'script', (select jsonb_build_object('title', s.title, 'body', s.body, 'me', crm_private.staff_name(crm_private.current_staff_id()), 'hospital', (select x.name from crm.centre x where x.id = k.centre_id)) from crm.kb_article s where s.task_codes && array[v_code, v_code || ':' || f.step_code, v_code || ':' || f.kind] and s.active and s.deleted_at is null and (s.centre_id is null or s.centre_id = k.centre_id)
        order by ((v_code || ':' || f.step_code) = any (s.task_codes)) is true desc, ((v_code || ':' || f.kind) = any (s.task_codes)) is true desc, s.display_order limit 1),$t$]);
comment on column crm.kb_article.task_codes is 'The kinds of call this script is shown for on the call page. A code may be narrowed to one step or kind of follow-up: FOLLOWUP:DAY3_CHECK, FOLLOWUP:visit.';

-- "Yesterday" is only right when the call is made in time.
update crm.kb_article set body = replace(body, '<Patient> went home yesterday.', '<Patient> went home <when>.') where 'FOLLOWUP' = any (task_codes) and body like '%<Patient> went home yesterday.%' and deleted_at is null;

insert into crm.kb_article (kind, desk, title, situation, body, reviewed, active, display_order, task_codes)
select 'script', 'followup', v.title, v.situation, v.body, false, true, v.ord, v.codes from (values
  ('Day-3 call after going home', 'The second call after a stay: is the patient getting better?', E'Say: "Namaste, I am <your name> from Health1 Hospital. <Patient> went home <when>. How has it been since then?"\nAsk, one at a time:\n- Is the pain less than on the first day?\n- Any fever, bleeding, swelling, a red or wet wound, or trouble breathing?\n- Are they eating, sleeping and moving as the doctor said?\n- Are the medicines taken on time, and is one of them running out?\n- Do they know the day of the follow-up visit?\nIf anything sounds wrong: pick "Has a problem" and write it in their words. The doctor is told at once.\nNever change a medicine on the phone.', 41, array['FOLLOWUP:DAY3_CHECK']),
  ('Follow-up visit: remind or book', 'The patient is due for a check-up after a stay.', E'Say: "Namaste, I am <your name> from Health1 Hospital. It is time for the check-up of <Patient> with Dr <doctor''s name>. How are they doing?"\nListen for fever, more pain, bleeding, swelling or trouble breathing. If there is any: pick "Has a problem", do not only book a visit.\nThen say: "Which day suits you, in the morning or in the afternoon?"\nTell them to bring:\n- the discharge papers and the medicines they take\n- new reports and X-rays\nIf they feel well and do not want to come: say that the doctor checks the wound and the medicines, and offer a video visit. If they still say no, record the reason.', 42, array['FOLLOWUP:visit', 'FOLLOWUP:DAY7_VISIT']),
  ('30 days after going home', 'How the patient is after a month, and what they think of us.', E'Say: "Namaste, I am <your name> from Health1 Hospital. <Patient> went home <when>. How are they now?"\nAsk, one at a time:\n- Can they do their daily work again?\n- Is there still pain, and how much from 0 to 10?\n- Did they come for the follow-up visit, and is another one fixed?\n- How happy were they with us, from 0 to 10?\nIf they are unhappy: listen to the end, do not explain. The unit head calls them back.\nIf they are happy: thank them. If they like, send them the link to write a review.', 43, array['FOLLOWUP:DAY30_OUTCOME', 'FOLLOWUP:survey'])) v(title, situation, body, ord, codes)
where not exists (select 1 from crm.kb_article a where a.task_codes && v.codes and a.deleted_at is null);

-- 3. A problem told on the call about a visit. Until now the desk could only book, plan or close the visit; a fever went into a note that no doctor saw. Now the doctor's team is told at once, and the
--    visit itself is not forgotten: it comes back tomorrow.
select crm_private.put_in('crm_private.call_save(uuid,text,jsonb)', 'Told a problem on the phone', array[
  $f$  elsif v_code = 'VISIT_BOOK' or (v_code = 'FOLLOWUP' and p_answer in ('book', 'later', 'declined')) then$f$,
  $t$  elsif v_code in ('VISIT_BOOK', 'FOLLOWUP') and p_answer = 'concern' and exists (select 1 from crm.followup_task f where f.id = k.subject_id and f.kind = 'visit') then
    if v_note is null then raise exception 'Write what the problem is' using errcode = 'check_violation'; end if;
    if v_code = 'FOLLOWUP' then
      perform crm_private.followup_log(k.subject_id, 'concern', v_note, null);
      perform crm_private.visit_due_add('REVIEW', f.centre_id, f.person_id, f.consultant_id, f.to_speciality_id, crm_private.today_ist() + 2, 'Told a problem on the phone: ' || v_note, null, null, f.admission_id, crm_private.today_ist() + 1)
        from crm.followup_task f where f.id = k.subject_id and coalesce(f.consultant_id, f.to_speciality_id) is not null;
      v_done := 'Has a problem: ' || v_note;
    else
      perform crm_private.desk_ask_new(k.person_id, k.centre_id, (select id from crm.role where code = 'patient_coordinator'), 'Told a problem on the phone: ' || v_note, k.owner_role_id, false);
      perform crm_private.task_answer(k.id, 'again', 'Told a problem on the phone: ' || v_note, now() + interval '1 day', null); return;
    end if;

  elsif v_code = 'VISIT_BOOK' or (v_code = 'FOLLOWUP' and p_answer in ('book', 'later', 'declined')) then$t$]);

-- 4. The same on the screen for incoming calls: the script knows who is speaking.
select crm_private.put_in('crm_private.enquiry_desk(uuid)', '''me'', crm_private.staff_name(', array[
  $f$jsonb_build_object('title', a.title, 'body', a.body)$f$, $t$jsonb_build_object('title', a.title, 'body', a.body, 'me', crm_private.staff_name(crm_private.current_staff_id()))$t$]);
