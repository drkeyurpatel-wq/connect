-- 0214: what a complaint is about, from its own words.
-- 1. A list of words in Settings ("Words of complaints"), in English, Gujarati and Hindi: each points to what the complaint is about (billing, waiting, cleanliness …); some are serious (a fall, a wrong medicine, the police). As with the words of patients: the app proposes, the desk decides.
-- 2. Recording a grievance: the kind is proposed while the desk writes, and a serious word asks whether it is critical.
-- 3. Reviews get what they are about and whether something in them is serious.
-- 4. crm_private.voices is one place that says what patients complained about: grievances, feedback of 6 or less, reviews of 3 stars or less. Feedback that became a grievance counts once, as the grievance. The report "What patients complain about", the list behind each of its numbers and the new warning "Billing: 9 complaints in 7 days, usually 3" all read it.
-- Safe to run twice. Run it again after files that write grievance_desk (0141), behind (0163), watch_now (0147, 0208, 0209) or the view review_live. Rollback: switch the warning and the words off in Settings.

create table if not exists crm.topic_word (
  id uuid primary key default gen_random_uuid(),
  word text not null check (char_length(btrim(word)) between 2 and 60),
  topic text check (topic in ('doctor', 'nursing', 'room', 'food', 'billing', 'waiting', 'discharge', 'behaviour', 'cleanliness', 'facility', 'safety', 'other')),
  serious boolean not null default false,
  active boolean not null default true,
  created_at timestamptz not null default now(), created_by uuid default crm_private.current_staff_id() references crm.staff (id), updated_at timestamptz not null default now(), deleted_at timestamptz,
  check (topic is not null or serious)
);
comment on table crm.topic_word is 'Words of complaints and reviews: what they are about, and which of them are serious.';
create unique index if not exists topic_word_key on crm.topic_word (word) where deleted_at is null;
create index if not exists topic_word_created_by_idx on crm.topic_word (created_by);
alter table crm.topic_word enable row level security;
do $do$ begin
  if not exists (select 1 from pg_policies where schemaname = 'crm' and tablename = 'topic_word') then
    create policy topic_word_read on crm.topic_word for select to authenticated using ((select crm_private.current_staff_id()) is not null and deleted_at is null);
    create policy topic_word_add on crm.topic_word for insert to authenticated with check ((select crm_private.can('masters.manage', null)));
    create policy topic_word_change on crm.topic_word for update to authenticated using ((select crm_private.can('masters.manage', null))) with check ((select crm_private.can('masters.manage', null)));
  end if;
end $do$;
grant select, insert, update on crm.topic_word to authenticated; revoke delete on crm.topic_word from authenticated;
create or replace function crm_private.topic_word_tidy() returns trigger language plpgsql set search_path to '' as $$ begin new.word := lower(normalize(btrim(regexp_replace(new.word, '\s+', ' ', 'g')), nfc)); return new; end $$;
create or replace trigger topic_word_tidy before insert or update on crm.topic_word for each row execute function crm_private.topic_word_tidy();
create or replace trigger topic_word_touch before update on crm.topic_word for each row execute function crm_private.touch_updated_at();
select crm_private.attach_audit();

