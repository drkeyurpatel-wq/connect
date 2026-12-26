-- Before running: set demo.pin to the demo PIN for this session, e.g. select set_config('demo.pin', '<six digits>', false);
-- The PIN is never written in the repository.
-- The full-journey story patient for the Shilaj demo: Meena Desai, 58, knee pain.
-- Saw the Health1 knee-care landing page on Instagram -> enquiry -> call centre call -> OPD appointment -> confirm call the day
-- before -> came to OPD, registered -> seen: MRI advised -> follow-up visit -> knee replacement advised, estimate shared ->
-- Star Health pre-authorisation sent and approved -> admission date booked -> called the day before -> admitted -> operated in
-- Theatre 2 -> went home -> follow-up calls on day 1 and 3 done, the rest planned.
-- Every step goes through the app's own functions as the "Health1 Demo Data" record, then the dates are moved back so the
-- story spans 30 days. The event history keeps today's time; the journey page reads the dates from the records.
-- Removed with the rest of the demo data by 99_remove.sql.
create or replace function pg_temp.ts(d date, t text) returns timestamptz language sql immutable as $f$ select (d + t::time) at time zone 'Asia/Kolkata' $f$;
do $$
declare v_uid uuid; v_demo uuid; v_shilaj uuid := 'a7a61b81-4fb0-433b-a3d9-7b892ef5a5ea'; v_mehta uuid := (select id from crm.consultant where full_name = 'Dr Arjun Mehta (demo)' and deleted_at is null);
  v_camp uuid; v_page uuid; j jsonb; v_lead uuid; v_p uuid; v_a1 uuid; v_a2 uuid; v_v1 uuid; v_v2 uuid; v_case uuid; v_ins uuid; v_adm uuid; v_ot uuid; v_dc uuid;
  v_slot timestamptz; r record; n int := 0; v_step text; d0 date := (now() at time zone 'Asia/Kolkata')::date;
