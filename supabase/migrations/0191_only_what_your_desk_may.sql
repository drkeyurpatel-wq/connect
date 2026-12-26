-- 0191: what the independent review of 26 Dec 2026 found, closed. Most of it was there before the new screens, so it also protects the site that is live today.
--   1. Staff accounts. Whoever manages the staff of one hospital could write every column of crm.staff through the API, also the one that says which sign-in belongs to which person. With it a unit head could
--      take over the account of the CMD. Now only the columns of the settings form can be written, and nobody changes the account, or makes a PIN link, of somebody who also works at a hospital that is not
--      theirs, or for all hospitals. That is done by the app admin or the CMD.
--   2. The history of a patient (crm.timeline, crm.timeline_milestones) asked only for the hospital, not for the right to see patients. A gate guard could read it. Each step now needs the right of the screen it
--      came from, and only the words that the history shows are given out: no notes, no purpose of a session.
--   3. crm.journey_map (the old journey page) showed the steps of all hospitals. Now only those where the reader may see patients, and details only with the right of that area.
--   4. An emergency that is announced closed the enquiry whose id was sent along, also one of another hospital and another patient. Now the patient's own, or one that this desk works on.
--   5. A death could be written down for any patient of any hospital, and cancels everything that was planned. Now only where the patient is known, or by a manager of all hospitals. When it was a mistake, what
--      was cancelled comes back, and the desk is told what has to be booked again.
--   6. The number and address for care at home, and the number of a person who complains: only for those who may see numbers, or who do that work.
--   7. The raw log (crm.event, crm.audit_log) is no longer read through the API. Managers read it on a screen of its own, crm.audit_look, where amounts are left out for a role that may not see amounts.
--   8. A visitor pass that has ended no longer says where the patient lies.
-- Touches nothing in public. Changes no table.
-- Rollback: grant select on crm.event, its months and crm.audit_log, and insert, update on crm.staff, to authenticated; the functions, the policy staff_change and the two views as they stand after 0190.

-- 1. Staff accounts
create or replace function crm_private.staff_may_change(p_staff uuid)
returns boolean language sql stable security definer set search_path to ''
as $$
  select crm_private.can('staff.manage', null) or not exists (
    select 1 from crm.staff_role sr join crm.role r on r.id = sr.role_id
    where sr.staff_id = p_staff and sr.active and sr.deleted_at is null
      and (sr.centre_id is null or r.scope = 'group' or not crm_private.can('staff.manage', sr.centre_id)))
$$;
create or replace function crm.staff_may_change(p_staff uuid)
returns boolean language sql stable set search_path to ''
as $$ select crm_private.staff_may_change(p_staff) and crm_private.can('staff.manage', (select s.centre_id from crm.staff s where s.id = p_staff)) $$;
revoke all on function crm_private.staff_may_change(uuid), crm.staff_may_change(uuid) from public, anon;
grant execute on function crm_private.staff_may_change(uuid), crm.staff_may_change(uuid) to authenticated, service_role;

alter policy staff_change on crm.staff
  using (crm_private.can('staff.manage', centre_id) and crm_private.staff_may_change(id))
  with check (crm_private.can('staff.manage', centre_id) and crm_private.staff_may_change(id));
revoke insert, update on crm.staff from authenticated;
grant insert (centre_id, full_name, mobile, email, preferred_language, active, hrms_employee_id, telephony_agent_ref) on crm.staff to authenticated;
grant update (centre_id, full_name, mobile, email, preferred_language, active, hrms_employee_id, telephony_agent_ref) on crm.staff to authenticated;

create or replace function crm_private.staff_issue_pin_link(p_staff uuid)
returns text language plpgsql security definer set search_path to ''
as $$
declare v_centre uuid;
begin
  select centre_id into v_centre from crm.staff where id = p_staff;
  if not crm_private.can('staff.manage', v_centre) then
    raise exception 'You are not allowed to reset a PIN' using errcode = 'insufficient_privilege';
  end if;
  if not crm_private.staff_may_change(p_staff) then
    raise exception 'This person also works at another hospital, or for all of them. The app admin or the CMD makes the link.' using errcode = 'insufficient_privilege';
  end if;
  return crm_private.issue_pin_link(p_staff);
end $$;

