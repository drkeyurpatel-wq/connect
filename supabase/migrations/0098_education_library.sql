-- Patient education library: leaflets (text), videos and links, by speciality and by stage of care, in English, Gujarati and
-- Hindi. Admins keep the library in Settings. Staff pick items on a patient's page and send them on a signed link; the patient
-- reads or watches them in their language without signing in. Each sending is recorded, and the link counts how often it is
-- opened. The starter items are marked "not yet checked by a doctor" until a doctor ticks them.
-- Touches nothing in public.
-- Rollback: revoke execute on and remove the education_* functions; remove tables crm.education_item and crm.education_link;
-- remove message template education_share.

create table crm.education_item (
  id uuid primary key default gen_random_uuid(),
  centre_id uuid references crm.centre (id),
  title text not null,
  title_gu text,
  title_hi text,
  kind text not null default 'leaflet' check (kind in ('leaflet', 'video', 'link')),
  stage text not null default 'general' check (stage in ('before_visit', 'before_surgery', 'after_surgery', 'after_discharge', 'general')),
  speciality_id uuid references crm.speciality (id),
  url text check (url is null or (url ~ '^https://\S+$' and char_length(url) <= 500)),
  body text,
  body_gu text,
  body_hi text,
  reviewed boolean not null default false,
  active boolean not null default true,
  display_order int not null default 0,
  created_at timestamptz not null default now(),
  created_by uuid references crm.staff (id),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  check (kind = 'leaflet' and body is not null or kind <> 'leaflet' and url is not null)
);
comment on table crm.education_item is 'One leaflet, video or link for patients, by speciality and stage, in three languages.';
create index education_item_spec_idx on crm.education_item (speciality_id, stage) where deleted_at is null;
create trigger education_item_touch before update on crm.education_item for each row execute function crm_private.touch_updated_at();
alter table crm.education_item enable row level security;
create policy education_item_read on crm.education_item for select to authenticated using ((select crm_private.current_staff_id()) is not null);
create policy education_item_add on crm.education_item for insert to authenticated with check (crm_private.can('masters.manage', centre_id));
create policy education_item_change on crm.education_item for update to authenticated using (crm_private.can('masters.manage', centre_id)) with check (crm_private.can('masters.manage', centre_id));
grant select, insert, update on crm.education_item to authenticated;

create table crm.education_link (
  id uuid primary key default gen_random_uuid(),
  centre_id uuid not null references crm.centre (id),
  person_id uuid not null references crm.person (id),
  item_ids uuid[] not null,
  language text not null default 'gu' check (language in ('en', 'gu', 'hi')),
  token_hash text not null unique,
  expires_at timestamptz not null,
  revoked_at timestamptz,
  last_used_at timestamptz,
  uses int not null default 0,
  created_at timestamptz not null default now(),
  created_by uuid references crm.staff (id),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  check (cardinality(item_ids) between 1 and 10)
);
comment on table crm.education_link is 'Leaflets and videos sent to one patient on a signed link. Only the hash of the link is kept.';
create index education_link_person_idx on crm.education_link (person_id, created_at desc);
create trigger education_link_touch before update on crm.education_link for each row execute function crm_private.touch_updated_at();
alter table crm.education_link enable row level security;
create policy education_link_read on crm.education_link for select to authenticated using (crm_private.can('person.view', centre_id));
create policy education_link_own_scope on crm.education_link as restrictive for select to authenticated
  using ((select crm_private.own_consultant_id()) is null or person_id in (select crm_private.own_patient_ids()));
revoke insert, update, delete on crm.education_link from authenticated;
grant select on crm.education_link to authenticated;
select crm_private.attach_audit();

insert into crm.message_template (code, name, channel, language, body, approval_status, is_promotional)
select 'education_share', 'Leaflets and videos for a patient', 'whatsapp', x.lang, x.body, 'draft', false from (values
  ('en', 'Health1: your doctor''s team has sent you some reading for your care: {{link}}'),
  ('gu', 'Health1: તમારી સારવાર માટે ડૉક્ટરની ટીમે માહિતી મોકલી છે: {{link}}'),
  ('hi', 'Health1: आपके इलाज के लिए डॉक्टर की टीम ने जानकारी भेजी है: {{link}}')) as x(lang, body)
