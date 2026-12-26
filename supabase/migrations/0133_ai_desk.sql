-- The AI desk. Five agents look at every open patient each quarter of an hour and prepare the next step: a message in the patient's language with
-- two free times, a question for the doctor, a bed that fits, a day for going home, late work for a colleague who has room.
-- Nothing leaves the hospital and nothing changes for a patient until a person approves it. Every prepared step is kept, with who decided and what was sent.
-- An agent can be switched off per hospital; when it speaks, after how long and in which words are settings.
-- Rollback: unschedule crm-ai-prepare; revoke execute on the functions below; put back crm_private.side, chart and pulse from 0131, 0132 and 0129.

create table if not exists crm.ai_rule (
  id uuid primary key default gen_random_uuid(), centre_id uuid references crm.centre (id), code text not null unique, agent text not null check (agent in ('enquiry', 'surgery', 'admission', 'beds', 'recovery')), kind text not null check (kind in ('message', 'person', 'doctor', 'bed', 'day')),
  name text not null check (char_length(name) between 3 and 80), what text not null check (char_length(what) between 3 and 300), template_code text, wait_hours numeric not null default 24 check (wait_hours between 0 and 720), min_risk int not null default 0 check (min_risk between 0 and 100), repeat_days int not null default 4 check (repeat_days between 0 and 90), active boolean not null default true, display_order int not null default 0,
  created_at timestamptz not null default now(), created_by uuid default crm_private.current_staff_id(), updated_at timestamptz not null default now(), deleted_at timestamptz);
create table if not exists crm.ai_switch (
  id uuid primary key default gen_random_uuid(), centre_id uuid not null references crm.centre (id), agent text not null check (agent in ('enquiry', 'surgery', 'admission', 'beds', 'recovery', 'ask', 'draft')), is_on boolean not null default true,
  created_at timestamptz not null default now(), created_by uuid default crm_private.current_staff_id(), updated_at timestamptz not null default now(), deleted_at timestamptz, unique (centre_id, agent));
create table if not exists crm.ai_action (
  id uuid primary key default gen_random_uuid(), centre_id uuid not null references crm.centre (id), person_id uuid references crm.person (id), rule_code text not null references crm.ai_rule (code), agent text not null, kind text not null,
  line_kind text not null, subject_id uuid not null, stop text not null, stage text not null, task_id uuid, why text, language text, body text, body_en text, to_staff_id uuid references crm.staff (id), target_id uuid, target_on date, target_label text, risk int not null default 0, value_paise bigint,
  status text not null default 'prepared' check (status in ('prepared', 'done', 'dismissed', 'expired')), final_body text, notification_id uuid, decided_at timestamptz, decided_by uuid references crm.staff (id), dismiss_reason text check (dismiss_reason in ('not_needed', 'wrong', 'later')), expires_at timestamptz not null, is_training boolean not null default false,
  created_at timestamptz not null default now(), created_by uuid default crm_private.current_staff_id(), updated_at timestamptz not null default now(), deleted_at timestamptz);
alter table crm.ai_action add column if not exists body_en text;
create unique index if not exists ai_action_once_idx on crm.ai_action (rule_code, subject_id) where status = 'prepared' and deleted_at is null;
create index if not exists ai_action_open_idx on crm.ai_action (centre_id, agent) where status = 'prepared' and deleted_at is null;
create index if not exists ai_action_person_idx on crm.ai_action (person_id) where deleted_at is null;
create index if not exists ai_action_subject_idx on crm.ai_action (subject_id, rule_code, decided_at);
create index if not exists ai_action_decided_idx on crm.ai_action (centre_id, decided_at) where status in ('done', 'dismissed');
create index if not exists ai_switch_created_by_idx on crm.ai_switch (created_by);

do $$ declare t text; begin
  foreach t in array array['ai_rule', 'ai_switch', 'ai_action'] loop
    if not exists (select 1 from pg_trigger where tgrelid = ('crm.' || t)::regclass and tgname = 'touch_updated_at') then execute format('create trigger touch_updated_at before update on crm.%I for each row execute function crm_private.touch_updated_at()', t); end if;
    execute format('alter table crm.%I enable row level security', t);
  end loop;
  if not exists (select 1 from pg_policy where polrelid = 'crm.ai_rule'::regclass) then
    create policy ai_rule_read on crm.ai_rule for select to authenticated using ((select crm_private.current_staff_id()) is not null);
    create policy ai_rule_change on crm.ai_rule for update to authenticated using (crm_private.can('masters.manage', centre_id)) with check (crm_private.can('masters.manage', centre_id));
    create policy ai_switch_read on crm.ai_switch for select to authenticated using (crm_private.sees_centre(centre_id));
    create policy ai_action_read on crm.ai_action for select to authenticated using (crm_private.can('audit.view', centre_id));
  end if;
end $$;
-- ai_action carries amounts and message texts: the screens read it only through the functions below, which check each right.
grant select on crm.ai_rule, crm.ai_switch to authenticated, service_role; grant select on crm.ai_action to service_role; revoke select on crm.ai_action from authenticated; grant update on crm.ai_rule to authenticated;
revoke insert, delete on crm.ai_rule from authenticated; revoke insert, update, delete on crm.ai_switch, crm.ai_action from authenticated;
select crm_private.attach_audit();

insert into crm.ai_rule (code, agent, kind, name, what, template_code, wait_hours, min_risk, repeat_days, display_order) values
  ('ENQ_NO_ANSWER', 'enquiry', 'message', 'Ask for a good time to call', 'After two calls without an answer: a message that asks for a good time.', 'ai_enquiry_no_answer', 2, 0, 3, 50),
  ('ENQ_BOOK', 'enquiry', 'message', 'Offer two free times', 'Spoke to us but did not book: a message with two free times of the right doctor.', 'ai_enquiry_book', 24, 0, 4, 40),
  ('VISIT_MISSED', 'enquiry', 'message', 'New times after a missed visit', 'Did not come: a message with two new times, the same day.', 'ai_visit_missed', 0, 0, 7, 30),
  ('SURG_QUIET', 'surgery', 'message', 'Ask the family for their questions', 'Cost told and nobody has spoken to the family since: a message that offers a call about cost, insurance and dates.', 'ai_surgery_quiet', 48, 0, 4, 20),
  ('SURG_DOCTOR', 'surgery', 'doctor', 'Doctor to call the patient', 'Comparing hospitals, or the insurer said no: asks the doctor to call the patient today.', null, 12, 55, 5, 10),
  ('PAPERS', 'admission', 'message', 'What to bring for the admission', 'Admission in the next three days and identity papers still open: a message with what to bring.', 'ai_papers', 0, 0, 7, 15),
  ('TEST_DUE', 'admission', 'message', 'Advised tests not done', 'A test advised by the doctor is late: a message that asks for a day.', 'ai_tests_due', 48, 0, 5, 45),
  ('BED_FIT', 'beds', 'bed', 'Give the bed that fits', 'A patient has arrived and a bed of the right kind is free.', null, 0, 0, 0, 1),
  ('HOME_DAY', 'beds', 'day', 'Day for going home', 'No going-home day is fixed: the usual stay for this operation, from our own patients.', null, 6, 0, 1, 5),
  ('SHARE_WORK', 'beds', 'person', 'Share late work', 'One person has far more late work than the others at the same desk: gives the oldest to a colleague with room.', null, 0, 0, 1, 60),
  ('REPORT_TELL', 'recovery', 'message', 'Report is ready', 'The doctor has seen the report and the patient does not know yet.', 'ai_report_ready', 0, 0, 5, 35),
  ('VISIT_DUE', 'recovery', 'message', 'Offer times for the check-up', 'A follow-up visit is due in two days or late and not booked: a message with two free times.', 'ai_visit_due', 0, 0, 5, 25),
  ('NOT_REACHED', 'recovery', 'message', 'Ask how the patient is', 'Not reached by phone after going home: a message the patient can answer with one word.', 'ai_after_home', 0, 0, 3, 12)