-- 2. The history of a patient
create or replace function crm_private.event_rights(p_name text)
returns text[] language sql immutable set search_path to ''
as $$
  select case
    when p_name ~ '^(lead|call|touch|camp|referral)\.' then array['lead.view']
    when p_name ~ '^whatsapp\.' then array['inbox.view']
    when p_name ~ '^(appointment|teleconsult|health_check)\.' then array['appointment.view']
    when p_name ~ '^(opd|visit|investigation|consultant\.callback)' then array['opd.view']
    when p_name ~ '^order\.' then array['order.view', 'opd.view']
    when p_name ~ '^(admission\.case|admission\.date|admission_case|preadmission|checklist|counselling|decision|estimate|discount)' then array['case.view']
    when p_name ~ '^insurance\.' then array['cashless.view']
    when p_name ~ '^ot\.' then array['ot.view']
    when p_name ~ '^emergency\.' then array['bed.view', 'lead.view']
    when p_name ~ '^(admission|patient|bed|ward|round|daily_plan|expected_discharge|flag|cross_consult|discharge|service_request|visitor|family|readmission)' then array['bed.view']
    when p_name ~ '^(followup|home_care|recall|outcome)\.' then array['followup.view']
    when p_name ~ '^(grievance|complaint)\.' then array['grievance.view']
    when p_name ~ '^(survey|feedback|review|service_recovery)\.' then array['survey.view']
    when p_name ~ '^daycare\.' then array['daycare.view']
    when p_name ~ '^second_opinion\.' then array['opinion.view']
    when p_name ~ '^(document|education)\.' then array['documents.view']
    when p_name ~ '^loyalty\.' then array['loyalty.view']
    else array['person.view'] end
$$;
-- Only what the history shows: codes, days and numbers. Nothing that somebody typed, and no amount.
create or replace function crm_private.event_words(p_name text, p_payload jsonb)
returns jsonb language sql immutable set search_path to ''
as $$
  select coalesce((select jsonb_object_agg(e.k, e.v) from jsonb_each(coalesce(p_payload, '{}'::jsonb)) as e(k, v)
    where e.k in ('entry_point', 'to_stage_code', 'step_code', 'group_code', 'channel', 'disposition_code', 'score', 'day_offset', 'reason_code', 'source_code', 'slot_start', 'to_slot_start', 'token_no',
                  'walk_in', 'outcome_code', 'expected_at', 'how', 'decision', 'on', 'in_time')
      or (e.k = 'purpose' and p_name like 'consent.%')), '{}'::jsonb)
$$;
create or replace function crm_private.timeline_rows(p_person uuid, p_subject_type text, p_subject_id uuid, p_limit integer)
returns table (id uuid, name text, occurred_at timestamp with time zone, payload jsonb, is_override boolean, override_reason text)
language plpgsql stable security definer set search_path to ''
as $$
declare v_at uuid[] := crm_private.centres_with('person.view');
begin
  if crm_private.current_staff_id() is null then
    raise exception 'Sign in first' using errcode = 'insufficient_privilege';
  end if;
  if p_person is null and (p_subject_type is null or p_subject_id is null) then
    raise exception 'Give a person or a subject' using errcode = '22023';
  end if;
  return query
    with ev as materialized (select e.* from crm.event e
      where (p_person is null or e.person_id = p_person) and (p_subject_type is null or e.subject_type = p_subject_type) and (p_subject_id is null or e.subject_id = p_subject_id)
        and e.centre_id = any (v_at) and crm_private.is_own_patient(e.person_id)),
    may as (select k.name, k.centre_id from (select distinct x.name, x.centre_id from ev x) k where exists (select 1 from unnest(crm_private.event_rights(k.name)) r where crm_private.can(r, k.centre_id)))
    select e.id, e.name, e.occurred_at, crm_private.event_words(e.name, e.payload), e.is_override, e.override_reason
    from ev e join may on may.name = e.name and may.centre_id = e.centre_id
    order by e.occurred_at desc
    limit least(greatest(coalesce(p_limit, 100), 1), 200);