where not exists (select 1 from crm.message_template m where m.code = 'education_share' and m.language = x.lang and m.deleted_at is null);

-- Sends chosen items to a patient: returns the link token (shown once) and queues the WhatsApp message.
create or replace function crm_private.education_send(p_person uuid, p_items uuid[], p_language text) returns text
language plpgsql security definer set search_path = '' as $$
declare pe crm.person; v_token text := encode(extensions.gen_random_bytes(18), 'hex'); v_id uuid; v_items uuid[]; v_lang text := coalesce(nullif(p_language, ''), 'gu');
begin
  select * into pe from crm.person where id = p_person and deleted_at is null and merged_into_id is null;
  if pe.id is null then raise exception 'Patient not found' using errcode = 'check_violation'; end if;
  if not (crm_private.can('person.edit', pe.centre_id) or crm_private.can('stay.service', pe.centre_id) or crm_private.can('opd.manage', pe.centre_id)
          or crm_private.can('case.work', pe.centre_id) or crm_private.can('followup.work', pe.centre_id) or crm_private.can('opd.outcome', pe.centre_id)) then
    raise exception 'You are not allowed to send leaflets to this patient' using errcode = 'insufficient_privilege';
  end if;
  select array_agg(i.id order by i.display_order, i.title) into v_items from crm.education_item i
  where i.id = any (p_items) and i.active and i.deleted_at is null and (i.centre_id is null or i.centre_id = pe.centre_id);
  if v_items is null then raise exception 'Pick at least one leaflet or video' using errcode = 'check_violation'; end if;
  if cardinality(v_items) > 10 then raise exception 'Up to 10 at a time' using errcode = 'check_violation'; end if;
  if v_lang not in ('en', 'gu', 'hi') then v_lang := 'gu'; end if;
  insert into crm.education_link (centre_id, person_id, item_ids, language, token_hash, expires_at, created_by)
  values (pe.centre_id, pe.id, v_items, v_lang, encode(extensions.digest(v_token, 'sha256'), 'hex'), now() + interval '180 days', crm_private.current_staff_id())
  returning id into v_id;
  perform crm_private.queue_notification(pe.centre_id, 'whatsapp', 'education_share', null, null, pe.id, null, null,
    jsonb_build_object('education_link_id', v_id, 'language', v_lang, 'items', cardinality(v_items)), null, null);
  perform crm_private.write_event('education.sent', pe.centre_id, 'person', pe.id,
    jsonb_build_object('education_link_id', v_id, 'items', to_jsonb(v_items), 'language', v_lang), pe.id, pe.health1_id);
  return v_token;
end $$;