insert into crm.topic_word (word, topic, serious, created_by) select v.w, v.topic, v.serious, null from (values
  ('fell','safety',true), ('fallen','safety',true), ('fall','safety',true), ('slipped','safety',true), ('infection','safety',true), ('infected','safety',true), ('wrong medicine','safety',true), ('wrong injection','safety',true), ('wrong blood','safety',true), ('wrong report','safety',true),
  ('wrong patient','safety',true), ('wrong side','safety',true), ('wrong leg','safety',true), ('wrong operation','safety',true), ('negligence','safety',true), ('negligent','safety',true), ('careless','safety',true), ('carelessness','safety',true), ('bedsore','safety',true), ('bed sore','safety',true),
  ('burnt','safety',true), ('burned','safety',true), ('died','safety',true), ('death','safety',true), ('expired medicine','safety',true), ('bedarkari','safety',true), ('laparwahi','safety',true), ('laparvahi','safety',true), ('પડી ગયા','safety',true), ('પડી ગઈ','safety',true),
  ('પડી ગયો','safety',true), ('ચેપ','safety',true), ('ખોટી દવા','safety',true), ('ખોટું ઇન્જેક્શન','safety',true), ('બેદરકારી','safety',true), ('મૃત્યુ','safety',true), ('ગુજરી ગયા','safety',true), ('गिर गए','safety',true), ('गिर गई','safety',true), ('गिर गया','safety',true),
  ('संक्रमण','safety',true), ('गलत दवा','safety',true), ('गलत इंजेक्शन','safety',true), ('लापरवाही','safety',true), ('मौत','safety',true), ('मृत्यु','safety',true), ('police',null,true), ('court',null,true), ('consumer court',null,true), ('lawyer',null,true),
  ('advocate',null,true), ('legal',null,true), ('legal notice',null,true), ('legal action',null,true), ('media',null,true), ('newspaper',null,true), ('news channel',null,true), ('medical council',null,true), ('fir',null,true), ('harassment',null,true),
  ('molested',null,true), ('viral',null,true), ('પોલીસ',null,true), ('કોર્ટ',null,true), ('વકીલ',null,true), ('મીડિયા',null,true), ('पुलिस',null,true), ('कोर्ट',null,true), ('वकील',null,true), ('मीडिया',null,true),
  ('bill','billing',false), ('bills','billing',false), ('billing','billing',false), ('charge','billing',false), ('charges','billing',false), ('charged','billing',false), ('overcharged','billing',false), ('money','billing',false), ('paid','billing',false), ('pay','billing',false),
  ('payment','billing',false), ('payments','billing',false), ('expensive','billing',false), ('costly','billing',false), ('cost','billing',false), ('estimate','billing',false), ('amount','billing',false), ('refund','billing',false), ('deposit','billing',false), ('receipt','billing',false),
  ('invoice','billing',false), ('insurance','billing',false), ('cashless','billing',false), ('claim','billing',false), ('paisa','billing',false), ('paise','billing',false), ('kharcho','billing',false), ('kharcha','billing',false), ('mongu','billing',false), ('mehnga','billing',false),
  ('mahanga','billing',false), ('wait','waiting',false), ('waited','waiting',false), ('waiting','waiting',false), ('waits','waiting',false), ('delay','waiting',false), ('delayed','waiting',false), ('delays','waiting',false), ('late','waiting',false), ('hours','waiting',false),
  ('long time','waiting',false), ('too long','waiting',false), ('queue','waiting',false), ('slow','waiting',false), ('slowly','waiting',false), ('nobody came','waiting',false), ('no one came','waiting',false), ('rah joi','waiting',false), ('raah','waiting',false), ('modu','waiting',false),
  ('der','waiting',false), ('intezar','waiting',false), ('discharge','discharge',false), ('discharged','discharge',false), ('discharging','discharge',false), ('going home','discharge',false), ('go home','discharge',false), ('sent home','discharge',false), ('raja aapi','discharge',false), ('chhutti','discharge',false),
  ('doctor','doctor',false), ('doctors','doctor',false), ('surgeon','doctor',false), ('physician','doctor',false), ('explain','doctor',false), ('explained','doctor',false), ('diagnosis','doctor',false), ('consultation','doctor',false), ('treatment','doctor',false), ('operation','doctor',false),
  ('surgery','doctor',false), ('nurse','nursing',false), ('nurses','nursing',false), ('nursing','nursing',false), ('sister','nursing',false), ('sisters','nursing',false), ('injection','nursing',false), ('injections','nursing',false), ('drip','nursing',false), ('saline','nursing',false),
  ('call bell','nursing',false), ('bell','nursing',false), ('medicine late','nursing',false), ('dressing','nursing',false), ('rude','behaviour',false), ('rudely','behaviour',false), ('rudeness','behaviour',false), ('shouted','behaviour',false), ('shouting','behaviour',false), ('shouts','behaviour',false),
  ('behaviour','behaviour',false), ('behavior','behaviour',false), ('attitude','behaviour',false), ('arrogant','behaviour',false), ('misbehaved','behaviour',false), ('misbehaviour','behaviour',false), ('insulted','behaviour',false), ('disrespect','behaviour',false), ('ignored','behaviour',false), ('guard','behaviour',false),
  ('guards','behaviour',false), ('receptionist','behaviour',false), ('reception','behaviour',false), ('staff','behaviour',false), ('bad words','behaviour',false), ('badtamizi','behaviour',false), ('vartan','behaviour',false), ('dirty','cleanliness',false), ('clean','cleanliness',false), ('cleaned','cleanliness',false),
  ('cleaning','cleanliness',false), ('cleanliness','cleanliness',false), ('unclean','cleanliness',false), ('smell','cleanliness',false), ('smells','cleanliness',false), ('smelly','cleanliness',false), ('stink','cleanliness',false), ('stinks','cleanliness',false), ('bathroom','cleanliness',false), ('bathrooms','cleanliness',false),
  ('toilet','cleanliness',false), ('toilets','cleanliness',false), ('washroom','cleanliness',false), ('cockroach','cleanliness',false), ('cockroaches','cleanliness',false), ('mosquito','cleanliness',false), ('mosquitoes','cleanliness',false), ('dust','cleanliness',false), ('dusty','cleanliness',false), ('garbage','cleanliness',false),
  ('hygiene','cleanliness',false), ('hygienic','cleanliness',false), ('bedsheet','cleanliness',false), ('bedsheets','cleanliness',false), ('bed sheet','cleanliness',false), ('gandu','cleanliness',false), ('gandki','cleanliness',false), ('ganda','cleanliness',false), ('gandagi','cleanliness',false), ('room','room',false),
  ('rooms','room',false), ('bed','room',false), ('beds','room',false), ('ac','room',false), ('air conditioner','room',false), ('fan','room',false), ('tv','room',false), ('noise','room',false), ('noisy','room',false), ('too hot','room',false),
  ('too cold','room',false), ('mattress','room',false), ('pillow','room',false), ('food','food',false), ('meal','food',false), ('meals','food',false), ('tiffin','food',false), ('diet','food',false), ('breakfast','food',false), ('lunch','food',false),
  ('dinner','food',false), ('tea','food',false), ('canteen','food',false), ('tasteless','food',false), ('stale','food',false), ('onion','food',false), ('jamvanu','food',false), ('khavanu','food',false), ('khana','food',false), ('parking','facility',false),
  ('lift','facility',false), ('lifts','facility',false), ('elevator','facility',false), ('stretcher','facility',false), ('wheelchair','facility',false), ('wheel chair','facility',false), ('ramp','facility',false), ('building','facility',false), ('signboard','facility',false), ('sign board','facility',false),
  ('drinking water','facility',false), ('electricity','facility',false), ('power cut','facility',false), ('chair','facility',false), ('chairs','facility',false), ('seating','facility',false), ('website','facility',false), ('app','facility',false), ('બિલ','billing',false), ('પૈસા','billing',false),
  ('ખર્ચ','billing',false), ('ખર્ચો','billing',false), ('મોંઘું','billing',false), ('મોંઘુ','billing',false), ('ચાર્જ','billing',false), ('રિફંડ','billing',false), ('ડિપોઝિટ','billing',false), ('કેશલેસ','billing',false), ('વીમો','billing',false), ('વીમા','billing',false),
  ('રાહ','waiting',false), ('મોડું','waiting',false), ('મોડુ','waiting',false), ('કલાક','waiting',false), ('કલાકો','waiting',false), ('લાઇન','waiting',false), ('લાઈન','waiting',false), ('વિલંબ','waiting',false), ('વાર લાગી','waiting',false), ('રજા','discharge',false),
  ('ડિસ્ચાર્જ','discharge',false), ('ડોક્ટર','doctor',false), ('ડૉક્ટર','doctor',false), ('ડોકટર','doctor',false), ('ડૉક્ટરે','doctor',false), ('ડોક્ટરે','doctor',false), ('સારવાર','doctor',false), ('ઓપરેશન','doctor',false), ('સમજાવ્યું','doctor',false), ('નર્સ','nursing',false),
  ('નર્સે','nursing',false), ('સિસ્ટર','nursing',false), ('ઇન્જેક્શન','nursing',false), ('બાટલો','nursing',false), ('ડ્રેસિંગ','nursing',false), ('વર્તન','behaviour',false), ('ઉદ્ધત','behaviour',false), ('ગાર્ડ','behaviour',false), ('સ્ટાફ','behaviour',false), ('સ્ટાફે','behaviour',false),
  ('અપમાન','behaviour',false), ('ગંદું','cleanliness',false), ('ગંદુ','cleanliness',false), ('ગંદકી','cleanliness',false), ('ગંદા','cleanliness',false), ('સફાઈ','cleanliness',false), ('બાથરૂમ','cleanliness',false), ('સંડાસ','cleanliness',false), ('વાસ','cleanliness',false), ('દુર્ગંધ','cleanliness',false),
  ('મચ્છર','cleanliness',false), ('વંદા','cleanliness',false), ('ચાદર','cleanliness',false), ('સ્વચ્છ','cleanliness',false), ('રૂમ','room',false), ('પલંગ','room',false), ('બેડ','room',false), ('એસી','room',false), ('પંખો','room',false), ('અવાજ','room',false),
  ('ગાદલું','room',false), ('જમવાનું','food',false), ('જમવાનુ','food',false), ('ખાવાનું','food',false), ('ભોજન','food',false), ('ચા','food',false), ('નાસ્તો','food',false), ('કેન્ટીન','food',false), ('પાર્કિંગ','facility',false), ('લિફ્ટ','facility',false),
  ('પાણી','facility',false), ('વ્હીલચેર','facility',false), ('સ્ટ્રેચર','facility',false), ('ખુરશી','facility',false), ('बिल','billing',false), ('पैसा','billing',false), ('पैसे','billing',false), ('खर्च','billing',false), ('खर्चा','billing',false), ('महंगा','billing',false),
  ('चार्ज','billing',false), ('रिफंड','billing',false), ('डिपॉजिट','billing',false), ('कैशलेस','billing',false), ('बीमा','billing',false), ('इंतजार','waiting',false), ('इंतज़ार','waiting',false), ('देर','waiting',false), ('देरी','waiting',false), ('घंटे','waiting',false),
  ('घंटों','waiting',false), ('लाइन','waiting',false), ('छुट्टी','discharge',false), ('डिस्चार्ज','discharge',false), ('डॉक्टर','doctor',false), ('इलाज','doctor',false), ('ऑपरेशन','doctor',false), ('समझाया','doctor',false), ('नर्स','nursing',false), ('सिस्टर','nursing',false),
  ('इंजेक्शन','nursing',false), ('ड्रेसिंग','nursing',false), ('व्यवहार','behaviour',false), ('बदतमीजी','behaviour',false), ('चिल्लाया','behaviour',false), ('चिल्लाए','behaviour',false), ('गार्ड','behaviour',false), ('स्टाफ','behaviour',false), ('अपमान','behaviour',false), ('गंदा','cleanliness',false),
  ('गंदी','cleanliness',false), ('गंदगी','cleanliness',false), ('सफाई','cleanliness',false), ('बाथरूम','cleanliness',false), ('शौचालय','cleanliness',false), ('बदबू','cleanliness',false), ('मच्छर','cleanliness',false), ('कॉकरोच','cleanliness',false), ('चादर','cleanliness',false), ('साफ','cleanliness',false),
  ('कमरा','room',false), ('कमरे','room',false), ('बिस्तर','room',false), ('बेड','room',false), ('एसी','room',false), ('पंखा','room',false), ('शोर','room',false), ('खाना','food',false), ('भोजन','food',false), ('चाय','food',false),
  ('नाश्ता','food',false), ('कैंटीन','food',false), ('पार्किंग','facility',false), ('लिफ्ट','facility',false), ('पानी','facility',false), ('व्हीलचेयर','facility',false), ('स्ट्रेचर','facility',false), ('कुर्सी','facility',false)
) v(w, topic, serious) where not exists (select 1 from crm.topic_word x where x.word = v.w and x.deleted_at is null);