end $$;
create or replace function crm_private.timeline_milestone_rows(p_person uuid, p_limit integer)
returns table (id uuid, name text, occurred_at timestamp with time zone, payload jsonb, is_override boolean, override_reason text)
language plpgsql stable security definer set search_path to ''
as $$
declare v_at uuid[] := crm_private.centres_with('person.view');
begin
  if crm_private.current_staff_id() is null then
    raise exception 'Sign in first' using errcode = 'insufficient_privilege';
  end if;
  return query
    with ev as materialized (select e.* from crm.event e
      where e.person_id = p_person
        and e.name not like 'task.%' and e.name not like 'target.%' and e.name not like 'notification.%' and e.name not like 'escalation.%'
        and e.name not in ('discharge.step.started', 'journey.started', 'journey.ended', 'lead.scored', 'touch.recorded', 'checklist.started')
        and e.centre_id = any (v_at) and crm_private.is_own_patient(e.person_id)),
    may as (select k.name, k.centre_id from (select distinct x.name, x.centre_id from ev x) k where exists (select 1 from unnest(crm_private.event_rights(k.name)) r where crm_private.can(r, k.centre_id)))
    select e.id, e.name, e.occurred_at, crm_private.event_words(e.name, e.payload), e.is_override, e.override_reason
    from ev e join may on may.name = e.name and may.centre_id = e.centre_id
    order by e.occurred_at desc
    limit least(greatest(coalesce(p_limit, 100), 1), 200);
end $$;
revoke all on function crm_private.event_rights(text), crm_private.event_words(text, jsonb) from public, anon;
grant execute on function crm_private.event_rights(text), crm_private.event_words(text, jsonb) to authenticated, service_role;

