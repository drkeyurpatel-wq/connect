-- Demo data for Health1 Shilaj, part 2: 30 made-up patients at every point of the journey, created through the app's own
-- functions as "Health1 Demo Data", so histories, tasks, clocks and dashboards are real. Run after part 1.
-- Stages: lead (enquiry only), booked (appointment later today), waiting (in OPD now), seen (OPD done, medicines),
-- deciding (admission advised, estimate shared), lost (advised, did not come), admitted (in a bed), discharging (fit for
-- discharge, steps under way), home (went home today, follow-ups made).
create or replace function crm_private.demo_patient(p_name text, p_mobile text, p_doctor text, p_stage text, p_source text, p_concern text,
  p_payer text, p_lang text, p_bed text, p_proc text, p_paise bigint) returns uuid
language plpgsql set search_path = '' as $$
declare v_shilaj uuid := 'a7a61b81-4fb0-433b-a3d9-7b892ef5a5ea'; j jsonb; v_lead uuid; v_person uuid; v_cons uuid; v_appt uuid; v_visit uuid; v_case uuid;
  v_slot timestamptz; v_adm uuid; v_dc uuid; r record; n int := 0; v_spec uuid;
begin
  select id, speciality_id into v_cons, v_spec from crm.consultant where full_name = p_doctor and deleted_at is null;
  j := crm.lead_add(jsonb_build_object('full_name', p_name, 'mobile', p_mobile, 'centre_id', v_shilaj, 'source_code', p_source, 'speciality_id', v_spec,
    'concern', p_concern, 'concern_type', case when p_proc is not null then 'surgical' else 'medical' end, 'payer_type', p_payer, 'language', p_lang,
    'city', 'Ahmedabad', 'kind', case when p_source = 'WALK_IN' then 'walk_in' when p_source = 'INBOUND_CALL' then 'call' else 'manual' end, 'entry_point', 'manual'));
  v_lead := (j ->> 'lead_id')::uuid; select person_id into v_person from crm.lead where id = v_lead;
  if p_stage = 'lead' then return v_person; end if;
  select slot_start into v_slot from crm.appointment_slots(v_cons, v_shilaj, (now() at time zone 'Asia/Kolkata')::date)
    where slot_start > now() + case when p_stage = 'booked' then interval '2 hours' else interval '0' end and booked < capacity order by 1 limit 1;
  if v_slot is null then
    select slot_start into v_slot from crm.appointment_slots(v_cons, v_shilaj, (now() at time zone 'Asia/Kolkata')::date + 1) where booked < capacity order by 1 limit 1;
  end if;
  v_appt := crm.appointment_book(v_person, v_lead, v_cons, v_shilaj, v_slot, case when p_proc is null then 'NEW' else 'NEW' end, null);
  if p_stage = 'booked' then return v_person; end if;
  perform crm.opd_check_in(v_appt);
  select id into v_visit from crm.opd_visit where appointment_id = v_appt;
  perform crm.opd_step(v_visit, 'vitals_done');
  if p_stage = 'waiting' then return v_person; end if;
  perform crm.opd_step(v_visit, 'called_in');
  if p_stage = 'seen' then
    perform crm.opd_set_outcome(v_visit, 'MEDICINES', p_concern, (now() at time zone 'Asia/Kolkata')::date + 14);
    begin perform crm.opd_step(v_visit, 'consult_ended'); exception when others then null; end; perform crm.opd_step(v_visit, 'billing_done'); perform crm.opd_step(v_visit, 'left');
    return v_person;
  end if;
  perform crm.opd_set_outcome(v_visit, 'ADMISSION_ADVISED', p_proc, null);
  select id into v_case from crm.admission_case where person_id = v_person order by created_at desc limit 1;
  perform crm.case_set_advice(v_case, jsonb_build_object('procedure_text', p_proc, 'urgency', 'planned', 'expected_stay_days', '4',
    'room_type', 'Private', 'special_items', '', 'payer_type', p_payer));
  perform crm.estimate_share(v_case, jsonb_build_object('kind', 'package', 'lines', jsonb_build_array(jsonb_build_object('label', p_proc || ' package', 'amount_paise', p_paise::text)),
    'room_type', 'Private', 'payer_type', p_payer, 'note', '', 'tariff_package_id', ''));
  if p_stage = 'deciding' then
    perform crm.case_log_contact(v_case, 'follow_up', 'Family discussing with their son abroad; call back on Friday', null);
    return v_person;
  end if;
  if p_stage = 'lost' then
    perform crm.case_close_lost(v_case, 'CASE_COST', 'Civil hospital', p_paise, 'Felt the package was too costly');
    return v_person;
  end if;
  perform crm.case_book_date(v_case, (now() at time zone 'Asia/Kolkata')::date);
  perform crm.admission_arrive(v_case);
  select id into v_adm from crm.admission where admission_case_id = v_case;
  perform crm.admission_assign_bed(v_adm, (select id from crm.bed where code = p_bed and centre_id = v_shilaj and deleted_at is null));
  perform crm.admission_ward_accept(v_adm);
  perform crm.stay_set_plan(v_adm, 'Observation, pain control, physiotherapy', (now() at time zone 'Asia/Kolkata')::date + 3);
  if p_stage = 'admitted' then return v_person; end if;
  perform crm.round_record(v_adm, '{"doctor":5,"nursing":5,"room":4,"food":4,"billing":4}'::jsonb);
  perform crm.discharge_mark_fit(v_adm, 'routine');
  select id into v_dc from crm.discharge_case where admission_id = v_adm;
  for r in select id from crm.discharge_step where discharge_case_id = v_dc order by created_at loop
    n := n + 1;
    exit when p_stage = 'discharging' and n > 4;
    perform crm.discharge_step_set(r.id, 'done', null);
  end loop;
  if p_stage = 'home' then perform crm.discharge_complete(v_dc); end if;
  return v_person;