-- The words of a text with their place, alone and two or three together; a Gujarati word also without "in", "of" and "from" that are written onto it.
create or replace function crm_private.text_words(p text) returns table (word text, at int) language sql immutable set search_path to '' as $$
  with w as (select x.w, x.o::int as o from regexp_split_to_table(btrim(regexp_replace(lower(normalize(coalesce(p, ''), nfc)), U&'[^[:alpha:]\0900-\0963\0971-\097F\0A81-\0AE5\0AF9-\0AFF]+', ' ', 'g')), ' ') with ordinality x(w, o) where x.w <> ''),
  g as (select w.o, w.w, lead(w.w) over (order by w.o) as b, lead(w.w, 2) over (order by w.o) as c from w)
  select g.w, g.o from g union select g.w || ' ' || g.b, g.o from g where g.b is not null union select g.w || ' ' || g.b || ' ' || g.c, g.o from g where g.c is not null
  union select regexp_replace(g.w, U&'(?<=[\0A80-\0AFF]{2})(?:\0A93)?(?:\0AAE\0ABE\0A82|\0AA8\0ACB|\0AA8\0AC0|\0AA8\0AC1\0A82|\0AA8\0ABE|\0AA8\0ABE\0A82|\0AA5\0AC0|\0AA8\0AC7)$', ''), g.o from g where g.w ~ U&'[\0A80-\0AFF]'