-- 3. The old journey page: only the hospitals where the reader may see patients, details only with the right of that area
create or replace function crm_private.journey_map_data(p_person uuid)
returns jsonb language sql stable security definer set search_path to ''
as $$
  with
  at as materialized (select crm_private.centres_with('person.view') as ids, crm_private.centres_with('lead.view') as lead, crm_private.centres_with('opd.view') as opd, crm_private.centres_with('order.view') || crm_private.centres_with('opd.view') as test,
    crm_private.centres_with('case.view') as kase, crm_private.centres_with('cashless.view') as ins, crm_private.centres_with('ot.view') as ot),
  l as (select l.id, l.centre_id, l.created_at, l.first_response_at, l.contacted_at, s.name as source, c.name as campaign,
          (select lp.title from crm.landing_page lp where lp.campaign_id = c.id and lp.deleted_at is null order by lp.created_at limit 1) as page
        from crm.lead l left join crm.source s on s.id = l.source_id left join crm.campaign c on c.id = l.campaign_id
        where l.person_id = p_person and l.deleted_at is null and l.centre_id = any ((select ids from at)::uuid[]) order by l.created_at limit 1),
  ap as (select a.id, a.created_at, a.slot_start, a.confirmed_at, t.name as type_name, k.full_name as doctor, row_number() over (order by a.slot_start) as n
         from crm.appointment a left join crm.appointment_type t on t.id = a.appointment_type_id left join crm.consultant k on k.id = a.consultant_id
         where a.person_id = p_person and a.deleted_at is null and a.status <> 'cancelled' and a.centre_id = any ((select ids from at)::uuid[])),
  v as (select v.id, v.centre_id, v.arrived_at, v.called_at, v.consult_ended_at, v.outcome_at, v.token_no, o.name as outcome, o.code as outcome_code, v.outcome_note, row_number() over (order by v.arrived_at) as n
        from crm.opd_visit v left join crm.visit_outcome o on o.id = v.outcome_id
        where v.person_id = p_person and v.deleted_at is null and v.arrived_at is not null and v.centre_id = any ((select ids from at)::uuid[])),
  o as (select x.id, x.centre_id, x.test_name, x.created_at, x.reported_at, x.status from crm.care_order x where x.person_id = p_person and x.deleted_at is null and x.centre_id = any ((select ids from at)::uuid[]) order by x.created_at limit 1),
  k as (select k.id, k.centre_id, k.advised_at, k.procedure_text, k.planned_admission_on from crm.admission_case k
        where k.person_id = p_person and k.deleted_at is null and k.centre_id = any ((select ids from at)::uuid[]) order by k.advised_at desc nulls last limit 1),
  ir as (select r.id, r.centre_id, r.status, r.sent_at, r.decided_at, r.created_at from crm.insurance_request r
         where r.person_id = p_person and r.deleted_at is null and r.centre_id = any ((select ids from at)::uuid[]) order by r.created_at limit 1),
  pc as (select t.completed_at, t.status from crm.task t join crm.task_type tt on tt.id = t.task_type_id
         where tt.code = 'PREOP_CALL' and t.person_id = p_person and t.deleted_at is null and t.centre_id = any ((select ids from at)::uuid[]) order by t.created_at desc limit 1),
  d as (select d.id, d.arrived_at, d.admitted_at, d.discharged_at from crm.admission d
        where d.person_id = p_person and d.deleted_at is null and d.centre_id = any ((select ids from at)::uuid[]) order by d.created_at desc limit 1),
  ot as (select b.id, b.centre_id, b.slot_start, b.in_at, b.started_at, b.ended_at, b.out_at, b.procedure_text from crm.ot_booking b
         where b.person_id = p_person and b.deleted_at is null and b.status <> 'cancelled' and b.centre_id = any ((select ids from at)::uuid[]) order by b.slot_start desc limit 1),
  dc as (select x.id, x.left_at from crm.discharge_case x where x.person_id = p_person and x.deleted_at is null and x.centre_id = any ((select ids from at)::uuid[]) order by x.created_at desc limit 1),
  fu as (select count(*) as total, count(*) filter (where f.done_at is not null) as done, min(f.due_on) filter (where f.done_at is null) as next_due, max(f.done_at) as last_done
         from crm.followup_task f where f.person_id = p_person and f.deleted_at is null and f.centre_id = any ((select ids from at)::uuid[])),
  adv as (select v.id, v.outcome_at, case when v.centre_id = any ((select test from at)::uuid[]) then v.outcome_note end as note from v where v.outcome_code = 'INVESTIGATIONS' order by v.outcome_at limit 1)
  select jsonb_build_array(
    jsonb_build_object('key', 'enquiry', 'label', 'Saw us and enquired', 'at', (select created_at from l),
      'detail', (select concat_ws(' · ', source, case when campaign is not null then 'campaign: ' || campaign end, case when page is not null then 'landing page: ' || page end) from l where l.centre_id = any ((select lead from at)::uuid[])),
      'href', (select '/leads/' || id from l)),
    jsonb_build_object('key', 'first_call', 'label', 'Call centre spoke to them', 'at', (select coalesce(contacted_at, first_response_at) from l), 'href', (select '/leads/' || id from l)),
    jsonb_build_object('key', 'booked', 'label', 'Appointment booked', 'at', (select created_at from ap where n = 1),
      'detail', (select concat_ws(' · ', type_name, doctor, to_char(slot_start at time zone 'Asia/Kolkata', 'DD Mon, HH12:MI am')) from ap where n = 1), 'href', (select '/appointments/' || id from ap where n = 1)),
    jsonb_build_object('key', 'confirmed', 'label', 'Confirm call the day before', 'at', (select confirmed_at from ap where n = 1), 'href', (select '/appointments/' || id from ap where n = 1)),
    jsonb_build_object('key', 'arrived', 'label', 'Came to OPD and registered', 'at', (select arrived_at from v where n = 1),
      'detail', (select 'token ' || token_no from v where n = 1), 'href', (select '/opd/' || id from v where n = 1)),
    jsonb_build_object('key', 'consult', 'label', 'Seen by the doctor', 'at', (select coalesce(consult_ended_at, outcome_at, called_at) from v where n = 1),
      'detail', (select outcome from v where n = 1 and v.centre_id = any ((select opd from at)::uuid[])), 'href', (select '/opd/' || id from v where n = 1)),
    jsonb_build_object('key', 'tests', 'label', 'Tests and imaging', 'at', coalesce((select created_at from o), (select outcome_at from adv)),
      'detail', coalesce((select concat_ws(' · ', test_name, case when reported_at is not null then 'report ready' else status end) from o where o.centre_id = any ((select test from at)::uuid[])), (select note from adv)),
      'href', coalesce(case when exists (select 1 from o) then '/diagnostics' end, (select '/opd/' || id from adv))),
    jsonb_build_object('key', 'followup_visit', 'label', 'Follow-up visit', 'at', coalesce((select arrived_at from v where n = 2), (select created_at from ap where n = 2)),
      'detail', (select concat_ws(' · ', doctor, to_char(slot_start at time zone 'Asia/Kolkata', 'DD Mon')) from ap where n = 2),
      'href', coalesce((select '/opd/' || id from v where n = 2), (select '/appointments/' || id from ap where n = 2))),
    jsonb_build_object('key', 'surgery_plan', 'label', 'Surgery planned and estimate shared', 'at', (select advised_at from k),
      'detail', (select concat_ws(' · ', procedure_text, case when planned_admission_on is not null then 'admission ' || to_char(planned_admission_on, 'DD Mon') end) from k where k.centre_id = any ((select kase from at)::uuid[])), 'href', (select '/cases/' || id from k)),
    jsonb_build_object('key', 'insurance', 'label', 'Insurance pre-approval', 'at', (select coalesce(decided_at, sent_at, created_at) from ir),
      'detail', (select replace(status, '_', ' ') from ir where ir.centre_id = any ((select ins from at)::uuid[])), 'href', (select '/cashless/' || id from ir)),
    jsonb_build_object('key', 'preop_call', 'label', 'Called the day before admission', 'at', (select completed_at from pc where status = 'done'), 'href', (select '/cases/' || id from k)),
    jsonb_build_object('key', 'admitted', 'label', 'Admitted to a bed', 'at', (select coalesce(admitted_at, arrived_at) from d), 'href', (select '/inpatients/' || id from d)),
    jsonb_build_object('key', 'ot', 'label', 'Operation', 'at', (select coalesce(out_at, ended_at, started_at, in_at) from ot),
      'detail', (select concat_ws(' · ', procedure_text, to_char(slot_start at time zone 'Asia/Kolkata', 'DD Mon, HH12:MI am')) from ot where ot.centre_id = any ((select ot from at)::uuid[])), 'href', case when exists (select 1 from ot) then '/ot' end),
    jsonb_build_object('key', 'discharge', 'label', 'Went home', 'at', coalesce((select left_at from dc), (select discharged_at from d)),
      'href', coalesce((select '/discharge/' || id from dc), (select '/inpatients/' || id from d))),
    jsonb_build_object('key', 'followup', 'label', 'Follow-up calls after going home', 'at', (select last_done from fu),
      'detail', (select case when total = 0 then null else done || ' of ' || total || ' done' || coalesce(', next due ' || to_char(next_due, 'DD Mon'), '') end from fu),
      'href', (select '/followups/' || f.id from crm.followup_task f where f.person_id = p_person and f.deleted_at is null and f.centre_id = any ((select ids from at)::uuid[]) order by (f.done_at is null) desc, f.due_on limit 1))
  )
