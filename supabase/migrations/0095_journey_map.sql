-- One patient's whole journey on one page: from the first enquiry (with the campaign or landing page it came from) to the
-- last follow-up call. Each step shows when it happened and opens the screen where it was done.
-- Anyone who may open the patient (person.view; a doctor only for their own patients) sees that each step happened and
-- when; the screen decides which steps they can open, by their role.
-- Rollback: revoke execute on and remove crm.journey_map(uuid) and crm_private.journey_map_data(uuid).

create or replace function crm_private.journey_map_data(p_person uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  with
  l as (select l.id, l.created_at, l.first_response_at, l.contacted_at, s.name as source, c.name as campaign, c.kind as campaign_kind,
          (select lp.title from crm.landing_page lp where lp.campaign_id = c.id and lp.deleted_at is null order by lp.created_at limit 1) as page
        from crm.lead l left join crm.source s on s.id = l.source_id left join crm.campaign c on c.id = l.campaign_id
        where l.person_id = p_person and l.deleted_at is null order by l.created_at limit 1),
  ap as (select a.id, a.created_at, a.slot_start, a.status, a.confirmed_at, t.name as type_name, k.full_name as doctor,
           row_number() over (order by a.slot_start) as n
         from crm.appointment a left join crm.appointment_type t on t.id = a.appointment_type_id left join crm.consultant k on k.id = a.consultant_id
         where a.person_id = p_person and a.deleted_at is null and a.status <> 'cancelled'),
  v as (select v.id, v.arrived_at, v.called_at, v.consult_ended_at, v.outcome_at, v.token_no, o.name as outcome, v.followup_on,
          row_number() over (order by v.arrived_at) as n
        from crm.opd_visit v left join crm.visit_outcome o on o.id = v.outcome_id
        where v.person_id = p_person and v.deleted_at is null and v.arrived_at is not null),
  o as (select x.id, x.order_kind, x.test_name, x.created_at, x.reported_at, x.status from crm.order_status x where x.person_id = p_person and x.deleted_at is null order by x.created_at limit 1),
  k as (select k.id, k.advised_at, k.procedure_text, k.planned_admission_on, k.estimate_amount_paise, k.decision, k.closed_at from crm.admission_case k
        where k.person_id = p_person and k.deleted_at is null order by k.advised_at desc nulls last limit 1),
  ir as (select r.id, r.kind, r.status, r.sent_at, r.decided_at, r.approved_paise, r.created_at from crm.insurance_request r
         where r.person_id = p_person and r.deleted_at is null order by r.created_at limit 1),
  pc as (select t.completed_at, t.status from crm.task t join crm.task_type tt on tt.id = t.task_type_id
         where tt.code = 'PREOP_CALL' and t.person_id = p_person and t.deleted_at is null order by t.created_at desc limit 1),
  d as (select d.id, d.arrived_at, d.admitted_at, d.ward_accepted_at, d.discharged_at, d.status from crm.admission d
        where d.person_id = p_person and d.deleted_at is null order by d.created_at desc limit 1),
  ot as (select b.id, b.slot_start, b.in_at, b.started_at, b.ended_at, b.out_at, b.procedure_text, b.status from crm.ot_booking b
         where b.person_id = p_person and b.deleted_at is null and b.status <> 'cancelled' order by b.slot_start desc limit 1),
  dc as (select x.id, x.fit_at, x.left_at, x.status from crm.discharge_case x where x.person_id = p_person and x.deleted_at is null order by x.created_at desc limit 1),
  fu as (select count(*) as total, count(*) filter (where f.done_at is not null) as done, min(f.due_on) filter (where f.done_at is null) as next_due,
           max(f.done_at) as last_done
         from crm.followup_task f where f.person_id = p_person and f.deleted_at is null)
  select jsonb_build_array(
    jsonb_build_object('key', 'enquiry', 'label', 'Saw us and enquired', 'at', (select created_at from l),
      'detail', (select concat_ws(' · ', source, case when campaign is not null then 'campaign: ' || campaign end, case when page is not null then 'landing page: ' || page end) from l),
      'href', (select '/leads/' || id from l)),
    jsonb_build_object('key', 'first_call', 'label', 'Call centre spoke to them', 'at', (select coalesce(contacted_at, first_response_at) from l), 'href', (select '/leads/' || id from l)),
    jsonb_build_object('key', 'booked', 'label', 'Appointment booked', 'at', (select created_at from ap where n = 1),
      'detail', (select concat_ws(' · ', type_name, doctor, to_char(slot_start at time zone 'Asia/Kolkata', 'DD Mon, HH12:MI am')) from ap where n = 1), 'href', (select '/appointments/' || id from ap where n = 1)),
    jsonb_build_object('key', 'confirmed', 'label', 'Confirm call the day before', 'at', (select confirmed_at from ap where n = 1), 'href', (select '/appointments/' || id from ap where n = 1)),
    jsonb_build_object('key', 'arrived', 'label', 'Came to OPD and registered', 'at', (select arrived_at from v where n = 1),
      'detail', (select 'token ' || token_no from v where n = 1), 'href', (select '/opd/' || id from v where n = 1)),
    jsonb_build_object('key', 'consult', 'label', 'Seen by the doctor', 'at', (select coalesce(consult_ended_at, outcome_at, called_at) from v where n = 1),
      'detail', (select outcome from v where n = 1), 'href', (select '/opd/' || id from v where n = 1)),
    -- Tests: a lab or radiology order, or "Tests advised" at an OPD visit (outpatient tests are advised, not ordered here).
    jsonb_build_object('key', 'tests', 'label', 'Tests and imaging', 'at', coalesce((select created_at from o), (select v2.outcome_at from crm.opd_visit v2 join crm.visit_outcome vo on vo.id = v2.outcome_id where v2.person_id = p_person and v2.deleted_at is null and vo.code = 'INVESTIGATIONS' order by v2.outcome_at limit 1)),
      'detail', coalesce((select concat_ws(' · ', test_name, case when reported_at is not null then 'report ready' else status end) from o), (select v2.outcome_note from crm.opd_visit v2 join crm.visit_outcome vo on vo.id = v2.outcome_id where v2.person_id = p_person and v2.deleted_at is null and vo.code = 'INVESTIGATIONS' order by v2.outcome_at limit 1)),
      'href', coalesce(case when exists (select 1 from o) then '/diagnostics' end, (select '/opd/' || v2.id from crm.opd_visit v2 join crm.visit_outcome vo on vo.id = v2.outcome_id where v2.person_id = p_person and v2.deleted_at is null and vo.code = 'INVESTIGATIONS' order by v2.outcome_at limit 1))),
    jsonb_build_object('key', 'followup_visit', 'label', 'Follow-up visit', 'at', coalesce((select arrived_at from v where n = 2), (select created_at from ap where n = 2)),
      'detail', (select concat_ws(' · ', doctor, to_char(slot_start at time zone 'Asia/Kolkata', 'DD Mon')) from ap where n = 2),
      'href', coalesce((select '/opd/' || id from v where n = 2), (select '/appointments/' || id from ap where n = 2))),
    jsonb_build_object('key', 'surgery_plan', 'label', 'Surgery planned and estimate shared', 'at', (select advised_at from k),
      'detail', (select concat_ws(' · ', procedure_text, case when planned_admission_on is not null then 'admission ' || to_char(planned_admission_on, 'DD Mon') end) from k), 'href', (select '/cases/' || id from k)),
    jsonb_build_object('key', 'insurance', 'label', 'Insurance pre-approval', 'at', (select coalesce(decided_at, sent_at, created_at) from ir),
      'detail', (select replace(status, '_', ' ') from ir), 'href', (select '/cashless/' || id from ir)),
    jsonb_build_object('key', 'preop_call', 'label', 'Called the day before admission', 'at', (select completed_at from pc where status = 'done'), 'href', (select '/cases/' || id from k)),
    jsonb_build_object('key', 'admitted', 'label', 'Admitted to a bed', 'at', (select coalesce(admitted_at, arrived_at) from d), 'href', (select '/inpatients/' || id from d)),
    jsonb_build_object('key', 'ot', 'label', 'Operation', 'at', (select coalesce(out_at, ended_at, started_at, in_at) from ot),
      'detail', (select concat_ws(' · ', procedure_text, to_char(slot_start at time zone 'Asia/Kolkata', 'DD Mon, HH12:MI am')) from ot), 'href', case when exists (select 1 from ot) then '/ot' end),
    jsonb_build_object('key', 'discharge', 'label', 'Went home', 'at', coalesce((select left_at from dc), (select discharged_at from d)),
      'href', coalesce((select '/discharge/' || id from dc), (select '/inpatients/' || id from d))),
    jsonb_build_object('key', 'followup', 'label', 'Follow-up calls after going home', 'at', (select last_done from fu),
      'detail', (select case when total = 0 then null else done || ' of ' || total || ' done' || coalesce(', next due ' || to_char(next_due, 'DD Mon'), '') end from fu), 'href', (select '/followups/' || f.id from crm.followup_task f where f.person_id = p_person and f.deleted_at is null order by (f.done_at is null) desc, f.due_on limit 1))
  )
$$;
revoke execute on function crm_private.journey_map_data(uuid) from public, anon, authenticated;

create or replace function crm.journey_map(p_person uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $f$
declare pe crm.person;
begin
  select * into pe from crm.person where id = p_person and deleted_at is null;
  if pe.id is null then return null; end if;
  -- Same rule as the patient's own page: the person.view right, and for a doctor only their own patients. The page logs the read.
  if not crm_private.can('person.view', pe.centre_id) and not crm_private.can_any('person.view') then return null; end if;
  if crm_private.own_consultant_id() is not null and not exists (select 1 from crm_private.own_patient_ids() x where x = pe.id) then return null; end if;
  return crm_private.journey_map_data(p_person);
end $f$;
revoke execute on function crm.journey_map(uuid) from public, anon;
grant execute on function crm.journey_map(uuid) to authenticated, service_role;
