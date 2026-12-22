-- Knowledge base and call scripts. Short articles staff can look up: call scripts (what to say on a call), answers to
-- common patient questions, hospital rules, and how to do a task in the app. Kept in Settings → Knowledge base; read in
-- Menu → Knowledge base with search; the right call scripts also show on a lead's page. Starter articles are drafts
-- (reviewed = false) for the owner's team to check. Touches nothing in public.
-- Rollback: remove table crm.kb_article.

create table crm.kb_article (
  id uuid primary key default gen_random_uuid(),
  centre_id uuid references crm.centre (id),
  kind text not null check (kind in ('script', 'answer', 'rule', 'howto')),
  desk text not null default 'any' check (desk in ('any', 'call_centre', 'front_desk', 'ward', 'insurance', 'followup')),
  title text not null check (length(btrim(title)) between 3 and 120),
  situation text,
  body text not null check (length(btrim(body)) >= 10),
  speciality_id uuid references crm.speciality (id),
  reviewed boolean not null default false,
  active boolean not null default true,
  display_order int not null default 0,
  created_at timestamptz not null default now(),
  created_by uuid references crm.staff (id),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
comment on table crm.kb_article is 'A knowledge-base article: a call script, an answer to a common question, a hospital rule, or how to do something in the app. Body lines that start with "- " show as a list.';
create trigger kb_article_touch before update on crm.kb_article for each row execute function crm_private.touch_updated_at();
alter table crm.kb_article enable row level security;
create policy kb_article_read on crm.kb_article for select to authenticated using ((select crm_private.current_staff_id()) is not null);
create policy kb_article_add on crm.kb_article for insert to authenticated with check (crm_private.can('masters.manage', centre_id));
create policy kb_article_change on crm.kb_article for update to authenticated using (crm_private.can('masters.manage', centre_id)) with check (crm_private.can('masters.manage', centre_id));
grant select, insert, update on crm.kb_article to authenticated;

insert into crm.kb_article (kind, desk, title, situation, body, display_order) values
('script', 'call_centre', 'First call to a new enquiry', 'Call within 5 minutes of a new enquiry from the website, Facebook, Instagram or Google.',
E'Say: "Namaste, I am <your name> calling from Health1 Hospital. You asked about <their concern> a little while ago. Is this a good time to talk for two minutes?"\nIf not a good time: ask when to call back and set the callback in the app.\nAsk, one at a time:\n- Who is the patient, and how old are they?\n- What is the problem, and since when?\n- Have they seen a doctor already? Any reports?\n- Which Health1 centre is closest for them?\n- How will they pay: themselves, insurance, PMJAY / MA card, or company?\nThen say: "Dr <name> sees these patients. I can book you on <day> at <time>. Shall I book it?"\nIf they agree: book the appointment in the app while they are on the line, and tell them to bring old reports and their ID.\nIf they are not sure: offer to send the doctor''s details on WhatsApp and set a callback for tomorrow.\nNever promise a cure, a price, or an insurance approval on the phone.', 1),
('script', 'call_centre', 'Confirm tomorrow''s appointment', 'The confirm call the day before every OPD appointment.',
E'Say: "Namaste, this is Health1 Hospital. You have an appointment with Dr <name> tomorrow at <time> at Health1 <centre>. Will you be able to come?"\nIf yes: remind them to bring old reports, medicines they take, and an ID. Tap "Confirmed".\nIf they want another time: offer the next two free slots and move the appointment. Tap "Wants another time".\nIf no answer: try once more after an hour, then tap "Could not reach".', 2),
('script', 'call_centre', 'Patient did not come: call back', 'A patient missed their appointment today.',
E'Say: "Namaste, this is Health1 Hospital. We missed you today for your appointment with Dr <name>. Is everything all right?"\nListen. If they were unwell, or had a problem reaching: offer a new time and book it.\nIf they went elsewhere: thank them, ask the reason kindly, and record it as the lost reason.\nIf they are worried about cost: tell them the counsellor will call with the details. Do not quote a price yourself.', 3),
('script', 'any', 'Call the day before admission or surgery', 'The admission desk''s call for each admission planned tomorrow.',
E'Say: "Namaste, this is Health1 Hospital. <Patient> is planned for admission tomorrow at <time> at Health1 <centre>."\nCheck, one by one, and tick each in the app:\n- Nothing to eat or drink after the time the doctor said (usually midnight), unless told otherwise.\n- Which medicines to stop, and which to take with a sip of water, as the doctor told them.\n- Bring: ID card, insurance or PMJAY / MA card, old reports and X-rays, the medicines they take.\n- Come with one attendant. Leave jewellery and valuables at home.\n- The time to reach the hospital and which counter to go to.\nIf anything has changed (fever, cold, new medicine): tell the admission desk and the doctor''s team at once.', 4),
('script', 'followup', 'Day-1 call after going home', 'The day after a patient goes home.',
E'Say: "Namaste, this is Health1 Hospital. <Patient> went home yesterday. How are they feeling today?"\nAsk:\n- Any fever, more pain, bleeding, swelling or trouble breathing?\n- Are they taking the medicines as written?\n- Do they know the date of the follow-up visit?\nIf any warning sign: tell them to come to the emergency or call the hospital now, and raise a concern in the app.\nEnd: "If anything worries you, call us at <hospital number> at any time."', 5),
('script', 'any', 'A patient or family is upset', 'Any complaint, at a desk or on the phone.',
E'Stay calm and listen without interrupting. Do not argue or blame anyone.\nSay: "I am sorry this happened. Thank you for telling me. I will help you."\nRepeat back what you heard, so they know you understood.\nIf you can fix it now (a wait, a bill question, a room problem): do it and tell them.\nIf not: record it in the Grievance register, tell them who will call them and by when.\nNever promise money back or blame a doctor or colleague.', 6),
('answer', 'any', 'Visiting hours and attendant passes', 'A family asks when they can visit.',
E'Each patient can have one attendant, who can stay and come and go at any time with an attendant pass.\nOther visitors need a visitor pass for the day and can come only during visiting hours (see Settings → Visiting hours; usually wards 10 am to 12 pm and 5 pm to 8 pm, ICU for half an hour twice a day).\nPasses are given at the front desk or on the ward, and sent to the visitor''s phone as a link.\nChildren under 12 are not allowed in the ICU.', 10),
('answer', 'insurance', 'Documents for a cashless (insurance) admission', 'A patient asks what to bring for cashless treatment.',
E'Ask them to bring:\n- The insurance card or policy copy, and the TPA card if they have one.\n- Photo ID and address proof (Aadhaar, PAN or similar) of the patient.\n- The employee ID if the policy is from their company.\n- The doctor''s advice for admission and recent reports.\nThe insurance desk sends the pre-authorisation. Approval can take a few hours. Some charges (such as a few consumables) may not be covered; the desk will explain.\nFor PMJAY / MA: the Ayushman card or MA card, and Aadhaar.', 11),
('answer', 'front_desk', 'Health check: coming fasting', 'A patient asks how to come for a health check.',
E'Most health checks need 10 to 12 hours without food. Plain water is fine.\nCome in the morning at the time given (usually 8 am).\nTake regular blood pressure or thyroid medicines with water unless the doctor said otherwise. For diabetes medicines, ask before taking them.\nBring old reports and a list of medicines. Wear loose clothes.\nThe check takes 2 to 4 hours. Breakfast is given after the fasting tests.', 12),
('rule', 'any', 'Patient information is private', 'Always.',
E'Share a patient''s details only with the patient, or with family the patient allows.\nOn the phone: confirm who you are speaking to before telling anything about a patient.\nNever send reports, bills or names on personal WhatsApp groups.\nEvery look at a patient''s record is written down in the app.\nWall screens show only first names or masked names.', 20),
('howto', 'any', 'Find a patient quickly', 'Searching in the app.',
E'Open Patients and type any of: the name, the Health1 ID (H1-…), or the mobile number.\nIf the person is not found, check the spelling, then register them. The app warns you if someone with the same mobile, name and date of birth already exists.\nOne mobile number can belong to several family members.', 21);
