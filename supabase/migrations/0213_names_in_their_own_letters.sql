-- 0213: names and words in Gujarati and Hindi letters.
-- 1. A fault: whoever wrote the own name in Gujarati or Hindi letters on a landing page, in the enquiry form, in a lead form or on the website was refused ("Name is required"). The name is compared in Latin letters, and nothing was left of it. Now crm_private.latin reads such a name in Latin letters: the patient is taken, is found again when somebody writes the same name the other way, and the desk finds him by typing either.
-- 2. A fault only of the live database: there the letters of a word end at a vowel sign, so the nightly learning cut Gujarati and Hindi words into pieces.
-- 3. The words patients use, in their own letters, for the proposal of a speciality and for the question "Is it an emergency?". A first list; the Medical Director and a native reader look through it in Settings, Words of patients.
-- 4. Digits written in Gujarati or Hindi are digits: a mobile number typed that way is a number.
-- The name of the patient stays as he wrote it; only name_normalised, by which names are compared, is in Latin letters.
-- Safe to run twice. Run it again after files that write normalise_name, normalise_mobile (0003), patient_find or speciality_words_learn (0179). Rollback: run those files; the words are switched off in Settings.

create or replace function crm_private.latin(p text) returns text language plpgsql immutable set search_path to '' as $$
declare
  -- Letters are written by their number: vowel signs cannot stand alone. Gujarati has the same order as Hindi, 384 places further.
  k_cons constant text := '[' || chr(2325) || '-' || chr(2361) || ']'; k_sign constant text := '[' || chr(2366) || '-' || chr(2381) || ']'; k_n constant text := chr(2306);
  s text := normalize(coalesce(p, ''), nfc); r text := ''; c text; n int; v_gu boolean := false;
