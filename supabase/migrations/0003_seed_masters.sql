-- Phase 0, slice 1: starting content for the master lists. Safe to run again.
-- Rollback: delete the rows by code, or drop schema crm cascade.

insert into crm.centre (code, name, city, display_order) values
  ('SHILAJ', 'Health1 Shilaj', 'Ahmedabad', 1),
  ('VASTRAL', 'Health1 Vastral', 'Ahmedabad', 2),
  ('MODASA', 'Health1 Modasa', 'Modasa', 3),
  ('GANDHINAGAR', 'Health1 Gandhinagar', 'Gandhinagar', 4),
  ('HIMMATNAGAR', 'Health1 Himmatnagar', 'Himmatnagar', 5),
  ('PALANPUR', 'Health1 Palanpur', 'Palanpur', 6)
on conflict (code) do nothing;

-- Alpha and Bravo exist at Shilaj. Their specialities are set from the admin screen.
insert into crm.team (centre_id, code, name, display_order)
select c.id, v.code, v.name, v.ord
from crm.centre c, (values ('ALPHA', 'Alpha', 1), ('BRAVO', 'Bravo', 2)) as v (code, name, ord)
where c.code = 'SHILAJ'
on conflict (centre_id, code) do nothing;

insert into crm.speciality (code, name, display_order)
select v.code, v.name, row_number() over (order by v.name)
from (values
  ('anesthesia', 'Anesthesia'), ('cardiology', 'Cardiology'), ('dermatology', 'Dermatology'),
  ('emergency', 'Emergency Medicine'), ('endocrinology', 'Endocrinology'), ('ent', 'ENT'),
  ('gastroenterology', 'Gastroenterology'), ('general_surgery', 'General Surgery'), ('gi_surgery', 'GI Surgery'),
  ('internal_medicine', 'Internal Medicine'), ('interventional_neurology', 'Interventional Neurology'),
  ('joint_replacement', 'Joint Replacement Surgery'), ('laparoscopic_surgery', 'Laparoscopic Surgery'),
  ('oncology', 'Medical Oncology'), ('neonatology', 'Neonatology'), ('nephrology', 'Nephrology'),
  ('neurology', 'Neurology'), ('neurosurgery', 'Neurosurgery'), ('gynecology', 'Obstetrics & Gynecology'),
  ('ophthalmology', 'Ophthalmology'), ('orthopedics', 'Orthopedics'), ('pathology', 'Pathology'),
  ('pediatrics', 'Pediatrics'), ('psychiatry', 'Psychiatry'), ('pulmonology', 'Pulmonology'),
  ('radiology', 'Radiology'), ('rheumatology', 'Rheumatology'), ('spine_surgery', 'Spine Surgery'),
  ('surgical_oncology', 'Surgical Oncology'), ('urology', 'Urology')
) as v (code, name)
on conflict (code) do nothing;

-- The nineteen roles of BUILD_PLAN section 4, plus one for the people who set the app up.
insert into crm.role (code, name, scope, display_order) values
  ('cmd', 'CMD / Group CEO', 'group', 1),
  ('unit_head', 'Unit CEO / COO', 'centre', 2),
  ('team_lead', 'Team lead', 'team', 3),
  ('medical_director', 'Medical Director', 'centre', 4),
  ('marketing_head', 'Marketing head', 'group', 5),
  ('call_centre_agent', 'Call centre agent', 'centre', 6),
  ('front_desk', 'Front desk / OPD coordinator', 'centre', 7),
  ('consultant', 'Consultant', 'own', 8),
  ('counsellor', 'Counsellor', 'centre', 9),
  ('cashless_desk', 'Cashless / PMJAY desk', 'centre', 10),
  ('admission_desk', 'Admission desk', 'centre', 11),
  ('room_coordinator', 'Room coordinator', 'centre', 12),
  ('nursing_incharge', 'Nursing in-charge', 'centre', 13),
  ('patient_coordinator', 'Patient coordinator', 'centre', 14),
  ('ot_coordinator', 'OT / cath lab coordinator', 'centre', 15),
  ('diagnostics_desk', 'Diagnostics desk', 'centre', 16),
  ('billing', 'Billing', 'centre', 17),
  ('pharmacy', 'Pharmacy', 'centre', 18),
  ('followup_desk', 'Follow-up desk / home care', 'centre', 19),
  ('app_admin', 'App admin', 'group', 20)
on conflict (code) do nothing;

insert into crm.permission (code, name, permission_group, display_order) values
  ('person.view', 'See patient records', 'general', 1),
  ('person.edit', 'Add and change patient records', 'general', 2),
  ('person.merge', 'Merge duplicate patients', 'general', 3),
  ('contact.view', 'See full mobile numbers', 'contact', 4),
  ('financial.view', 'See amounts', 'financial', 5),
  ('clinical.view', 'See clinical details', 'clinical', 6),
  ('masters.manage', 'Change centres, wards, beds and other lists', 'admin', 7),
  ('staff.view', 'See staff', 'admin', 8),
  ('staff.manage', 'Add staff and give roles', 'admin', 9),
  ('journey.manage', 'Change journeys, checklists and target times', 'admin', 10),
  ('audit.view', 'See the audit log', 'admin', 11),
  ('export.bulk', 'Download lists', 'admin', 12)
on conflict (code) do nothing;

insert into crm.role_permission (role_id, permission_id)
select r.id, p.id
from (values
  ('cmd', array['person.view','person.edit','person.merge','contact.view','financial.view','clinical.view','masters.manage','staff.view','staff.manage','journey.manage','audit.view','export.bulk']),
  ('app_admin', array['person.view','person.edit','person.merge','masters.manage','staff.view','staff.manage','journey.manage','audit.view']),
  ('unit_head', array['person.view','person.edit','person.merge','contact.view','financial.view','clinical.view','masters.manage','staff.view','staff.manage','journey.manage','audit.view','export.bulk']),
  ('team_lead', array['person.view','financial.view','staff.view']),
  ('medical_director', array['person.view','contact.view','clinical.view','journey.manage','staff.view']),
  ('marketing_head', array['person.view','financial.view']),
  ('call_centre_agent', array['person.view','person.edit','contact.view']),
  ('front_desk', array['person.view','person.edit','contact.view']),
  ('consultant', array['person.view','clinical.view','contact.view']),
  ('counsellor', array['person.view','person.edit','contact.view','financial.view']),
  ('cashless_desk', array['person.view','contact.view','financial.view']),
  ('admission_desk', array['person.view','person.edit','contact.view']),
  ('room_coordinator', array['person.view']),
  ('nursing_incharge', array['person.view','clinical.view']),
  ('patient_coordinator', array['person.view','person.edit','contact.view','clinical.view']),
  ('ot_coordinator', array['person.view','clinical.view']),
  ('diagnostics_desk', array['person.view','clinical.view']),
  ('billing', array['person.view','financial.view']),
  ('pharmacy', array['person.view']),
  ('followup_desk', array['person.view','person.edit','contact.view','clinical.view'])
) as m (role_code, permission_codes)
join crm.role r on r.code = m.role_code
join crm.permission p on p.code = any (m.permission_codes)
on conflict (role_id, permission_id) do nothing;

insert into crm.payer (code, name, payer_type, display_order) values
  ('CASH', 'Self-pay (cash)', 'cash', 1),
  ('PMJAY', 'PMJAY', 'pmjay', 2)
on conflict (code) do nothing;
