-- Demo data at network scale, part 6: the functions that make the patients. Run after part 5; part 7 runs them.
-- Patients get numbers H1-9xxxxxxx, so the real numbering is not used up, and mobiles that start with 55500, which cannot be dialled.
create or replace function crm_private.demo_pick(p anyarray) returns anyelement language sql volatile as $$ select p[1 + floor(random() * cardinality(p))::int] $$;

-- What a patient of this speciality comes for, in the words the desk would write down. The same seed gives the same words.
CREATE OR REPLACE FUNCTION crm_private.demo_words(p_speciality text, p_seed text)
 RETURNS text
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO ''
AS $function$
  select w[1 + abs(hashtext(p_seed)) % array_length(w, 1)] from (select case
    when p_speciality ~* 'joint|ortho' then array['Knee pain for two years, worse on the stairs', 'Both knees swollen in the morning', 'Hip pain after a fall', 'Shoulder pain, cannot lift the arm', 'Knee gave way while walking', 'Heel pain for three months', 'Wrist pain after a fall', 'Wants an opinion on a knee replacement']
    when p_speciality ~* 'spine|neurosurg' then array['Back pain going down the left leg', 'Neck pain with numb fingers', 'Cannot walk far because of back pain', 'Old disc problem, pain is back']
    when p_speciality ~* 'cardio' then array['Chest pain on walking', 'Breathless when climbing stairs', 'High blood pressure, not under control', 'Heart beats fast at night', 'Check after a stent', 'Family history of heart attack, wants a check']
    when p_speciality ~* 'neurolog' then array['Headache for one month', 'Weak left arm since last week', 'Fits, on medicines', 'Dizzy when standing up', 'Hands shake']
    when p_speciality ~* 'gyn' then array['Heavy bleeding every month', 'Lower belly pain', 'Expecting, 28 weeks', 'Wants a child for three years', 'Fibroid seen on the scan']
    when p_speciality ~* 'gastro|gi surg|general surg' then array['Pain in the upper belly after food', 'Swelling in the groin', 'Gall stones on the scan', 'Piles, bleeding', 'Burning in the chest at night', 'Lump on the back, growing']
    when p_speciality ~* 'onco' then array['Lump in the breast, biopsy done', 'Mouth ulcer for two months', 'Second opinion before chemotherapy', 'Check after treatment']
    when p_speciality ~* 'urolog|nephro' then array['Stone in the kidney, pain since Monday', 'Passes urine often at night', 'Creatinine is high', 'Blood in the urine']
    when p_speciality ~* 'pulmo' then array['Cough for three weeks', 'Asthma, worse at night', 'Breathless since winter began']
    when p_speciality ~* 'pedia' then array['Fever for four days', 'Does not eat well', 'Vaccine due', 'Cough and cold again and again']
    when p_speciality ~* 'ophthal' then array['Blurred vision in the right eye', 'Cataract, wants the operation', 'Red eye since yesterday']
    when p_speciality ~* 'ent' then array['Blocked nose for months', 'Hears less on the left side', 'Throat pain and fever']
    else array['Fever for five days', 'Tired all the time', 'Sugar is high', 'Wants a full check', 'Blood pressure follow-up'] end as w) x
$function$;
revoke execute on function crm_private.demo_words(text, text) from public, anon, authenticated;

create or replace function crm_private.demo_people(p_centre uuid, p_at timestamptz[], p_spec text[]) returns uuid[] language plpgsql set search_path = '' as $fn$
declare v_ids uuid[]; v_demo uuid := (select id from crm.staff where mobile = '+919000000090'); v_code text := (select code from crm.centre where id = p_centre); t text[];
  m text[] := array['Rajesh','Mahesh','Suresh','Ramesh','Dinesh','Jignesh','Nilesh','Hitesh','Bhavesh','Paresh','Kamlesh','Mukesh','Alpesh','Kalpesh','Rakesh','Naresh','Haresh','Ashok','Vinod','Pravin','Jayesh','Manoj','Sanjay','Vijay','Ajay','Chetan','Ketan','Ravi','Amit','Sunil','Anil','Bharat','Girish','Harshad','Jagdish','Kanu','Laxman','Mansukh','Narendra','Prakash','Raman','Shailesh','Tushar','Umesh','Vipul','Yogesh','Arvind','Babubhai','Chandu','Dilip','Govind','Hasmukh','Ishwar','Kantilal','Maganlal','Natvar','Popatlal','Rohit','Samir','Imran','Salim','Yusuf','Iqbal','Arjun','Dhruv','Harsh','Parth','Karan','Nirav','Kunal','Darshan','Vishal','Hardik','Mitesh','Pratik','Sagar'];
  f text[] := array['Ramila','Kokila','Savita','Manjula','Sharda','Kanta','Lilaben','Madhu','Pushpa','Hansa','Jyoti','Geeta','Sunita','Anita','Rekha','Nita','Bhavna','Daksha','Jagruti','Kalpana','Lata','Naina','Parul','Ranjan','Sangita','Smita','Taruna','Usha','Varsha','Asha','Bharti','Chandrika','Dipti','Falguni','Hetal','Ila','Jaya','Kinjal','Minal','Nisha','Pooja','Rashmi','Sejal','Sonal','Tejal','Urmila','Vaishali','Yasmin','Zarina','Fatima','Shabnam','Rukhsana','Amina','Dimple','Khushbu','Nikita','Priyanka','Riddhi','Shital','Trupti','Vidya','Aarti','Bhumika','Champa','Devika','Gauri','Heena','Indu','Kajal'];
  s text[] := array['Patel','Patel','Patel','Patel','Patel','Shah','Shah','Prajapati','Prajapati','Prajapati','Parmar','Parmar','Parmar','Solanki','Solanki','Chauhan','Chauhan','Rathod','Rathod','Makwana','Makwana','Vaghela','Vaghela','Thakor','Thakor','Thakor','Desai','Joshi','Joshi','Trivedi','Pandya','Bhatt','Mehta','Modi','Panchal','Panchal','Suthar','Darji','Barot','Raval','Chaudhary','Chaudhary','Chaudhary','Rabari','Zala','Jadeja','Gohil','Dabhi','Damor','Damor','Pathan','Shaikh','Shaikh','Mansuri','Mansuri','Vohra','Saiyed','Soni','Nayak','Luhar','Gadhavi','Sipai','Asari','Kharadi','Ninama'];