begin
  if s !~ ('[' || chr(2304) || '-' || chr(2431) || chr(2688) || '-' || chr(2815) || ']') then return s; end if;
  s := lower(s);
  for i in 1 .. char_length(s) loop c := substr(s, i, 1); n := ascii(c); if n between 2688 and 2815 then v_gu := true; c := chr(n - 384); end if; r := r || c; end loop;
  r := replace(translate(r, chr(2392) || chr(2393) || chr(2394) || chr(2395) || chr(2396) || chr(2397) || chr(2398) || chr(2399) || chr(2305), chr(2325) || chr(2326) || chr(2327) || chr(2332) || chr(2337) || chr(2338) || chr(2347) || chr(2351) || k_n), chr(2364), '');
  r := translate(r, chr(2406) || chr(2407) || chr(2408) || chr(2409) || chr(2410) || chr(2411) || chr(2412) || chr(2413) || chr(2414) || chr(2415) || chr(2404) || chr(2405) || chr(8204) || chr(8205), '0123456789  ');
  r := replace(replace(r, chr(2384), 'om'), 'ज' || chr(2381) || 'ञ', case when v_gu then 'ग' else 'ग' || chr(2381) || 'य' end || case when v_gu then chr(2381) || 'न' else '' end);
  -- A consonant without a sign carries a short a (~). Then the signs become vowels: capital letters are the long ones.
  r := regexp_replace(r, '(' || k_cons || ')(?!' || k_sign || ')', '\1~', 'g');
  r := replace(replace(replace(replace(replace(r, chr(2376), 'ai'), chr(2380), 'au'), chr(2371), case when v_gu then 'ru' else 'ri' end), chr(2320), 'ai'), chr(2324), 'au');
  r := replace(r, chr(2315), case when v_gu then 'ru' else 'ri' end);
  r := translate(r, chr(2366) || chr(2367) || chr(2368) || chr(2369) || chr(2370) || chr(2373) || chr(2374) || chr(2375) || chr(2377) || chr(2378) || chr(2379) || chr(2309) || chr(2310) || chr(2311) || chr(2312) || chr(2313) || chr(2314) || chr(2317) || chr(2318) || chr(2319) || chr(2321) || chr(2322) || chr(2323) || chr(2307) || chr(2381), 'AiIuUeeeoooaAiIuUeeeoooh');
  -- The short a is not said at the end of a word (Patel), but after a joined r it is (Mitra), nor between two syllables (Jagdish, Rameshbhai), except before a last short i (Prajapati).
  r := regexp_replace(r, '(' || k_cons || ')र~(?![~aAiIuUeo' || k_n || ']|' || k_cons || ')', '\1रa', 'g');
  r := regexp_replace(r, '~(?![~aAiIuUeo' || k_n || ']|' || k_cons || ')', '', 'g');
  for i in 1 .. 2 loop r := regexp_replace(r, '([aAiIuUeo~])(' || k_cons || ')~(' || k_cons || ')(?!i(?:$|\s))(?=[aAiIuUeo~])', '\1\2\3', 'g'); end loop;
  r := replace(regexp_replace(r, k_n || '(?=[' || chr(2346) || '-' || chr(2350) || '])', 'm', 'g'), k_n, 'n'); r := replace(r, '~', 'a');
  r := replace(replace(r, 'झ', case when v_gu then 'z' else 'jh' end), 'फ', case when v_gu then 'f' else 'ph' end);
  r := replace(r, 'क', 'k'); r := replace(r, 'ख', 'kh'); r := replace(r, 'ग', 'g'); r := replace(r, 'घ', 'gh'); r := replace(r, 'ङ', 'n'); r := replace(r, 'च', 'ch'); r := replace(r, 'छ', 'chh');
  r := replace(r, 'ज', 'j'); r := replace(r, 'ञ', 'n'); r := replace(r, 'ट', 't'); r := replace(r, 'ठ', 'th'); r := replace(r, 'ड', 'd'); r := replace(r, 'ढ', 'dh'); r := replace(r, 'ण', 'n');
  r := replace(r, 'त', 't'); r := replace(r, 'थ', 'th'); r := replace(r, 'द', 'd'); r := replace(r, 'ध', 'dh'); r := replace(r, 'न', 'n'); r := replace(r, 'ऩ', 'n'); r := replace(r, 'प', 'p');
  r := replace(r, 'ब', 'b'); r := replace(r, 'भ', 'bh'); r := replace(r, 'म', 'm'); r := replace(r, 'य', 'y'); r := replace(r, 'र', 'r'); r := replace(r, 'ऱ', 'r'); r := replace(r, 'ल', 'l');
  r := replace(r, 'ळ', 'l'); r := replace(r, 'ऴ', 'l'); r := replace(r, 'व', 'v'); r := replace(r, 'श', 'sh'); r := replace(r, 'ष', 'sh'); r := replace(r, 'स', 's'); r := replace(r, 'ह', 'h');
  return regexp_replace(lower(r), '^\s*do\s*\.\s*|^\s*do\s+(?=\S)', 'dr '); -- the title of a doctor
end $$;
comment on function crm_private.latin(text) is 'A name written in Gujarati or Hindi letters, in Latin letters as it is said: રમેશભાઈ પટેલ is rameshbhai patel. Text in Latin letters stays as it is.';
revoke execute on function crm_private.latin(text) from public, anon;
grant execute on function crm_private.latin(text) to authenticated, service_role;

create or replace function crm_private.normalise_name(p text)
returns text language sql immutable set search_path to '' as $$
  select coalesce(nullif(btrim(regexp_replace(
    regexp_replace(
      regexp_replace(lower(crm_private.latin(p)), '[^a-z\s]', ' ', 'g'),
      '^\s*(mr|mrs|ms|miss|dr|shri|shrimati|shrimti|smt|kumari|master|baby)\s+', '', 'g'),
    '\s+', ' ', 'g')), ''),
    -- A name in other letters, such as Urdu or Tamil: as it stands.
    case when p ~ U&'[^\0001-\00BF]' then nullif(lower(btrim(p)), '') end)
$$;

