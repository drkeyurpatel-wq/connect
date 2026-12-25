-- 0128: what the living demo needs. (1) Marking a patient fit re-uses discharge steps that are already there, instead of failing on
-- them. (2) Private tables for the demo day: the plan of the day in minutes, prices and phrases for made-up patients. The demo data
-- itself is in supabase/seed/demo/05 to 08. Every demo row is written to the audit log like any other row.
-- Rollback: put back discharge_mark_fit from 0044; the private tables hold nothing the app reads and can stay.

-- 1. Marking a patient fit uses the steps that are already there, if any.
do $do$
declare v text := pg_get_functiondef('crm_private.discharge_mark_fit(uuid,text)'::regprocedure); v_new text;
begin
  if position('on conflict (discharge_case_id, code)' in v) = 0 then
    v_new := replace(v, E'''PAYMENT'', ''GATE_PASS''));', E'''PAYMENT'', ''GATE_PASS''))\n  on conflict (discharge_case_id, code) do update set status = ''pending'', started_at = null, done_at = null, done_by = null, deleted_at = null;');
    if v_new = v then raise exception 'discharge_mark_fit has changed, look at it again'; end if;
    execute v_new;
  end if;
end $do$;

-- 2. What the demo day needs. Private tables: no app session can read or write them. Every demo row is written to the audit log like any other row.
create sequence if not exists crm_private.demo_no;
create table if not exists crm_private.demo_state (
  only_row boolean primary key default true check (only_row),
  living_until date not null,
  day date not null,
  clock_at timestamptz,
  note text
);
-- One line for each thing that happens on the demo day, in minutes after midnight.
create table if not exists crm_private.demo_plan (
  kind text not null,
  subject_id uuid not null,
  centre_id uuid not null,
  person_id uuid,
  link uuid,
  link2 uuid,
  ref uuid,
  start_min int not null,
  m1 int, m2 int, m3 int, m4 int, m5 int,
  data jsonb,
  primary key (kind, subject_id)
);
create index if not exists demo_plan_person_idx on crm_private.demo_plan (person_id);
-- Operations and treatments used for made-up patients, with a price range in thousand rupees.
create table if not exists crm_private.demo_proc (
  spec text not null, name text not null, lo int not null, hi int not null, stay int not null, theatre boolean not null, mins int not null, implant boolean not null default false, w int not null default 1,
  primary key (spec, name)
);
create table if not exists crm_private.demo_say (kind text not null, spec text not null, words text not null, primary key (kind, spec, words));
alter table crm_private.demo_state enable row level security;
alter table crm_private.demo_plan enable row level security;
alter table crm_private.demo_proc enable row level security;
alter table crm_private.demo_say enable row level security;
revoke all on crm_private.demo_state, crm_private.demo_plan, crm_private.demo_proc, crm_private.demo_say from public, anon, authenticated;
revoke all on sequence crm_private.demo_no from public, anon, authenticated;