-- The patient's page: the chosen items in the link's language (falling back to English where a translation is missing).
create or replace function crm_private.api_education_page(p_token text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare l crm.education_link;
begin
  if p_token is null or p_token !~ '^[0-9a-f]{36}$' then return null; end if;
  select * into l from crm.education_link where token_hash = encode(extensions.digest(p_token, 'sha256'), 'hex') and revoked_at is null and deleted_at is null and expires_at > now();
  if l.id is null then return null; end if;
  update crm.education_link set uses = uses + 1, last_used_at = now() where id = l.id;
  return jsonb_build_object('language', l.language,
    'name', (select split_part(full_name, ' ', 1) from crm.person where id = l.person_id),
    'centre', (select name from crm.centre where id = l.centre_id),
    'items', coalesce((select jsonb_agg(jsonb_build_object('kind', i.kind, 'url', i.url,
        'title', case l.language when 'gu' then coalesce(i.title_gu, i.title) when 'hi' then coalesce(i.title_hi, i.title) else i.title end,
        'body', case l.language when 'gu' then coalesce(i.body_gu, i.body) when 'hi' then coalesce(i.body_hi, i.body) else i.body end)
        order by array_position(l.item_ids, i.id))
      from crm.education_item i where i.id = any (l.item_ids) and i.deleted_at is null), '[]'::jsonb));
end $$;

create or replace function crm.education_send(p_person uuid, p_items uuid[], p_language text) returns text language sql set search_path = '' as $$ select crm_private.education_send(p_person, p_items, p_language) $$;
create or replace function crm.api_education_page(p_token text) returns jsonb language sql set search_path = '' as $$ select crm_private.api_education_page(p_token) $$;
revoke execute on function crm_private.education_send(uuid, uuid[], text), crm_private.api_education_page(text), crm.education_send(uuid, uuid[], text), crm.api_education_page(text) from public, anon;
grant execute on function crm_private.education_send(uuid, uuid[], text), crm.education_send(uuid, uuid[], text) to authenticated, service_role;
grant execute on function crm_private.api_education_page(text), crm.api_education_page(text) to anon, authenticated, service_role;

-- Starter items, group-wide, not yet checked by a doctor. Joint replacement and general surgery care.
insert into crm.education_item (title, title_gu, title_hi, kind, stage, speciality_id, body, body_gu, body_hi, display_order)
select x.title, x.title_gu, x.title_hi, 'leaflet', x.stage, (select id from crm.speciality where name = x.spec and deleted_at is null limit 1), x.body, x.body_gu, x.body_hi, x.ord from (values
  ('Getting ready for your operation', 'તમારા ઑપરેશન માટેની તૈયારી', 'अपने ऑपरेशन की तैयारी', 'before_surgery', null::text,
   'Do not eat or drink anything from midnight before the operation, unless your doctor told you otherwise. Take your usual medicines only as your doctor said; tell us if you take blood thinners or diabetes medicines. Bring your ID, insurance card, old reports and all your medicines. Have a bath, remove nail polish and jewellery. Come at the time the hospital gave you, with one family member.',
   'ઑપરેશનની આગલી રાત્રે 12 વાગ્યા પછી કંઈ ખાવું કે પીવું નહીં, સિવાય કે ડૉક્ટરે બીજું કહ્યું હોય. રોજની દવાઓ ડૉક્ટરે કહ્યા પ્રમાણે જ લો; લોહી પાતળું કરવાની કે ડાયાબિટીસની દવા લેતા હોવ તો અમને જણાવો. ઓળખપત્ર, વીમા કાર્ડ, જૂના રિપોર્ટ અને બધી દવાઓ સાથે લાવો. સ્નાન કરો, નેઇલ પોલિશ અને ઘરેણાં કાઢી નાખો. હોસ્પિટલે આપેલા સમયે, પરિવારના એક સભ્ય સાથે આવો.',
   'ऑपरेशन से पहले की रात 12 बजे के बाद कुछ न खाएँ-पिएँ, जब तक डॉक्टर ने कुछ और न कहा हो. रोज़ की दवाइयाँ डॉक्टर के कहे अनुसार ही लें; खून पतला करने या डायबिटीज़ की दवा लेते हों तो हमें बताएँ. पहचान पत्र, बीमा कार्ड, पुरानी रिपोर्ट और सारी दवाइयाँ साथ लाएँ. नहा कर आएँ, नेल पॉलिश और गहने उतार दें. अस्पताल के दिए समय पर परिवार के एक सदस्य के साथ आएँ.', 1),
  ('After your knee or hip replacement: the first two weeks', 'ઘૂંટણ કે થાપાના ઑપરેશન પછી: પહેલા બે અઠવાડિયા', 'घुटने या कूल्हे के ऑपरेशन के बाद: पहले दो हफ़्ते', 'after_surgery', 'Joint Replacement Surgery',
   'Walk a little every few hours with the walker, as the physiotherapist showed you. Do your exercises three times a day. Keep the wound dry and do not remove the dressing yourself. Take the pain medicines on time, before the pain gets bad. Use a raised seat and a commode chair; do not sit on the floor or cross your legs.',
   'ફિઝિયોથેરાપિસ્ટે બતાવ્યા પ્રમાણે વૉકર સાથે દર થોડા કલાકે થોડું ચાલો. દિવસમાં ત્રણ વાર કસરત કરો. ઘા સૂકો રાખો અને ડ્રેસિંગ જાતે ન કાઢો. દુખાવો વધે તે પહેલાં સમયસર દુખાવાની દવા લો. ઊંચી બેઠક અને કમોડ ખુરશી વાપરો; નીચે ન બેસો કે પગની આંટી ન વાળો.',
   'फ़िज़ियोथेरेपिस्ट के बताए अनुसार वॉकर के साथ हर कुछ घंटे थोड़ा चलें. दिन में तीन बार व्यायाम करें. घाव सूखा रखें और ड्रेसिंग खुद न हटाएँ. दर्द बढ़ने से पहले समय पर दर्द की दवा लें. ऊँची सीट और कमोड कुर्सी का इस्तेमाल करें; ज़मीन पर न बैठें, पैर क्रॉस न करें.', 2),
  ('After going home: when to call the hospital', 'ઘરે ગયા પછી: ક્યારે હોસ્પિટલને ફોન કરવો', 'घर जाने के बाद: अस्पताल को कब फ़ोन करें', 'after_discharge', null::text,
   'Call the hospital at once if you have fever above 100 F, the wound is red, swollen or leaking, pain or swelling suddenly gets worse, you feel breathless or have chest pain, or the calf is painful and swollen. Keep your follow-up appointment even if you feel well.',
   'જો 100 F થી વધુ તાવ આવે, ઘા લાલ, સૂજેલો કે ઝરતો હોય, દુખાવો કે સોજો અચાનક વધે, શ્વાસ ચડે કે છાતીમાં દુખાવો થાય, અથવા પિંડીમાં દુખાવો અને સોજો હોય તો તરત હોસ્પિટલને ફોન કરો. સારું લાગે તો પણ ફોલો-અપ મુલાકાત ચૂકશો નહીં.',
   'अगर 100 F से ज़्यादा बुखार हो, घाव लाल, सूजा या रिसता हो, दर्द या सूजन अचानक बढ़े, साँस फूले या सीने में दर्द हो, या पिंडली में दर्द और सूजन हो तो तुरंत अस्पताल को फ़ोन करें. अच्छा लगे तब भी फ़ॉलो-अप मुलाक़ात न छोड़ें.', 3),
  ('Your first visit to the OPD', 'OPD માં તમારી પહેલી મુલાકાત', 'OPD में आपकी पहली मुलाक़ात', 'before_visit', null::text,
   'Please come 15 minutes before your time. Bring your ID, all old reports, X-rays or scans, and the medicines you take. At the front desk you get a token; you will be called for vitals and then by the doctor. Write down your questions before you come.',
   'કૃપા કરીને તમારા સમયથી 15 મિનિટ વહેલા આવો. ઓળખપત્ર, બધા જૂના રિપોર્ટ, એક્સ-રે કે સ્કેન અને તમે લેતા હોવ તે દવાઓ લાવો. ફ્રન્ટ ડેસ્ક પર ટોકન મળશે; પહેલા વાઇટલ્સ માટે અને પછી ડૉક્ટર બોલાવશે. આવતા પહેલાં તમારા પ્રશ્નો લખી રાખો.',
   'कृपया अपने समय से 15 मिनट पहले आएँ. पहचान पत्र, सारी पुरानी रिपोर्ट, एक्स-रे या स्कैन और जो दवाइयाँ लेते हैं वे लाएँ. फ़्रंट डेस्क पर टोकन मिलेगा; पहले वाइटल्स के लिए और फिर डॉक्टर बुलाएँगे. आने से पहले अपने सवाल लिख लें.', 4)
) as x(title, title_gu, title_hi, stage, spec, body, body_gu, body_hi, ord)
where not exists (select 1 from crm.education_item e where e.title = x.title and e.deleted_at is null);