create or replace function crm_private.normalise_mobile(p text)
returns text language sql immutable set search_path to '' as $$
  select case
    when d ~ '^[6-9][0-9]{9}$' then '+91' || d
    when d ~ '^0[6-9][0-9]{9}$' then '+91' || substr(d, 2)
    when d ~ '^91[6-9][0-9]{9}$' then '+' || d
    when p ~ '^\s*\+' and d ~ '^[1-9][0-9]{7,14}$' then '+' || d
    else null
  end
  from (select regexp_replace(translate(coalesce(p, ''), '૦૧૨૩૪૫૬૭૮૯०१२३४५६७८९', '01234567890123456789'), '[^0-9]', '', 'g') as d) x
$$;

-- The desk types a name in either letters; and a word ends where the word ends, vowel signs and all.
select crm_private.put_in('crm_private.patient_find(text,uuid)', 'crm_private.latin(', array[
  $q$declare v_t text := left(nullif(btrim(coalesce(p_q, '')), ''), 80);$q$, $q$declare v_t text := left(nullif(btrim(crm_private.latin(p_q)), ''), 80);$q$]);
select crm_private.put_in('crm_private.speciality_words_learn()', '\0A81-', array[
  $q$hashtext(btrim(regexp_replace(t.txt, '[^[:alpha:]]+', ' ', 'g'))) as said$q$, $q$hashtext(btrim(regexp_replace(t.txt, U&'[^[:alpha:]\0900-\0963\0971-\097F\0A81-\0AE5\0AF9-\0AFF]+', ' ', 'g'))) as said$q$,
  $q$from regexp_split_to_table(t.txt, '[^[:alpha:]]+') z(w)$q$, $q$from regexp_split_to_table(normalize(t.txt, nfc), U&'[^[:alpha:]\0900-\0963\0971-\097F\0A81-\0AE5\0AF9-\0AFF]+') z(w)$q$]);
-- Pieces of words that were learned before: they are learned anew tonight, whole.
update crm.speciality_word set deleted_at = now() where not fixed and deleted_at is null and word ~ U&'[\0900-\0AFF]';