$$;
-- What a text is about, the serious and then the clearest first, and the serious words in it.
create or replace function crm_private.text_topics(p text) returns text[] language sql stable security definer set search_path to '' as $$
  select coalesce(array_agg(h.topic order by h.serious desc, h.n desc, h.at), '{}') from (select w.topic, bool_or(w.serious) as serious, count(*) as n, min(t.at) as at from crm_private.text_words(p) t join crm.topic_word w on w.word = t.word and w.active and w.deleted_at is null and w.topic is not null group by 1) h
$$;
create or replace function crm_private.text_serious(p text) returns text[] language sql stable security definer set search_path to '' as $$
  select coalesce(array_agg(w.word order by t.at), '{}') from crm_private.text_words(p) t join crm.topic_word w on w.word = t.word and w.active and w.deleted_at is null and w.serious
$$;
revoke execute on function crm_private.text_words(text), crm_private.text_topics(text), crm_private.text_serious(text), crm_private.topic_word_tidy() from public, anon;
grant execute on function crm_private.text_words(text), crm_private.text_topics(text), crm_private.text_serious(text) to authenticated;

-- One place for what patients complained about.
create or replace function crm_private.voices(p_centres uuid[], p_from timestamptz, p_to timestamptz)
returns table (kind text, item uuid, person uuid, centre_id uuid, doctor uuid, at timestamptz, words text, state text, said text, topics text[]) language sql stable security definer set search_path to '' as $$
  select 'grievance', g.id, g.person_id, g.centre_id, null::uuid, g.received_at, g.detail, 'Grievance, ' || g.severity, g.complainant_name, array[g.category]
    from crm.grievance g where g.centre_id = any (p_centres) and g.received_at >= p_from and g.received_at < p_to and g.deleted_at is null
  union all
  select 'survey', s.id, s.person_id, s.centre_id, s.consultant_id, s.created_at, s.comment, 'Feedback, ' || s.score || ' of 10', null,
      case when cardinality(coalesce(s.tags, '{}')) > 0 then (select array_agg(distinct case t.tag when 'STAFF' then 'behaviour' else case when lower(t.tag) in ('doctor', 'nursing', 'room', 'food', 'billing', 'waiting', 'discharge') then lower(t.tag) else 'other' end end) from unnest(s.tags) t(tag)) else crm_private.text_topics(s.comment) end
    from crm.survey_response s where s.centre_id = any (p_centres) and s.created_at >= p_from and s.created_at < p_to and s.score <= 6 and s.deleted_at is null and not s.is_training
      and not exists (select 1 from crm.service_recovery v where v.survey_response_id = s.id and v.grievance_id is not null and v.deleted_at is null)
  union all
  select 'review', r.id, null, r.centre_id, r.consultant_id, r.reviewed_on::timestamp at time zone 'Asia/Kolkata', r.review_text, 'Review, ' || r.rating || case when r.rating = 1 then ' star' else ' stars' end, r.reviewer_name, crm_private.text_topics(r.review_text)
    from crm.review r where r.centre_id = any (p_centres) and r.reviewed_on >= (p_from at time zone 'Asia/Kolkata')::date and r.reviewed_on::timestamp at time zone 'Asia/Kolkata' < p_to and r.rating <= 3 and r.deleted_at is null