on conflict (code) do nothing;

insert into crm.message_template (code, name, channel, language, body, approval_status, is_promotional) values
  ('ai_enquiry_no_answer', 'Ask for a good time to call', 'whatsapp', 'en', 'Namaste {{name}}, this is {{hospital}}. You asked us about treatment and we tried to call you. When is a good time to talk? Reply with a time and we will call you.', 'draft', false),
  ('ai_enquiry_no_answer', 'Ask for a good time to call', 'whatsapp', 'gu', 'નમસ્તે {{name}}, {{hospital}} તરફથી. તમે સારવાર વિશે પૂછ્યું હતું અને અમે તમને ફોન કર્યો હતો. વાત કરવા માટે કયો સમય સારો રહેશે? સમય લખીને મોકલો, અમે ફોન કરીશું.', 'draft', false),
  ('ai_enquiry_no_answer', 'Ask for a good time to call', 'whatsapp', 'hi', 'नमस्ते {{name}}, {{hospital}} से। आपने इलाज के बारे में पूछा था और हमने आपको फ़ोन किया था। बात करने के लिए कौन सा समय ठीक रहेगा? समय लिखकर भेजें, हम फ़ोन करेंगे।', 'draft', false),
  ('ai_enquiry_book', 'Offer two free times', 'whatsapp', 'en', 'Namaste {{name}}, this is {{hospital}}. {{doctor}} has time: 1) {{slot1}} 2) {{slot2}}. Reply 1 or 2 and we will keep the time for you.', 'draft', false),
  ('ai_enquiry_book', 'Offer two free times', 'whatsapp', 'gu', 'નમસ્તે {{name}}, {{hospital}} તરફથી. {{doctor}} નો સમય મળી શકે છે: 1) {{slot1}} 2) {{slot2}}. 1 અથવા 2 લખીને મોકલો, અમે સમય રાખી લઈશું.', 'draft', false),
  ('ai_enquiry_book', 'Offer two free times', 'whatsapp', 'hi', 'नमस्ते {{name}}, {{hospital}} से। {{doctor}} का समय मिल सकता है: 1) {{slot1}} 2) {{slot2}}। 1 या 2 लिखकर भेजें, हम समय रख लेंगे।', 'draft', false),
  ('ai_visit_missed', 'New times after a missed visit', 'whatsapp', 'en', 'Namaste {{name}}, we missed you at {{hospital}}. {{doctor}} has time: 1) {{slot1}} 2) {{slot2}}. Reply 1 or 2 and we will book it for you.', 'draft', false),
  ('ai_visit_missed', 'New times after a missed visit', 'whatsapp', 'gu', 'નમસ્તે {{name}}, તમે {{hospital}} આવી શક્યા નહીં. {{doctor}} નો સમય: 1) {{slot1}} 2) {{slot2}}. 1 અથવા 2 લખીને મોકલો, અમે નવો સમય નક્કી કરી આપીશું.', 'draft', false),
  ('ai_visit_missed', 'New times after a missed visit', 'whatsapp', 'hi', 'नमस्ते {{name}}, आप {{hospital}} नहीं आ पाए। {{doctor}} का समय: 1) {{slot1}} 2) {{slot2}}। 1 या 2 लिखकर भेजें, हम नया समय तय कर देंगे।', 'draft', false),
  ('ai_surgery_quiet', 'Ask the family for their questions', 'whatsapp', 'en', 'Namaste {{name}}, this is {{hospital}}. {{doctor}} has advised treatment for you. Do you have a question about the cost, insurance or the date? Reply with a good time and we will call you.', 'draft', false),
  ('ai_surgery_quiet', 'Ask the family for their questions', 'whatsapp', 'gu', 'નમસ્તે {{name}}, {{hospital}} તરફથી. {{doctor}} એ તમને સારવારની સલાહ આપી છે. ખર્ચ, વીમો કે તારીખ વિશે કોઈ પ્રશ્ન છે? વાત કરવાનો સારો સમય લખીને મોકલો, અમે ફોન કરીશું.', 'draft', false),
  ('ai_surgery_quiet', 'Ask the family for their questions', 'whatsapp', 'hi', 'नमस्ते {{name}}, {{hospital}} से। {{doctor}} ने आपको इलाज की सलाह दी है। खर्च, बीमा या तारीख के बारे में कोई सवाल है? बात करने का सही समय लिखकर भेजें, हम फ़ोन करेंगे।', 'draft', false),
  ('ai_papers', 'What to bring for the admission', 'whatsapp', 'en', 'Namaste {{name}}, your admission at {{hospital}} is on {{date}}. Please bring your Aadhaar card, insurance or PMJAY card and old reports. If something is not clear, reply here.', 'draft', false),
  ('ai_papers', 'What to bring for the admission', 'whatsapp', 'gu', 'નમસ્તે {{name}}, {{hospital}} માં તમારે {{date}} ના રોજ દાખલ થવાનું છે. આધાર કાર્ડ, વીમા અથવા PMJAY કાર્ડ અને જૂના રિપોર્ટ સાથે લાવજો. કંઈ પૂછવું હોય તો અહીં લખો.', 'draft', false),
  ('ai_papers', 'What to bring for the admission', 'whatsapp', 'hi', 'नमस्ते {{name}}, {{hospital}} में आपको {{date}} को भर्ती होना है। आधार कार्ड, बीमा या PMJAY कार्ड और पुरानी रिपोर्ट साथ लाएँ। कुछ पूछना हो तो यहाँ लिखें।', 'draft', false),
  ('ai_tests_due', 'Advised tests not done', 'whatsapp', 'en', 'Namaste {{name}}, the tests {{doctor}} advised are still open. You can come to {{hospital}} on any day from 8 am. Some tests need an empty stomach. Reply with a day and we will guide you.', 'draft', false),
  ('ai_tests_due', 'Advised tests not done', 'whatsapp', 'gu', 'નમસ્તે {{name}}, {{doctor}} એ લખેલા ટેસ્ટ હજી બાકી છે. તમે કોઈ પણ દિવસે સવારે 8 વાગ્યાથી {{hospital}} આવી શકો છો. અમુક ટેસ્ટ માટે ખાલી પેટે આવવું પડે છે. દિવસ લખીને મોકલો, અમે માર્ગદર્શન આપીશું.', 'draft', false),
  ('ai_tests_due', 'Advised tests not done', 'whatsapp', 'hi', 'नमस्ते {{name}}, {{doctor}} की लिखी जाँचें अभी बाकी हैं। आप किसी भी दिन सुबह 8 बजे से {{hospital}} आ सकते हैं। कुछ जाँचों के लिए खाली पेट आना होता है। दिन लिखकर भेजें, हम बताएँगे।', 'draft', false),
  ('ai_report_ready', 'Report is ready', 'whatsapp', 'en', 'Namaste {{name}}, {{doctor}} has seen your report. Please call us or visit {{hospital}} and we will explain the next step.', 'draft', false),
  ('ai_report_ready', 'Report is ready', 'whatsapp', 'gu', 'નમસ્તે {{name}}, {{doctor}} એ તમારો રિપોર્ટ જોયો છે. અમને ફોન કરો અથવા {{hospital}} આવો, અમે આગળનું પગલું સમજાવીશું.', 'draft', false),
  ('ai_report_ready', 'Report is ready', 'whatsapp', 'hi', 'नमस्ते {{name}}, {{doctor}} ने आपकी रिपोर्ट देख ली है। हमें फ़ोन करें या {{hospital}} आएँ, हम आगे की बात समझाएँगे।', 'draft', false),
  ('ai_visit_due', 'Offer times for the check-up', 'whatsapp', 'en', 'Namaste {{name}}, it is time for your check-up with {{doctor}} at {{hospital}}. Free times: 1) {{slot1}} 2) {{slot2}}. Reply 1 or 2 and we will book it for you.', 'draft', false),
  ('ai_visit_due', 'Offer times for the check-up', 'whatsapp', 'gu', 'નમસ્તે {{name}}, {{hospital}} માં {{doctor}} પાસે તમારી તપાસનો સમય થયો છે. સમય: 1) {{slot1}} 2) {{slot2}}. 1 અથવા 2 લખીને મોકલો, અમે બુક કરી આપીશું.', 'draft', false),
  ('ai_visit_due', 'Offer times for the check-up', 'whatsapp', 'hi', 'नमस्ते {{name}}, {{hospital}} में {{doctor}} के पास आपकी जाँच का समय हो गया है। समय: 1) {{slot1}} 2) {{slot2}}। 1 या 2 लिखकर भेजें, हम बुक कर देंगे।', 'draft', false),
  ('ai_after_home', 'Ask how the patient is', 'whatsapp', 'en', 'Namaste {{name}}, this is {{hospital}}. We tried to call to ask how you are after going home. If you have pain, fever or any worry, reply CALL and we will call you now. If all is well, reply OK.', 'draft', false),
  ('ai_after_home', 'Ask how the patient is', 'whatsapp', 'gu', 'નમસ્તે {{name}}, {{hospital}} તરફથી. ઘરે ગયા પછી તબિયત પૂછવા અમે ફોન કર્યો હતો. દુખાવો, તાવ કે કોઈ ચિંતા હોય તો CALL લખો, અમે તરત ફોન કરીશું. બધું સારું હોય તો OK લખો.', 'draft', false),
  ('ai_after_home', 'Ask how the patient is', 'whatsapp', 'hi', 'नमस्ते {{name}}, {{hospital}} से। घर जाने के बाद हाल पूछने के लिए हमने फ़ोन किया था। दर्द, बुखार या कोई चिंता हो तो CALL लिखें, हम तुरंत फ़ोन करेंगे। सब ठीक हो तो OK लिखें।', 'draft', false)
