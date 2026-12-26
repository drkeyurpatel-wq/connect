-- 0179: the screens a desk uses while the patient stands or waits there.
--   1. Looking up a patient: a name can be narrowed with the age, the town, man or woman and the last digits of the mobile number, in any order
--      ("ramesh patel 45 bopal"); a name that is spelt a little differently is still found; the answer says how many there are in all.
--   2. A patient is calling: one call gives everything the screen needs, and one call saves the enquiry together with what was agreed (visit booked, call again,
--      closed). Until now the enquiry was saved first and given to whoever had the fewest, so the person on the phone could lose it to somebody else.
--      Which speciality fits the words of the patient is learnt every night from the last 18 months, and can be set by hand in Settings.
--   3. An emergency whose name nobody knows: until now the form asked for a name and a number, so desks had to invent them. The patient now comes in without
--      either, the desk gets the work "Find out who this is", and when the patient turns out to be on record the stay moves to that record.
--      An emergency patient who needs an operation is written down as such, so the theatre desk is told; until now every one was saved as "no operation".
--   4. The page for an emergency shows who is in the house, how many patients each doctor has, the free beds by ward, and which beds are free soon.
-- Touches nothing in public.
-- Rollback: revoke execute on crm.enquiry_desk(uuid), crm.enquiry_take(jsonb), crm.person_named(uuid, jsonb), crm.direct_desk(uuid); set task type WHO_IS_IT inactive;
--   unschedule crm-speciality-words; the text of patient_find is in 0114. Joining the stay with a record on file needs 0180.

-- 1. Find a patient --------------------------------------------------------------------------------------------------------
create or replace function crm_private.patient_find(p_q text, p_centre uuid default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_t text := left(nullif(btrim(coalesce(p_q, '')), ''), 80); v_ids uuid[]; v_own uuid := crm_private.own_consultant_id(); v jsonb; v_all int; v_id text; v_m text; w text; v_words text[] := '{}'; v_n text; v_re text; v_age int; v_end text; v_sex text;
begin
  if not crm_private.can_any('person.view') then raise exception 'You are not allowed to see patients' using errcode = 'insufficient_privilege'; end if;
  if v_t is null then
    -- Nothing typed: the patients this person opened last.
    select array_agg(y.person_id order by y.last desc) into v_ids from (select a.person_id, max(a.occurred_at) as last from crm.audit_log a where a.actor_staff_id = crm_private.current_staff_id() and a.table_name = 'person' and a.action = 'read' and a.person_id is not null and a.occurred_at > now() - interval '7 days' group by 1 order by 2 desc limit 10) y;
  elsif v_t !~ '[[:alpha:]]' or v_t ~* '^\s*h1[-\s]*[0-9]+\s*$' then
    -- A Health1 ID, a mobile number, or its last four digits.
    v_id := regexp_replace(regexp_replace(v_t, '^\s*[hH]1[-\s]*', ''), '\D', '', 'g'); v_m := coalesce(crm_private.normalise_mobile(v_t), case when v_id ~ '^[0-9]{10}$' then '+91' || v_id end);
    select array_agg(z.id order by z.here desc, z.created_at desc), max(z.n) into v_ids, v_all from (
      select p.id, p.created_at, coalesce(p.centre_id = p_centre, false) as here, count(*) over () as n from crm.person p
      where p.deleted_at is null and p.merged_into_id is null and v_id <> ''
        and (p.health1_id = 'H1-' || lpad(v_id, 8, '0')
          or (v_m is not null and p.id in (select c.person_id from crm.person_contact c where c.kind = 'mobile' and c.value = v_m and c.deleted_at is null))
          or (v_id ~ '^[0-9]{4}$' and p.mobile_masked = 'XXXXXX' || v_id))
        and (v_own is null or p.id in (select crm_private.own_patient_ids()))
      order by 3 desc, p.created_at desc limit 30) z;
  else
    foreach w in array regexp_split_to_array(lower(v_t), '[^[:alnum:]]+') loop
      if w = '' then continue;
      elsif w ~ '^[0-9]{1,3}$' then if w::int <= 120 then v_age := w::int; end if;
      elsif w ~ '^[0-9]+$' then v_end := right(w, 4);
      elsif w in ('m', 'male', 'man') then v_sex := 'male'; elsif w in ('f', 'female', 'woman') then v_sex := 'female';
      elsif w in ('mr', 'mrs', 'ms', 'miss', 'dr', 'shri', 'smt', 'kumari', 'master', 'baby', 'years', 'year', 'yrs', 'old') then continue;
      elsif w ~ '^[a-z]+$' then v_words := array_append(v_words, w); end if;
    end loop;
    if array_length(v_words, 1) is not null then
      v_n := array_to_string(v_words, ' '); v_re := (select string_agg(x, '|') from unnest(v_words) x where length(x) >= case when exists (select 1 from unnest(v_words) y where length(y) >= 3) then 3 else 1 end);
      with c as materialized (
        select p.id, p.created_at, p.name_normalised, p.date_of_birth, coalesce(p.centre_id = p_centre, false) as here, public.similarity(p.name_normalised, v_n) as near,
          (select bool_and(p.name_normalised like '%' || x || '%' or lower(coalesce(p.city, '')) like x || '%' or lower(coalesce(p.area, '')) like x || '%') from unnest(v_words) x) as fits
        from crm.person p
        where p.deleted_at is null and p.merged_into_id is null and (p.name_normalised ~ v_re or p.name_normalised operator(public.%) v_n)
          and (v_sex is null or p.gender is null or p.gender = v_sex) and (v_end is null or p.mobile_masked = 'XXXXXX' || v_end)
          and (v_age is null or p.date_of_birth is null or crm_private.age_of(p.date_of_birth) between v_age - 2 and v_age + 2)
          and (v_own is null or p.id in (select crm_private.own_patient_ids()))),
      z as (select c.*, count(*) over () as n from c where c.fits or c.near >= 0.45)
      select array_agg(y.id order by y.ord), max(y.n) into v_ids, v_all from (select z.id, z.n, row_number() over (order by z.fits desc, (v_age is not null and z.date_of_birth is null), z.near + case when z.here then 0.15 else 0 end desc, z.created_at desc) as ord from z order by ord limit 30) y;
    end if;
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('person_id', p.id, 'name', p.full_name, 'h1', p.health1_id, 'age', crm_private.age_of(p.date_of_birth), 'sex', p.gender, 'city', coalesce(p.area, p.city), 'mobile_masked', p.mobile_masked, 'practice', p.is_training, 'died_on', p.died_on, 'ticket', crm_private.ticket_of(p.id),
      'now', (select jsonb_build_object('stop', s.name, 'kind', i.kind, 'state', i.state, 'state_on', i.state_on, 'doctor', i.doctor, 'desk', i.desk, 'late', i.late or i.nobody) from crm_private.line_item i join crm.line_stop s on s.code = i.stop where i.person_id = p.id
              order by i.later, (i.stop in ('opd', 'bed', 'theatre', 'home')) desc, i.late desc, i.due_at nulls last limit 1)) order by x.ord), '[]'::jsonb)
  into v from unnest(coalesce(v_ids, '{}')) with ordinality x(id, ord) join crm.person p on p.id = x.id and p.deleted_at is null and (v_own is null or crm_private.is_own_patient(p.id));
  perform crm_private.log_list('patient_search', v_ids, p_centre);
  return jsonb_build_object('rows', v, 'recent', v_t is null, 'total', coalesce(v_all, 0), 'by', jsonb_strip_nulls(jsonb_build_object('age', v_age, 'end', v_end, 'sex', v_sex)));