$$;
revoke execute on function crm_private.voices(uuid[], timestamptz, timestamptz) from public, anon, authenticated;
create index if not exists review_centre_on_idx on crm.review (centre_id, reviewed_on) where deleted_at is null;

create or replace function crm_private.report_topics(p_from date, p_to date, p_centre uuid)
returns table (topic text, centre_id uuid, grievances int, feedback int, reviews int) language plpgsql stable security definer set search_path to '' as $$
declare v_c uuid[] := crm_private.my_centres('cockpit.view', p_centre);
begin
  if array_length(v_c, 1) is null then raise exception 'You are not allowed to see this report' using errcode = 'insufficient_privilege'; end if;
  return query select t.topic, v.centre_id, count(*) filter (where v.kind = 'grievance')::int, count(*) filter (where v.kind = 'survey')::int, count(*) filter (where v.kind = 'review')::int
    from crm_private.voices(v_c, p_from::timestamp at time zone 'Asia/Kolkata', (p_to + 1)::timestamp at time zone 'Asia/Kolkata') v cross join lateral unnest(case when cardinality(v.topics) = 0 then array['other'] else v.topics end) t(topic) group by 1, 2;
end $$;
create or replace function crm.report_topics(p_from date, p_to date, p_centre uuid default null) returns table (topic text, centre_id uuid, grievances int, feedback int, reviews int) language sql stable set search_path to '' as $$ select * from crm_private.report_topics(p_from, p_to, p_centre) $$;
revoke execute on function crm_private.report_topics(date, date, uuid), crm.report_topics(date, date, uuid) from public, anon;
grant execute on function crm_private.report_topics(date, date, uuid), crm.report_topics(date, date, uuid) to authenticated;