on conflict (code, channel, language) do nothing;

-- 1. How long our own patients usually stay for an operation: the middle value of the last half year, by operation, else by speciality.
create or replace function crm_private.usual_stay(p_what text, p_speciality uuid) returns int language sql stable security definer set search_path = '' as $$
  with x as (select greatest(1, (d.left_at::date - a.admitted_at::date)) as days, coalesce(nullif(k.procedure_text, ''), pr.name) as what, a.speciality_id from crm.discharge_case d join crm.admission a on a.id = d.admission_id left join crm.admission_case k on k.id = a.admission_case_id left join crm.procedure pr on pr.id = k.procedure_id
    where d.left_at > now() - interval '180 days' and d.deleted_at is null and a.admitted_at is not null and (a.speciality_id = p_speciality or coalesce(nullif(k.procedure_text, ''), pr.name) = p_what))
  select coalesce((select round(percentile_cont(0.5) within group (order by x.days))::int from x where x.what = p_what having count(*) >= 4), (select round(percentile_cont(0.5) within group (order by x.days))::int from x where x.speciality_id = p_speciality having count(*) >= 6))
$$;

-- A template with the facts of one patient in it.
create or replace function crm_private.ai_fill(p_body text, p_name text, p_hospital text, p_doctor text, p_one timestamptz, p_two timestamptz, p_on date) returns text language sql stable security definer set search_path = '' as $$
  select replace(replace(replace(replace(replace(replace(p_body, '{{name}}', split_part(p_name, ' ', 1)), '{{hospital}}', p_hospital), '{{doctor}}', coalesce(p_doctor, 'our doctor')), '{{slot1}}', coalesce(to_char(p_one at time zone 'Asia/Kolkata', 'FMDD Mon, FMHH12:MI am'), '')), '{{slot2}}', coalesce(to_char(p_two at time zone 'Asia/Kolkata', 'FMDD Mon, FMHH12:MI am'), '')), '{{date}}', coalesce(to_char(p_on, 'FMDD Mon'), ''))
$$;