begin
  if coalesce(cardinality(p_at), 0) = 0 then return '{}'; end if;
  t := case v_code
    when 'SHILAJ' then array['Ahmedabad|Bopal','Ahmedabad|Thaltej','Ahmedabad|Shilaj','Ahmedabad|Gota','Ahmedabad|Sola','Ahmedabad|Bodakdev','Ahmedabad|Ghuma','Ahmedabad|Science City','Ahmedabad|Satellite','Ahmedabad|Chandlodia','Sanand|','Kalol|','Kadi|','Viramgam|','Bavla|']
    when 'VASTRAL' then array['Ahmedabad|Vastral','Ahmedabad|Nikol','Ahmedabad|Odhav','Ahmedabad|Naroda','Ahmedabad|Ramol','Ahmedabad|Maninagar','Ahmedabad|Bapunagar','Ahmedabad|Hathijan','Kathlal|','Nadiad|','Mahemdabad|','Kheda|']
    when 'GANDHINAGAR' then array['Gandhinagar|Sector 21','Gandhinagar|Sector 7','Gandhinagar|Kudasan','Gandhinagar|Raysan','Gandhinagar|Pethapur','Gandhinagar|Adalaj','Gandhinagar|Randesan','Gandhinagar|Sector 26','Mansa|','Dehgam|','Kalol|','Vijapur|']
    when 'HIMMATNAGAR' then array['Himmatnagar|Motipura','Himmatnagar|Mahavirnagar','Himmatnagar|Station Road','Himmatnagar|Hathmati','Himmatnagar|Savgadh','Idar|','Prantij|','Talod|','Khedbrahma|','Vadali|']
    when 'MODASA' then array['Modasa|Megharaj Road','Modasa|Dugarwada','Modasa|Shamlaji Road','Modasa|College Road','Bhiloda|','Meghraj|','Malpur|','Bayad|','Dhansura|','Shamlaji|']
    else array['Palanpur|Highway','Palanpur|Malan Gate','Palanpur|Delhi Gate','Palanpur|Ganeshpura','Palanpur|Gathaman','Deesa|','Danta|','Ambaji|','Vadgam|','Dhanera|','Tharad|'] end;
  with x as materialized (
    select a.n, a.at, gen_random_uuid() as id, nextval('crm_private.demo_no') as no, crm_private.demo_pick(t) as town, random() as r,
      case when p_spec[a.n] = 'gynecology' then true when p_spec[a.n] = 'urology' then random() < 0.25 else random() < 0.48 end as fem,
      case when p_spec[a.n] = 'pediatrics' then 1 + random() * 12 when p_spec[a.n] = 'gynecology' then 20 + random() * 32 when p_spec[a.n] in ('joint_replacement', 'ophthalmology') then 52 + random() * 28
        when p_spec[a.n] in ('cardiology', 'neurology', 'nephrology') then 42 + random() * 36 else 16 + random() * 62 end as age
    from unnest(p_at) with ordinality a(at, n)),
  p as (insert into crm.person (id, centre_id, health1_id, full_name, name_normalised, date_of_birth, dob_estimated, gender, city, area, preferred_language, created_at, created_by)
    select x.id, p_centre, 'H1-9' || lpad(x.no::text, 7, '0'), (case when x.fem then crm_private.demo_pick(f) else crm_private.demo_pick(m) end) || ' ' || crm_private.demo_pick(s), '-',
      crm_private.today_ist() - (x.age * 365.25)::int, true, case when x.fem then 'female' else 'male' end, split_part(x.town, '|', 1), nullif(split_part(x.town, '|', 2), ''),
      case when x.r < 0.80 then 'gu' when x.r < 0.95 then 'hi' else 'en' end, least(x.at, now()), v_demo from x returning 1),
  c as (insert into crm.person_contact (centre_id, person_id, kind, value, is_primary, created_at, created_by)
    select p_centre, x.id, 'mobile', '+9155500' || lpad((x.no % 100000)::text, 5, '0'), true, least(x.at, now()), v_demo from x returning 1)
  select array_agg(x.id order by x.n) into v_ids from x;
  return v_ids;
end $fn$;