insert into crm_private.demo_proc (spec, name, lo, hi, stay, theatre, mins, implant, w) values
  ('joint_replacement', 'Total knee replacement, right', 185, 265, 4, true, 120, true, 4), ('joint_replacement', 'Total knee replacement, left', 185, 265, 4, true, 120, true, 4),
  ('joint_replacement', 'Total knee replacement, both knees', 380, 470, 6, true, 210, true, 2), ('joint_replacement', 'Total hip replacement', 240, 330, 5, true, 150, true, 2),
  ('orthopedics', 'Knee arthroscopy', 70, 98, 1, true, 75, false, 3), ('orthopedics', 'ACL reconstruction', 115, 155, 2, true, 110, true, 2), ('orthopedics', 'Fracture fixation, thigh bone', 125, 175, 5, true, 130, true, 3),
  ('orthopedics', 'Fracture fixation, wrist', 55, 85, 2, true, 75, true, 3), ('orthopedics', 'Implant removal', 32, 48, 1, true, 60, false, 2), ('orthopedics', 'Carpal tunnel release', 25, 36, 1, true, 40, false, 1),
  ('spine_surgery', 'Discectomy, lower back', 115, 155, 3, true, 120, false, 3), ('spine_surgery', 'Spinal fusion, two levels', 230, 330, 5, true, 200, true, 1),
  ('cardiology', 'Coronary angiography', 15, 24, 1, true, 40, false, 5), ('cardiology', 'Angioplasty, one stent', 125, 180, 2, true, 70, true, 4), ('cardiology', 'Angioplasty, two stents', 195, 270, 3, true, 95, true, 2), ('cardiology', 'Pacemaker', 185, 290, 3, true, 80, true, 1),
  ('general_surgery', 'Hernia repair with mesh', 55, 88, 2, true, 75, true, 4), ('general_surgery', 'Gall bladder removal, keyhole', 62, 95, 2, true, 70, false, 4), ('general_surgery', 'Appendix removal', 48, 76, 2, true, 60, false, 3), ('general_surgery', 'Piles surgery', 34, 52, 1, true, 45, false, 2), ('general_surgery', 'Thyroid removal', 82, 115, 3, true, 120, false, 1),
  ('gi_surgery', 'Bowel resection', 225, 310, 7, true, 200, false, 1), ('gi_surgery', 'Sleeve gastrectomy', 285, 365, 3, true, 130, false, 2), ('gi_surgery', 'Hernia repair, keyhole', 78, 110, 2, true, 90, true, 3),
  ('gynecology', 'Womb removal, keyhole', 92, 135, 3, true, 120, false, 4), ('gynecology', 'Caesarean section', 55, 84, 4, true, 60, false, 5), ('gynecology', 'Fibroid removal', 72, 105, 3, true, 100, false, 2), ('gynecology', 'Ovarian cyst removal', 60, 88, 2, true, 80, false, 2),
  ('urology', 'Kidney stone, laser', 62, 94, 2, true, 75, false, 4), ('urology', 'Prostate surgery (TURP)', 76, 110, 3, true, 80, false, 3), ('urology', 'Large kidney stone (PCNL)', 92, 130, 3, true, 110, false, 2),
  ('neurosurgery', 'Brain tumour removal', 330, 460, 8, true, 300, false, 1), ('neurosurgery', 'Burr hole for a clot', 125, 170, 5, true, 90, false, 2),
  ('surgical_oncology', 'Breast cancer surgery', 155, 215, 4, true, 150, false, 2), ('surgical_oncology', 'Mouth cancer surgery', 205, 300, 7, true, 240, false, 2),
  ('ent', 'Tonsil removal', 34, 50, 1, true, 50, false, 2), ('ent', 'Nose septum correction', 45, 68, 2, true, 70, false, 2), ('ent', 'Ear drum repair', 50, 74, 2, true, 90, false, 1),
  ('ophthalmology', 'Cataract surgery, one eye', 24, 62, 1, true, 35, true, 1), ('gastroenterology', 'ERCP', 50, 78, 2, true, 60, false, 1), ('nephrology', 'Dialysis fistula', 26, 42, 1, true, 60, false, 2),
  ('nephrology', 'Kidney failure care', 45, 95, 5, false, 0, false, 2), ('neurology', 'Stroke care', 60, 130, 5, false, 0, false, 3), ('neurology', 'Epilepsy care', 28, 55, 3, false, 0, false, 1),
  ('oncology', 'Chemotherapy, first cycle', 42, 88, 2, false, 0, false, 2), ('pulmonology', 'Pneumonia care', 45, 95, 5, false, 0, false, 3), ('pulmonology', 'Asthma attack care', 24, 48, 3, false, 0, false, 1),
  ('internal_medicine', 'Dengue care', 24, 46, 4, false, 0, false, 3), ('internal_medicine', 'Diabetes with infection', 38, 78, 6, false, 0, false, 2), ('internal_medicine', 'Typhoid care', 20, 38, 4, false, 0, false, 2),
  ('pediatrics', 'Chest infection care, child', 22, 42, 4, false, 0, false, 2), ('pediatrics', 'Fever and dehydration care, child', 16, 30, 2, false, 0, false, 2)
