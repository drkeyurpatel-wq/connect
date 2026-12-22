-- Patients answer their day-90/180/365 outcome questions on their own phone, from a signed link the follow-up desk sends.
-- The answers are scored exactly as when staff take them on a call, the follow-up closes, and a worry or a request for a call
-- back raises the usual concern task for the doctor's team. Questions get patient wording ("Can you walk…?") in English,
-- Gujarati and Hindi, editable in Settings > Outcome questions; staff wording stays as it is.
-- Touches nothing in public.
-- Rollback: revoke execute on and remove crm.outcome_link_issue, crm.api_outcome_page, crm.api_outcome_submit and their crm_private
-- twins; remove table crm.outcome_link; remove columns patient_label, patient_label_gu, patient_label_hi from crm.outcome_question.

alter table crm.outcome_question add column if not exists patient_label text, add column if not exists patient_label_gu text, add column if not exists patient_label_hi text;
comment on column crm.outcome_question.patient_label is 'The question as the patient reads it on their own phone. Empty: the staff wording is shown.';

update crm.outcome_question q set patient_label = x.en, patient_label_gu = x.gu, patient_label_hi = x.hi
from (values
  ('How much back or leg pain is there now? (0 none, 10 worst)', 'How much back or leg pain do you have now? (0 none, 10 worst)', 'અત્યારે તમને કમર કે પગમાં કેટલો દુખાવો છે? (0 નહીં, 10 સૌથી વધુ)', 'अभी आपको कमर या पैर में कितना दर्द है? (0 नहीं, 10 सबसे ज़्यादा)'),
  ('Is there numbness or weakness in the legs or arms?', 'Do you have numbness or weakness in your legs or arms?', 'શું તમારા પગ કે હાથમાં ખાલી ચડે છે કે નબળાઈ છે?', 'क्या आपके पैरों या हाथों में सुन्नपन या कमज़ोरी है?'),
  ('Can the patient sit for 30 minutes without pain?', 'Can you sit for 30 minutes without pain?', 'શું તમે 30 મિનિટ દુખાવા વગર બેસી શકો છો?', 'क्या आप 30 मिनट बिना दर्द के बैठ सकते हैं?'),
  ('Is the patient back to work or usual activities?', 'Are you back to work or your usual activities?', 'શું તમે કામ પર કે રોજિંદી પ્રવૃત્તિઓમાં પાછા ફર્યા છો?', 'क्या आप काम पर या रोज़ के कामों में लौट आए हैं?'),
  ('How satisfied is the patient with the result? (0 not at all, 10 fully)', 'How satisfied are you with the result? (0 not at all, 10 fully)', 'પરિણામથી તમે કેટલા સંતુષ્ટ છો? (0 બિલકુલ નહીં, 10 પૂરેપૂરા)', 'परिणाम से आप कितने संतुष्ट हैं? (0 बिल्कुल नहीं, 10 पूरी तरह)'),
  ('How much pain is there in the joint now? (0 none, 10 worst)', 'How much pain do you have in the joint now? (0 none, 10 worst)', 'અત્યારે સાંધામાં કેટલો દુખાવો છે? (0 નહીં, 10 સૌથી વધુ)', 'अभी जोड़ में कितना दर्द है? (0 नहीं, 10 सबसे ज़्यादा)'),
  ('Can the patient walk without a stick or walker?', 'Can you walk without a stick or walker?', 'શું તમે લાકડી કે વૉકર વગર ચાલી શકો છો?', 'क्या आप छड़ी या वॉकर के बिना चल सकते हैं?'),
  ('Can the patient climb stairs?', 'Can you climb stairs?', 'શું તમે દાદર ચડી શકો છો?', 'क्या आप सीढ़ियाँ चढ़ सकते हैं?'),
  ('How well can the patient do daily activities? (0 not at all, 10 fully)', 'How well can you do your daily activities? (0 not at all, 10 fully)', 'રોજિંદાં કામ તમે કેટલી સારી રીતે કરી શકો છો? (0 બિલકુલ નહીં, 10 પૂરેપૂરા)', 'रोज़ के काम आप कितनी अच्छी तरह कर पाते हैं? (0 बिल्कुल नहीं, 10 पूरी तरह)'),
  ('How much pain is there now? (0 none, 10 worst)', 'How much pain do you have now? (0 none, 10 worst)', 'અત્યારે તમને કેટલો દુખાવો છે? (0 નહીં, 10 સૌથી વધુ)', 'अभी आपको कितना दर्द है? (0 नहीं, 10 सबसे ज़्यादा)'),
  ('Is the patient eating normally?', 'Are you eating normally?', 'શું તમે સામાન્ય રીતે જમી શકો છો?', 'क्या आप सामान्य रूप से खाना खा रहे हैं?'),
  ('Has the patient come for every planned cycle or review?', 'Have you come for every planned cycle or review?', 'શું તમે દરેક નક્કી કરેલી સાઇકલ કે તપાસ માટે આવ્યા છો?', 'क्या आप हर तय साइकिल या जाँच के लिए आए हैं?'),
  ('Are there any new symptoms that worry the patient?', 'Do you have any new symptoms that worry you?', 'શું કોઈ નવાં લક્ષણો છે જે તમને ચિંતા કરાવે છે?', 'क्या कोई नए लक्षण हैं जो आपको परेशान करते हैं?'),
  ('How satisfied is the patient with the care? (0 not at all, 10 fully)', 'How satisfied are you with the care? (0 not at all, 10 fully)', 'સારવારથી તમે કેટલા સંતુષ્ટ છો? (0 બિલકુલ નહીં, 10 પૂરેપૂરા)', 'देखभाल से आप कितने संतुष्ट हैं? (0 बिल्कुल नहीं, 10 पूरी तरह)'),
  ('Is there chest pain or breathlessness on walking?', 'Do you get chest pain or breathlessness when you walk?', 'ચાલતી વખતે છાતીમાં દુખાવો કે શ્વાસ ચડે છે?', 'चलते समय सीने में दर्द या साँस फूलती है?'),
  ('Is the patient taking the medicines every day?', 'Are you taking your medicines every day?', 'શું તમે રોજ દવાઓ લો છો?', 'क्या आप रोज़ दवाइयाँ ले रहे हैं?'),
  ('Has the patient been admitted to any hospital since going home?', 'Have you been admitted to any hospital since going home?', 'ઘરે ગયા પછી શું તમે કોઈ હોસ્પિટલમાં દાખલ થયા છો?', 'घर जाने के बाद क्या आप किसी अस्पताल में भर्ती हुए हैं?'),
  ('Does the patient walk for 30 minutes on most days?', 'Do you walk for 30 minutes on most days?', 'શું તમે મોટાભાગના દિવસોમાં 30 મિનિટ ચાલો છો?', 'क्या आप ज़्यादातर दिनों में 30 मिनट चलते हैं?'),
  ('Has the patient come for every planned review or treatment?', 'Have you come for every planned review or treatment?', 'શું તમે દરેક નક્કી કરેલી તપાસ કે સારવાર માટે આવ્યા છો?', 'क्या आप हर तय जाँच या इलाज के लिए आए हैं?')
) x(label, en, gu, hi)
where q.label = x.label and q.patient_label is null;