-- 2. The agents at work. Set by set, so that thousands of patients take a second.
create or replace function crm_private.ai_prepare() returns int language plpgsql security definer set search_path = '' as $fn$
declare n int; v_today date := crm_private.today_ist();
begin
  -- What no longer holds goes away by itself: the patient has moved on, the work is done, or the free times have passed.
  update crm.ai_action a set status = 'expired', decided_at = now() where a.status = 'prepared' and a.deleted_at is null and (a.expires_at < now()
    or not exists (select 1 from crm.line_row l where l.kind = a.line_kind and l.subject_id = a.subject_id and l.open and l.stage = a.stage)
    or (a.kind = 'person' and not exists (select 1 from crm.task t where t.id = a.task_id and t.status = 'open' and t.owner_staff_id is distinct from a.to_staff_id))
    or (a.kind = 'bed' and not exists (select 1 from crm.bed b where b.id = a.target_id and (b.status = 'ready' or b.reserved_case_id is not null)))
    or exists (select 1 from crm.ai_switch s where s.centre_id = a.centre_id and s.agent = a.agent and not s.is_on and s.deleted_at is null) or exists (select 1 from crm.ai_rule r where r.code = a.rule_code and not r.active));
  with l as materialized (select x.* from crm.line_row x where x.open and not x.is_training),
  -- Who should be written to. One message a patient, the most important first.
  m as (
    select r.code, l.id as lid, 'No answer to ' || l.attempts || ' calls' as why, l.consultant_id as cid from l join crm.ai_rule r on r.code = 'ENQ_NO_ANSWER' where l.stop = 'enquiry' and l.stage = 'trying' and l.attempts >= 2 and coalesce(l.stage_since, l.since) < now() - r.wait_hours * interval '1 hour'
    union all select r.code, l.id, 'Spoke to us ' || crm_private.dur_words(extract(epoch from now() - coalesce(l.last_contact_at, l.since)) / 60) || ' ago and did not book', coalesce(l.consultant_id, (select k.id from crm.consultant k join crm.consultant_centre cc on cc.consultant_id = k.id and cc.centre_id = l.centre_id and cc.deleted_at is null where k.speciality_id = l.speciality_id and k.deleted_at is null order by k.full_name limit 1)) from l join crm.ai_rule r on r.code = 'ENQ_BOOK' where l.stop = 'enquiry' and l.stage = 'spoke' and coalesce(l.last_contact_at, l.since) < now() - r.wait_hours * interval '1 hour'
    union all select r.code, l.id, 'Did not come' || coalesce(' on ' || to_char(l.at at time zone 'Asia/Kolkata', 'FMDD Mon'), ''), l.consultant_id from l join crm.ai_rule r on r.code = 'VISIT_MISSED' where l.stop = 'appointment' and l.stage = 'missed'
    union all select r.code, l.id, 'Nobody has spoken to the family for ' || crm_private.dur_words(extract(epoch from now() - coalesce(l.last_contact_at, l.since)) / 60), l.consultant_id from l join crm.ai_rule r on r.code = 'SURG_QUIET' where l.stop = 'surgery' and l.stage = 'told' and coalesce(l.last_contact_at, l.since) < now() - r.wait_hours * interval '1 hour'
    union all select r.code, l.id, 'Admission ' || case when l.plan_on = v_today then 'today' when l.plan_on = v_today + 1 then 'tomorrow' else 'on ' || to_char(l.plan_on, 'FMDD Mon') end || ', ' || q.n || case when q.n = 1 then ' identity paper' else ' identity papers' end || ' open', l.consultant_id from l join crm.ai_rule r on r.code = 'PAPERS'
      cross join lateral (select count(*) as n from crm.checklist_item i join crm.checklist_instance ci on ci.id = i.checklist_instance_id where ci.admission_case_id = l.subject_id and i.group_code = 'identity' and i.status = 'pending' and i.deleted_at is null) q where l.kind = 'case' and l.stage in ('dated', 'ready') and l.plan_on between v_today and v_today + 3 and q.n > 0
    union all select r.code, l.id, 'Advised ' || crm_private.dur_words(extract(epoch from now() - l.since) / 60) || ' ago, not done: ' || coalesce(l.what, 'a test'), l.consultant_id from l join crm.ai_rule r on r.code = 'TEST_DUE' where l.stop = 'tests' and l.stage in ('no_plan', 'planned') and coalesce(l.plan_on, l.since::date) < v_today and l.since < now() - r.wait_hours * interval '1 hour'
    union all select r.code, l.id, 'The doctor has seen the report, the patient does not know', l.consultant_id from l join crm.ai_rule r on r.code = 'REPORT_TELL' where l.stop = 'tests' and l.stage = 'tell' and exists (select 1 from crm.care_order o where o.id = l.subject_id and o.next_step is distinct from 'call_now' and o.is_critical is not true)
    union all select r.code, l.id, 'Check-up due ' || case when l.plan_on < v_today then 'since ' else '' end || to_char(l.plan_on, 'FMDD Mon') || ', not booked', l.consultant_id from l join crm.ai_rule r on r.code = 'VISIT_DUE' where l.kind = 'followup' and l.stage in ('visit', 'call') and l.plan_on <= v_today + 2 and exists (select 1 from crm.followup_task f where f.id = l.subject_id and f.kind = 'visit' and f.appointment_id is null and f.status = 'due')
    union all select r.code, l.id, 'Not reached by phone after going home', l.consultant_id from l join crm.ai_rule r on r.code = 'NOT_REACHED' where l.stop = 'followup' and l.stage = 'unreached'),
  mm as (select distinct on (l.person_id) m.code, m.why, m.cid, r.agent, r.kind as akind, r.template_code, r.repeat_days, l.* from m join l on l.id = m.lid join crm.ai_rule r on r.code = m.code
    where r.active and r.deleted_at is null and l.risk >= r.min_risk and exists (select 1 from crm.person_contact pc where pc.person_id = l.person_id and pc.kind = 'mobile' and pc.deleted_at is null)
      and not exists (select 1 from crm.consent_current cc where cc.person_id = l.person_id and cc.purpose = 'care_communication' and cc.channel in ('all', 'whatsapp') and not cc.granted)
      and not exists (select 1 from crm.ai_switch s where s.centre_id = l.centre_id and s.agent = r.agent and not s.is_on and s.deleted_at is null)
      and not exists (select 1 from crm.ai_action o where o.person_id = l.person_id and o.kind = 'message' and o.deleted_at is null and (o.status = 'prepared' or (o.status = 'done' and o.decided_at > now() - interval '2 days')))
      and not exists (select 1 from crm.ai_action o where o.subject_id = l.subject_id and o.rule_code = m.code and o.deleted_at is null and ((o.status = 'done' and o.decided_at > now() - r.repeat_days * interval '1 day') or (o.status = 'dismissed' and o.decided_at > now() - case when o.dismiss_reason = 'later' then interval '1 day' else interval '14 days' end)))
    order by l.person_id, r.display_order),
  need as materialized (select distinct mm.cid, mm.centre_id from mm where mm.cid is not null and mm.template_code in ('ai_enquiry_book', 'ai_visit_missed', 'ai_visit_due')),
  free as materialized (select d.cid, d.centre_id, z.a, (select min(t) from unnest(z.t) t where t >= z.a + interval '5 hours') as b from need d cross join lateral (select array_agg(x.slot_start order by x.slot_start) as t, min(x.slot_start) as a from generate_series(0, 6) g cross join lateral crm.appointment_slots(d.cid, d.centre_id, v_today + g) x where x.booked < x.capacity and x.slot_start > now() + interval '3 hours') z),
  msg as (select mm.*, coalesce(t1.language, t2.language) as lang, coalesce(t1.body, t2.body) as text, t2.body as text_en, f.a, f.b, p.full_name, replace(d.full_name, ' (demo)', '') as dn, c.name as cn
    from mm join crm.person p on p.id = mm.person_id join crm.centre c on c.id = mm.centre_id left join crm.consultant d on d.id = mm.cid left join free f on f.cid = mm.cid and f.centre_id = mm.centre_id
      left join crm.message_template t1 on t1.code = mm.template_code and t1.channel = 'whatsapp' and t1.language = coalesce(p.preferred_language, 'gu') and t1.active and t1.deleted_at is null left join crm.message_template t2 on t2.code = mm.template_code and t2.channel = 'whatsapp' and t2.language = 'en' and t2.active and t2.deleted_at is null),
  -- Work that is unevenly shared: people at the same desk and hospital.
  w as (select sr.role_id, sr.centre_id, s.id as staff_id, s.full_name, count(t.id) as n, count(t.id) filter (where t.due_at < now()) as late from crm.staff_role sr join crm.staff s on s.id = sr.staff_id and s.active and s.deleted_at is null and s.exited_at is null left join crm.task t on t.owner_staff_id = s.id and t.owner_role_id = sr.role_id and t.centre_id = sr.centre_id and t.status = 'open' and t.deleted_at is null
    where sr.active and sr.deleted_at is null and sr.centre_id is not null group by 1, 2, 3, 4),
  ww as (select w.*, avg(w.n) over d as mean, count(*) over d as staff, row_number() over (partition by w.role_id, w.centre_id order by w.n, w.full_name) as free_rank from w window d as (partition by w.role_id, w.centre_id)),
  over_ as (select ww.*, ceil(ww.n - ww.mean)::int as extra from ww where ww.staff > 1 and ww.late >= 5 and ww.n > ww.mean * 1.4),
  give as (select l.*, o.full_name as from_name, o.n as from_n, o.late as from_late, t.id as tid, row_number() over (partition by o.role_id, o.centre_id, o.staff_id order by t.due_at) as k, o.extra, o.role_id as rid from over_ o join crm.task t on t.owner_staff_id = o.staff_id and t.owner_role_id = o.role_id and t.centre_id = o.centre_id and t.status = 'open' and t.due_at < now() and t.deleted_at is null join l on l.task_id = t.id),
  fr as (select b.id, b.code, b.centre_id, b.room_type, row_number() over (partition by b.centre_id, b.room_type order by wa.display_order, b.code) as k from crm.bed b join crm.ward wa on wa.id = b.ward_id where b.status = 'ready' and b.active and b.deleted_at is null),
  wr as (select l.*, coalesce(k.room_type, 'General') as room, k.id as case_id, row_number() over (partition by l.centre_id, coalesce(k.room_type, 'General') order by l.since) as k from l join crm.admission a on a.id = l.subject_id left join crm.admission_case k on k.id = a.admission_case_id where l.kind = 'stay' and l.stage = 'arrived'),
  c as (
    select msg.centre_id, msg.person_id, msg.code, msg.agent, msg.akind as kind, msg.id as lid, msg.why, msg.lang, crm_private.ai_fill(msg.text, msg.full_name, msg.cn, msg.dn, msg.a, msg.b, msg.plan_on) as body, case when msg.lang <> 'en' then crm_private.ai_fill(msg.text_en, msg.full_name, msg.cn, msg.dn, msg.a, msg.b, msg.plan_on) end as body_en,
        null::uuid as to_staff, null::uuid as target, null::date as target_on, msg.dn as label, coalesce(msg.a - interval '1 hour', now() + interval '2 days') as expires from msg where msg.text is not null and (position('{{slot' in msg.text) = 0 or (msg.a is not null and msg.b is not null))
    union all select l.centre_id, l.person_id, r.code, r.agent, r.kind, l.id, case when k.decision = 'comparing' then 'The family is comparing with another hospital' else 'The insurer said no' end, null, 'Please call ' || p.full_name || ' today about ' || coalesce(l.what, 'the operation') || '. ' || case when k.decision = 'comparing' then 'The family is comparing with another hospital.' else 'The insurer said no and the family has not decided.' end, null, null, l.consultant_id, null, replace(d.full_name, ' (demo)', ''), now() + interval '2 days'
      from l join crm.ai_rule r on r.code = 'SURG_DOCTOR' and r.active join crm.admission_case k on k.id = l.subject_id join crm.person p on p.id = l.person_id join crm.consultant d on d.id = l.consultant_id where l.kind = 'case' and l.stage in ('told', 'advised') and l.risk >= r.min_risk and coalesce(l.last_contact_at, l.since) < now() - r.wait_hours * interval '1 hour' and (k.decision = 'comparing' or exists (select 1 from crm.insurance_request q where q.admission_case_id = k.id and q.status = 'refused' and q.deleted_at is null)) and not exists (select 1 from crm.desk_ask da where da.person_id = l.person_id and da.deleted_at is null and da.created_at > now() - interval '5 days')
    union all select wr.centre_id, wr.person_id, r.code, r.agent, r.kind, wr.id, 'Here for ' || crm_private.dur_words(extract(epoch from now() - wr.since) / 60) || ', asked for: ' || wr.room, null, null, null, null, coalesce(h.id, fr.id), null, coalesce(h.code, fr.code), now() + interval '6 hours' from wr join crm.ai_rule r on r.code = 'BED_FIT' and r.active left join crm.bed h on h.reserved_case_id = wr.case_id left join fr on fr.centre_id = wr.centre_id and fr.room_type = wr.room and fr.k = wr.k where coalesce(h.id, fr.id) is not null
    union all select l.centre_id, l.person_id, r.code, r.agent, r.kind, l.id, 'Usual stay for this treatment: ' || u.days || case when u.days = 1 then ' day' else ' days' end, null, null, null, null, null, greatest(v_today, (a.admitted_at at time zone 'Asia/Kolkata')::date + u.days), null, now() + interval '1 day' from l join crm.ai_rule r on r.code = 'HOME_DAY' and r.active join crm.admission a on a.id = l.subject_id left join crm.admission_case k on k.id = a.admission_case_id left join crm.procedure pr on pr.id = k.procedure_id
      cross join lateral (select coalesce(crm_private.usual_stay(coalesce(nullif(k.procedure_text, ''), pr.name), a.speciality_id), k.expected_stay_days) as days) u where l.kind = 'stay' and l.stage = 'in_ward' and a.expected_discharge_on is null and a.admitted_at < now() - r.wait_hours * interval '1 hour' and u.days is not null
    union all select g.centre_id, g.person_id, r.code, r.agent, r.kind, g.id, split_part(g.from_name, ' ', 1) || ' has ' || g.from_n || ' open, ' || g.from_late || ' late. ' || split_part(z.full_name, ' ', 1) || ' has ' || z.n, null, null, null, z.staff_id, null, null, z.full_name, now() + interval '12 hours' from give g join crm.ai_rule r on r.code = 'SHARE_WORK' and r.active join lateral (select x.staff_id, x.full_name, x.n from ww x where x.role_id = g.rid and x.centre_id = g.centre_id and x.n < x.mean order by x.n + g.k, x.full_name limit 1) z on true where g.k <= least(g.extra, 12))
  insert into crm.ai_action (centre_id, person_id, rule_code, agent, kind, line_kind, subject_id, stop, stage, task_id, why, language, body, body_en, to_staff_id, target_id, target_on, target_label, risk, value_paise, expires_at)
  select c.centre_id, c.person_id, c.code, c.agent, c.kind, l.kind, l.subject_id, l.stop, l.stage, l.task_id, c.why, c.lang, c.body, c.body_en, c.to_staff, c.target, c.target_on, c.label, l.risk, l.value_paise, c.expires
  from c join l on l.id = c.lid where not exists (select 1 from crm.ai_switch s where s.centre_id = c.centre_id and s.agent = c.agent and not s.is_on and s.deleted_at is null)
    and not (c.code = 'SURG_QUIET' and (exists (select 1 from c c2 where c2.lid = c.lid and c2.kind = 'doctor') or exists (select 1 from crm.ai_action o where o.subject_id = l.subject_id and o.kind = 'doctor' and o.deleted_at is null and (o.status = 'prepared' or (o.status = 'done' and o.decided_at > now() - interval '2 days')))))
    and (c.kind = 'message' or not exists (select 1 from crm.ai_action o join crm.ai_rule r on r.code = o.rule_code where o.subject_id = l.subject_id and o.rule_code = c.code and o.deleted_at is null and (o.status = 'prepared' or (o.status = 'done' and o.decided_at > now() - r.repeat_days * interval '1 day') or (o.status = 'dismissed' and o.decided_at > now() - interval '7 days'))))
  on conflict do nothing;
  get diagnostics n = row_count;
  return n;