$$;

-- 4. An emergency that is announced closes only the patient's own enquiry, or one that this desk works on
select crm_private.put_in('crm_private.emergency_announce(jsonb)', 'where l.id = v_lead and l.deleted_at is null', array[
  'v_lead := coalesce(v_lead, (select l.id from crm.lead l',
  'v_lead := coalesce((select l.id from crm.lead l where l.id = v_lead and l.deleted_at is null and (l.person_id = o.id or crm_private.can(''lead.work'', l.centre_id))), (select l.id from crm.lead l']);

-- 5. A death: where the patient is known, or by a manager of all hospitals
create or replace function crm_private.person_at(p_person uuid, p_centres uuid[])
returns boolean language sql stable security definer set search_path to ''
as $$
  select exists (select 1 from crm.person x where x.id = p_person and x.centre_id = any (p_centres))
    or exists (select 1 from crm.lead x where x.person_id = p_person and x.deleted_at is null and x.centre_id = any (p_centres))
    or exists (select 1 from crm.appointment x where x.person_id = p_person and x.deleted_at is null and x.centre_id = any (p_centres))
    or exists (select 1 from crm.opd_visit x where x.person_id = p_person and x.deleted_at is null and x.centre_id = any (p_centres))
    or exists (select 1 from crm.admission_case x where x.person_id = p_person and x.deleted_at is null and x.centre_id = any (p_centres))
    or exists (select 1 from crm.admission x where x.person_id = p_person and x.deleted_at is null and x.centre_id = any (p_centres))
    or exists (select 1 from crm.followup_task x where x.person_id = p_person and x.deleted_at is null and x.centre_id = any (p_centres))
    or exists (select 1 from crm.daycare_session x where x.person_id = p_person and x.deleted_at is null and x.centre_id = any (p_centres))
    or exists (select 1 from crm.health_check x where x.person_id = p_person and x.deleted_at is null and x.centre_id = any (p_centres))
    or exists (select 1 from crm.emergency_coming x where x.person_id = p_person and x.deleted_at is null and x.centre_id = any (p_centres))
    or exists (select 1 from crm.care_order x where x.person_id = p_person and x.deleted_at is null and x.centre_id = any (p_centres))
    or exists (select 1 from crm.second_opinion x where x.person_id = p_person and x.deleted_at is null and x.centre_id = any (p_centres))
$$;
revoke all on function crm_private.person_at(uuid, uuid[]) from public, anon, authenticated;
grant execute on function crm_private.person_at(uuid, uuid[]) to service_role;