-- 28 days of finished journeys for one hospital: enquiries, appointments, OPD visits, tests, admissions, operations, going home, follow-ups.
create or replace function crm_private.demo_history(p_centre uuid, p_from int, p_to int, p_visits int, p_enquiries int, p_emergencies int) returns jsonb language plpgsql set search_path = '' as $fn$
declare
  v_demo uuid := (select id from crm.staff where mobile = '+919000000090'); v_today date := crm_private.today_ist(); v_run int := nextval('crm_private.demo_no')::int;
  v_jd uuid := (select id from crm.journey_definition where subject_type = 'lead' and active and deleted_at is null limit 1);
  v_docs uuid[]; v_specs uuid[]; v_codes text[]; v_src uuid[]; v_ins uuid[]; v_pm uuid := (select id from crm.payer where code = 'PMJAY'); v_corp uuid[]; v_scheme uuid[];
  v_agents uuid[]; v_front uuid[]; v_couns uuid[]; v_fup uuid[]; v_people uuid[]; v_at timestamptz[]; v_c text[]; v_ot uuid[]; v_cath uuid[]; v_tt crm.task_type; v_plan uuid; j jsonb := '{}'; n int;
  c_surgical text[] := array['joint_replacement','orthopedics','spine_surgery','cardiology','general_surgery','gi_surgery','gynecology','urology','neurosurgery','surgical_oncology','ent','ophthalmology'];
