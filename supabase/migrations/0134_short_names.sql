-- 0134: shorter names for work, so that a dense list shows the whole step and not half of it.
-- Only names nobody has changed in Settings are replaced; open work that carries the old name follows.
-- Rollback: run the same statement with the two names swapped.
do $$
declare r record;
begin
  for r in select * from (values
    ('HC_REPORT', 'Health check report ready: give it and book the doctor''s review', 'Health check report ready: give it'),
    ('PREOP_CALL', 'Call the day before admission: fasting, documents, time to come', 'Call the day before admission'),
    ('SURGERY_REDATE', 'Operation cancelled: fix a new date and tell the patient', 'Operation cancelled: fix a new date'),
    ('FOLLOWUP_UNREACHED', 'Could not be reached after going home: find the patient', 'Not reached after going home'),
    ('HC_CONFIRM', 'Call to confirm tomorrow''s health check (fasting, time)', 'Confirm tomorrow''s health check'),
    ('CROSS_CONSULT', 'See a patient of another doctor and give your opinion', 'See a patient of another doctor'),
    ('HOMECARE_ACCEPT', 'Accept the home-care request and plan the visits', 'Plan the home-care visits'),
    ('EXIT_PLAN', 'Before the patient leaves: plan the next steps', 'Plan the next steps before leaving'),
    ('WARD_ACCEPT', 'New patient in your ward: accept the handover', 'New patient: accept the handover'),
    ('GRIEVANCE_ACK', 'Acknowledge the grievance to the complainant', 'Acknowledge the grievance'),
    ('COMPLAINT_CLOSE', 'Complaint: speak to the patient and close it', 'Complaint: talk to the patient'),
    ('LOYALTY_RENEW', 'Call the family to renew their loyalty card', 'Renew the loyalty card'),
    ('SO_ASSIGN', 'Give the second-opinion request to a doctor', 'Second opinion: give to a doctor'),
    ('CASE_ESTIMATE', 'Counsel the patient and share the estimate', 'Counsel and share the estimate'),
    ('FOLLOWUP_CONCERN', 'Follow-up concern: tell the doctor''s team', 'Problem at home: tell the doctor'),
    ('INSURANCE_TELL', 'Insurance has decided: tell the patient', 'Insurance decided: tell the patient'),
    ('APPT_CONFIRM', 'Call to confirm tomorrow''s appointment', 'Confirm tomorrow''s appointment'),
    ('CASE_FOLLOW_UP', 'Follow-up call on an advised admission', 'Call about the advised admission'),
    ('TEST_SEE', 'Report ready: the doctor has to see it', 'Report ready: doctor to see it'),
    ('SERVICE_RECOVERY', 'Unhappy patient: call and put it right', 'Unhappy patient: put it right'),
    ('TEST_CALL', 'Call: an advised test is not done yet', 'Test not done yet: call'),
    ('HC_REPEAT', 'Call to book this year''s health check', 'Book this year''s health check'),
    ('ADMIT_MISSED', 'Did not come for admission: call now', 'Did not come for admission: call'),
    ('READMISSION_REVIEW', 'Came back within 30 days: review why', 'Back within 30 days: review why'),
    ('CRITICAL_RESULT', 'Critical result: tell the doctor now', 'Critical result: tell the doctor'),
    ('NO_OWNER', 'Nobody has this patient: take charge', 'Nobody has this patient'),
    ('DAYCARE_CONFIRM', 'Call to confirm tomorrow''s day-care', 'Confirm tomorrow''s day-care'),
    ('ADMIT_TO_BED', 'Patient has arrived: admit to a bed', 'Patient is here: give a bed'),
    ('DAYCARE_MISSED', 'Missed a day-care session: call now', 'Missed day-care: call'),
    ('SO_SHARE', 'Tell the patient the second opinion', 'Tell the second opinion'),
    ('REVIEW_LOW', 'Low review: reply and put it right', 'Low review: reply'),
    ('BED_CLEAN', 'Bed vacated: clean and mark ready', 'Clean the bed'),
    ('FAMILY_DAILY', 'Send today''s update to the family', 'Send the family today''s update'),
    ('OPD_INVESTIGATION_CHECK', 'Check the advised tests were done', 'Check the advised tests'),
    ('NO_SHOW_CALLBACK', 'Call the patient who did not come', 'Did not come: call'),
    ('CASHLESS_CHASE', 'Chase the insurer for an answer', 'Ask the insurer for an answer'),
    ('CASHLESS_SEND', 'Send the request to the insurer', 'Send the request'),
    ('CASHLESS_QUERY', 'Answer the insurer''s query', 'Answer the insurer'),
    ('OPD_ADVICE_MISSING', 'Fill in what the doctor advised', 'Fill in the doctor''s advice'),
    ('HOMECARE_CALL', 'Call to ask how home care went', 'Ask how home care went'),
    ('VISIT_BOOK', 'Call to book the next visit', 'Book the next visit')
  ) v(code, before, after) loop
    update crm.task k set title = r.after from crm.task_type tt where tt.id = k.task_type_id and tt.code = r.code and k.status = 'open' and k.deleted_at is null and k.title = r.before;
    update crm.task_type tt set name = r.after where tt.code = r.code and tt.name = r.before;
  end loop;
end $$;