end $$;
revoke execute on function crm_private.demo_patient(text, text, text, text, text, text, text, text, text, text, bigint) from public, anon, authenticated;

do $$
declare v_dry boolean := false;  -- true: try it and roll back
  out text := ''; v_uid uuid; v_demo uuid; v_shilaj uuid := 'a7a61b81-4fb0-433b-a3d9-7b892ef5a5ea'; p record; v_ids jsonb := '{}'::jsonb; v_id uuid;
  v_adm uuid; v_case uuid; v_g uuid; v_ref uuid; j jsonb; v_payer uuid;
begin
  select id, auth_user_id into v_demo, v_uid from crm.staff where mobile = '+919000000090';
  -- a referring doctor (relationship only, no fees), entered directly as the demo-data record
  insert into crm.referrer (centre_id, kind, full_name, clinic_name, speciality_text, area, city, mobile, tier, owner_staff_id, notes, created_by)
  values (v_shilaj, 'doctor', 'Dr Hemant Vyas (demo)', 'Vyas Family Clinic', 'General practice', 'Bopal', 'Ahmedabad', '+919000000301', 'A', v_demo, 'Sends knee and spine patients', v_demo)
  returning id into v_ref;

  perform set_config('request.jwt.claims', json_build_object('sub', v_uid, 'role', 'authenticated')::text, true);
  for p in select * from (values
    ('Ramesh Trivedi',   '+919000000201', 'Dr Arjun Mehta (demo)',  'admitted',    'WEBSITE',         'Knee pain for two years',          'insurance', 'gu', 'PR-01', 'Total knee replacement (right)', 28500000::bigint),
    ('Hansa Patel',      '+919000000202', 'Dr Arjun Mehta (demo)',  'discharging', 'REFERRER',        'Hip pain after a fall',            'cash',      'gu', 'PR-02', 'Hip replacement (left)',         32000000),
    ('Mahesh Shah',      '+919000000203', 'Dr Neha Shah (demo)',    'admitted',    'INBOUND_CALL',    'Chest pain on walking',            'insurance', 'gu', 'ICU-01','Angioplasty',                    24000000),
    ('Kokila Joshi',     '+919000000204', 'Dr Neha Shah (demo)',    'home',        'GOOGLE_LEAD_FORM','Breathlessness',                   'pmjay',     'gu', 'GW-01', 'Coronary angiography',           3500000),
    ('Vijay Rathod',     '+919000000205', 'Dr Rakesh Patel (demo)', 'admitted',    'META_LEAD_FORM',  'Gall bladder stones',              'cash',      'hi', 'TS-01', 'Laparoscopic cholecystectomy',   9500000),
    ('Sunita Parmar',    '+919000000206', 'Dr Kavita Desai (demo)', 'admitted',    'WALK_IN',         'Heavy bleeding, fibroids',         'insurance', 'gu', 'PR-03', 'Laparoscopic hysterectomy',      14500000),
    ('Bharat Solanki',   '+919000000207', 'Dr Sameer Joshi (demo)', 'admitted',    'INBOUND_CALL',    'Weakness of the right side',       'insurance', 'hi', 'ICU-02','Stroke care',                    18000000),
    ('Geeta Chauhan',    '+919000000208', 'Dr Rakesh Patel (demo)', 'discharging', 'WEBSITE',         'Hernia',                           'cash',      'gu', 'GW-02', 'Hernia repair (mesh)',           6500000),
    ('Dinesh Prajapati', '+919000000209', 'Dr Arjun Mehta (demo)',  'home',        'CAMP',            'Back pain with leg pain',          'insurance', 'gu', 'GW-03', 'Spine decompression',            21000000),
    ('Jyoti Mehta',      '+919000000210', 'Dr Kavita Desai (demo)', 'home',        'SOCIAL',          'Ovarian cyst',                     'cash',      'en', 'TS-02', 'Laparoscopic cystectomy',        8500000),
    ('Pravin Barot',     '+919000000211', 'Dr Arjun Mehta (demo)',  'deciding',    'REFERRER',        'Both knees painful',               'cash',      'gu', null,    'Bilateral knee replacement',     52000000),
    ('Nirmala Vaghela',  '+919000000212', 'Dr Neha Shah (demo)',    'deciding',    'WEBSITE',         'Palpitations',                     'insurance', 'gu', null,    'Pacemaker implantation',         42000000),
    ('Ashok Dave',       '+919000000213', 'Dr Rakesh Patel (demo)', 'lost',        'JUSTDIAL',        'Piles',                            'cash',      'gu', null,    'Laser haemorrhoidectomy',        6000000),
    ('Meena Pandya',     '+919000000214', 'Dr Kavita Desai (demo)', 'deciding',    'GOOGLE_BUSINESS', 'Wants a hysterectomy opinion',     'corporate', 'en', null,    'Laparoscopic hysterectomy',      14500000),
    ('Rohit Thakkar',    '+919000000215', 'Dr Sameer Joshi (demo)', 'seen',        'WEBSITE',         'Migraine',                         'cash',      'en', null,    null,                             null),
    ('Kiran Nayak',      '+919000000216', 'Dr Neha Shah (demo)',    'seen',        'WALK_IN',         'High blood pressure review',       'cash',      'gu', null,    null,                             null),
    ('Alpa Bhatt',       '+919000000217', 'Dr Kavita Desai (demo)', 'seen',        'INBOUND_CALL',    'Routine antenatal check',          'insurance', 'gu', null,    null,                             null),
    ('Suresh Gohil',     '+919000000218', 'Dr Arjun Mehta (demo)',  'waiting',     'PRACTO',          'Shoulder pain',                    'cash',      'gu', null,    null,                             null),
    ('Rekha Soni',       '+919000000219', 'Dr Neha Shah (demo)',    'waiting',     'WEBSITE',         'Chest discomfort',                 'insurance', 'hi', null,    null,                             null),
    ('Jayesh Modi',      '+919000000220', 'Dr Sameer Joshi (demo)', 'waiting',     'META_LEAD_FORM',  'Numbness in hands',                'cash',      'gu', null,    null,                             null),
    ('Pooja Rana',       '+919000000221', 'Dr Kavita Desai (demo)', 'booked',      'GOOGLE_LEAD_FORM','Irregular periods',                'cash',      'en', null,    null,                             null),
    ('Nilesh Jadeja',    '+919000000222', 'Dr Rakesh Patel (demo)', 'booked',      'WEBSITE',         'Lump in the abdomen',              'insurance', 'gu', null,    null,                             null),
    ('Varsha Kotak',     '+919000000223', 'Dr Arjun Mehta (demo)',  'booked',      'REFERRER',        'Knee swelling',                    'cash',      'gu', null,    null,                             null),
    ('Harish Sheth',     '+919000000224', 'Dr Neha Shah (demo)',    'booked',      'INBOUND_CALL',    'Follow-up after stent elsewhere',  'insurance', 'gu', null,    null,                             null),
    ('Daxa Makwana',     '+919000000225', 'Dr Arjun Mehta (demo)',  'lead',        'META_LEAD_FORM',  'Knee pain',                        'cash',      'gu', null,    null,                             null),
    ('Imran Saiyed',     '+919000000226', 'Dr Rakesh Patel (demo)', 'lead',        'WEBSITE',         'Hernia',                           'cash',      'hi', null,    null,                             null),
    ('Komal Darji',      '+919000000227', 'Dr Kavita Desai (demo)', 'lead',        'GOOGLE_LEAD_FORM','Fertility advice',                 'cash',      'en', null,    null,                             null),
    ('Paresh Mistry',    '+919000000228', 'Dr Sameer Joshi (demo)', 'lead',        'MISSED_CALL',     'Dizziness',                        'cash',      'gu', null,    null,                             null),
    ('Sneha Kapadia',    '+919000000229', 'Dr Neha Shah (demo)',    'lead',        'WEBSITE',         'Health check for parents',         'cash',      'en', null,    null,                             null),
    ('Bhavesh Raval',    '+919000000230', 'Dr Arjun Mehta (demo)',  'lead',        'CAMP',            'Back pain (screened at a camp)',   'cash',      'gu', null,    null,                             null)
  ) x(name, mobile, doctor, stage, source, concern, payer, lang, bed, proc, paise) loop
    v_id := crm_private.demo_patient(p.name, p.mobile, p.doctor, p.stage, p.source, p.concern, p.payer, p.lang, p.bed, p.proc, p.paise);
    v_ids := v_ids || jsonb_build_object(p.mobile, v_id);
  end loop;
  out := 'patients=' || (select count(*) from jsonb_object_keys(v_ids));

  -- the stay of Ramesh Trivedi: knee replacement in theatre today, an X-ray ordered, a raised flag and a pre-authorisation
  select a.id, a.admission_case_id into v_adm, v_case from crm.admission a where a.person_id = (v_ids ->> '+919000000201')::uuid;
  perform crm.ot_book(jsonb_build_object('admission_id', v_adm, 'theatre_id', (select id from crm.theatre where code = 'OT1' and centre_id = v_shilaj),
    'slot_start', (date_trunc('hour', now() at time zone 'Asia/Kolkata') + interval '3 hours')::text || '+05:30', 'duration_minutes', 120,
    'procedure_text', 'Total knee replacement (right)', 'anaesthetist', 'Spinal', 'equipment', 'Knee implant set', 'implant_ready', true, 'is_emergency', false));
  perform crm.order_place(v_adm, 'radiology', 'X-ray knee (right), standing', 'routine');
  select id into v_payer from crm.payer where name ilike 'Medi Assist%' limit 1;
  perform crm.insurance_request_create(jsonb_build_object('admission_case_id', v_case, 'kind', 'preauth', 'payer_id', v_payer, 'tpa_name', '', 'requested_paise', 28500000, 'note', 'Package for TKR'));
  -- Mahesh Shah in ICU: a lab test and more approval with the insurer
  select a.id into v_adm from crm.admission a where a.person_id = (v_ids ->> '+919000000203')::uuid;
  perform crm.order_place(v_adm, 'lab', 'Troponin I', 'urgent');
  perform crm.insurance_request_create(jsonb_build_object('admission_id', v_adm, 'kind', 'enhancement', 'payer_id', (select id from crm.payer where name ilike 'Star Health%' limit 1), 'tpa_name', '', 'requested_paise', 6000000, 'note', 'Extra ICU day'));
  -- Vijay Rathod: bedside round with a low food score (opens a complaint and a register entry)
  select a.id into v_adm from crm.admission a where a.person_id = (v_ids ->> '+919000000205')::uuid;
  perform crm.round_record(v_adm, '{"doctor":5,"nursing":4,"room":4,"food":2,"billing":4,"comment":"Dinner came cold two days running"}'::jsonb);

  -- grievances from the desk and by phone
  v_g := crm.grievance_add(jsonb_build_object('person_id', v_ids ->> '+919000000216', 'channel', 'desk', 'category', 'waiting', 'severity', 'minor', 'detail', 'Waited 50 minutes past the appointment time'));
  v_g := crm.grievance_add(jsonb_build_object('person_id', v_ids ->> '+919000000204', 'channel', 'phone', 'category', 'billing', 'severity', 'major', 'detail', 'Charged for a test that was not done'));
  perform crm.grievance_step(v_g, 'acknowledge', '{}'::jsonb);
  v_g := crm.grievance_add(jsonb_build_object('complainant_name', 'Visitor (Mr Desai)', 'complainant_phone', '9000000302', 'complainant_relation', 'visitor', 'centre_id', v_shilaj,
    'channel', 'desk', 'category', 'facility', 'severity', 'minor', 'detail', 'Lift near OPD not working since morning'));

  -- loyalty cards
  perform crm.loyalty_card_issue(jsonb_build_object('person_id', v_ids ->> '+919000000216', 'tier_id', (select id from crm.loyalty_tier where code = 'CARE'), 'receipt', 'DEMO-L1'));
  perform crm.loyalty_card_issue(jsonb_build_object('person_id', v_ids ->> '+919000000219', 'tier_id', (select id from crm.loyalty_tier where code = 'CARE_PLUS'), 'receipt', 'DEMO-L2'));
  perform crm.loyalty_card_issue(jsonb_build_object('person_id', v_ids ->> '+919000000201', 'tier_id', (select id from crm.loyalty_tier where code = 'CARE_PREMIER'), 'receipt', 'DEMO-L3'));

  -- reviews: a happy one and one that needs a reply
  perform crm.review_add(jsonb_build_object('centre_id', v_shilaj, 'consultant_id', (select id from crm.consultant where full_name = 'Dr Arjun Mehta (demo)'), 'platform', 'google', 'rating', 5,
    'reviewed_on', (now() at time zone 'Asia/Kolkata')::date, 'reviewer_name', 'Dinesh P.', 'review_text', 'Walking without pain two weeks after surgery. Thank you Dr Mehta and team.', 'review_url', ''));
  perform crm.review_add(jsonb_build_object('centre_id', v_shilaj, 'consultant_id', '', 'platform', 'google', 'rating', 2,
    'reviewed_on', (now() at time zone 'Asia/Kolkata')::date, 'reviewer_name', 'K. Nayak', 'review_text', 'Doctor was good but the waiting time in OPD was too long.', 'review_url', ''));

  -- package prices
  j := crm.package_import(jsonb_build_array(
    jsonb_build_object('procedure', 'Total knee replacement (one knee)', 'speciality', 'Joint Replacement Surgery', 'centre', 'Health1 Shilaj', 'room_type', 'Private', 'payer', 'cash', 'amount_paise', 28500000, 'stay_days', 4, 'includes', 'Implant, surgery, 4 days stay, physiotherapy', 'excludes', 'Blood products'),
    jsonb_build_object('procedure', 'Total knee replacement (one knee)', 'speciality', 'Joint Replacement Surgery', 'centre', 'Health1 Shilaj', 'room_type', 'General', 'payer', 'cash', 'amount_paise', 22500000, 'stay_days', 4, 'includes', 'Implant, surgery, 4 days stay', 'excludes', 'Blood products'),
    jsonb_build_object('procedure', 'Laparoscopic cholecystectomy', 'speciality', 'General Surgery', 'centre', 'Health1 Shilaj', 'room_type', 'Twin sharing', 'payer', 'cash', 'amount_paise', 9500000, 'stay_days', 2, 'includes', 'Surgery, 2 days stay, medicines in stay', 'excludes', 'Histopathology'),
    jsonb_build_object('procedure', 'Coronary angioplasty (one stent)', 'speciality', 'Cardiology', 'centre', 'Health1 Shilaj', 'room_type', 'Private', 'payer', 'cash', 'amount_paise', 24000000, 'stay_days', 3, 'includes', 'One drug-eluting stent, cath lab, 3 days stay', 'excludes', 'Extra stents'),
    jsonb_build_object('procedure', 'Laparoscopic hysterectomy', 'speciality', 'Obstetrics & Gynecology', 'centre', 'Health1 Shilaj', 'room_type', 'Private', 'payer', 'cash', 'amount_paise', 14500000, 'stay_days', 3, 'includes', 'Surgery, 3 days stay', 'excludes', 'Histopathology'),
    jsonb_build_object('procedure', 'Hernia repair (mesh)', 'speciality', 'General Surgery', 'centre', 'Health1 Shilaj', 'room_type', 'General', 'payer', 'cash', 'amount_paise', 6500000, 'stay_days', 2, 'includes', 'Mesh, surgery, 2 days stay', 'excludes', '')));
  out := out || ' packages=' || j::text;

  -- a patient sent by the referring doctor
  insert into crm.referral (centre_id, referrer_id, person_id, note, referred_on, share_status, created_by)
  values (v_shilaj, v_ref, (v_ids ->> '+919000000202')::uuid, 'Hip pain after a fall, please see soon', (now() at time zone 'Asia/Kolkata')::date, true, v_demo);

  out := out || ' admitted=' || (select count(*) from crm.admission where created_by = v_demo and status = 'admitted')
             || ' opd_today=' || (select count(*) from crm.opd_visit where created_by = v_demo)
             || ' cases=' || (select count(*) from crm.admission_case where created_by = v_demo)
             || ' tasks_open=' || (select count(*) from crm.task where created_by = v_demo and status = 'open')
             || ' grievances=' || (select count(*) from crm.grievance where created_by = v_demo or complaint_id is not null and centre_id = v_shilaj and deleted_at is null);
  if v_dry then raise exception 'DRY RUN (rolled back):%', out; end if;
  raise notice 'DEMO DATA LOADED:%', out;
end $$;