end $$;

-- 2. Which speciality fits what the patient says ----------------------------------------------------------------------------
create table if not exists crm.speciality_word (
  id uuid primary key default gen_random_uuid(), word text not null check (word = lower(btrim(word)) and char_length(word) between 2 and 40), speciality_id uuid references crm.speciality (id),
  urgent boolean not null default false, fixed boolean not null default true, seen integer, share numeric(4, 3), active boolean not null default true,
  created_at timestamptz not null default now(), created_by uuid default crm_private.current_staff_id() references crm.staff (id), updated_at timestamptz not null default now(), deleted_at timestamptz,
  constraint speciality_word_points check (speciality_id is not null or urgent));
alter table crm.speciality_word add column if not exists urgent boolean not null default false;
comment on table crm.speciality_word is 'Words of patients that point to a speciality: set by hand (fixed) or learnt every night from enquiries and visits. Urgent words make the desk ask whether it is an emergency. Holds no patient data.';
create unique index if not exists speciality_word_key on crm.speciality_word (word) where deleted_at is null;
create index if not exists speciality_word_speciality_idx on crm.speciality_word (speciality_id);
create index if not exists speciality_word_created_by_idx on crm.speciality_word (created_by);
alter table crm.speciality_word enable row level security;
do $do$ begin
  if not exists (select 1 from pg_policies where schemaname = 'crm' and tablename = 'speciality_word') then
    create policy speciality_word_read on crm.speciality_word for select to authenticated using ((select crm_private.current_staff_id()) is not null and deleted_at is null);
    create policy speciality_word_add on crm.speciality_word for insert to authenticated with check ((select crm_private.can('masters.manage', null)) and fixed);
    create policy speciality_word_change on crm.speciality_word for update to authenticated using ((select crm_private.can('masters.manage', null))) with check ((select crm_private.can('masters.manage', null)) and fixed);
  end if;
  if not exists (select 1 from pg_trigger where tgrelid = 'crm.speciality_word'::regclass and tgname = 'speciality_word_touch') then
    create trigger speciality_word_touch before update on crm.speciality_word for each row execute function crm_private.touch_updated_at();
  end if;
end $do$;
-- A word that a person adds or changes is set by hand from then on: the nightly learning leaves it alone.
create or replace function crm_private.speciality_word_by_hand() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  new.word := lower(regexp_replace(btrim(new.word), '\s+', ' ', 'g'));
  if crm_private.current_staff_id() is not null then new.fixed := true; end if;
  if new.speciality_id is null and not new.urgent and new.deleted_at is null then raise exception 'Pick a speciality, or say that the word can mean an emergency.'; end if;
  return new;
end $$;
revoke execute on function crm_private.speciality_word_by_hand() from public, anon, authenticated;
do $$ begin
  if not exists (select 1 from pg_trigger where tgrelid = 'crm.speciality_word'::regclass and tgname = 'speciality_word_by_hand') then
    create trigger speciality_word_by_hand before insert or update on crm.speciality_word for each row execute function crm_private.speciality_word_by_hand();
  end if;
end $$;
grant select, insert, update on crm.speciality_word to authenticated;
grant all on crm.speciality_word to service_role;
select crm_private.attach_audit();

create or replace function crm_private.speciality_words_learn() returns integer language plpgsql security definer set search_path = '' as $$
declare v jsonb; n int;
begin
  with t as (
    select l.person_id, l.speciality_id, lower(l.concern_text) as txt from crm.lead l where l.speciality_id is not null and nullif(btrim(l.concern_text), '') is not null and l.deleted_at is null and not l.is_training and l.created_at > now() - interval '18 months'
    union all select o.person_id, o.speciality_id, lower(o.reason) from crm.opd_visit o where o.speciality_id is not null and nullif(btrim(o.reason), '') is not null and o.deleted_at is null and not o.is_training and o.visit_date > crm_private.today_ist() - 540),
  -- A word counts once for each patient and speciality. "said" tells different sentences apart: the ready-made message of a landing page is one sentence, however many patients send it.
  s as (select t.person_id, t.speciality_id, x.word, hashtext(btrim(regexp_replace(t.txt, '[^[:alpha:]]+', ' ', 'g'))) as said from t cross join lateral (select distinct z.w as word from regexp_split_to_table(t.txt, '[^[:alpha:]]+') z(w)) x where char_length(x.word) between 3 and 24
        and x.word <> all (array['and','the','for','with','from','since','when','while','after','before','during','again','every','often','always','now','today','yesterday','last','next','day','days','week','weeks','month','months','year','years','morning','evening','night',
          'one','two','three','four','five','six','seven','eight','nine','ten','first','second','third','fourth','fifth','sixth','seventh','eighth','ninth','few','many','more','less','very','much','little','bit','has','have','had','was','were','been','being','are','not','does','did','got','get','getting',
          'wants','want','wanted','asking','asked','ask','asks','told','tell','said','says','see','seen','show','shows','look','looking','know','come','comes','came','coming','going','goes','gone','went','give','given','take','taking','takes','done','doing','made','make','need','needs','needed',
          'his','her','him','she','they','their','our','your','you','who','what','which','how','why','where','there','here','that','this','these','those','also','only','just','about','into','onto','over','under','upper','lower','left','right','side','both','some','any','all','other','another',
          'old','new','good','bad','better','worse','worst','high','low','full','fast','slow','long','short','big','small','hard','heavy','doctor','hospital','patient','opinion','cost','price','check','visit','appointment','report','reports','father','mother','brother','sister','husband','wife','son','daughter','child',
          'family','history','time','times','well','follow','began','start','started','due','change','changed','operation','operated','surgery','winter','summer','monsoon','monday','tuesday','wednesday','thursday','friday','saturday','sunday'])),
  base as (select z.speciality_id, z.n::numeric / sum(z.n) over () as share from (select t.speciality_id, count(distinct t.person_id) as n from t group by 1) z),
  c as (select s.word, s.speciality_id, count(distinct s.person_id) as n, count(distinct s.said) as said, sum(count(distinct s.person_id)) over (partition by s.word) as in_all from s group by 1, 2),
  best as (select distinct on (c.word) c.word, c.speciality_id, c.n, c.said, c.n::numeric / c.in_all as share from c order by c.word, c.n desc),
  -- At least 8 patients in 5 different sentences, 7 of 10 of them in one speciality, and clearly more than that speciality's share of all patients.
  k as (select b.word, b.speciality_id, b.n, round(b.share, 3) as share from best b join base on base.speciality_id = b.speciality_id where b.n >= 8 and b.said >= 5 and b.share >= 0.7 and b.share >= least(base.share * 1.6, 0.95) order by b.n desc limit 3000)
  select coalesce(jsonb_agg(jsonb_build_object('w', k.word, 's', k.speciality_id, 'n', k.n, 'p', k.share)), '[]'::jsonb) into v from k;
  update crm.speciality_word x set speciality_id = (e ->> 's')::uuid, seen = (e ->> 'n')::int, share = (e ->> 'p')::numeric from jsonb_array_elements(v) e
   where x.word = e ->> 'w' and not x.fixed and x.deleted_at is null and (x.speciality_id, x.seen, x.share) is distinct from ((e ->> 's')::uuid, (e ->> 'n')::int, (e ->> 'p')::numeric);
  update crm.speciality_word x set deleted_at = now() where not x.fixed and x.deleted_at is null and not exists (select 1 from jsonb_array_elements(v) e where e ->> 'w' = x.word);
  insert into crm.speciality_word (word, speciality_id, fixed, seen, share, created_by) select e ->> 'w', (e ->> 's')::uuid, false, (e ->> 'n')::int, (e ->> 'p')::numeric, null from jsonb_array_elements(v) e
   where not exists (select 1 from crm.speciality_word x where x.word = e ->> 'w' and x.deleted_at is null);
  select count(*) into n from crm.speciality_word where deleted_at is null and active; return n;