on conflict do nothing;

insert into crm_private.demo_say (kind, spec, words) values
  ('concern', 'joint_replacement', 'Knee pain, stairs are hard'), ('concern', 'joint_replacement', 'Both knees painful for two years'), ('concern', 'joint_replacement', 'Asking for the cost of knee replacement'), ('concern', 'joint_replacement', 'Hip pain while walking'),
  ('concern', 'orthopedics', 'Fell from a bike, knee swollen'), ('concern', 'orthopedics', 'Shoulder pain at night'), ('concern', 'orthopedics', 'Wrist fracture, wants a second look'), ('concern', 'spine_surgery', 'Back pain going down the leg'), ('concern', 'spine_surgery', 'Neck pain and numb fingers'),
  ('concern', 'cardiology', 'Chest pain while walking'), ('concern', 'cardiology', 'Told to do an angiography'), ('concern', 'cardiology', 'High blood pressure and breathless'), ('concern', 'general_surgery', 'Hernia, asking about keyhole surgery'), ('concern', 'general_surgery', 'Gall stones in the sonography'), ('concern', 'general_surgery', 'Piles with bleeding'),
  ('concern', 'gi_surgery', 'Wants weight loss surgery'), ('concern', 'gi_surgery', 'Stomach pain for a month'), ('concern', 'gynecology', 'Heavy periods and fibroid'), ('concern', 'gynecology', 'Pregnancy, seventh month'), ('concern', 'gynecology', 'Ovarian cyst seen in the sonography'),
  ('concern', 'urology', 'Kidney stone pain'), ('concern', 'urology', 'Passing urine often at night'), ('concern', 'neurology', 'Headache for a week'), ('concern', 'neurology', 'Weakness on one side'), ('concern', 'neurosurgery', 'MRI shows a growth'), ('concern', 'oncology', 'Biopsy report positive'), ('concern', 'surgical_oncology', 'Lump in the breast'), ('concern', 'surgical_oncology', 'Mouth ulcer not healing'),
  ('concern', 'nephrology', 'Creatinine is high'), ('concern', 'pulmonology', 'Cough for three weeks'), ('concern', 'internal_medicine', 'Fever for four days'), ('concern', 'internal_medicine', 'Sugar not under control'), ('concern', 'pediatrics', 'Child has fever and cough'), ('concern', 'pediatrics', 'Vaccination and growth check'),
  ('concern', 'ent', 'Blocked nose and snoring'), ('concern', 'ent', 'Ear discharge'), ('concern', 'ophthalmology', 'Cataract, wants a lens change'), ('concern', 'gastroenterology', 'Acidity and vomiting'),
  ('plan', 'theatre', 'Pain control, walk with support today, drain out'), ('plan', 'theatre', 'Dressing change, start physiotherapy, light food'), ('plan', 'theatre', 'Stop drip, blood count, plan going home'), ('plan', 'theatre', 'Watch the wound, continue antibiotics'),
  ('plan', 'care', 'Continue drip and medicines, repeat blood test'), ('plan', 'care', 'Oxygen being reduced, chest physiotherapy'), ('plan', 'care', 'Switch to tablets, sugar chart, plan going home'), ('plan', 'care', 'Neurology review, start exercises'),
  ('query', 'any', 'Send the MRI report and the first consultation paper'), ('query', 'any', 'Why is a private room needed?'), ('query', 'any', 'Share the policy copy and the PAN card'), ('query', 'any', 'Explain the implant cost with the invoice'), ('query', 'any', 'Send the history of high blood pressure'),
  ('contact', 'told', 'Talking to the son, will decide this week'), ('contact', 'told', 'Wants to wait until after a wedding in the family'), ('contact', 'told', 'Asked if instalments are possible'), ('contact', 'told', 'Worried about the operation, wants to speak to the doctor'), ('contact', 'told', 'Comparing the price with another hospital'), ('contact', 'told', 'Waiting for money from the crop'), ('contact', 'told', 'Husband is out of town until Sunday')
on conflict do nothing;