-- The list behind each number of the report: every complaint about one thing, in the words of the patients.
select crm_private.put_in('crm_private.behind(jsonb)', 'crm_private.voices(', array[
  $a$    union all select 'followup', f.id, f.person_id,$a$,
  $b$    union all select z.kind, z.item, z.person, z.centre_id, z.doctor, z.at, z.words, z.state, null, z.said
      from crm_private.voices(case when v_of = 'voices' then v_c else '{}'::uuid[] end, t0, t1) z where v_of = 'voices' and (v_doc is null or z.doctor = v_doc) and (nullif(p ->> 'about', '') is null or p ->> 'about' = any (case when cardinality(z.topics) = 0 then array['other'] else z.topics end))
        and (nullif(p ->> 'by', '') is null or z.kind = p ->> 'by')
    union all select 'followup', f.id, f.person_id,$b$]);

-- The grievance desk gets the words, in the shape of the words of patients: what it points to, and whether it is serious.
select crm_private.put_in('crm_private.grievance_desk(uuid)', 'crm.topic_word', array[
  $a$'limits', crm_private.grievance_limits(),$a$,
  $b$'limits', crm_private.grievance_limits(), 'words', (select coalesce(jsonb_object_agg(w.word, jsonb_build_array(w.topic, null, null, true, w.serious)), '{}'::jsonb) from crm.topic_word w where w.active and w.deleted_at is null),$b$]);