insert into crm.speciality_word (word, speciality_id, urgent, fixed, created_by)
select v.w, s.id, v.urgent, true, null from (values
  ('ઘૂંટણ','orthopedics',false), ('ઘુંટણ','orthopedics',false), ('ખભો','orthopedics',false), ('ખભા','orthopedics',false), ('હાડકું','orthopedics',false), ('હાડકા','orthopedics',false), ('હાડકાં','orthopedics',false), ('સાંધો','orthopedics',false), ('સાંધા','orthopedics',false),
  ('ફ્રેક્ચર','orthopedics',false), ('એડી','orthopedics',false), ('કોણી','orthopedics',false), ('મચકોડ','orthopedics',false), ('થાપો','joint_replacement',false), ('થાપા','joint_replacement',false), ('કમર','spine_surgery',false), ('મણકા','spine_surgery',false), ('મણકો','spine_surgery',false),
  ('કરોડરજ્જુ','spine_surgery',false), ('સાયટિકા','spine_surgery',false), ('ગાદી','spine_surgery',false), ('છાતી','cardiology',false), ('હૃદય','cardiology',false), ('હ્રદય','cardiology',false), ('હાર્ટ','cardiology',false), ('બીપી','cardiology',false), ('ધબકારા','cardiology',false),
  ('બાયપાસ','cardiology',false), ('સ્ટેન્ટ','cardiology',false), ('એન્જિયોગ્રાફી','cardiology',false), ('લકવો','neurology',false), ('લકવા','neurology',false), ('ખેંચ','neurology',false), ('આંચકી','neurology',false), ('ચક્કર','neurology',false), ('આધાશીશી','neurology',false),
  ('માથાનો','neurology',false), ('પેશાબ','urology',false), ('પથરી','urology',false), ('પ્રોસ્ટેટ','urology',false), ('કિડની','nephrology',false), ('ડાયાલિસિસ','nephrology',false), ('એસિડિટી','gastroenterology',false), ('ગેસ','gastroenterology',false), ('કમળો','gastroenterology',false),
  ('કબજિયાત','gastroenterology',false), ('ઝાડા','gastroenterology',false), ('ઉલટી','gastroenterology',false), ('ઊલટી','gastroenterology',false), ('લીવર','gastroenterology',false), ('પેટ','gastroenterology',false), ('સારણગાંઠ','general_surgery',false), ('હરસ','general_surgery',false), ('મસા','general_surgery',false),
  ('ભગંદર','general_surgery',false), ('પિત્તાશય','general_surgery',false), ('એપેન્ડિક્સ','general_surgery',false), ('ગાંઠ','general_surgery',false), ('ગર્ભાવસ્થા','gynecology',false), ('પ્રેગ્નન્સી','gynecology',false), ('માસિક','gynecology',false), ('ગર્ભાશય','gynecology',false), ('ડિલિવરી','gynecology',false),
  ('વંધ્યત્વ','gynecology',false), ('બાળક','pediatrics',false), ('રસી','pediatrics',false), ('રસીકરણ','pediatrics',false), ('તાવ','internal_medicine',false), ('ડાયાબિટીસ','internal_medicine',false), ('સુગર','internal_medicine',false), ('નબળાઈ','internal_medicine',false), ('ડેન્ગ્યુ','internal_medicine',false),
  ('મેલેરિયા','internal_medicine',false), ('ટાઇફોઇડ','internal_medicine',false), ('શરદી','internal_medicine',false), ('ખાંસી','pulmonology',false), ('ઉધરસ','pulmonology',false), ('દમ','pulmonology',false), ('અસ્થમા','pulmonology',false), ('ટીબી','pulmonology',false), ('શ્વાસ','pulmonology',false),
  ('કાન','ent',false), ('નાક','ent',false), ('ગળું','ent',false), ('ગળા','ent',false), ('કાકડા','ent',false), ('સાઇનસ','ent',false), ('આંખ','ophthalmology',false), ('મોતિયો','ophthalmology',false), ('મોતિયા','ophthalmology',false),
  ('ચશ્મા','ophthalmology',false), ('ચામડી','dermatology',false), ('ખંજવાળ','dermatology',false), ('ખીલ','dermatology',false), ('ધાધર','dermatology',false), ('એલર્જી','dermatology',false), ('કેન્સર','oncology',false), ('કીમોથેરાપી','oncology',false), ('થાઇરોઇડ','endocrinology',false),
  ('થાઈરોઈડ','endocrinology',false), ('ડિપ્રેશન','psychiatry',false), ('ઊંઘ','psychiatry',false), ('घुटना','orthopedics',false), ('घुटने','orthopedics',false), ('घुटनों','orthopedics',false), ('कंधा','orthopedics',false), ('कंधे','orthopedics',false), ('हड्डी','orthopedics',false),
  ('जोड़','orthopedics',false), ('जोड़ों','orthopedics',false), ('फ्रैक्चर','orthopedics',false), ('एड़ी','orthopedics',false), ('कोहनी','orthopedics',false), ('मोच','orthopedics',false), ('कूल्हा','joint_replacement',false), ('कूल्हे','joint_replacement',false), ('कमर','spine_surgery',false),
  ('पीठ','spine_surgery',false), ('रीढ़','spine_surgery',false), ('साइटिका','spine_surgery',false), ('सीना','cardiology',false), ('सीने','cardiology',false), ('छाती','cardiology',false), ('दिल','cardiology',false), ('हार्ट','cardiology',false), ('बीपी','cardiology',false),
  ('धड़कन','cardiology',false), ('बाईपास','cardiology',false), ('स्टेंट','cardiology',false), ('एंजियोग्राफी','cardiology',false), ('लकवा','neurology',false), ('दौरा','neurology',false), ('दौरे','neurology',false), ('मिर्गी','neurology',false), ('सिरदर्द','neurology',false),
  ('चक्कर','neurology',false), ('माइग्रेन','neurology',false), ('पेशाब','urology',false), ('पथरी','urology',false), ('प्रोस्टेट','urology',false), ('किडनी','nephrology',false), ('गुर्दा','nephrology',false), ('गुर्दे','nephrology',false), ('डायलिसिस','nephrology',false),
  ('एसिडिटी','gastroenterology',false), ('गैस','gastroenterology',false), ('पीलिया','gastroenterology',false), ('कब्ज','gastroenterology',false), ('दस्त','gastroenterology',false), ('उल्टी','gastroenterology',false), ('लीवर','gastroenterology',false), ('पेट','gastroenterology',false), ('हर्निया','general_surgery',false),
  ('बवासीर','general_surgery',false), ('भगंदर','general_surgery',false), ('पित्त','general_surgery',false), ('अपेंडिक्स','general_surgery',false), ('गांठ','general_surgery',false), ('गर्भ','gynecology',false), ('गर्भावस्था','gynecology',false), ('प्रेगनेंसी','gynecology',false), ('माहवारी','gynecology',false),
  ('पीरियड','gynecology',false), ('बच्चेदानी','gynecology',false), ('डिलीवरी','gynecology',false), ('बांझपन','gynecology',false), ('बच्चा','pediatrics',false), ('बच्चे','pediatrics',false), ('टीका','pediatrics',false), ('टीकाकरण','pediatrics',false), ('बुखार','internal_medicine',false),
  ('डायबिटीज','internal_medicine',false), ('शुगर','internal_medicine',false), ('कमजोरी','internal_medicine',false), ('डेंगू','internal_medicine',false), ('मलेरिया','internal_medicine',false), ('टाइफाइड','internal_medicine',false), ('खांसी','pulmonology',false), ('दमा','pulmonology',false), ('अस्थमा','pulmonology',false),
  ('टीबी','pulmonology',false), ('सांस','pulmonology',false), ('कान','ent',false), ('नाक','ent',false), ('गला','ent',false), ('गले','ent',false), ('टॉन्सिल','ent',false), ('साइनस','ent',false), ('आंख','ophthalmology',false),
  ('आँख','ophthalmology',false), ('आंखों','ophthalmology',false), ('आँखों','ophthalmology',false), ('मोतियाबिंद','ophthalmology',false), ('चश्मा','ophthalmology',false), ('त्वचा','dermatology',false), ('खुजली','dermatology',false), ('मुंहासे','dermatology',false), ('दाद','dermatology',false),
  ('एलर्जी','dermatology',false), ('कैंसर','oncology',false), ('कीमोथेरेपी','oncology',false), ('थायराइड','endocrinology',false), ('डिप्रेशन','psychiatry',false), ('अवसाद','psychiatry',false), ('नींद','psychiatry',false), ('છાતીમાં દુખાવો','cardiology',true), ('હાર્ટ એટેક','cardiology',true),
  ('બ્લડ પ્રેશર','cardiology',false), ('માથાનો દુખાવો','neurology',false), ('સફેદ પાણી','gynecology',false), ('બેભાન',null,true), ('અકસ્માત',null,true), ('લોહી',null,true), ('ઝેર',null,true), ('દાઝી',null,true), ('સાપ',null,true),
  ('શ્વાસ નથી',null,true), ('सीने में दर्द','cardiology',true), ('हार्ट अटैक','cardiology',true), ('ब्लड प्रेशर','cardiology',false), ('सिर दर्द','neurology',false), ('सफेद पानी','gynecology',false), ('बेहोश',null,true), ('दुर्घटना',null,true), ('एक्सीडेंट',null,true),
  ('खून',null,true), ('जहर',null,true), ('जल गया',null,true), ('सांप',null,true)
) v(w, code, urgent) left join crm.speciality s on s.code = v.code and s.deleted_at is null
where (v.code is null or s.id is not null) and not exists (select 1 from crm.speciality_word x where x.word = v.w and x.deleted_at is null);

-- Whoever is on record with such a name already is found from now on.
update crm.person set full_name = full_name where full_name ~ U&'[\0900-\0AFF]' and name_normalised ~ U&'[\0900-\0AFF]';
notify pgrst, 'reload schema';