select crm_private.put_in('crm_private.person_died_save(uuid, date)', 'person_at', array[
  '  if p.died_on is not null then return; end if;',
  '  if not crm_private.person_at(p.id, crm_private.centres_with(''person.edit'') || crm_private.centres_with(''discharge.mark'') || crm_private.centres_with(''opd.outcome'')) then
    raise exception ''This patient is not known at your hospital. Tell the hospital that treats the patient, or the CMD.'' using errcode = ''insufficient_privilege'';
  end if;
  if p.died_on is not null then return; end if;']);

-- It was a mistake: what the death cancelled comes back, and each desk is told what has to be booked again.
create or replace function crm_private.person_back(p_person uuid, p_since timestamptz)
returns void language plpgsql security definer set search_path to ''
as $$
declare x record; v_why constant text := 'Recorded as died by mistake'; v_note constant text := 'The patient has died'; v_from timestamptz := p_since - interval '1 minute'; v_to timestamptz := p_since + interval '1 minute';
begin
  for x in select a.* from crm.appointment a join crm.lost_reason r on r.id = a.cancel_reason_id and r.code = 'APPT_DIED'
      where a.person_id = p_person and a.status = 'cancelled' and a.deleted_at is null and a.cancelled_at between v_from and v_to and a.slot_start > now() loop
    perform crm_private.new_task('NO_SHOW_CALLBACK', x.centre_id, p_person, 'appointment', x.id, v_why || ': book the appointment again');
  end loop;
  for x in select l.* from crm.lead l join crm.lost_reason r on r.id = l.lost_reason_id and r.code = 'DIED' where l.person_id = p_person and l.deleted_at is null and l.closed_at between v_from and v_to loop
    update crm.lead set closed_at = null, lost_reason_id = null where id = x.id;
    perform crm_private.new_task('LEAD_CALLBACK', x.centre_id, p_person, 'lead', x.id, v_why || ': call back');
  end loop;
  for x in select c.* from crm.admission_case c join crm.lost_reason r on r.id = c.lost_reason_id and r.code = 'CASE_DIED' where c.person_id = p_person and c.deleted_at is null and c.closed_at between v_from and v_to loop
    -- The theatre, the bed and the insurer were let go: the family and the counsellor fix the day again.
    update crm.admission_case set closed_at = null, lost_reason_id = null, planned_admission_on = null where id = x.id;
    if x.planned_admission_on is not null then perform crm_private.new_task('SURGERY_REDATE', x.centre_id, p_person, 'admission_case', x.id, v_why || ': fix the date again', null, x.counsellor_staff_id);
    else perform crm_private.case_schedule_follow_up(x.id); end if;
  end loop;
  for x in select s.* from crm.daycare_session s where s.person_id = p_person and s.status = 'cancelled' and s.deleted_at is null and s.updated_at between v_from and v_to and s.starts_at > now() order by s.starts_at loop
    perform crm_private.new_task('DAYCARE_MISSED', x.centre_id, p_person, 'daycare_session', x.id, v_why || ': book the session again');
  end loop;
  for x in select h.* from crm.health_check h where h.person_id = p_person and h.status = 'cancelled' and h.deleted_at is null and h.updated_at between v_from and v_to and h.booked_for >= crm_private.today_ist() loop
    perform crm_private.new_task('HC_MISSED', x.centre_id, p_person, 'health_check', x.id, v_why || ': book the health check again');
  end loop;
  update crm.followup_task set status = 'due', note = case when note = v_note then null else note end where person_id = p_person and status = 'cancelled' and deleted_at is null and updated_at between v_from and v_to;
  update crm.home_care_request set status = case when accepted_at is null then 'requested' else 'active' end, cancel_reason = null where person_id = p_person and status = 'cancelled' and cancel_reason = v_note and deleted_at is null and updated_at between v_from and v_to;
  update crm.home_care_visit set status = 'planned', note = case when note = v_note then null else note end where person_id = p_person and status = 'cancelled' and deleted_at is null and updated_at between v_from and v_to and visit_on >= crm_private.today_ist();
  for x in select r.* from crm.home_care_request r where r.person_id = p_person and r.status = 'requested' and r.deleted_at is null loop
    perform crm_private.new_task('HOMECARE_ACCEPT', x.centre_id, p_person, 'home_care_request', x.id);
  end loop;
  update crm.care_order set status = 'advised', closed_at = null where person_id = p_person and status = 'cancelled' and deleted_at is null and closed_at between v_from and v_to;
  for x in update crm.second_opinion set status = case when opinion_at is not null then 'opinion_given' when consultant_id is not null then 'with_doctor' else 'received' end, cancel_note = null
      where person_id = p_person and status = 'cancelled' and cancel_note = v_note and deleted_at is null and updated_at between v_from and v_to returning * loop
    perform crm_private.new_task(case x.status when 'opinion_given' then 'SO_SHARE' when 'with_doctor' then 'SO_OPINION' else 'SO_ASSIGN' end, x.centre_id, p_person, 'second_opinion', x.id, null, null,
      case when x.status = 'with_doctor' then (select c.staff_id from crm.consultant c where c.id = x.consultant_id) end);
  end loop;
end $$;
revoke all on function crm_private.person_back(uuid, timestamptz) from public, anon, authenticated;
grant execute on function crm_private.person_back(uuid, timestamptz) to service_role;

select crm_private.put_in('crm_private.person_alive(uuid)', 'person_back', array[
  '  perform crm_private.write_event(''person.updated''',
  '  perform crm_private.person_back(p.id, (select max(e.occurred_at) from crm.event e where e.person_id = p.id and e.name = ''person.died''));
  perform crm_private.write_event(''person.updated''']);

-- 6. Numbers and addresses only for those who may see numbers, or who do that work
create or replace function crm_private.numbers_at(p_or text)
returns uuid[] language sql stable security definer set search_path to ''
as $$ select crm_private.centres_with('contact.view') || crm_private.centres_with(p_or) $$;
-- Read only through the two views below, which decide per row whose patient it is.
create or replace function crm_private.home_care_contact(p_request uuid, p_what text)
returns text language plpgsql stable security definer set search_path to ''
as $$
declare v_centre uuid; v_mobile text; v_address text;
begin
  select r.centre_id, r.contact_mobile, r.address into v_centre, v_mobile, v_address from crm.home_care_request r where r.id = p_request;
  if not (crm_private.can('contact.view', v_centre) or crm_private.can('followup.work', v_centre)) then return null; end if;
  return case p_what when 'mobile' then v_mobile else v_address end;
end $$;
create or replace function crm_private.grievance_phone(p_grievance uuid)
returns text language plpgsql stable security definer set search_path to ''
as $$
declare v_centre uuid; v_phone text;
begin
  select g.centre_id, g.complainant_phone into v_centre, v_phone from crm.grievance g where g.id = p_grievance;
  return case when v_phone is not null and (crm_private.can('contact.view', v_centre) or crm_private.can('grievance.manage', v_centre)) then v_phone end;
end $$;
revoke all on function crm_private.numbers_at(text), crm_private.home_care_contact(uuid, text), crm_private.grievance_phone(uuid) from public, anon;
grant execute on function crm_private.numbers_at(text), crm_private.home_care_contact(uuid, text), crm_private.grievance_phone(uuid) to authenticated, service_role;

select crm_private.put_in('crm_private.side_more(crm.line_row)', 'home_care_contact', array[
  '''address'', r.address,', '''address'', crm_private.home_care_contact(r.id, ''address''),']);
select crm_private.put_in('crm_private.grievance_page(uuid)', 'v_manage or v_contact then g.complainant_phone', array[
  '''phone'', coalesce(g.complainant_phone,', '''phone'', coalesce(case when v_manage or v_contact then g.complainant_phone end,']);
create or replace view crm.home_care_live with (security_invoker = true) as
 select r.id, r.centre_id, r.person_id, p.full_name, p.health1_id, r.admission_id, r.services,
    case when r.centre_id = any ((select crm_private.numbers_at('followup.work'))::uuid[]) then crm_private.home_care_contact(r.id, 'address') end as address,
    case when r.centre_id = any ((select crm_private.numbers_at('followup.work'))::uuid[]) then crm_private.home_care_contact(r.id, 'mobile') end as contact_mobile,
    r.start_on, r.visits_planned, r.every_days, r.note, r.status, r.owner_staff_id, coalesce(s.full_name, crm_private.staff_name(r.owner_staff_id)) as owner_name,
    r.accepted_at, r.done_at, r.cancel_reason, r.created_at,
    (select count(*) from crm.home_care_visit v where v.request_id = r.id and v.status = 'done' and v.deleted_at is null) as visits_done,
    (select min(v.visit_on) from crm.home_care_visit v where v.request_id = r.id and v.status = 'planned' and v.deleted_at is null) as next_visit_on
   from crm.home_care_request r join crm.person p on p.id = r.person_id left join crm.staff s on s.id = r.owner_staff_id
  where r.deleted_at is null;
create or replace view crm.grievance_live with (security_invoker = true) as
 select g.id, g.centre_id, ce.name as centre_name, g.ref_no, g.person_id, p.full_name, p.health1_id, coalesce(p.full_name, g.complainant_name) as complainant, g.complainant_name,
    case when g.centre_id = any ((select crm_private.numbers_at('grievance.manage'))::uuid[]) then crm_private.grievance_phone(g.id) end as complainant_phone, g.complainant_relation, g.admission_id, g.complaint_id, g.channel, g.category, g.severity, g.detail, g.status, g.received_at, g.acknowledged_at, g.owner_staff_id,
    coalesce(os.full_name, crm_private.staff_name(g.owner_staff_id)) as owner_name, g.target_at, g.root_cause, g.corrective_action, g.preventive_action, g.resolution_note, g.resolved_at, g.complainant_informed,
    g.complainant_satisfied, g.reviewed_at, coalesce(rv.full_name, crm_private.staff_name(g.reviewed_by)) as reviewed_by_name, g.review_note,
    round(extract(epoch from (coalesce(g.acknowledged_at, now()) - g.received_at)) / 3600.0, 1) as hours_to_acknowledge,
    round(extract(epoch from (coalesce(g.resolved_at, now()) - g.received_at)) / 86400.0, 1) as days_open,
    (g.acknowledged_at is not null and g.acknowledged_at <= g.received_at + interval '24 hours') as acknowledged_in_time,
    (g.resolved_at is not null and g.target_at is not null and g.resolved_at <= g.target_at) as resolved_in_time,
    (g.status in ('open', 'acknowledged', 'investigating') and ((g.acknowledged_at is null and now() > g.received_at + interval '24 hours') or (g.target_at is not null and now() > g.target_at))) as overdue,
    g.created_at
   from crm.grievance g join crm.centre ce on ce.id = g.centre_id left join crm.person p on p.id = g.person_id left join crm.staff os on os.id = g.owner_staff_id left join crm.staff rv on rv.id = g.reviewed_by
  where g.deleted_at is null;
-- The two columns themselves are no longer read through the API; the views above give them to those who may.
revoke select on crm.home_care_request, crm.grievance from authenticated;
grant select (id, centre_id, person_id, admission_id, services, start_on, visits_planned, every_days, note, status, owner_staff_id, accepted_at, done_at, cancel_reason, created_at, created_by, updated_at, deleted_at)
  on crm.home_care_request to authenticated;
grant select (id, centre_id, ref_no, person_id, complainant_name, complainant_relation, admission_id, complaint_id, channel, category, severity, detail, status, received_at, acknowledged_at, acknowledged_by, owner_staff_id,
  target_at, root_cause, corrective_action, preventive_action, resolution_note, resolved_at, resolved_by, complainant_informed, complainant_satisfied, reviewed_at, reviewed_by, review_note, task_id, created_at, created_by, updated_at, deleted_at)
  on crm.grievance to authenticated;

-- 7. The raw log is not read through the API any more (the screen for it is in 0192)
do $$
declare t record;
begin
  for t in select c.relname from pg_class c where c.relnamespace = 'crm'::regnamespace and c.relkind in ('r', 'p') and (c.relname in ('event', 'audit_log') or c.relname ~ '^event_\d{4}_\d{2}$') loop
    execute format('revoke select on crm.%I from authenticated', t.relname);
  end loop;
end $$;
select crm_private.put_in('crm_private.ensure_event_partition(date)', 'revoke all on', array[
  'revoke insert, update, delete on crm.%I from authenticated', 'revoke all on crm.%I from authenticated']);

-- 8. A visitor pass that has ended says nothing about the patient
select crm_private.put_in('crm_private.visit_pass_page(text)', 'v_works', array[
  'v_lang text;', 'v_lang text; v_works boolean;',
  '  vh := crm_private.visit_hours_for(d.id);', '  vh := crm_private.visit_hours_for(d.id); v_works := v.stopped_at is null and v.expires_at > now() and d.status in (''arrived'', ''admitted'');',
  '''patient'', split_part(', '''patient'', case when v_works then split_part(',
  ', '' '', 1),
    ''language'', v_lang, ''ward'', crm_private.word_in(v_ward, v_lang), ''bed'', v_bed,', ', '' '', 1) end,
    ''language'', v_lang, ''ward'', case when v_works then crm_private.word_in(v_ward, v_lang) end, ''bed'', case when v_works then v_bed end,',
  '''works'', v.stopped_at is null and v.expires_at > now() and d.status in (''arrived'', ''admitted''))', '''works'', v_works)']);