end $fn$;

-- 3. Which prepared steps a person may see and approve: the ones they could also do by hand.
create or replace function crm_private.ai_mine(p_centre uuid) returns setof crm.ai_action language plpgsql stable security definer set search_path = '' as $fn$
declare v_contact uuid[] := crm_private.my_centres('contact.view', p_centre); v_admit uuid[] := crm_private.my_centres('admission.manage', p_centre); v_plan uuid[] := crm_private.my_centres('stay.plan', p_centre) || crm_private.my_centres('discharge.mark', p_centre); v_lead uuid[] := crm_private.my_centres('journey.manage', p_centre) || crm_private.my_centres('lead.assign', p_centre); v_case uuid[] := crm_private.my_centres('case.work', p_centre) || crm_private.my_centres('journey.manage', p_centre); v_own uuid := crm_private.own_consultant_id();
begin
  return query select a.* from crm.ai_action a join crm_private.my_stops(p_centre) s on s.stop = a.stop and a.centre_id = any (s.centres)
    where a.status = 'prepared' and a.deleted_at is null and a.expires_at > now() and (v_own is null or a.person_id in (select crm_private.own_patient_ids()))
      and ((a.kind = 'message' and a.centre_id = any (v_contact)) or (a.kind = 'bed' and a.centre_id = any (v_admit)) or (a.kind = 'day' and a.centre_id = any (v_plan)) or (a.kind = 'doctor' and a.centre_id = any (v_case)) or (a.kind = 'person' and a.centre_id = any (v_lead)));