end $$;
revoke execute on function crm_private.speciality_words_learn() from public, anon, authenticated;
grant execute on function crm_private.speciality_words_learn() to service_role;
do $do$ begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') and not exists (select 1 from cron.job where jobname = 'crm-speciality-words') then perform cron.schedule('crm-speciality-words', '10 21 * * *', 'select crm_private.speciality_words_learn()'); end if;
end $do$;

-- A first list, to be checked by the Medical Director in Settings, Words of patients. A word set by hand is never changed by the nightly learning.
insert into crm.speciality_word (word, speciality_id, fixed, created_by)
select v.w, s.id, true, null from (values
  ('knee','orthopedics'), ('knees','orthopedics'), ('shoulder','orthopedics'), ('shoulders','orthopedics'), ('ankle','orthopedics'), ('elbow','orthopedics'), ('wrist','orthopedics'), ('fracture','orthopedics'),
  ('fractured','orthopedics'), ('bone','orthopedics'), ('bones','orthopedics'), ('joint','orthopedics'), ('joints','orthopedics'), ('ligament','orthopedics'), ('meniscus','orthopedics'), ('sprain','orthopedics'),
  ('plaster','orthopedics'), ('arthritis','orthopedics'), ('heel','orthopedics'), ('ghutan','orthopedics'), ('ghutno','orthopedics'), ('ghutna','orthopedics'), ('haddi','orthopedics'), ('hadka','orthopedics'),
  ('knee replacement','joint_replacement'), ('hip replacement','joint_replacement'), ('joint replacement','joint_replacement'), ('hip','joint_replacement'), ('spine','spine_surgery'), ('slip disc','spine_surgery'), ('slipped disc','spine_surgery'), ('sciatica','spine_surgery'),
  ('back pain','spine_surgery'), ('kamar','spine_surgery'), ('disc','spine_surgery'), ('heart','cardiology'), ('chest pain','cardiology'), ('palpitation','cardiology'), ('palpitations','cardiology'), ('angiography','cardiology'),
  ('angioplasty','cardiology'), ('stent','cardiology'), ('bypass','cardiology'), ('chhati','cardiology'), ('breathless','cardiology'), ('bp','cardiology'), ('blood pressure','cardiology'), ('ecg','cardiology'),
  ('echo','cardiology'), ('stroke','neurology'), ('paralysis','neurology'), ('fits','neurology'), ('seizure','neurology'), ('epilepsy','neurology'), ('migraine','neurology'), ('headache','neurology'),
  ('numbness','neurology'), ('tremor','neurology'), ('lakwa','neurology'), ('chakkar','neurology'), ('vertigo','neurology'), ('brain tumour','neurosurgery'), ('brain tumor','neurosurgery'), ('head injury','neurosurgery'),
  ('urine','urology'), ('kidney stone','urology'), ('prostate','urology'), ('bladder','urology'), ('pathri','urology'), ('urinary','urology'), ('dialysis','nephrology'), ('creatinine','nephrology'),
  ('kidney failure','nephrology'), ('acidity','gastroenterology'), ('gas','gastroenterology'), ('jaundice','gastroenterology'), ('endoscopy','gastroenterology'), ('colonoscopy','gastroenterology'), ('constipation','gastroenterology'), ('loose motion','gastroenterology'),
  ('loose motions','gastroenterology'), ('vomiting','gastroenterology'), ('liver','gastroenterology'), ('ulcer','gastroenterology'), ('hernia','general_surgery'), ('piles','general_surgery'), ('fistula','general_surgery'), ('fissure','general_surgery'),
  ('gall bladder','general_surgery'), ('gallstone','general_surgery'), ('gallstones','general_surgery'), ('gall stones','general_surgery'), ('appendix','general_surgery'), ('lump','general_surgery'), ('abscess','general_surgery'), ('masa','general_surgery'),
  ('varicose','general_surgery'), ('pregnancy','gynecology'), ('pregnant','gynecology'), ('periods','gynecology'), ('fibroid','gynecology'), ('fibroids','gynecology'), ('uterus','gynecology'), ('ovary','gynecology'),
  ('ovarian','gynecology'), ('cyst','gynecology'), ('delivery','gynecology'), ('white discharge','gynecology'), ('infertility','gynecology'), ('menopause','gynecology'), ('masik','gynecology'), ('vaccination','pediatrics'),
  ('newborn','pediatrics'), ('baby','pediatrics'), ('growth','pediatrics'), ('fever','internal_medicine'), ('sugar','internal_medicine'), ('diabetes','internal_medicine'), ('weakness','internal_medicine'), ('dengue','internal_medicine'),
  ('malaria','internal_medicine'), ('typhoid','internal_medicine'), ('bukhar','internal_medicine'), ('taav','internal_medicine'), ('tav','internal_medicine'), ('cough','pulmonology'), ('asthma','pulmonology'), ('tb','pulmonology'),
  ('wheezing','pulmonology'), ('khansi','pulmonology'), ('udhras','pulmonology'), ('snoring','pulmonology'), ('ear','ent'), ('nose','ent'), ('throat','ent'), ('tonsil','ent'),
  ('tonsils','ent'), ('sinus','ent'), ('hearing','ent'), ('kaan','ent'), ('naak','ent'), ('gala','ent'), ('eye','ophthalmology'), ('eyes','ophthalmology'),
  ('cataract','ophthalmology'), ('vision','ophthalmology'), ('spectacles','ophthalmology'), ('motiyo','ophthalmology'), ('aankh','ophthalmology'), ('skin','dermatology'), ('rash','dermatology'), ('itching','dermatology'),
  ('acne','dermatology'), ('pimples','dermatology'), ('hair fall','dermatology'), ('allergy','dermatology'), ('khujli','dermatology'), ('cancer','oncology'), ('chemotherapy','oncology'), ('chemo','oncology'),
  ('tumour','oncology'), ('tumor','oncology'), ('thyroid','endocrinology'), ('hormone','endocrinology'), ('depression','psychiatry'), ('anxiety','psychiatry'), ('sleep','psychiatry'), ('lupus','rheumatology'),
  ('gout','rheumatology')
) v(w, code) join crm.speciality s on s.code = v.code and s.deleted_at is null where not exists (select 1 from crm.speciality_word x where x.word = v.w and x.deleted_at is null);