-- Reviews say what they are about.
do $do$ declare v text := pg_get_viewdef('crm.review_live'::regclass); begin
  if v like '%text_topics%' then return; end if;
  v := replace(v, E'    r.created_at\n   FROM', E'    r.created_at,\n    crm_private.text_topics(r.review_text) AS topics,\n    crm_private.text_serious(r.review_text) AS serious\n   FROM');
  if v not like '%text_topics%' then raise exception 'review_live has changed: the new columns do not fit'; end if;
  execute 'create or replace view crm.review_live with (security_invoker = true) as ' || v;
end $do$;
create or replace function crm.review_topics(p_centre uuid default null) returns table (topic text, n int) language sql stable set search_path to '' as $$
  select t.topic, count(*)::int from crm.review_live v cross join lateral unnest(case when cardinality(v.topics) = 0 then array['other'] else v.topics end) t(topic)
   where v.rating <= 3 and v.reviewed_on > crm_private.today_ist() - 365 and (p_centre is null or v.centre_id = p_centre) group by 1 order by 2 desc, 1 $$;
revoke execute on function crm.review_topics(uuid) from public, anon; grant execute on function crm.review_topics(uuid) to authenticated;

-- More complaints about one thing than usual: the last seven days against the four weeks before.
create or replace function crm_private.watch_topics(p_centres uuid[]) returns table (centre_id uuid, who text, n int) language sql stable security definer set search_path to '' as $$
  with r as (select c.id as centre_id, w.limit_value as x, w.at_least from unnest(p_centres) c(id) join lateral (select k.* from crm.watch_rule k where k.code = 'TOPIC_JUMP' and k.deleted_at is null and (k.centre_id = c.id or k.centre_id is null) order by k.centre_id nulls last limit 1) w on w.active),
  v as materialized (select z.centre_id, t.topic, z.at from crm_private.voices(array(select r.centre_id from r), now() - interval '35 days', now()) z cross join lateral unnest(z.topics) t(topic)),
  k as (select v.centre_id, v.topic, count(*) filter (where v.at >= now() - interval '7 days')::int as n, count(*) filter (where v.at < now() - interval '7 days') / 4.0 as usual from v group by 1, 2)
  select k.centre_id, case k.topic when 'doctor' then 'Doctors' when 'nursing' then 'Nursing' when 'room' then 'Rooms' when 'food' then 'Food' when 'billing' then 'Billing' when 'waiting' then 'Waiting time' when 'discharge' then 'Going home' when 'behaviour' then 'Staff behaviour' when 'cleanliness' then 'Cleanliness' when 'facility' then 'Building and equipment' when 'safety' then 'Patient safety' end, k.n
    from k join r on r.centre_id = k.centre_id where k.topic <> 'other' and k.n >= r.at_least and k.n >= r.x * greatest(k.usual, 1)
$$;
revoke execute on function crm_private.watch_topics(uuid[]) from public, anon, authenticated;
select crm_private.put_in('crm_private.watch_now(uuid[])', 'watch_topics', array[
  $a$    union all select 'OPD_LEFT', r.centre_id, count(*)::int, null from r$a$,
  $b$    union all select 'TOPIC_JUMP:' || z.who, z.centre_id, z.n, null from crm_private.watch_topics(p_centres) z
    union all select 'OPD_LEFT', r.centre_id, count(*)::int, null from r$b$]);
insert into crm.watch_rule (code, name, name_one, advice, limit_value, at_least, serious, display_order)
select 'TOPIC_JUMP', '{who}: {n} complaints in 7 days, {x} times the usual or more', null, 'Read them one after the other: it is often one person, one machine or one shift.', 2, 5, false, 11
where not exists (select 1 from crm.watch_rule w where w.code = 'TOPIC_JUMP' and w.deleted_at is null);
notify pgrst, 'reload schema';