end $fn$;
-- Who may change the words of a prepared message: people who answer patients in the inbox, and the counsellor for the surgery patients.
create or replace function crm_private.ai_may_write(a crm.ai_action) returns boolean language sql stable security definer set search_path = '' as $$
  select crm_private.can('inbox.reply', a.centre_id) or (a.agent = 'surgery' and crm_private.can('case.work', a.centre_id))
$$;
revoke execute on function crm_private.ai_may_write(crm.ai_action) from public, anon;
create or replace function crm_private.ai_json(a crm.ai_action) returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_strip_nulls(jsonb_build_object('id', a.id, 'rule', a.rule_code, 'agent', a.agent, 'kind', a.kind, 'name', r.name, 'why', a.why, 'lang', a.language, 'body', a.body, 'en', a.body_en, 'label', a.target_label, 'on', a.target_on, 'line', a.line_kind || ':' || a.subject_id, 'stop', a.stop, 'stage', a.stage, 'risk', a.risk, 'at', a.created_at, 'until', a.expires_at, 'edit', case when a.kind = 'message' and crm_private.ai_may_write(a) then true end,
    'through', case when a.kind = 'doctor' and crm_private.consultant_login(a.target_id) is null then (select x.name from crm.role x where x.code = 'front_desk') end)) from crm.ai_rule r where r.code = a.rule_code
$$;

-- 4. The desk: what is prepared, by agent, and how useful it was last week.
create or replace function crm_private.ai_desk(p jsonb) returns jsonb language plpgsql security definer set search_path = '' as $fn$
declare v_centre uuid := nullif(p ->> 'centre', '')::uuid; v_agent text := nullif(p ->> 'agent', ''); v_rule text := nullif(p ->> 'rule', ''); v_page int := greatest(0, coalesce((p ->> 'page')::int, 0)); v_c uuid[] := crm_private.my_centres('person.view', nullif(p ->> 'centre', '')::uuid); v jsonb; v_people uuid[]; v_money uuid[] := crm_private.my_centres('financial.view', nullif(p ->> 'centre', '')::uuid);
begin
  if crm_private.current_staff_id() is null then return null; end if;
  begin
    with a as materialized (select * from crm_private.ai_mine(v_centre)),
    f as (select a.* from a where (v_agent is null or a.agent = v_agent) and (v_rule is null or a.rule_code = v_rule)),
    pg as materialized (select f.* from f order by f.risk + least(25, coalesce(f.value_paise, 0) / 2000000) desc, f.created_at limit 60 offset v_page * 60)
    select jsonb_build_object('at', now(), 'total', (select count(*) from f), 'all', (select count(*) from a), 'people', (select count(distinct a.person_id) from a), 'value', case when cardinality(v_money) > 0 then (select sum(z.v) from (select distinct on (a.subject_id) a.value_paise as v from a where a.centre_id = any (v_money) order by a.subject_id) z) end, 'page', v_page, 'size', 60,
      'agents', (select jsonb_object_agg(g.agent, jsonb_build_object('n', (select count(*) from a where a.agent = g.agent), 'rules', (select coalesce(jsonb_agg(jsonb_build_object('code', r.code, 'name', r.name, 'what', r.what, 'active', r.active, 'n', (select count(*) from a where a.rule_code = r.code)) order by r.display_order), '[]'::jsonb) from crm.ai_rule r where r.agent = g.agent and r.deleted_at is null),
          'done', (select count(*) from crm.ai_action d where d.agent = g.agent and d.centre_id = any (v_c) and d.status = 'done' and d.decided_at > now() - interval '7 days'), 'dropped', (select count(*) from crm.ai_action d where d.agent = g.agent and d.centre_id = any (v_c) and d.status = 'dismissed' and d.decided_at > now() - interval '7 days'),
          'moved', (select count(*) from crm.ai_action d where d.agent = g.agent and d.centre_id = any (v_c) and d.status = 'done' and d.decided_at > now() - interval '7 days' and not exists (select 1 from crm.line_row l where l.kind = d.line_kind and l.subject_id = d.subject_id and l.open and l.stage = d.stage and coalesce(l.last_contact_at, d.decided_at) <= d.decided_at)),
          'off', (select coalesce(jsonb_agg(s.centre_id), '[]'::jsonb) from crm.ai_switch s where s.agent = g.agent and not s.is_on and s.deleted_at is null and s.centre_id = any (v_c)))) from (values ('enquiry'), ('surgery'), ('admission'), ('beds'), ('recovery')) g(agent)),
      'rows', (select coalesce(jsonb_agg(crm_private.ai_json(row(pg.*)::crm.ai_action) || jsonb_strip_nulls(jsonb_build_object('pid', pg.person_id, 'pname', pe.full_name, 'h1', pe.health1_id, 'age', crm_private.age_of(pe.date_of_birth), 'sex', pe.gender, 'what', l.what, 'doctor', l.doctor, 'centre', c.name, 'value', case when pg.centre_id = any (v_money) then pg.value_paise end, 'phone', case when pg.kind = 'message' then crm_private.mobiles_of(pg.person_id) ->> 0 end)) order by pg.risk + least(25, coalesce(pg.value_paise, 0) / 2000000) desc, pg.created_at), '[]'::jsonb)
        from pg left join crm.person pe on pe.id = pg.person_id left join crm.line_row l on l.kind = pg.line_kind and l.subject_id = pg.subject_id join crm.centre c on c.id = pg.centre_id),
      'manage', crm_private.can_any('masters.manage')) into v;
  end;
  select array_agg((x ->> 'pid')::uuid) into v_people from jsonb_array_elements(v -> 'rows') x where x ->> 'pid' is not null;
  perform crm_private.log_list('ai_desk', v_people, v_centre);
  return v;