-- Words that make the desk ask whether it is an emergency. To be checked by the Medical Director too.
insert into crm.speciality_word (word, speciality_id, urgent, fixed, created_by)
select v.w, s.id, true, true, null from (values ('heart attack','cardiology'), ('labour pain','gynecology'), ('water broke','gynecology'), ('sudden weakness','neurology'), ('unconscious',null), ('not breathing',null), ('cannot breathe',null), ('breathing problem',null),
  ('collapsed',null), ('fainted',null), ('behosh',null), ('accident',null), ('akasmat',null), ('bleeding',null), ('vomiting blood',null), ('khoon',null), ('poison',null), ('burn',null), ('burns',null), ('burnt',null), ('snake bite',null), ('saap',null), ('electric shock',null), ('drowning',null)
) v(w, code) left join crm.speciality s on s.code = v.code and s.deleted_at is null where not exists (select 1 from crm.speciality_word x where x.word = v.w and x.deleted_at is null and x.fixed);
update crm.speciality_word set urgent = true where fixed and not urgent and created_by is null and updated_at = created_at and word in ('chest pain','breathless','stroke','paralysis','lakwa','fits','seizure','head injury');

-- What to say when a patient calls us. Until now only the words for calling a patient were there.
insert into crm.kb_article (kind, desk, title, situation, body, task_codes, display_order, created_by)
select 'script', 'call_centre', 'A patient calls us', 'The phone rings and somebody asks about a doctor, a test, a price or an operation.',
  E'Say: "Namaste, Health1 Hospital, this is <your name>. How can I help you?"\nAsk, one at a time:\n- Who is the patient, and how old?\n- What is the problem, and since when?\n- Which Health1 hospital is closest?\n- How will they pay: themselves, insurance, PMJAY / MA card, or company?\nThen say: "Dr <name> sees these patients. The first free time is <day> at <time>. Shall I book it?"\nIf they agree: read the day, the time and the doctor''s name back to them. Ask them to bring old reports and an ID.\nIf they are not sure: ask when you may call again, and set that time.\nIf it sounds like an emergency: ask if the patient is awake, breathing well and not bleeding. If not, they come to the emergency now, or call 108.\nNever promise a cure, a price, or an insurance approval on the phone.', '{CALL_IN}', 0, null
where not exists (select 1 from crm.kb_article where 'CALL_IN' = any (task_codes) and deleted_at is null);

create or replace function crm_private.patient_words() returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_object_agg(w.word, jsonb_build_array(s.id, w.seen, round(w.share * 10), w.fixed, w.urgent)), '{}'::jsonb) from crm.speciality_word w left join crm.speciality s on s.id = w.speciality_id and s.active and s.deleted_at is null where w.active and w.deleted_at is null and (s.id is not null or w.urgent) $$;
revoke execute on function crm_private.patient_words() from public, anon, authenticated;

-- A patient is calling: what the screen needs.
create or replace function crm_private.enquiry_desk(p_centre uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_c uuid[] := crm_private.my_centres('lead.work', null); v_centre uuid; v jsonb;
begin
  if array_length(v_c, 1) is null then return null; end if;
  v_centre := case when p_centre = any (v_c) then p_centre else coalesce((select s.centre_id from crm.staff s where s.id = crm_private.current_staff_id() and s.centre_id = any (v_c)), v_c[1]) end;
  select jsonb_build_object('centre', v_centre,
    'centres', (select jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name) order by c.display_order) from crm.centre c where c.id = any (v_c) and c.active and c.deleted_at is null),
    'sources', (select jsonb_agg(jsonb_build_object('code', s.code, 'name', s.name) order by s.display_order) from crm.source s where s.active and s.deleted_at is null),
    'specialities', (select jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name) order by s.name) from crm.speciality s where s.active and s.deleted_at is null),
    'reasons', (select coalesce(jsonb_agg(jsonb_build_object('code', r.code, 'name', r.name, 'needs_date', r.needs_date) order by r.display_order), '[]'::jsonb) from crm.lost_reason r where r.applies_to = 'lead' and r.active and r.deleted_at is null and r.code not in ('NOT_REACHABLE', 'WRONG_NUMBER', 'DIED')),
    'words', crm_private.patient_words(),
    'week', case when crm_private.can('appointment.manage', v_centre) then crm_private.booking_week(v_centre, null, 8) end,
    'script', (select jsonb_build_object('title', a.title, 'body', a.body) from crm.kb_article a where a.task_codes && '{CALL_IN,LEAD_FIRST_CONTACT}'::text[] and a.active and a.deleted_at is null and (a.centre_id is null or a.centre_id = v_centre) order by ('CALL_IN' = any (a.task_codes)) desc, a.centre_id nulls last, a.display_order limit 1)) into v;
  return v;
end $$;

insert into crm.lost_reason (code, name, applies_to, needs_date, active, display_order)
select 'QUESTION_ONLY', 'Only had a question, answered', 'lead', false, true, 5 where not exists (select 1 from crm.lost_reason where code = 'QUESTION_ONLY');