begin
  select id, auth_user_id into v_demo, v_uid from crm.staff where mobile = '+919000000090';
  perform set_config('request.jwt.claims', json_build_object('sub', v_uid, 'role', 'authenticated')::text, true);

  -- The Instagram campaign and its landing page.
  insert into crm.campaign (centre_id, source_id, code, name, kind, short_code, active, starts_on, budget_paise, note, speciality_id, created_by)
  values (v_shilaj, (select id from crm.source where code = 'SOCIAL'), 'IG-KNEE-DEC26', 'Instagram: knee pain? walk again (demo)', 'online', 'kneeig', true, d0 - 35, 5000000,
    'Instagram reel and story ads pointing to the knee-care landing page', (select speciality_id from crm.consultant where id = v_mehta), v_demo) returning id into v_camp;
  v_page := crm.landing_page_create(jsonb_build_object('centre_id', v_shilaj, 'title', 'Knee pain? Walk again with Health1 (demo)', 'slug', 'knee-care-demo', 'template', 'specialty', 'language', 'en'));
  update crm.landing_page set campaign_id = v_camp, blocks = $j$[
    {"type":"hero","heading":"Knee pain? Walk again.","subheading":"See an orthopaedic doctor at Health1 Shilaj."},
    {"type":"text","heading":"How the visit goes","body":"The doctor asks about your pain and examines the knee.\nIf a test is needed, it is done in the same hospital.\nYou go home with a clear plan: exercises, medicines, or the talk about an operation."},
    {"type":"faq","heading":"Common questions","items":["Does every knee pain need an operation? | No. The doctor examines you first and explains the choices.","What should I bring? | Old reports, X-rays and the list of your medicines.","Can my family come with me? | Yes, please bring somebody who helps you at home.","Do you take insurance? | Yes. Bring your card, the insurance desk checks it with you."]},
    {"type":"form","heading":"Book a visit"}]$j$::jsonb where id = v_page;
  begin perform crm.landing_page_set_status(v_page, 'published'); exception when others then null; end;

  -- 1. Enquiry from the landing page, tied to the campaign.
  j := crm.lead_add(jsonb_build_object('full_name', 'Meena Desai', 'mobile', '9000000301', 'centre_id', v_shilaj, 'source_code', 'LANDING_PAGE',
    'speciality_id', (select speciality_id from crm.consultant where id = v_mehta), 'concern', 'Right knee pain for 2 years, difficulty climbing stairs',
    'concern_type', 'surgical', 'payer_type', 'insurance', 'language', 'gu', 'city', 'Ahmedabad', 'kind', 'form', 'entry_point', 'public:landing:knee-care-demo'));
  v_lead := (j ->> 'lead_id')::uuid; select person_id into v_p from crm.lead where id = v_lead;
  update crm.lead set campaign_id = v_camp where id = v_lead;
  -- 2. Call centre spoke to her.
  perform crm.lead_log_call(v_lead, 'spoke', 'Explained the knee clinic; booked with Dr Mehta for Thursday');
  -- 3. Appointment booked.
  select slot_start into v_slot from crm.appointment_slots(v_mehta, v_shilaj, d0) where booked < capacity and slot_start > now() order by 1 limit 1;
  v_a1 := crm.appointment_book(v_p, v_lead, v_mehta, v_shilaj, v_slot, 'NEW', 'Knee pain, from Instagram');
  -- 4. Confirm call the day before.
  perform crm.appointment_confirm(v_a1, 'confirmed', 'Will come with her son');
  -- 5-6. OPD: registered, vitals, seen; MRI advised.
  perform crm.opd_check_in(v_a1); select id into v_v1 from crm.opd_visit where appointment_id = v_a1;
  perform crm.opd_step(v_v1, 'vitals_done'); perform crm.opd_step(v_v1, 'called_in');
  perform crm.opd_set_outcome(v_v1, 'INVESTIGATIONS', 'MRI right knee and blood tests; come back with reports', d0 + 4);
  begin perform crm.opd_step(v_v1, 'consult_ended'); exception when others then null; end;
  perform crm.opd_step(v_v1, 'billing_done'); perform crm.opd_step(v_v1, 'left');
  -- 7. Follow-up visit with the MRI: knee replacement advised.
  select slot_start into v_slot from crm.appointment_slots(v_mehta, v_shilaj, d0) where booked < capacity and slot_start > now() order by 1 offset 1 limit 1;
  v_a2 := crm.appointment_book(v_p, null, v_mehta, v_shilaj, v_slot, 'FOLLOW_UP', 'With MRI report');
  perform crm.opd_check_in(v_a2); select id into v_v2 from crm.opd_visit where appointment_id = v_a2;
  perform crm.opd_step(v_v2, 'vitals_done'); perform crm.opd_step(v_v2, 'called_in');
  perform crm.opd_set_outcome(v_v2, 'ADMISSION_ADVISED', 'MRI: grade 4 osteoarthritis right knee. Total knee replacement advised.', null);
  begin perform crm.opd_step(v_v2, 'consult_ended'); exception when others then null; end;
  perform crm.opd_step(v_v2, 'billing_done'); perform crm.opd_step(v_v2, 'left');
  -- 8. Surgery plan and estimate.
  select id into v_case from crm.admission_case where person_id = v_p order by created_at desc limit 1;
  perform crm.case_set_advice(v_case, jsonb_build_object('procedure_text', 'Total knee replacement, right', 'urgency', 'planned', 'expected_stay_days', '4',
    'room_type', 'Private', 'special_items', 'Knee implant', 'payer_type', 'insurance'));
  perform crm.estimate_share(v_case, jsonb_build_object('kind', 'package', 'lines', jsonb_build_array(jsonb_build_object('label', 'Total knee replacement package (private room)', 'amount_paise', '28500000')),
    'room_type', 'Private', 'payer_type', 'insurance', 'note', 'Implant included', 'tariff_package_id', ''));
  -- 9. Insurance pre-authorisation: sent and approved.
  j := to_jsonb(crm.insurance_request_create(jsonb_build_object('admission_case_id', v_case, 'kind', 'preauth', 'payer_id', (select id from crm.payer where name ilike 'Star Health%' limit 1),
    'tpa_name', '', 'requested_paise', '28500000', 'note', 'Policy 4/2026/STAR/88812')));
  select id into v_ins from crm.insurance_request where admission_case_id = v_case order by created_at desc limit 1;
  perform crm.insurance_request_update(v_ins, 'sent', jsonb_build_object('claim_ref', 'STAR-PA-77120'));
  perform crm.insurance_request_update(v_ins, 'decided', jsonb_build_object('outcome', 'approved', 'approved_paise', '28500000', 'note', 'Approved in full'));
  -- 10. Admission date booked; 11. called the day before.
  perform crm.case_book_date(v_case, d0);
  perform crm.preop_call(v_case, 'ready', 'Nil by mouth from midnight; bring policy card and MRI; report 7:30 am');
  -- 12. Admitted to a bed.
  perform crm.admission_arrive(v_case); select id into v_adm from crm.admission where admission_case_id = v_case;
  perform crm.admission_assign_bed(v_adm, (select id from crm.bed where code = 'GW-10' and centre_id = v_shilaj and deleted_at is null));
  perform crm.admission_ward_accept(v_adm);
  perform crm.stay_set_plan(v_adm, 'Surgery today; physiotherapy from day 1', d0 + 4);
  -- 13. Operation in Theatre 1.
  v_ot := crm.ot_book(jsonb_build_object('admission_id', v_adm, 'admission_case_id', v_case, 'theatre_id', (select id from crm.theatre where code = 'OT2' and centre_id = v_shilaj),
    'consultant_id', v_mehta, 'procedure_text', 'Total knee replacement, right', 'slot_start', (date_trunc('hour', now()) + interval '5 hours')::text, 'duration_minutes', '150',
    'anaesthetist', 'Dr S. Rao', 'equipment', 'Knee implant set', 'implant_ready', 'true', 'is_emergency', 'false'));
  foreach v_step in array array['sent_for', 'in_ot', 'anaesthesia', 'started', 'ended'] loop perform crm.ot_step(v_ot, v_step, null, null); end loop;
  perform crm.ot_step(v_ot, 'out', null, 'ward');
  -- 14. Went home.
  perform crm.round_record(v_adm, '{"doctor":5,"nursing":5,"room":5,"food":4,"billing":4}'::jsonb);
  perform crm.discharge_mark_fit(v_adm, 'routine');
  select id into v_dc from crm.discharge_case where admission_id = v_adm;
  for r in select id from crm.discharge_step where discharge_case_id = v_dc order by created_at loop perform crm.discharge_step_set(r.id, 'done', null); end loop;
  perform crm.discharge_complete(v_dc);
  -- 15. Follow-up calls on day 1 and day 3 done.
  for r in select id from crm.followup_task where person_id = v_p and deleted_at is null order by due_on, created_at limit 2 loop
    n := n + 1; perform crm.followup_log(r.id, 'fine', case when n = 1 then 'Pain controlled, walking with walker' else 'Wound dry, physiotherapy going well' end, null);
  end loop;

  -- Move the dates back so the story spans 30 days (India times).
  update crm.campaign set created_at = pg_temp.ts(d0 - 35, '09:00') where id = v_camp;
  update crm.lead set created_at = pg_temp.ts(d0 - 30, '10:05'), assigned_at = pg_temp.ts(d0 - 30, '10:06'), first_response_at = pg_temp.ts(d0 - 30, '10:20'), contacted_at = pg_temp.ts(d0 - 30, '10:20') where id = v_lead;
  update crm.person set created_at = pg_temp.ts(d0 - 30, '10:05') where id = v_p;
  update crm.appointment set created_at = pg_temp.ts(d0 - 30, '10:22'), slot_start = pg_temp.ts(d0 - 27, '10:30'), slot_end = pg_temp.ts(d0 - 27, '10:45'), confirmed_at = pg_temp.ts(d0 - 28, '11:00') where id = v_a1;
  update crm.opd_visit set visit_date = d0 - 27, created_at = pg_temp.ts(d0 - 27, '10:15'), arrived_at = pg_temp.ts(d0 - 27, '10:15'), vitals_at = pg_temp.ts(d0 - 27, '10:25'), called_at = pg_temp.ts(d0 - 27, '10:40'),
    consult_ended_at = pg_temp.ts(d0 - 27, '11:00'), outcome_at = pg_temp.ts(d0 - 27, '11:00'), billing_done_at = pg_temp.ts(d0 - 27, '11:10'), left_at = pg_temp.ts(d0 - 27, '11:20'), followup_on = d0 - 24 where id = v_v1;
  update crm.appointment set created_at = pg_temp.ts(d0 - 27, '11:15'), slot_start = pg_temp.ts(d0 - 24, '11:00'), slot_end = pg_temp.ts(d0 - 24, '11:15') where id = v_a2;
  update crm.opd_visit set visit_date = d0 - 24, created_at = pg_temp.ts(d0 - 24, '10:50'), arrived_at = pg_temp.ts(d0 - 24, '10:50'), vitals_at = pg_temp.ts(d0 - 24, '11:00'), called_at = pg_temp.ts(d0 - 24, '11:10'),
    consult_ended_at = pg_temp.ts(d0 - 24, '11:30'), outcome_at = pg_temp.ts(d0 - 24, '11:30'), billing_done_at = pg_temp.ts(d0 - 24, '11:40'), left_at = pg_temp.ts(d0 - 24, '11:45') where id = v_v2;
  update crm.admission_case set created_at = pg_temp.ts(d0 - 24, '11:30'), advised_at = pg_temp.ts(d0 - 24, '11:30'), planned_admission_on = d0 - 14, closed_at = case when closed_at is null then null else pg_temp.ts(d0 - 14, '08:00') end where id = v_case;
  update crm.insurance_request set created_at = pg_temp.ts(d0 - 24, '12:00'), sent_at = pg_temp.ts(d0 - 23, '10:00'), decided_at = pg_temp.ts(d0 - 21, '16:00') where id = v_ins;
  update crm.task t set created_at = pg_temp.ts(d0 - 15, '09:10'), started_at = pg_temp.ts(d0 - 15, '09:10'), due_at = pg_temp.ts(d0 - 15, '15:10'), completed_at = pg_temp.ts(d0 - 15, '17:00')
    from crm.task_type tt where tt.id = t.task_type_id and tt.code = 'PREOP_CALL' and t.subject_id = v_case;
  update crm.admission set created_at = pg_temp.ts(d0 - 14, '07:40'), arrived_at = pg_temp.ts(d0 - 14, '07:40'), admitted_at = pg_temp.ts(d0 - 14, '08:00'), ward_accepted_at = pg_temp.ts(d0 - 14, '08:20'),
    expected_discharge_on = d0 - 10, discharged_at = pg_temp.ts(d0 - 10, '12:00') where id = v_adm;
  update crm.ot_booking set slot_start = pg_temp.ts(d0 - 14, '10:00'), slot_end = pg_temp.ts(d0 - 14, '12:30'), sent_for_at = pg_temp.ts(d0 - 14, '09:40'), in_at = pg_temp.ts(d0 - 14, '10:05'), anaesthesia_at = pg_temp.ts(d0 - 14, '10:15'),
    started_at = pg_temp.ts(d0 - 14, '10:30'), ended_at = pg_temp.ts(d0 - 14, '12:30'), out_at = pg_temp.ts(d0 - 14, '12:45'), created_at = pg_temp.ts(d0 - 15, '16:00') where id = v_ot;
  update crm.discharge_case set created_at = pg_temp.ts(d0 - 10, '09:00'), planned_on = d0 - 10, fit_at = pg_temp.ts(d0 - 10, '09:00'), left_at = pg_temp.ts(d0 - 10, '12:00') where id = v_dc;
  update crm.followup_task set due_on = greatest(due_on - 10, case when done_at is null then d0 else due_on - 10 end), created_at = pg_temp.ts(d0 - 10, '12:00'), done_at = case when done_at is null then null when step_code ~* '1' or day_offset <= 1 then pg_temp.ts(d0 - 9, '11:00') else pg_temp.ts(d0 - 7, '11:30') end
    where person_id = v_p and deleted_at is null;