end $fn$;

-- 5. A day for going home without writing a whole plan.
create or replace function crm_private.stay_set_day(p_admission uuid, p_on date) returns void language plpgsql security definer set search_path = '' as $fn$
declare a crm.admission;
begin
  select * into a from crm.admission where id = p_admission and deleted_at is null for update;
  if a.id is null then raise exception 'Patient not found'; end if;
  if not (crm_private.can('stay.plan', a.centre_id) or crm_private.can('discharge.mark', a.centre_id)) or not crm_private.is_own_patient(a.person_id) then raise exception 'You are not allowed to change the going-home day' using errcode = 'insufficient_privilege'; end if;
  if a.status <> 'admitted' then raise exception 'This patient is not in a bed' using errcode = 'check_violation'; end if;
  if p_on is null or p_on < crm_private.today_ist() then raise exception 'The day for going home cannot be in the past' using errcode = 'check_violation'; end if;
  if p_on > crm_private.today_ist() + 365 then raise exception 'Pick a day within a year' using errcode = 'check_violation'; end if;
  if a.expected_discharge_on is not distinct from p_on then return; end if;
  update crm.admission set expected_discharge_on = p_on where id = a.id;
  perform crm_private.write_event('expected_discharge.changed', a.centre_id, 'admission', a.id, jsonb_build_object('admission_id', a.id, 'from_date', a.expected_discharge_on, 'to_date', p_on), a.person_id, (select health1_id from crm.person where id = a.person_id), null, null, null, 'screen');
end $fn$;

-- 6. Approving. Each step runs through the same function as when it is done by hand, so the same rules and rights hold. One that fails does not stop the others.
create or replace function crm_private.ai_approve(p_ids uuid[], p_body text default null) returns jsonb language plpgsql security definer set search_path = '' as $fn$
declare a crm.ai_action; v_me uuid := crm_private.current_staff_id(); v_done int := 0; v_bad jsonb := '[]'::jsonb; v_text text; v_note uuid; v_phone text; v_login uuid;
begin
  if v_me is null then raise exception 'Sign in again' using errcode = 'insufficient_privilege'; end if;
  if coalesce(cardinality(p_ids), 0) = 0 or cardinality(p_ids) > 200 then raise exception 'Pick up to 200 steps' using errcode = 'check_violation'; end if;
  for a in select x.* from crm_private.ai_mine(null) x where x.id = any (p_ids) loop
    begin
      v_text := null; v_note := null;
      if a.kind = 'message' then
        -- Own words only from people who may write to patients; everybody else sends the prepared text as it is.
        v_text := left(coalesce(case when cardinality(p_ids) = 1 and crm_private.ai_may_write(a) then nullif(btrim(coalesce(p_body, '')), '') end, a.body), 1000); v_phone := crm_private.mobiles_of(a.person_id) ->> 0;
        if v_phone is null then raise exception 'No mobile number on record'; end if;
        if exists (select 1 from crm.consent_current cc where cc.person_id = a.person_id and cc.purpose = 'care_communication' and cc.channel in ('all', 'whatsapp') and not cc.granted) then raise exception 'The patient does not want messages'; end if;
        v_note := crm_private.queue_notification(a.centre_id, 'whatsapp', (select r.template_code from crm.ai_rule r where r.code = a.rule_code), null, null, a.person_id, a.task_id, null, jsonb_build_object('text', v_text, 'language', a.language, 'ai_action_id', a.id, 'not_after', now() + interval '12 hours'), null, null);
      elsif a.kind = 'person' then if crm_private.tasks_give(array[a.task_id], a.to_staff_id) = 0 then raise exception 'This work is already closed or with another person'; end if;
      elsif a.kind = 'doctor' then
        select crm_private.consultant_login(a.target_id) into v_login;
        perform crm_private.desk_ask_new(a.person_id, a.centre_id, case when v_login is null then (select id from crm.role where code = 'front_desk') end, case when v_login is null then 'For ' || coalesce(a.target_label, 'the doctor') || ': ' || a.body else a.body end, null, v_login is not null);
      elsif a.kind = 'bed' then perform crm_private.admission_assign_bed(a.subject_id, a.target_id);
      elsif a.kind = 'day' then perform crm_private.stay_set_day(a.subject_id, a.target_on);
      end if;
      update crm.ai_action set status = 'done', decided_at = now(), decided_by = v_me, final_body = v_text, notification_id = v_note where id = a.id and status = 'prepared';
      perform crm_private.write_event('ai.step.approved', a.centre_id, 'ai_action', a.id, jsonb_build_object('ai_action_id', a.id, 'rule', a.rule_code, 'kind', a.kind), a.person_id, (select health1_id from crm.person where id = a.person_id), null, null, null, 'screen');
      v_done := v_done + 1;
    exception when others then v_bad := v_bad || jsonb_build_object('id', a.id, 'error', sqlerrm); end;
  end loop;
  return jsonb_build_object('done', v_done, 'failed', v_bad);
end $fn$;

create or replace function crm_private.ai_dismiss(p_ids uuid[], p_reason text) returns int language plpgsql security definer set search_path = '' as $fn$
declare n int; v_me uuid := crm_private.current_staff_id();
begin
  if v_me is null or p_reason not in ('not_needed', 'wrong', 'later') then raise exception 'Say why this step is not needed' using errcode = 'check_violation'; end if;
  update crm.ai_action a set status = 'dismissed', decided_at = now(), decided_by = v_me, dismiss_reason = p_reason where a.id = any (p_ids) and a.id in (select x.id from crm_private.ai_mine(null) x);
  get diagnostics n = row_count; return n;
end $fn$;
-- A message that a person sent by hand, while WhatsApp is not connected to the app.
create or replace function crm_private.ai_sent_by_hand(p_id uuid) returns void language plpgsql security definer set search_path = '' as $fn$
declare a crm.ai_action;
begin
  select * into a from crm.ai_action where id = p_id and decided_by = crm_private.current_staff_id() and kind = 'message' and status = 'done';
  if a.id is null then raise exception 'This message was not found' using errcode = 'check_violation'; end if;
  update crm.notification set status = 'sent', sent_at = now(), payload = payload || '{"by_hand": true}'::jsonb where id = a.notification_id and status = 'queued';