-- The desk picked the patient on the screen: the enquiry goes to exactly this record, whatever number the patient calls from. Only for signed-in staff who may take enquiries.
select crm_private.put_in('crm_private.lead_intake(jsonb)', 'the desk picked', array[
E'  select r.person_id, r.health1_id, r.is_new into v_person, v_h1, v_new\n  from crm_private.person_resolve(',
E'  if nullif(p ->> ''person_id'', '''') is not null and crm_private.can(''lead.work'', v_centre) then -- the desk picked the patient\n    select x.id, x.health1_id, false into v_person, v_h1, v_new from crm.person x where x.id = (p ->> ''person_id'')::uuid and x.deleted_at is null and x.merged_into_id is null and x.died_on is null and crm_private.is_own_patient(x.id);\n    if v_person is null then raise exception ''Patient not found'' using errcode = ''check_violation''; end if;\n  else\n  select r.person_id, r.health1_id, r.is_new into v_person, v_h1, v_new\n  from crm_private.person_resolve(',
E'''lead:'' || lower(v_source.code)), v_training) r;\n', E'''lead:'' || lower(v_source.code)), v_training) r;\n  end if;\n']);

-- The enquiry and what was agreed, in one step. Without an answer the enquiry goes on the list like every other.
create or replace function crm_private.enquiry_take(p jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare r jsonb; v_answer text := nullif(p ->> 'answer', ''); a jsonb := coalesce(p -> 'a', '{}'::jsonb); l crm.lead; k uuid; v_me uuid := crm_private.current_staff_id(); v_note text := left(nullif(btrim(coalesce(p -> 'a' ->> 'note', '')), ''), 500); v_in boolean := upper(coalesce(p ->> 'source_code', '')) in ('INBOUND_CALL', 'MISSED_CALL'); v_h1 text;
begin
  if v_answer is not null and v_answer not in ('book', 'again', 'not_interested') then raise exception 'Pick what was agreed' using errcode = 'check_violation'; end if;
  r := crm_private.lead_add((p - 'answer') - 'a');
  select * into l from crm.lead where id = (r ->> 'lead_id')::uuid; select health1_id into v_h1 from crm.person where id = l.person_id;
  -- An enquiry that was open already keeps its words; what the patient says today is added to it.
  if coalesce((r ->> 'is_repeat_enquiry')::boolean, false) then
    update crm.lead set concern_text = coalesce(concern_text, nullif(btrim(p ->> 'concern'), '')), speciality_id = coalesce(speciality_id, nullif(p ->> 'speciality_id', '')::uuid), payer_type = coalesce(payer_type, nullif(p ->> 'payer_type', '')) where id = l.id;
    if l.concern_text is not null and nullif(btrim(p ->> 'concern'), '') is not null and lower(btrim(p ->> 'concern')) <> lower(btrim(l.concern_text)) then v_note := left(concat_ws('. ', btrim(p ->> 'concern'), v_note), 500); end if;
    a := a || jsonb_build_object('note', v_note);
  end if;
  -- Whoever takes the call keeps a new enquiry, when enquiries are given to this desk at all.
  if not coalesce((r ->> 'is_repeat_enquiry')::boolean, false) and l.owner_staff_id is distinct from v_me and exists (select 1 from crm.assignment_rule ar join crm.staff_role sr on sr.role_id = ar.role_id and sr.staff_id = v_me and sr.active and sr.deleted_at is null and (sr.centre_id is null or sr.centre_id = l.centre_id)
       where ar.active and ar.deleted_at is null and (ar.centre_id is null or ar.centre_id = l.centre_id)) then
    update crm.lead set owner_staff_id = v_me, assigned_at = now() where id = l.id;
    update crm.task set owner_staff_id = v_me where subject_type = 'lead' and subject_id = l.id and status = 'open' and deleted_at is null;
    perform crm_private.write_event('lead.assigned', l.centre_id, 'lead', l.id, jsonb_build_object('lead_id', l.id, 'owner_staff_id', v_me, 'rule', 'took_the_call'), l.person_id, v_h1);
  end if;
  select x.id into k from crm.task x where x.subject_type = 'lead' and x.subject_id = l.id and x.status = 'open' and x.deleted_at is null order by x.due_at, x.id limit 1;
  if v_answer is null then
    if v_note is not null then update crm.lead set concern_text = left(concat_ws('. ', concern_text, v_note), 600) where id = l.id; end if;
    return r || jsonb_build_object('task', k);
  end if;
  -- A question about an enquiry that goes on anyway: the call is written down, and what is planned stays. A visit that is booked is moved or cancelled as a visit.
  if coalesce((r ->> 'is_repeat_enquiry')::boolean, false) and v_answer = 'not_interested' then
    if a ->> 'reason' = 'QUESTION_ONLY' and (k is not null or exists (select 1 from crm.appointment x where x.person_id = l.person_id and x.status in ('booked', 'arrived') and x.deleted_at is null and x.slot_end > now())) then
      perform crm_private.lead_log_call(l.id, 'spoke', v_note);
      if v_in then update crm.call set direction = 'in' where id = (select c.id from crm.call c where c.lead_id = l.id and c.staff_id = v_me and c.created_at >= now() order by c.id desc limit 1); end if;
      return r || jsonb_build_object('answer', v_answer, 'stays', true);
    elsif exists (select 1 from crm.appointment x where x.person_id = l.person_id and x.status = 'booked' and x.deleted_at is null and x.slot_end > now()) then raise exception 'A visit is booked for this patient. Open the visit to move or cancel it.' using errcode = 'check_violation';
    end if;
  end if;
  if k is not null and crm_private.can_work_task(k) then perform crm_private.call_save(k, v_answer, a);
  -- An enquiry that is open already, with an appointment or with nothing to do just now.
  elsif v_answer = 'book' then
    perform crm_private.lead_log_call(l.id, 'spoke', v_note); perform crm_private.appointment_book(null, l.id, nullif(a ->> 'consultant_id', '')::uuid, l.centre_id, nullif(a ->> 'slot', '')::timestamptz, 'NEW', v_note);
  elsif v_answer = 'again' then
    if nullif(a ->> 'at', '')::timestamptz is null then raise exception 'Pick when to call again' using errcode = 'check_violation'; end if;
    perform crm_private.lead_log_call(l.id, 'spoke', v_note); perform crm_private.lead_set_callback(l.id, (a ->> 'at')::timestamptz, v_note);
  else perform crm_private.lead_close(l.id, a ->> 'reason', v_note, nullif(a ->> 'on', '')::date); end if;
  -- The patient rang us.
  if v_in then update crm.call set direction = 'in' where id = (select c.id from crm.call c where c.lead_id = l.id and c.staff_id = v_me and c.created_at >= now() order by c.id desc limit 1); end if;
  return r || jsonb_build_object('answer', v_answer, 'appointment', (select x.id from crm.appointment x where x.lead_id = l.id and x.status = 'booked' and x.deleted_at is null and x.created_at >= now() order by x.slot_start limit 1));
end $$;

-- Beside a patient: the doctor who saw the patient last, so that this doctor is offered first.
select crm_private.put_in('crm_private.patient_aside(uuid, uuid)', '''seen''', array[E'  return jsonb_build_object(\n    ''person'',', E'  return jsonb_build_object(\n    ''seen'', (select x.consultant_id from crm.opd_visit x where x.person_id = pe.id and x.status = ''left'' and x.deleted_at is null order by x.arrived_at desc limit 1),\n    ''person'',']);

-- Somebody who works for all hospitals and has picked none: then the patient's own hospital counts.
select crm_private.put_in('crm_private.patient_aside(uuid, uuid)', 'own hospital counts', array[E'  perform crm_private.log_list(''patient_aside'', array[pe.id], p_centre);\n', E'  p_centre := coalesce(p_centre, pe.centre_id); -- own hospital counts\n  perform crm_private.log_list(''patient_aside'', array[pe.id], p_centre);\n']);

-- 3. A patient whose name nobody knows ----------------------------------------------------------------------------------------
alter table crm.person add column if not exists unknown_since timestamptz;
comment on column crm.person.unknown_since is 'Came in without a name or number. Cleared when both are known.';

insert into crm.sla_policy (code, name, target_minutes, warn_percent) select 'WHO_IS_IT_4H', 'Find out who the patient is', 240, 75 where not exists (select 1 from crm.sla_policy where code = 'WHO_IS_IT_4H');
insert into crm.sla_escalation_level (sla_policy_id, level, after_minutes, to_role_id)
select s.id, 1, 240, r.id from crm.sla_policy s, crm.role r where s.code = 'WHO_IS_IT_4H' and r.code = 'unit_head' and not exists (select 1 from crm.sla_escalation_level e where e.sla_policy_id = s.id and e.level = 1 and e.deleted_at is null);
insert into crm.task_type (code, name, owner_role_id, sla_policy_id, active, display_order, stop_code, needs_outcome, show_at_once, with_patient, stops_at_death)
select 'WHO_IS_IT', 'Find out who the patient is', r.id, s.id, true, 0, 'bed', true, true, false, false from crm.role r, crm.sla_policy s where r.code = 'admission_desk' and s.code = 'WHO_IS_IT_4H' and not exists (select 1 from crm.task_type x where x.code = 'WHO_IS_IT');

create or replace function crm_private.person_unknown(p_centre uuid, p_name text, p_gender text, p_age integer, p_training boolean) returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid; v_h1 text; v_g text := case when p_gender in ('male', 'female', 'other') then p_gender end; v_name text := left(nullif(btrim(coalesce(p_name, '')), ''), 120);
begin
  if p_age is not null and (p_age < 0 or p_age > 120) then raise exception 'Check the age' using errcode = 'check_violation'; end if;
  v_name := coalesce(v_name, case v_g when 'male' then 'Unknown man' when 'female' then 'Unknown woman' else 'Unknown patient' end);
  insert into crm.person as np (centre_id, full_name, name_normalised, date_of_birth, dob_estimated, gender, preferred_language, is_training, unknown_since, created_by)
  values (p_centre, v_name, '', case when p_age is not null then crm_private.today_ist() - make_interval(years => p_age, days => 182) end, p_age is not null, v_g, 'gu', coalesce(p_training, false), now(), crm_private.current_staff_id()) returning np.id, np.health1_id into v_id, v_h1;
  perform crm_private.write_event('person.created', p_centre, 'person', v_id, jsonb_build_object('entry_point', 'admission:unknown'), v_id, v_h1);
  perform crm_private.new_task('WHO_IS_IT', p_centre, v_id, 'person', v_id, 'Find out who this is: ' || v_name || coalesce(', about ' || p_age, ''));
  return v_id;
end $$;

-- Known as soon as there is a real name and a number.
create or replace function crm_private.person_known_now(p_person uuid) returns void language plpgsql security definer set search_path = '' as $$
begin
  update crm.person p set unknown_since = null where p.id = p_person and p.unknown_since is not null and p.name_normalised !~ '^unknown( |$)' and exists (select 1 from crm.person_contact c where c.person_id = p.id and c.kind = 'mobile' and c.deleted_at is null);
  if found then perform crm_private.close_tasks('WHO_IS_IT', 'person', p_person, 'done', 'Name and number are known'); end if;
end $$;
select crm_private.put_in('crm_private.person_update(uuid, jsonb)', 'person_known_now', array[E'o.health1_id);\n  return v_changed;\nend', E'o.health1_id);\n  perform crm_private.person_known_now(o.id);\n  return v_changed;\nend']);
select crm_private.put_in('crm_private.person_set_mobile(uuid, text)', 'person_known_now', array[E'jsonb_build_array(''mobile'')), o.id, o.health1_id);\nend', E'jsonb_build_array(''mobile'')), o.id, o.health1_id);\n  perform crm_private.person_known_now(o.id);\nend']);
create or replace function crm_private.person_named(p_person uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare o crm.person; s crm.person; v_same uuid := nullif(p ->> 'same_as', '')::uuid; v_name text := btrim(coalesce(p ->> 'full_name', '')); v_mobile text := crm_private.normalise_mobile(p ->> 'mobile'); v_age int := nullif(p ->> 'age', '')::int; v_m jsonb;
begin
  select * into o from crm.person where id = p_person and deleted_at is null and merged_into_id is null for update;
  if o.id is null then raise exception 'Patient not found' using errcode = 'check_violation'; end if;
  if not crm_private.can('person.edit', o.centre_id) then raise exception 'You are not allowed to change patient records' using errcode = 'insufficient_privilege'; end if;
  if o.unknown_since is null then raise exception 'The name of this patient is known already' using errcode = 'check_violation'; end if;
  if v_same is not null then
    select * into s from crm.person where id = v_same and deleted_at is null and merged_into_id is null;
    if s.id is null or s.id = o.id then raise exception 'Patient not found' using errcode = 'check_violation'; end if;
    if s.died_on is not null then raise exception 'That patient is recorded as died. Ask the unit head.' using errcode = 'check_violation'; end if;
    if exists (select 1 from crm.admission a where a.person_id = s.id and a.status in ('arrived', 'admitted') and a.deleted_at is null) then raise exception 'That patient is in the hospital already, so this must be somebody else' using errcode = 'check_violation'; end if;
    perform crm_private.close_tasks('WHO_IS_IT', 'person', o.id, 'done', 'On record as ' || s.health1_id);
    perform crm_private.person_merge(s.id, o.id, 'Came in without a name, found on record');
    perform crm_private.line_refresh(array[s.id, o.id]);
    return jsonb_build_object('status', 'joined', 'person_id', s.id);
  end if;
  if crm_private.normalise_name(v_name) is null or crm_private.normalise_name(v_name) ~ '^unknown( |$)' then raise exception 'Enter the patient''s name' using errcode = 'check_violation'; end if;
  if v_mobile is null then raise exception 'Enter all 10 digits of the mobile number' using errcode = 'check_violation'; end if;
  if v_age is not null and (v_age < 0 or v_age > 120) then raise exception 'Check the age' using errcode = 'check_violation'; end if;
  if coalesce(p ->> 'confirm_new', '') <> 'yes' then
    select jsonb_agg(jsonb_build_object('person_id', m.person_id, 'name', m.full_name, 'h1', m.health1_id, 'age', crm_private.age_of(m.date_of_birth), 'mobile_masked', m.mobile_masked)) into v_m from crm.person_find_matches(v_mobile, v_name, null) m where m.strength = 'same_person' and m.person_id <> o.id;
    if v_m is not null then return jsonb_build_object('status', 'on_record', 'matches', v_m); end if;
  end if;
  perform crm_private.person_update(o.id, jsonb_build_object('full_name', v_name, 'date_of_birth', case when v_age is not null then crm_private.today_ist() - make_interval(years => v_age, days => 182) else o.date_of_birth end, 'gender', coalesce(nullif(p ->> 'gender', ''), o.gender), 'city', coalesce(nullif(p ->> 'city', ''), o.city), 'area', o.area, 'pincode', o.pincode, 'preferred_language', coalesce(nullif(p ->> 'language', ''), o.preferred_language)));
  if v_age is not null then update crm.person set dob_estimated = true where id = o.id; end if;
  perform crm_private.person_set_mobile(o.id, v_mobile);
  perform crm_private.line_refresh(array[o.id]);
  return jsonb_build_object('status', 'saved', 'person_id', o.id);
end $$;

create or replace function crm_private.paper_of_the_bed(p_case uuid, p_admission uuid) returns void language plpgsql security definer set search_path = '' as $$
declare r record; v_bed text := (select 'In bed ' || b.code from crm.admission a join crm.bed b on b.id = a.current_bed_id where a.id = p_admission);
begin
  if v_bed is null then return; end if;
  for r in select ci.id, ci.task_id from crm.checklist_item ci join crm.checklist_instance n on n.id = ci.checklist_instance_id and n.deleted_at is null join crm.checklist_item_template x on x.id = ci.item_template_id
      where n.admission_case_id = p_case and x.auto_code = 'BED_HELD' and ci.status in ('pending', 'blocked') and ci.deleted_at is null loop
    update crm.checklist_item set status = 'done', by_app = true, note = v_bed, done_at = now(), done_by = null where id = r.id;
    if r.task_id is not null then perform crm_private.finish_task(r.task_id, 'done', v_bed, 'engine', null, null); end if;
  end loop;
end $$;
revoke execute on function crm_private.paper_of_the_bed(uuid, uuid) from public, anon, authenticated;

-- The emergency itself: with or without a name, what happened, and whether an operation is needed.
select crm_private.put_in('crm_private.admission_direct(jsonb)', 'person_unknown', array[
E'  if v_person is null then\n    v_res :=', E'  if v_person is null and coalesce((p ->> ''unknown'')::boolean, false) then\n    v_person := crm_private.person_unknown(v_centre, p ->> ''full_name'', p ->> ''gender'', nullif(p ->> ''age'', '''')::int, coalesce((p ->> ''is_training'')::boolean, false));\n  elsif v_person is null then\n    v_res :=',
E'case when v_type = ''emergency'' then ''Emergency admission'' else ''Direct admission'' end, false,', E'coalesce(left(nullif(btrim(p ->> ''what''), ''''), 200), case when v_type = ''emergency'' then ''Emergency admission'' else ''Direct admission'' end), coalesce((p ->> ''needs_theatre'')::boolean, false),']);
-- How old, and man or woman, are written down with the admission of a new patient.
select crm_private.put_in('crm_private.admission_direct(jsonb)', 'dob_estimated', array[E'    v_person := (v_res ->> ''person_id'')::uuid; v_lead := (v_res ->> ''lead_id'')::uuid;\n',
E'    v_person := (v_res ->> ''person_id'')::uuid; v_lead := (v_res ->> ''lead_id'')::uuid;\n    update crm.person set gender = coalesce(gender, nullif(p ->> ''gender'', '''')), dob_estimated = case when date_of_birth is null and nullif(p ->> ''age'', '''') is not null then true else dob_estimated end,\n      date_of_birth = coalesce(date_of_birth, crm_private.today_ist() - make_interval(years => nullif(p ->> ''age'', '''')::int, days => 182)) where id = v_person;\n']);
-- In a desk's list the papers of an unknown patient come after finding out who it is: nobody can collect a photo ID of somebody without a name.
select crm_private.put_in('crm_private.queue(jsonb)', 'pu.unknown_since', array[
  'where ci.id = k.subject_id and tp.auto_code is not null)', 'where ci.id = k.subject_id and (tp.auto_code is not null or exists (select 1 from crm.person pu where pu.id = k.person_id and pu.unknown_since is not null)))']);

-- The bed is given in the same step, so its paper is done.
select crm_private.put_in('crm_private.admission_direct(jsonb)', 'paper_of_the_bed', array[E'  update crm.admission_case set closed_at = now() where id = v_case;\n',
E'  update crm.admission_case set closed_at = now() where id = v_case;\n  perform crm_private.paper_of_the_bed(v_case, a.id);\n']);

-- The papers of an emergency who needs an operation: without these nobody was asked to give the theatre time.
insert into crm.checklist_item_template (checklist_template_id, group_code, name, owner_role_id, due_hours_before, active, display_order, auto_code, only_operation)
select t.id, v.grp, v.name, r.id, 0, true, v.ord, v.auto, true from crm.checklist_template t, (values ('theatre', 'Theatre or cath lab slot booked', 'ot_coordinator', 10, 'THEATRE_BOOKED'), ('theatre', 'Surgeon and anaesthetist confirmed', 'ot_coordinator', 11, 'THEATRE_TEAM'),
    ('theatre', 'Implant and special items confirmed with stores', 'ot_coordinator', 12, 'IMPLANT_READY'), ('clinical', 'Pre-anaesthesia check-up done', 'nursing_incharge', 13, null), ('clinical', 'Blood arranged, where needed', 'nursing_incharge', 14, null)) v(grp, name, role, ord, auto) join crm.role r on r.code = v.role
where t.code = 'EMERGENCY' and t.for_emergency and t.deleted_at is null and not exists (select 1 from crm.checklist_item_template i where i.checklist_template_id = t.id and i.name = v.name);

-- A patient who has been advised or admitted since the enquiry is no enquiry that waits for a call: an emergency was listed as "not called yet" while in a bed.
do $do$
declare v text := pg_get_viewdef('crm_private.open_item'::regclass); a text := 'WHERE ((l.closed_at IS NULL) AND (l.deleted_at IS NULL) AND '; begin
  if position('advised_since' in v) > 0 then return; end if;
  if (length(v) - length(replace(v, a, ''))) / length(a) <> 1 then raise exception 'crm_private.open_item is not what this migration expects (enquiry)'; end if;
  execute 'create or replace view crm_private.open_item as ' || replace(v, a, a || '(NOT (EXISTS ( SELECT 1 FROM crm.admission_case advised_since WHERE advised_since.person_id = l.person_id AND advised_since.deleted_at IS NULL AND advised_since.created_at >= l.created_at))) AND ');
end $do$;

-- 4. Who and what is free right now -------------------------------------------------------------------------------------------
create or replace function crm_private.direct_desk(p_centre uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_c uuid[] := crm_private.my_centres('admission.manage', null); v_centre uuid; v jsonb; v_now timestamp := now() at time zone 'Asia/Kolkata';
begin
  if array_length(v_c, 1) is null then return null; end if;
  v_centre := case when p_centre = any (v_c) then p_centre else coalesce((select s.centre_id from crm.staff s where s.id = crm_private.current_staff_id() and s.centre_id = any (v_c)), v_c[1]) end;
  select jsonb_build_object('at', now(), 'centre', v_centre, 'words', crm_private.patient_words(),
    'centres', (select jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name) order by c.display_order) from crm.centre c where c.id = any (v_c) and c.active and c.deleted_at is null),
    'doctors', coalesce((select jsonb_agg(jsonb_build_object('id', d.id, 'name', d.full_name, 'speciality', sp.name, 'speciality_id', d.speciality_id, 'beds', (select count(*) from crm.admission a where a.consultant_id = d.id and a.status = 'admitted' and a.deleted_at is null),
          'now', case when exists (select 1 from crm.ot_booking o where o.consultant_id = d.id and o.status in ('in_ot', 'anaesthesia', 'started') and o.deleted_at is null) then 'theatre'
                      when exists (select 1 from crm.opd_visit o where o.consultant_id = d.id and o.centre_id = v_centre and o.visit_date = v_now::date and o.status = 'in_consult' and o.deleted_at is null)
                        or exists (select 1 from crm.consultant_session cs where cs.consultant_id = d.id and cs.centre_id = v_centre and cs.active and cs.deleted_at is null and cs.weekday = extract(dow from v_now)::int and v_now::time between cs.start_time and cs.end_time and (cs.valid_from is null or cs.valid_from <= v_now::date) and (cs.valid_to is null or cs.valid_to >= v_now::date)) then 'opd' end) order by sp.name, d.full_name)
        from crm.consultant d left join crm.speciality sp on sp.id = d.speciality_id where d.active and d.deleted_at is null and (d.centre_id = v_centre or exists (select 1 from crm.consultant_session cs where cs.consultant_id = d.id and cs.centre_id = v_centre and cs.active and cs.deleted_at is null))), '[]'::jsonb),
    'beds', coalesce((select jsonb_agg(jsonb_build_object('id', b.id, 'code', b.code, 'ward', w.name, 'kind', w.kind, 'floor', w.floor, 'room', b.room_type) order by (w.kind = 'icu') desc, w.display_order, b.display_order, b.code) from crm.bed b join crm.ward w on w.id = b.ward_id where b.centre_id = v_centre and b.status = 'ready' and b.active and b.deleted_at is null and w.active and w.deleted_at is null), '[]'::jsonb),
    'soon', coalesce((select jsonb_agg(jsonb_build_object('code', b.code, 'ward', w.name, 'kind', w.kind, 'since', b.status_since) order by b.status_since) from crm.bed b join crm.ward w on w.id = b.ward_id where b.centre_id = v_centre and b.status = 'cleaning' and b.active and b.deleted_at is null and w.active and w.deleted_at is null), '[]'::jsonb),
    'full', coalesce((select jsonb_object_agg(z.name, jsonb_build_array(z.free, z.n)) from (select w.name, count(*) filter (where b.status = 'ready') as free, count(*) as n from crm.bed b join crm.ward w on w.id = b.ward_id where b.centre_id = v_centre and b.active and b.deleted_at is null and w.active and w.deleted_at is null group by w.name) z), '{}'::jsonb)) into v;
  return v;
end $$;

create or replace function crm.enquiry_desk(p_centre uuid default null) returns jsonb language sql stable security invoker set search_path = '' as $$ select crm_private.enquiry_desk(p_centre) $$;
create or replace function crm.enquiry_take(p jsonb) returns jsonb language sql security invoker set search_path = '' as $$ select crm_private.enquiry_take(p) $$;
create or replace function crm.person_named(p_person uuid, p jsonb) returns jsonb language sql security invoker set search_path = '' as $$ select crm_private.person_named(p_person, p) $$;
create or replace function crm.direct_desk(p_centre uuid default null) returns jsonb language sql stable security invoker set search_path = '' as $$ select crm_private.direct_desk(p_centre) $$;
revoke execute on function crm_private.enquiry_desk(uuid), crm.enquiry_desk(uuid), crm_private.enquiry_take(jsonb), crm.enquiry_take(jsonb), crm_private.person_named(uuid, jsonb), crm.person_named(uuid, jsonb), crm_private.direct_desk(uuid), crm.direct_desk(uuid),
  crm_private.person_unknown(uuid, text, text, integer, boolean), crm_private.person_known_now(uuid) from public, anon;
revoke execute on function crm_private.person_unknown(uuid, text, text, integer, boolean), crm_private.person_known_now(uuid) from authenticated;
grant execute on function crm_private.enquiry_desk(uuid), crm.enquiry_desk(uuid), crm_private.enquiry_take(jsonb), crm.enquiry_take(jsonb), crm_private.person_named(uuid, jsonb), crm.person_named(uuid, jsonb), crm_private.direct_desk(uuid), crm.direct_desk(uuid) to authenticated, service_role;
select crm_private.speciality_words_learn();