create table crm.outcome_link (
  id uuid primary key default gen_random_uuid(),
  centre_id uuid not null references crm.centre (id),
  person_id uuid not null references crm.person (id),
  followup_task_id uuid not null references crm.followup_task (id),
  token_hash text not null unique,
  expires_at timestamptz not null,
  revoked_at timestamptz,
  last_used_at timestamptz,
  uses int not null default 0,
  answered_at timestamptz,
  created_at timestamptz not null default now(),
  created_by uuid references crm.staff (id),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
comment on table crm.outcome_link is 'A signed link for a patient to answer one set of outcome questions on their phone. Only a scrambled form of the link is stored.';
create index outcome_link_followup_idx on crm.outcome_link (followup_task_id);
create trigger outcome_link_touch before update on crm.outcome_link for each row execute function crm_private.touch_updated_at();
alter table crm.outcome_link enable row level security;
create policy outcome_link_read on crm.outcome_link for select to authenticated using (crm_private.can('followup.view', centre_id));
revoke insert, update, delete on crm.outcome_link from authenticated;
revoke select on crm.outcome_link from authenticated;
grant select (id, centre_id, person_id, followup_task_id, expires_at, revoked_at, last_used_at, uses, answered_at, created_at, created_by) on crm.outcome_link to authenticated;
select crm_private.attach_audit();

-- Staff: make the link for one outcome follow-up. It lasts until 30 days after the follow-up falls due (at least 7 days).
create or replace function crm_private.outcome_link_issue(p_followup uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare f crm.followup_task; v_token text := encode(extensions.gen_random_bytes(18), 'hex'); v_id uuid;
begin
  select * into f from crm.followup_task where id = p_followup and deleted_at is null;
  if f.id is null then raise exception 'Follow-up not found'; end if;
  if not crm_private.can('followup.work', f.centre_id) then raise exception 'You are not allowed to work on follow-ups at this centre' using errcode = 'insufficient_privilege'; end if;
  if f.step_code not like 'OUTCOMEQ:%' then raise exception 'This follow-up has no outcome questions' using errcode = 'check_violation'; end if;
  if f.status <> 'due' then raise exception 'This follow-up is already closed' using errcode = 'check_violation'; end if;
  update crm.outcome_link set revoked_at = now() where followup_task_id = f.id and revoked_at is null;
  insert into crm.outcome_link (centre_id, person_id, followup_task_id, token_hash, expires_at, created_by)
  values (f.centre_id, f.person_id, f.id, encode(extensions.digest(v_token, 'sha256'), 'hex'),
    greatest((f.due_on + 30)::timestamp at time zone 'Asia/Kolkata', now() + interval '7 days'), crm_private.current_staff_id())
  returning id into v_id;
  perform crm_private.write_event('outcome.link.issued', f.centre_id, 'followup', f.id, jsonb_build_object('outcome_link_id', v_id, 'followup_task_id', f.id),
    f.person_id, (select health1_id from crm.person where id = f.person_id));
  return v_token;
end $$;

create or replace function crm_private.outcome_link_open(p_token text) returns crm.outcome_link
language plpgsql security definer set search_path = '' as $$
declare l crm.outcome_link;
begin
  if coalesce(p_token, '') !~ '^[0-9a-f]{36}$' then return null; end if;
  select * into l from crm.outcome_link where token_hash = encode(extensions.digest(p_token, 'sha256'), 'hex') and revoked_at is null and deleted_at is null and expires_at > now();
  return l;
end $$;

-- Patient: the questions to answer (or "already answered").
create or replace function crm_private.api_outcome_page(p_token text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare l crm.outcome_link := crm_private.outcome_link_open(p_token); f crm.followup_task; q crm.outcome_questionnaire; pe crm.person;
begin
  if l.id is null then return null; end if;
  update crm.outcome_link set uses = uses + 1, last_used_at = now() where id = l.id;
  select * into f from crm.followup_task where id = l.followup_task_id;
  select * into q from crm.outcome_questionnaire where code = split_part(f.step_code, ':', 2);
  select * into pe from crm.person where id = f.person_id;
  return jsonb_build_object(
    'name', split_part(btrim(pe.full_name), ' ', 1), 'language', pe.preferred_language, 'centre', (select name from crm.centre where id = f.centre_id),
    'day', f.day_offset, 'answered', f.status <> 'due', 'questionnaire', q.name,
    'questions', coalesce((select jsonb_agg(jsonb_build_object('code', x.code, 'kind', x.kind,
        'en', coalesce(x.patient_label, x.label), 'gu', x.patient_label_gu, 'hi', x.patient_label_hi) order by x.display_order)
      from crm.outcome_question x where x.questionnaire_id = q.id and x.active and x.deleted_at is null), '[]'::jsonb));
end $$;

-- Patient: save the answers. Scored as outcome_record does; closes the follow-up; a worry raises the concern task.
create or replace function crm_private.api_outcome_submit(p_token text, p_answers jsonb, p_note text, p_call_back boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare l crm.outcome_link := crm_private.outcome_link_open(p_token); f crm.followup_task; q crm.outcome_questionnaire; i record;
  v_sum numeric := 0; v_n int := 0; v numeric; v_out jsonb := '{}'::jsonb; v_id uuid; v_h1 text; v_score int; v_tt uuid;
  v_note text := left(nullif(btrim(coalesce(p_note, '')), ''), 500); v_concern boolean;
begin
  if l.id is null then return jsonb_build_object('ok', false, 'reason', 'link'); end if;
  select * into f from crm.followup_task where id = l.followup_task_id and deleted_at is null for update;
  if f.id is null or f.status <> 'due' then return jsonb_build_object('ok', false, 'reason', 'answered'); end if;
  select * into q from crm.outcome_questionnaire where code = split_part(f.step_code, ':', 2);
  for i in select code, kind, higher_is_better from crm.outcome_question where questionnaire_id = q.id and active and deleted_at is null order by display_order loop
    if i.kind = 'scale' then
      v := case when (p_answers ->> i.code) ~ '^[0-9]{1,2}$' then (p_answers ->> i.code)::numeric end;
      if v is null or v < 0 or v > 10 then return jsonb_build_object('ok', false, 'reason', 'incomplete'); end if;
      v_out := v_out || jsonb_build_object(i.code, v);
    else
      if jsonb_typeof(p_answers -> i.code) is distinct from 'boolean' then return jsonb_build_object('ok', false, 'reason', 'incomplete'); end if;
      v := case when (p_answers ->> i.code)::boolean then 10 else 0 end;
      v_out := v_out || jsonb_build_object(i.code, (p_answers ->> i.code)::boolean);
    end if;
    v_sum := v_sum + case when i.higher_is_better then v else 10 - v end;
    v_n := v_n + 1;
  end loop;
  if v_n = 0 then return jsonb_build_object('ok', false, 'reason', 'incomplete'); end if;
  v_score := round(v_sum * 10 / v_n)::int;
  v_concern := coalesce(p_call_back, false) or v_note is not null;
  insert into crm.outcome_score (centre_id, person_id, admission_id, followup_task_id, questionnaire_id, day_offset, answers, score, note, taken_by, created_by)
  values (f.centre_id, f.person_id, f.admission_id, f.id, q.id, f.day_offset, v_out, v_score,
    coalesce(v_note, case when coalesce(p_call_back, false) then 'The patient asked for a call back.' end), null, null)
  returning id into v_id;
  select health1_id into v_h1 from crm.person where id = f.person_id;
  perform crm_private.write_event('outcome.recorded', f.centre_id, 'outcome_score', v_id,
    jsonb_build_object('outcome_score_id', v_id, 'instrument_code', q.code, 'day_offset', f.day_offset, 'score', v_score, 'by', 'patient'),
    f.person_id, v_h1, null, null, null, 'patient_link', 'patient');
  update crm.followup_task set status = 'done', outcome = case when v_concern then 'concern' else 'fine' end, attempts = attempts + 1,
    note = coalesce(v_note, case when coalesce(p_call_back, false) then 'The patient asked for a call back.' end), red_flag = v_concern, done_at = now(), done_by = null
  where id = f.id;
  if f.task_id is not null then perform crm_private.finish_task(f.task_id, 'done', 'Answered by the patient on their phone', 'patient_link', null, null); end if;
  perform crm_private.write_event('followup.done', f.centre_id, 'followup', f.id, jsonb_build_object('followup_task_id', f.id, 'outcome_code', case when v_concern then 'concern' else 'fine' end, 'by', 'patient'),
    f.person_id, v_h1, null, null, null, 'patient_link', 'patient');
  if v_concern then
    perform crm_private.write_event('followup.red_flag', f.centre_id, 'followup', f.id, jsonb_build_object('followup_task_id', f.id, 'flag_code', 'CONCERN', 'by', 'patient'),
      f.person_id, v_h1, null, null, null, 'patient_link', 'patient', null, null, f.consultant_id);
    select id into v_tt from crm.task_type where code = 'FOLLOWUP_CONCERN' and active and deleted_at is null;
    if v_tt is not null then perform crm_private.create_task(v_tt, f.centre_id, f.person_id, null, 'followup_concern', f.id, null, null); end if;
  end if;
  update crm.outcome_link set answered_at = now() where id = l.id;
  return jsonb_build_object('ok', true, 'concern', v_concern);
end $$;

create or replace function crm.outcome_link_issue(p_followup uuid) returns text language sql set search_path = '' as $$ select crm_private.outcome_link_issue(p_followup) $$;
create or replace function crm.api_outcome_page(p_token text) returns jsonb language sql set search_path = '' as $$ select crm_private.api_outcome_page(p_token) $$;
create or replace function crm.api_outcome_submit(p_token text, p_answers jsonb, p_note text, p_call_back boolean) returns jsonb language sql set search_path = '' as $$
  select crm_private.api_outcome_submit(p_token, p_answers, p_note, p_call_back) $$;

revoke execute on function crm_private.outcome_link_issue(uuid), crm_private.outcome_link_open(text), crm_private.api_outcome_page(text),
  crm_private.api_outcome_submit(text, jsonb, text, boolean), crm.outcome_link_issue(uuid), crm.api_outcome_page(text), crm.api_outcome_submit(text, jsonb, text, boolean) from public, anon;
grant execute on function crm_private.outcome_link_issue(uuid), crm.outcome_link_issue(uuid) to authenticated, service_role;
grant execute on function crm_private.api_outcome_page(text), crm_private.api_outcome_submit(text, jsonb, text, boolean),
  crm.api_outcome_page(text), crm.api_outcome_submit(text, jsonb, text, boolean) to anon, authenticated, service_role;