end $$;

-- Two more demo logins (PIN from the demo.pin setting): call centre and admission desk, for the confirm calls and the day-before-admission calls.
do $$ declare v_shilaj uuid := 'a7a61b81-4fb0-433b-a3d9-7b892ef5a5ea'; v_demo uuid; v_w uuid; v_tok text; r record; begin
  select id into v_demo from crm.staff where mobile = '+919000000090';
  for r in select * from (values ('Demo Call Centre', '+919000000095', 'call_centre_agent'), ('Demo Admission Desk', '+919000000096', 'admission_desk')) x(name, mobile, role) loop
    if exists (select 1 from crm.staff where mobile = r.mobile) then continue; end if;
    insert into crm.staff (centre_id, full_name, mobile, active, created_by) values (v_shilaj, r.name, r.mobile, true, v_demo) returning id into v_w;
    insert into crm.staff_role (staff_id, role_id, centre_id, active, created_by) select v_w, id, v_shilaj, true, v_demo from crm.role where code = r.role;
    v_tok := crm_private.issue_pin_link(v_w);
    perform crm_private.staff_set_pin(v_tok, current_setting('demo.pin'));
  end loop;
end $$;

-- The live walk-through patient: Kiran Shah, a fresh enquiry from the same landing page, nothing else done yet.
do $$ declare v_uid uuid; v_shilaj uuid := 'a7a61b81-4fb0-433b-a3d9-7b892ef5a5ea'; j jsonb; begin
  select auth_user_id into v_uid from crm.staff where mobile = '+919000000090';
  perform set_config('request.jwt.claims', json_build_object('sub', v_uid, 'role', 'authenticated')::text, true);
  j := crm.lead_add(jsonb_build_object('full_name', 'Kiran Shah', 'mobile', '9000000302', 'centre_id', v_shilaj, 'source_code', 'LANDING_PAGE',
    'speciality_id', (select speciality_id from crm.consultant where full_name = 'Dr Arjun Mehta (demo)' and deleted_at is null), 'concern', 'Left knee pain and swelling after a fall',
    'concern_type', 'surgical', 'payer_type', 'insurance', 'language', 'en', 'city', 'Ahmedabad', 'kind', 'form', 'entry_point', 'public:landing:knee-care-demo'));
  update crm.lead set campaign_id = (select id from crm.campaign where code = 'IG-KNEE-DEC26' and deleted_at is null) where id = (j ->> 'lead_id')::uuid;
end $$;