end $fn$;
create or replace function crm_private.ai_switch_set(p_centre uuid, p_agent text, p_on boolean) returns void language plpgsql security definer set search_path = '' as $fn$
begin
  if not crm_private.can('masters.manage', p_centre) then raise exception 'You are not allowed to switch this off' using errcode = 'insufficient_privilege'; end if;
  insert into crm.ai_switch (centre_id, agent, is_on) values (p_centre, p_agent, p_on) on conflict (centre_id, agent) do update set is_on = excluded.is_on, deleted_at = null;
  if not p_on then update crm.ai_action set status = 'expired', decided_at = now() where centre_id = p_centre and agent = p_agent and status = 'prepared'; end if;
end $fn$;

create or replace function crm.ai_desk(p jsonb default '{}'::jsonb) returns jsonb language sql set search_path = '' as $$ select crm_private.ai_desk(p) $$;
create or replace function crm.ai_approve(p_ids uuid[], p_body text default null) returns jsonb language sql set search_path = '' as $$ select crm_private.ai_approve(p_ids, p_body) $$;
create or replace function crm.ai_dismiss(p_ids uuid[], p_reason text) returns int language sql set search_path = '' as $$ select crm_private.ai_dismiss(p_ids, p_reason) $$;
create or replace function crm.ai_sent_by_hand(p_id uuid) returns void language sql set search_path = '' as $$ select crm_private.ai_sent_by_hand(p_id) $$;
create or replace function crm.ai_switch_set(p_centre uuid, p_agent text, p_on boolean) returns void language sql set search_path = '' as $$ select crm_private.ai_switch_set(p_centre, p_agent, p_on) $$;
create or replace function crm.stay_set_day(p_admission uuid, p_on date) returns void language sql set search_path = '' as $$ select crm_private.stay_set_day(p_admission, p_on) $$;
revoke execute on function crm_private.ai_fill(text, text, text, text, timestamptz, timestamptz, date), crm_private.usual_stay(text, uuid), crm_private.ai_prepare(), crm_private.ai_mine(uuid), crm_private.ai_json(crm.ai_action), crm_private.ai_desk(jsonb), crm_private.stay_set_day(uuid, date), crm_private.ai_approve(uuid[], text), crm_private.ai_dismiss(uuid[], text), crm_private.ai_sent_by_hand(uuid), crm_private.ai_switch_set(uuid, text, boolean), crm.ai_desk(jsonb), crm.ai_approve(uuid[], text), crm.ai_dismiss(uuid[], text), crm.ai_sent_by_hand(uuid), crm.ai_switch_set(uuid, text, boolean), crm.stay_set_day(uuid, date) from public, anon;
grant execute on function crm_private.ai_desk(jsonb), crm_private.stay_set_day(uuid, date), crm_private.ai_approve(uuid[], text), crm_private.ai_dismiss(uuid[], text), crm_private.ai_sent_by_hand(uuid), crm_private.ai_switch_set(uuid, text, boolean), crm.ai_desk(jsonb), crm.ai_approve(uuid[], text), crm.ai_dismiss(uuid[], text), crm.ai_sent_by_hand(uuid), crm.ai_switch_set(uuid, text, boolean), crm.stay_set_day(uuid, date) to authenticated, service_role;
grant execute on function crm_private.ai_prepare() to service_role;

-- The names a question in plain words may contain: the hospitals the person sees, and the doctors and specialities there.
create or replace function crm_private.ask_names() returns jsonb language plpgsql stable security definer set search_path = '' as $fn$
declare v_c uuid[] := crm_private.my_centres('person.view', null);
begin
  if crm_private.current_staff_id() is null then return null; end if;
  return jsonb_build_object('hospitals', (select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name) order by c.display_order), '[]'::jsonb) from crm.centre c where c.id = any (v_c)),
    'doctors', (select coalesce(jsonb_agg(jsonb_build_object('id', d.id, 'name', d.full_name) order by d.full_name), '[]'::jsonb) from crm.consultant d where d.deleted_at is null and d.active and exists (select 1 from crm.consultant_centre cc where cc.consultant_id = d.id and cc.centre_id = any (v_c) and cc.deleted_at is null)),
    'specialities', (select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name) order by s.name), '[]'::jsonb) from crm.speciality s where s.deleted_at is null),
    'stops', (select coalesce(jsonb_agg(m.stop), '[]'::jsonb) from crm_private.my_stops(null) m));
end $fn$;
create or replace function crm.ask_names() returns jsonb language sql stable set search_path = '' as $$ select crm_private.ask_names() $$;
revoke execute on function crm_private.ask_names(), crm.ask_names() from public, anon;
grant execute on function crm_private.ask_names(), crm.ask_names() to authenticated, service_role;

-- 7. The prepared steps where the work is: beside the patient in every list, on the chart, and as a number in the menu.
do $$
declare v text; a text;
begin
  v := pg_get_functiondef('crm_private.side(text, uuid)'::regprocedure); a := '  perform crm_private.log_list(''queue_side''';
  if position('ai_mine' in v) = 0 then
    if position(a in v) = 0 then raise exception 'crm_private.side has changed: add the prepared steps by hand'; end if;
    execute replace(v, a, E'  j := j || jsonb_build_object(''ai'', coalesce((select jsonb_agg(crm_private.ai_json(row(m.*)::crm.ai_action) order by m.created_at) from crm_private.ai_mine(v_centre) m where m.person_id = pe.id), ''[]''::jsonb));\n' || a);
  end if;
  v := pg_get_functiondef('crm_private.chart(uuid)'::regprocedure); a := '''log'', crm_private.chart_log(p_person, 60)';
  if position('ai_mine' in v) = 0 then
    if position(a in v) = 0 then raise exception 'crm_private.chart has changed: add the prepared steps by hand'; end if;
    execute replace(v, a, '''ai'', coalesce((select jsonb_agg(crm_private.ai_json(row(m.*)::crm.ai_action) order by m.created_at) from crm_private.ai_mine(null) m where m.person_id = p_person), ''[]''::jsonb), ' || a);
  end if;
  v := pg_get_functiondef('crm_private.pulse(uuid, uuid)'::regprocedure); a := '''at'', now()) into v;';
  if position('ai_mine' in v) = 0 then
    if position(a in v) = 0 then raise exception 'crm_private.pulse has changed: add the prepared steps by hand'; end if;
    execute replace(v, a, '''prepared'', (select count(*) from crm_private.ai_mine(p_centre)), ' || a);
  end if;
  v := pg_get_functiondef('crm_private.command(uuid)'::regprocedure); a := 'select jsonb_build_object(''at'', now(),';
  if position('ai_mine' in v) = 0 then
    if position(a in v) = 0 then raise exception 'crm_private.command has changed: add the prepared steps by hand'; end if;
    execute replace(v, a, a || E'\n    ''prepared'', (select jsonb_object_agg(z.agent, z.n) from (select m.agent, count(*) as n from crm_private.ai_mine(p_centre) m group by 1) z),');
  end if;
  if not exists (select 1 from cron.job where jobname = 'crm-ai-prepare') then perform cron.schedule('crm-ai-prepare', '4,19,34,49 * * * *', 'select crm_private.ai_prepare()'); end if;
end $$;