begin
  select array_agg(x.id), array_agg(x.speciality_id), array_agg(x.code) into v_docs, v_specs, v_codes from (
    select c.id, c.speciality_id, s.code from crm.consultant c join crm.speciality s on s.id = c.speciality_id
    cross join lateral generate_series(1, case when s.code in ('internal_medicine', 'orthopedics', 'cardiology', 'gynecology', 'pediatrics') then 4 when s.code in ('general_surgery', 'joint_replacement', 'urology', 'ent') then 3 else 2 end) g
    where c.centre_id = p_centre and c.active and c.deleted_at is null and c.full_name like '%(demo)' order by c.id) x;
  select array_agg(s.id) into v_src from (values ('META_LEAD_FORM', 30), ('GOOGLE_LEAD_FORM', 14), ('WEBSITE', 14), ('LANDING_PAGE', 8), ('INBOUND_CALL', 14), ('WHATSAPP', 10), ('WALK_IN', 4), ('REFERRER', 4), ('CAMP', 2)) x(code, w) join crm.source s on s.code = x.code cross join lateral generate_series(1, x.w);
  select array_agg(y.id) into v_ins from (values ('TPA_MEDI_ASSIST', 10), ('INS_STAR', 8), ('INS_HDFC_ERGO', 5), ('INS_CARE', 5), ('INS_NIVA_BUPA', 5), ('INS_ICICI_LOMBARD', 4), ('TPA_MDINDIA', 5), ('TPA_HERITAGE', 3), ('TPA_VIDAL', 3), ('INS_NEW_INDIA', 4), ('INS_BAJAJ', 3), ('TPA_PARAMOUNT', 2)) x(code, w) join crm.payer y on y.code = x.code cross join lateral generate_series(1, x.w);
  select array_agg(id) into v_corp from crm.payer where payer_type = 'corporate' and deleted_at is null; select array_agg(id) into v_scheme from crm.payer where payer_type = 'other_scheme' and deleted_at is null;
  select array_agg(sr.staff_id) into v_agents from crm.staff_role sr join crm.role r on r.id = sr.role_id where r.code = 'call_centre_agent' and sr.centre_id = p_centre and sr.active and sr.deleted_at is null;
  select array_agg(sr.staff_id) into v_front from crm.staff_role sr join crm.role r on r.id = sr.role_id where r.code = 'front_desk' and sr.centre_id = p_centre and sr.active and sr.deleted_at is null;
  select array_agg(sr.staff_id) into v_couns from crm.staff_role sr join crm.role r on r.id = sr.role_id where r.code = 'counsellor' and sr.centre_id = p_centre and sr.active and sr.deleted_at is null;
  select array_agg(sr.staff_id) into v_fup from crm.staff_role sr join crm.role r on r.id = sr.role_id where r.code = 'followup_desk' and sr.centre_id = p_centre and sr.active and sr.deleted_at is null;
  select array_agg(id) into v_ot from crm.theatre where centre_id = p_centre and kind = 'ot' and active and deleted_at is null; select array_agg(id) into v_cath from crm.theatre where centre_id = p_centre and kind = 'cath_lab' and active and deleted_at is null;

  create temp table if not exists demo_v (run int, kind text, no int, d int, day date, is_new boolean, person uuid, first_at timestamptz, di int, doc uuid, spec uuid, code text, slot timestamptz, visit uuid, appt uuid, lead uuid, lead_at timestamptz, source uuid, agent uuid,
    payer text, payer_id uuid, outcome text, fate text, proc text, paise bigint, stay int, theatre boolean, mins int, adm_day date, dis_day date, case_id uuid, adm uuid, dis uuid, couns uuid, r1 float8, r2 float8, r3 float8, r4 float8, r5 float8, r6 float8, r7 float8, r8 float8, r9 float8);
  -- V: OPD visits, E: emergencies, L: enquiries that came to nothing
  insert into pg_temp.demo_v (run, kind, no, d, day, is_new, di, slot, visit, r1, r2, r3, r4, r5, r6, r7, r8, r9)
  select v_run, 'V', row_number() over (order by d.d, g.n), d.d, v_today + d.d, d.d < p_from + 3 or random() < 0.62, 1 + floor(random() * cardinality(v_docs))::int,
    ((v_today + d.d)::timestamp + make_interval(mins => 540 + floor(random() * 43)::int * 15)) at time zone 'Asia/Kolkata', gen_random_uuid(), random(), random(), random(), random(), random(), random(), random(), random(), random()
  from generate_series(p_from, p_to) d(d) cross join lateral generate_series(1, greatest(2, round(p_visits * (0.86 + random() * 0.28))::int)) g(n);
  insert into pg_temp.demo_v (run, kind, no, d, day, is_new, di, slot, r1, r2, r3, r4, r5, r6, r7, r8, r9)
  select v_run, 'E', 1000000 + row_number() over (order by d.d, g.n), d.d, v_today + d.d, true, 1 + floor(random() * cardinality(v_docs))::int, ((v_today + d.d)::timestamp + make_interval(mins => floor(random() * 1430)::int)) at time zone 'Asia/Kolkata', random(), random(), random(), random(), random(), random(), random(), random(), random()
  from generate_series(p_from, p_to) d(d) cross join lateral generate_series(1, greatest(1, round(p_emergencies * (0.7 + random() * 0.6))::int)) g(n);
  insert into pg_temp.demo_v (run, kind, no, d, day, is_new, di, slot, r1, r2, r3, r4, r5, r6, r7, r8, r9)
  select v_run, 'L', 2000000 + row_number() over (order by d.d, g.n), d.d, v_today + d.d, true, 1 + floor(random() * cardinality(v_docs))::int, ((v_today + d.d)::timestamp + make_interval(mins => 420 + floor(random() * 870)::int)) at time zone 'Asia/Kolkata', random(), random(), random(), random(), random(), random(), random(), random(), random()
  from generate_series(p_from, least(p_to, -2)) d(d) cross join lateral generate_series(1, greatest(1, round(p_enquiries * 0.52 * (0.8 + random() * 0.4))::int)) g(n);
  update pg_temp.demo_v v set doc = v_docs[v.di], spec = v_specs[v.di], code = v_codes[v.di], agent = crm_private.demo_pick(v_agents), couns = crm_private.demo_pick(v_couns), source = crm_private.demo_pick(v_src),
    payer = case when v.r9 < 0.42 then 'cash' when v.r9 < 0.76 then 'insurance' when v.r9 < 0.94 then 'pmjay' when v.r9 < 0.97 then 'corporate' else 'other_scheme' end,
    lead = case when v.kind = 'L' or (v.kind = 'V' and v.is_new and v.r3 < least(0.7, p_enquiries * 0.48 / (p_visits * 0.65))) then gen_random_uuid() end, appt = case when v.kind = 'V' and v.r5 < 0.78 then gen_random_uuid() end where v.run = v_run;
  update pg_temp.demo_v v set payer_id = case v.payer when 'insurance' then crm_private.demo_pick(v_ins) when 'pmjay' then v_pm when 'corporate' then crm_private.demo_pick(v_corp) when 'other_scheme' then crm_private.demo_pick(v_scheme) end,
    lead_at = case when v.kind = 'L' then v.slot when v.lead is not null then v.slot - make_interval(mins => 120 + floor(v.r4 * 7200)::int) end where v.run = v_run;
  -- What was advised, and whether it could be finished before today
  update pg_temp.demo_v v set proc = p.name, paise = (p.lo + floor(v.r6 * (p.hi - p.lo)))::bigint * 100000, stay = p.stay, theatre = p.theatre, mins = p.mins,
    adm_day = case when v.kind = 'E' then v.day else v.day + 1 + floor(v.r2 * 6)::int end, dis_day = case when v.kind = 'E' then v.day + p.stay + floor(v.r2 * 3)::int else v.day + 1 + floor(v.r2 * 6)::int + p.stay end
  from (select x.no, q.* from pg_temp.demo_v x cross join lateral (select z.* from crm_private.demo_proc z cross join lateral generate_series(1, z.w) g where z.spec = x.code order by md5(x.no::text || z.name || g::text) limit 1) q
    where x.run = v_run and (x.kind = 'E' or (x.kind = 'V' and x.r1 < case when x.code = any (c_surgical) then 0.27 else 0.09 end))) p where v.run = v_run and v.no = p.no;
  update pg_temp.demo_v v set fate = case when v.kind = 'E' and v.dis_day < v_today then 'admitted' when v.kind = 'V' and v.proc is not null and v.dis_day < v_today and v.r7 < 0.66 then 'admitted' when v.kind = 'V' and v.proc is not null and v.r7 >= 0.66 and v.d < -4 then 'lost' end where v.run = v_run;
  update pg_temp.demo_v v set kind = 'X', is_new = false where v.run = v_run and v.kind = 'E' and v.fate is null;
  update pg_temp.demo_v v set outcome = case when v.fate is not null then case when v.r8 < 0.6 then 'ADMISSION_ADVISED' else 'PROCEDURE_ADVISED' end when v.r8 < 0.30 then 'INVESTIGATIONS' when v.r8 < 0.72 then 'MEDICINES' when v.r8 < 0.93 then 'FOLLOW_UP' when v.r8 < 0.97 then 'REFERRED_INSIDE' else 'REFERRED_OUT' end,
    first_at = coalesce(v.lead_at, v.slot - make_interval(mins => floor(v.r6 * 4000)::int)), case_id = case when v.fate is not null and v.kind = 'V' then gen_random_uuid() end, adm = case when v.fate = 'admitted' then gen_random_uuid() end, dis = case when v.fate = 'admitted' then gen_random_uuid() end where v.run = v_run;

  -- People: new ones are made, the others are earlier patients who come again, mostly to the same doctor
  select array_agg(v.first_at order by v.no), array_agg(v.code order by v.no) into v_at, v_c from pg_temp.demo_v v where v.run = v_run and v.is_new;
  v_people := crm_private.demo_people(p_centre, v_at, v_c);
  update pg_temp.demo_v v set person = v_people[x.n] from (select z.no, row_number() over (order by z.no) as n from pg_temp.demo_v z where z.run = v_run and z.is_new) x where v.run = v_run and v.no = x.no;
  with nw as materialized (select z.person, z.di, z.d, row_number() over (order by z.d, z.no) as n from pg_temp.demo_v z where z.run = v_run and z.is_new and z.kind = 'V'),
    av as (select d.d, (select count(*) from nw where nw.d <= d.d - 3) as k from generate_series(p_from, p_to) d(d))
  update pg_temp.demo_v v set person = nw.person, doc = case when v.r3 < 0.8 then v_docs[nw.di] else v.doc end, spec = case when v.r3 < 0.8 then v_specs[nw.di] else v.spec end, code = case when v.r3 < 0.8 then v_codes[nw.di] else v.code end
  from pg_temp.demo_v x join av on av.d = x.d join nw on nw.n = 1 + floor(x.r4 * av.k)::int where v.run = v_run and v.no = x.no and x.run = v_run and x.kind = 'V' and not x.is_new;

  -- Enquiries
  insert into crm.lead (id, centre_id, person_id, source_id, speciality_id, concern_text, concern_type, payer_type, preferred_language, city, owner_staff_id, assigned_at, score, attempts, first_response_at, contacted_at, closed_at, lost_reason_id, close_note, created_at, created_by)
  select v.lead, p_centre, v.person, v.source, v.spec, (select w.words from crm_private.demo_say w where w.kind = 'concern' and w.spec = v.code order by md5(v.no::text || w.words) limit 1), case when v.fate is not null then 'surgical' else 'medical' end, v.payer, p.preferred_language, p.city, v.agent, v.lead_at,
    30 + floor(v.r7 * 65)::int, case when v.kind = 'L' then 1 + floor(v.r2 * 5)::int else 1 + floor(v.r2 * 2)::int end, v.lead_at + make_interval(secs => (2 + 240 * power(v.r8, 6)) * 60),
    case when v.kind = 'V' or v.r1 > 0.45 then v.lead_at + make_interval(secs => (3 + 240 * power(v.r8, 6) + v.r5 * 90) * 60) end, case when v.kind = 'L' then least(v.lead_at + make_interval(hours => 20 + floor(v.r6 * 150)::int), now() - interval '3 hours') else v.slot + interval '30 minutes' end,
    case when v.kind = 'L' then (select l.id from crm.lost_reason l where l.applies_to = 'lead' and l.code = case when v.r1 <= 0.45 then 'NOT_REACHABLE' when v.r1 < 0.62 then 'WENT_ELSEWHERE' when v.r1 < 0.78 then 'PRICE' when v.r1 < 0.92 then 'NOT_RELEVANT' else 'OUTSIDE_AREA' end limit 1) end, null, v.lead_at, v_demo
  from pg_temp.demo_v v join crm.person p on p.id = v.person where v.run = v_run and v.lead is not null;
  get diagnostics n = row_count; j := j || jsonb_build_object('leads', n);
  insert into crm.journey_instance (centre_id, journey_definition_id, person_id, subject_type, subject_id, stage_id, stage_entered_at, started_at, ended_at, end_code, created_at, created_by)
  select p_centre, v_jd, l.person_id, 'lead', l.id, s.id, l.closed_at, l.created_at, l.closed_at, case when v.kind = 'L' then 'lost' else 'converted' end, l.created_at, v_demo
  from pg_temp.demo_v v join crm.lead l on l.id = v.lead join crm.stage s on s.journey_definition_id = v_jd and s.code = case when v.kind = 'L' then 'CLOSED' when v.fate = 'admitted' then 'ADMITTED' when v.fate = 'lost' then 'ADMISSION_ADVISED' else 'VISIT_DONE' end where v.run = v_run;
  insert into crm.call (centre_id, person_id, lead_id, staff_id, direction, started_at, duration_seconds, disposition_code, status, match_status, created_at, created_by)
  select p_centre, l.person_id, l.id, l.owner_staff_id, 'out', l.first_response_at, case when l.contacted_at is null then 0 else 60 + floor(v.r9 * 340)::int end, case when l.contacted_at is null then 'no_answer' else 'spoke' end, case when l.contacted_at is null then 'not_answered' else 'answered' end, 'matched', l.first_response_at, v_demo
  from pg_temp.demo_v v join crm.lead l on l.id = v.lead where v.run = v_run;
  select * into v_tt from crm.task_type where code = 'LEAD_FIRST_CONTACT' and deleted_at is null limit 1;
  insert into crm.task (centre_id, task_type_id, title, person_id, subject_type, subject_id, owner_role_id, owner_staff_id, sla_policy_id, started_at, warn_at, due_at, status, completed_at, completed_by, in_time, created_at, created_by)
  select p_centre, v_tt.id, v_tt.name, l.person_id, 'lead', l.id, v_tt.owner_role_id, l.owner_staff_id, v_tt.sla_policy_id, l.created_at, l.created_at + interval '4 minutes', l.created_at + interval '5 minutes', 'done', l.first_response_at, l.owner_staff_id, l.first_response_at <= l.created_at + interval '5 minutes', l.created_at, v_demo
  from pg_temp.demo_v v join crm.lead l on l.id = v.lead where v.run = v_run;

  -- Appointments: kept, and some missed or cancelled before
  insert into crm.appointment (id, centre_id, person_id, lead_id, consultant_id, speciality_id, appointment_type_id, slot_start, slot_end, status, booked_via, rescheduled_count, confirmed_at, note, created_at, created_by)
  select v.appt, p_centre, v.person, v.lead, v.doc, v.spec, (select t.id from crm.appointment_type t where t.code = case when v.is_new then 'NEW' else 'FOLLOW_UP' end and t.deleted_at is null limit 1), v.slot, v.slot + interval '15 minutes', 'completed',
    case when v.r7 < 0.70 then 'staff' when v.r7 < 0.82 then 'whatsapp' when v.r7 < 0.93 then 'website' else 'landing_page' end, case when v.r8 > 0.9 then 1 else 0 end, case when v.r8 < 0.7 then v.slot - interval '18 hours' end, crm_private.demo_words((select sp.name from crm.speciality sp where sp.id = v.spec), v.person::text), coalesce(v.lead_at + interval '20 minutes', v.slot - make_interval(mins => 60 + floor(v.r6 * 4500)::int)), case when v.lead is not null or v.r7 < 0.35 then v.agent else coalesce(crm_private.demo_pick(v_front), v_demo) end
  from pg_temp.demo_v v where v.run = v_run and v.appt is not null;
  get diagnostics n = row_count; j := j || jsonb_build_object('appointments', n);
  insert into crm.appointment (centre_id, person_id, consultant_id, speciality_id, appointment_type_id, slot_start, slot_end, status, booked_via, cancelled_at, cancel_reason_id, created_at, created_by)
  select p_centre, v.person, v.doc, v.spec, (select t.id from crm.appointment_type t where t.code = 'NEW' and t.deleted_at is null limit 1), x.at, x.at + interval '15 minutes', case when v.r2 < 0.7 then 'no_show' else 'cancelled' end, 'staff',
    case when v.r2 >= 0.7 then x.at - interval '5 hours' end, case when v.r2 >= 0.7 then (select l.id from crm.lost_reason l where l.code = 'APPT_PATIENT_ASKED' limit 1) end, x.at - interval '2 days', v_demo
  from pg_temp.demo_v v cross join lateral (select v.slot - make_interval(days => 1 + floor(v.r3 * 4)::int) as at) x where v.run = v_run and ((v.kind = 'V' and v.r7 > 0.86) or (v.kind = 'L' and v.r7 > 0.8));

  -- OPD visits
  insert into crm.opd_visit (id, centre_id, person_id, appointment_id, lead_id, consultant_id, speciality_id, visit_date, token_no, is_walk_in, status, arrived_at, vitals_at, called_at, consult_ended_at, billing_done_at, left_at, outcome_id, outcome_by, outcome_at, reason, created_at, created_by)
  select v.visit, p_centre, v.person, v.appt, v.lead, v.doc, v.spec, v.day, 40 + coalesce((select max(o.token_no) from crm.opd_visit o where o.consultant_id = v.doc and o.visit_date = v.day), 0) + row_number() over (partition by v.doc, v.day order by v.slot, v.no), v.appt is null, 'left',
    x.a, x.a + interval '6 minutes', x.a + x.w, x.a + x.w + interval '11 minutes', x.a + x.w + interval '16 minutes', x.a + x.w + interval '24 minutes', oc.id, null, x.a + x.w + interval '11 minutes', crm_private.demo_words((select sp.name from crm.speciality sp where sp.id = v.spec), v.person::text), x.a, v_demo
  from pg_temp.demo_v v cross join lateral (select v.slot - make_interval(mins => floor(v.r6 * 20)::int) as a, make_interval(mins => ((9 + floor(power(v.r5, 2) * 62)) * (0.65 + (abs(hashtext(p_centre::text)) % 8) * 0.12))::int) as w) x left join crm.visit_outcome oc on oc.code = v.outcome and oc.deleted_at is null where v.run = v_run and v.kind = 'V';
  get diagnostics n = row_count; j := j || jsonb_build_object('visits', n);

  -- Tests asked for, and done
  insert into crm.care_order (centre_id, person_id, order_kind, test_item_id, test_name, status, place, opd_visit_id, consultant_id, planned_on, started_at, taken_at, reported_at, seen_at, next_step, told_at, closed_at, decline_reason_id, created_at, created_by)
  select p_centre, v.person, t.order_kind, t.id, t.name, case when t.q < 0.88 then 'closed' else 'declined' end, case when t.q between 0.82 and 0.88 then 'outside' else 'here' end, v.visit, v.doc, v.day, x.at, case when t.q < 0.88 then x.at + interval '35 minutes' end, case when t.q < 0.88 then x.at + interval '4 hours' end, case when t.q < 0.88 then x.at + interval '7 hours' end,
    case when t.q < 0.88 then 'fine' end, case when t.q < 0.88 then x.at + interval '9 hours' end, case when t.q < 0.88 then x.at + interval '9 hours' else x.at + interval '1 day' end,
    case when t.q >= 0.88 then (select r.id from crm.decline_reason r where r.code = (array['COST', 'COST', 'ELSEWHERE', 'BETTER', 'FAR', 'FEAR', 'FAMILY', 'NOT_REACHED'])[1 + floor((t.q - 0.88) / 0.12 * 7.99)::int] and r.deleted_at is null limit 1) end, x.at, v_demo
  from pg_temp.demo_v v cross join lateral (select v.slot + interval '40 minutes' as at) x
  cross join lateral (select i.*, ('x' || substr(md5(i.id::text || v.no::text), 1, 7))::bit(28)::int / 268435456.0 as q from crm.test_item i where i.active and i.deleted_at is null and (i.speciality_id = v.spec or i.speciality_id is null) order by (i.speciality_id is null)::int * 0.45 + ('x' || substr(md5(v.no::text || i.name), 1, 6))::bit(24)::int / 16777216.0 limit 1 + floor(v.r7 * 2.6)::int) t
  where v.run = v_run and v.kind = 'V' and (v.outcome = 'INVESTIGATIONS' or v.r8 > 0.94);
  get diagnostics n = row_count; j := j || jsonb_build_object('tests', n);

  -- Admission advised: gone ahead, or lost with the reason
  insert into crm.admission_case (id, centre_id, person_id, opd_visit_id, lead_id, consultant_id, speciality_id, counsellor_staff_id, procedure_text, urgency, expected_stay_days, room_type, payer_type, payer_id, decision, planned_admission_on, estimate_amount_paise, advised_at, closed_at, lost_reason_id, lost_to, needs_theatre, created_at, created_by)
  select v.case_id, p_centre, v.person, v.visit, v.lead, v.doc, v.spec, v.couns, v.proc, 'planned', v.stay, (array['General', 'Twin sharing', 'Private'])[1 + floor(v.r4 * 3)::int], v.payer, v.payer_id, case when v.fate = 'admitted' then 'date_given' else 'declined' end, case when v.fate = 'admitted' then v.adm_day end, v.paise, x.at,
    case when v.fate = 'admitted' then (v.adm_day::timestamp + interval '9 hours') at time zone 'Asia/Kolkata' else least(x.at + make_interval(days => 2 + floor(v.r5 * 9)::int), now() - interval '4 hours') end,
    case when v.fate = 'lost' then (select l.id from crm.lost_reason l where l.applies_to = 'admission_case' and l.code = x.why limit 1) end, case when x.why = 'CASE_OTHER_HOSPITAL' then (array['Another hospital in the city', 'A trust hospital', 'Civil hospital'])[1 + floor(v.r6 * 3)::int] end, v.theatre, x.at, v_demo
  from pg_temp.demo_v v cross join lateral (select v.slot + interval '35 minutes' as at, case when v.r3 < 0.30 then 'CASE_COST' when v.r3 < 0.52 then 'CASE_OTHER_HOSPITAL' when v.r3 < 0.64 then 'CASE_SECOND_OPINION' when v.r3 < 0.74 then 'CASE_INSURANCE' when v.r3 < 0.84 then 'CASE_FAMILY' when v.r3 < 0.92 then 'CASE_FEAR' else 'CASE_NOT_REACHABLE' end as why) x
  where v.run = v_run and v.case_id is not null;
  get diagnostics n = row_count; j := j || jsonb_build_object('advised', n);
  insert into crm.case_contact (centre_id, admission_case_id, kind, note, decision, staff_id, contacted_at, created_at, created_by)
  select p_centre, v.case_id, case when g = 1 then 'counselling' else 'follow_up' end, (select w.words from crm_private.demo_say w where w.kind = 'contact' order by md5(v.no::text || g || w.words) limit 1), null, v.couns, v.slot + make_interval(hours => 1 + (g - 1) * 26), v.slot + make_interval(hours => 1 + (g - 1) * 26), v_demo
  from pg_temp.demo_v v cross join lateral generate_series(1, 1 + floor(v.r8 * 2.4)::int) g where v.run = v_run and v.case_id is not null;
  insert into crm.insurance_request (centre_id, person_id, admission_case_id, payer_id, kind, status, claim_ref, requested_paise, approved_paise, sent_at, decided_at, created_at, created_by)
  select p_centre, v.person, v.case_id, v.payer_id, 'preauth', case when v.fate = 'admitted' then case when v.r6 < 0.7 then 'approved' else 'partly_approved' end else 'refused' end, 'CL' || (100000 + v.no % 900000), v.paise, case when v.fate = 'admitted' then (v.paise * case when v.r6 < 0.7 then 1 else 0.8 end)::bigint end,
    v.slot + interval '3 hours', v.slot + make_interval(hours => 5 + floor(v.r5 * 40)::int), v.slot + interval '2 hours', v_demo
  from pg_temp.demo_v v where v.run = v_run and v.case_id is not null and v.payer <> 'cash' and (v.fate = 'admitted' or v.r3 between 0.64 and 0.74);
  -- Stays that are over
  insert into crm.admission (id, centre_id, person_id, admission_case_id, consultant_id, speciality_id, admission_type, payer_type, status, arrived_at, admitted_at, ward_accepted_at, expected_discharge_on, discharged_at, created_at, created_by)
  select v.adm, p_centre, v.person, v.case_id, v.doc, v.spec, case when v.kind = 'E' then 'emergency' else 'planned' end, v.payer, 'discharged', x.a - interval '35 minutes', x.a, x.a + interval '25 minutes', v.dis_day, x.z, x.a - interval '35 minutes', v_demo
  from pg_temp.demo_v v cross join lateral (select case when v.kind = 'E' then v.slot else (v.adm_day::timestamp + make_interval(mins => 480 + floor(v.r5 * 420)::int)) at time zone 'Asia/Kolkata' end as a, (v.dis_day::timestamp + make_interval(mins => 660 + floor(v.r6 * 420)::int)) at time zone 'Asia/Kolkata' as z) x where v.run = v_run and v.adm is not null;
  get diagnostics n = row_count; j := j || jsonb_build_object('stays', n);
  insert into crm.ot_booking (centre_id, theatre_id, person_id, admission_id, admission_case_id, consultant_id, anaesthetist, procedure_text, slot_start, duration_minutes, slot_end, is_emergency, implant_needed, status, sent_for_at, in_at, anaesthesia_at, started_at, ended_at, out_at, out_to, created_at, created_by)
  select p_centre, case when v.code = 'cardiology' and v_cath is not null then v_cath[1] else crm_private.demo_pick(v_ot) end, v.person, v.adm, v.case_id, v.doc, (array['Dr Mital Shah', 'Dr Ruchit Patel', 'Dr Sneha Iyer'])[1 + floor(v.r4 * 3)::int], v.proc, x.s, v.mins, x.s + make_interval(mins => v.mins), v.kind = 'E', false, 'out',
    x.s + x.l - interval '22 minutes', x.s + x.l, x.s + x.l + interval '8 minutes', x.s + x.l + interval '20 minutes', x.s + x.l + make_interval(mins => 20 + (v.mins * 0.85)::int), x.s + x.l + make_interval(mins => 38 + (v.mins * 0.85)::int), case when v.r5 < 0.15 then 'icu' else 'ward' end, x.s - interval '1 day', v_demo
  from pg_temp.demo_v v cross join lateral (select ((v.adm_day + case when v.r3 < 0.6 then 0 else 1 end)::timestamp + make_interval(mins => 600 + floor(v.r2 * 30)::int * 15)) at time zone 'Asia/Kolkata' as s, make_interval(mins => floor(power(v.r8, 3) * 45)::int) as l) x where v.run = v_run and v.adm is not null and v.theatre;
  get diagnostics n = row_count; j := j || jsonb_build_object('operations', n);
  -- About one booking in fifteen was taken off the list before, for a reason
  insert into crm.ot_booking (centre_id, theatre_id, person_id, admission_case_id, consultant_id, anaesthetist, procedure_text, slot_start, duration_minutes, slot_end, is_emergency, implant_needed, status, cancel_reason_id, cancelled_at, created_at, created_by)
  select p_centre, crm_private.demo_pick(v_ot), v.person, v.case_id, v.doc, 'Dr Mital Shah', v.proc, x.s, v.mins, x.s + make_interval(mins => v.mins), false, false, 'cancelled', (select r.id from crm.ot_reason r where r.active and r.deleted_at is null and r.code not in ('DIED', 'WENT_HOME') and (r.centre_id is null or r.centre_id = p_centre) order by md5(r.code || v.no::text) limit 1), x.s - interval '3 hours', x.s - interval '2 days', v_demo
  from pg_temp.demo_v v cross join lateral (select (v.adm_day::timestamp - interval '1 day' + make_interval(mins => 600 + floor(v.r3 * 30)::int * 15)) at time zone 'Asia/Kolkata' as s) x where v.run = v_run and v.adm is not null and v.theatre and v.kind <> 'E' and v.r9 < 0.04 + (abs(hashtext(p_centre::text)) % 6) * 0.012 and x.s < now();
  insert into crm.discharge_case (id, centre_id, admission_id, person_id, discharge_type, payer_group, status, planned_on, fit_at, left_at, target_minutes, created_at, created_by)
  select v.dis, p_centre, v.adm, v.person, case when v.r4 > 0.97 then 'against_advice' else 'routine' end, case when v.payer = 'cash' then 'cash' else 'cashless' end, 'left', v.dis_day, a.discharged_at - make_interval(mins => case when v.payer = 'cash' then 90 else 170 end + floor(v.r2 * 160)::int), a.discharged_at, case when v.payer = 'cash' then 120 else 240 end, a.discharged_at - interval '5 hours', v_demo
  from pg_temp.demo_v v join crm.admission a on a.id = v.adm where v.run = v_run;
  -- Calls and visits after going home
  select t.id into v_plan from crm.followup_plan_template t where t.active and t.deleted_at is null and t.speciality_id is null order by t.display_order limit 1;
  insert into crm.followup_task (centre_id, person_id, admission_id, discharge_case_id, consultant_id, step_code, title, kind, day_offset, owner_role_id, due_on, status, outcome, attempts, red_flag, done_at, done_by, created_at, created_by)
  select p_centre, v.person, v.adm, v.dis, v.doc, s.code, s.title, s.kind, s.day_offset, s.owner_role_id, v.dis_day + s.day_offset, case when v.dis_day + s.day_offset < v_today and q.q < 0.955 then 'done' else 'due' end,
    case when v.dis_day + s.day_offset < v_today and q.q < 0.955 then case when s.kind = 'visit' then 'booked' when q.q < 0.05 then 'concern' else 'fine' end end, 1, v.dis_day + s.day_offset < v_today and q.q < 0.05 and s.kind = 'call',
    case when v.dis_day + s.day_offset < v_today and q.q < 0.955 then ((v.dis_day + s.day_offset)::timestamp + make_interval(hours => 11 + floor(q.q * 6)::int)) at time zone 'Asia/Kolkata' end, case when v.dis_day + s.day_offset < v_today and q.q < 0.955 then crm_private.demo_pick(v_fup) end, d.left_at, v_demo
  from pg_temp.demo_v v join crm.discharge_case d on d.id = v.dis join crm.followup_step_template s on s.followup_plan_template_id = v_plan and s.active and s.deleted_at is null
  cross join lateral (select ('x' || substr(md5(v.no::text || s.code), 1, 6))::bit(24)::int / 16777216.0 as q) q where v.run = v_run;
  get diagnostics n = row_count; j := j || jsonb_build_object('followups', n);
  insert into crm.survey_response (centre_id, person_id, admission_id, consultant_id, moment, score, created_at, created_by)
  select p_centre, v.person, v.adm, v.doc, 'discharge', (array[10, 10, 9, 9, 9, 8, 8, 8, 7, 6, 3])[1 + floor(v.r6 * 11)::int], d.left_at, v_demo from pg_temp.demo_v v join crm.discharge_case d on d.id = v.dis where v.run = v_run and v.r7 < 0.42;
  perform set_config('crm.line_people', '', true);
  return j;
end $fn$;
revoke execute on function crm_private.demo_pick(anyarray), crm_private.demo_people(uuid, timestamptz[], text[]), crm_private.demo_history(uuid, int, int, int, int, int) from public, anon, authenticated;
