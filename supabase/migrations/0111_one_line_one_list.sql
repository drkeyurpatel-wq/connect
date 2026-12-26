-- One line for every patient, one list for every desk. A shared picture of everything open for a patient (which of the nine stops,
-- what state, which desk has it, how late it is), and the functions behind My work, the call page, Hospital now, Not followed up
-- and the patient's page. Each screen makes one call; each call checks the person's rights, keeps a doctor to their own patients,
-- writes who was seen to the audit log, and never returns amounts.
-- Also: only the desk that was asked can answer a question, and a journey task cannot be closed without saying what happened.
-- Touches nothing in public.
-- Rollback: the screens written before this do not use these functions, so they can stay. To undo the two rules, put back
-- crm_private.task_complete from 0009 and crm_private.can_work_task from 0009.

-- 1. The nine stops, and which stop each kind of work belongs to ------------------------------------------------------------------

create table crm.line_stop (
  id uuid primary key default gen_random_uuid(),
  centre_id uuid references crm.centre (id),
  code text not null unique check (code ~ '^[a-z_]{2,20}$'),
  name text not null check (char_length(name) between 2 and 30),
  help text not null default '',
  active boolean not null default true,
  display_order int not null default 100,
  created_at timestamptz not null default now(),
  created_by uuid references crm.staff (id),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
comment on table crm.line_stop is 'The stops on the line every patient follows through the hospital. The names can be changed; the codes are used by the app.';
create trigger line_stop_touch before update on crm.line_stop for each row execute function crm_private.touch_updated_at();
alter table crm.line_stop enable row level security;
create policy line_stop_read on crm.line_stop for select to authenticated using ((select crm_private.current_staff_id()) is not null);
create policy line_stop_add on crm.line_stop for insert to authenticated with check (crm_private.can('masters.manage', centre_id));
create policy line_stop_change on crm.line_stop for update to authenticated using (crm_private.can('masters.manage', centre_id)) with check (crm_private.can('masters.manage', centre_id));
grant select, insert, update on crm.line_stop to authenticated;
insert into crm.line_stop (code, name, help, display_order) values
  ('enquiry', 'Enquiry', 'Asked about treatment, nothing booked yet', 1),
  ('appointment', 'Appointment', 'Booked, or missed and to be called', 2),
  ('opd', 'OPD', 'In the OPD now', 3),
  ('tests', 'Tests', 'A test is advised, waiting or reported', 4),
  ('surgery', 'Surgery plan', 'Surgery or admission advised, not admitted yet', 5),
  ('bed', 'In bed', 'Admitted, or in a day-care chair', 6),
  ('theatre', 'Theatre', 'Operation today', 7),
  ('home', 'Going home', 'Discharge is going on', 8),
  ('followup', 'Follow-up', 'Calls and visits after the visit or stay', 9);

alter table crm.task_type add column if not exists stop_code text references crm.line_stop (code), add column if not exists needs_outcome boolean not null default false;
comment on column crm.task_type.needs_outcome is 'True: the work can only be closed by recording what happened to the patient, never by a plain Done.';
update crm.task_type t set stop_code = x.stop, needs_outcome = x.outcome from (values
  ('LEAD_FIRST_CONTACT', 'enquiry', true), ('LEAD_RETRY', 'enquiry', true), ('LEAD_CALLBACK', 'enquiry', true), ('MISSED_CALLBACK', 'enquiry', false), ('WA_REPLY', 'enquiry', false),
  ('APPT_CONFIRM', 'appointment', true), ('NO_SHOW_CALLBACK', 'appointment', true), ('HC_CONFIRM', 'appointment', false), ('HC_REPEAT', 'appointment', false), ('DAYCARE_CONFIRM', 'appointment', false), ('DAYCARE_MISSED', 'appointment', true),
  ('EXIT_PLAN', 'opd', true), ('OPD_ADVICE_MISSING', 'opd', true), ('SO_ASSIGN', 'opd', true), ('SO_OPINION', 'opd', true), ('SO_SHARE', 'opd', true),
  ('DIAGNOSTIC_ORDER', 'tests', true), ('TEST_CALL', 'tests', true), ('TEST_SEE', 'tests', true), ('TEST_TELL', 'tests', true), ('OPD_INVESTIGATION_CHECK', 'tests', false), ('HC_REPORT', 'tests', false), ('CRITICAL_RESULT', 'tests', false),
  ('CASE_ESTIMATE', 'surgery', true), ('CASE_FOLLOW_UP', 'surgery', true), ('CHECKLIST_ITEM', 'surgery', true), ('PREOP_CALL', 'surgery', true), ('ADMIT_MISSED', 'surgery', true), ('SURGERY_REDATE', 'surgery', true),
  ('CASHLESS_SEND', 'surgery', true), ('CASHLESS_CHASE', 'surgery', true), ('CASHLESS_QUERY', 'surgery', true), ('INSURANCE_TELL', 'surgery', true), ('DISCOUNT_DECIDE', 'surgery', true),
  ('ADMIT_TO_BED', 'bed', true), ('WARD_ACCEPT', 'bed', true), ('CROSS_CONSULT', 'bed', true), ('FAMILY_DAILY', 'bed', false), ('SERVICE_REQUEST', 'bed', false), ('COMPLAINT_CLOSE', 'bed', false),
  ('DISCHARGE_STEP', 'home', true),
  ('FOLLOWUP', 'followup', true), ('FOLLOWUP_CONCERN', 'followup', false), ('FOLLOWUP_UNREACHED', 'followup', true), ('VISIT_BOOK', 'followup', true), ('SERVICE_RECOVERY', 'followup', false),
  ('HOMECARE_ACCEPT', 'followup', true), ('HOMECARE_VISIT', 'followup', true), ('HOMECARE_CALL', 'followup', false), ('READMISSION_REVIEW', 'followup', false),
  ('NO_OWNER', null, true), ('DESK_ASK', null, true), ('DESK_ANSWER', null, false)
) x(code, stop, outcome) where t.code = x.code;

-- 2. Who may see the whole hospital's line --------------------------------------------------------------------------------------------

insert into crm.permission (code, name, permission_group, display_order)
select x.code, x.name, 'general', x.ord from (values
  ('line.view', 'See Hospital now and Not followed up', 300), ('leak.view', 'See where we lose patients', 301)) x(code, name, ord)
where not exists (select 1 from crm.permission p where p.code = x.code);
insert into crm.role_permission (role_id, permission_id)
select r.id, p.id from (values
  ('line.view', 'patient_coordinator'), ('line.view', 'unit_head'), ('line.view', 'team_lead'), ('line.view', 'medical_director'), ('line.view', 'cmd'), ('line.view', 'app_admin'), ('line.view', 'followup_desk'),
  ('leak.view', 'patient_coordinator'), ('leak.view', 'unit_head'), ('leak.view', 'team_lead'), ('leak.view', 'medical_director'), ('leak.view', 'cmd'), ('leak.view', 'app_admin'), ('leak.view', 'marketing_head'), ('leak.view', 'call_centre_head')
) x(perm, role_code) join crm.role r on r.code = x.role_code join crm.permission p on p.code = x.perm
where not exists (select 1 from crm.role_permission rp where rp.role_id = r.id and rp.permission_id = p.id and rp.deleted_at is null);

-- The patient coordinator is the safety net: they may work any task at their centre.
create or replace function crm_private.can_work_task(p_task uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from crm.task k
    where k.id = p_task and crm_private.sees_centre(k.centre_id)
      and (k.owner_staff_id = crm_private.current_staff_id()
           or crm_private.has_role(k.owner_role_id, k.centre_id)
           or crm_private.can('journey.manage', k.centre_id)
           or exists (select 1 from crm.role r where r.code = 'patient_coordinator' and crm_private.has_role(r.id, k.centre_id))
           or exists (select 1 from crm.escalation e
                      where e.task_id = k.id and e.closed_at is null and crm_private.has_role(e.to_role_id, k.centre_id))))
$$;

create or replace function crm_private.task_complete(p_task uuid, p_note text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not crm_private.can_work_task(p_task) then
    raise exception 'This task is not on your list' using errcode = 'insufficient_privilege';
  end if;
  if exists (select 1 from crm.task k join crm.task_type tt on tt.id = k.task_type_id where k.id = p_task and tt.needs_outcome) then
    raise exception 'Open the patient and record what happened, so nothing is lost' using errcode = 'check_violation';
  end if;
  if not crm_private.finish_task(p_task, 'done', p_note, 'screen', null, null) then
    raise exception 'This task is already closed';
  end if;
end $$;

-- Only the desk that was asked, the doctor who was asked, the coordinator or a head can answer.
create or replace function crm_private.desk_ask_answer(p_ask uuid, p_answer text)
returns void language plpgsql security definer set search_path = '' as $$
declare d crm.desk_ask; v_a text := left(nullif(btrim(coalesce(p_answer, '')), ''), 500); v_from text; v_role uuid;
begin
  select * into d from crm.desk_ask where id = p_ask and deleted_at is null for update;
  if d.id is null then raise exception 'Question not found'; end if;
  if not (coalesce(d.to_staff_id = crm_private.current_staff_id(), false)
          or (d.to_staff_id is null and crm_private.has_role(d.to_role_id, d.centre_id))
          or exists (select 1 from crm.task k where k.subject_type = 'desk_ask' and k.subject_id = d.id and k.status = 'open' and crm_private.can_work_task(k.id))) then
    raise exception 'This question was sent to another desk' using errcode = 'insufficient_privilege';
  end if;
  if d.status <> 'open' then raise exception 'This question is already answered' using errcode = 'check_violation'; end if;
  if v_a is null then raise exception 'Write the answer' using errcode = 'check_violation'; end if;
  update crm.desk_ask set status = 'answered', answer = v_a, answered_by = crm_private.current_staff_id(), answered_at = now() where id = d.id;
  perform crm_private.close_tasks('DESK_ASK', 'desk_ask', d.id, 'done', left(v_a, 300));
  select name into v_from from crm.role where id = d.to_role_id;
  v_role := coalesce(d.from_role_id, (select sr.role_id from crm.staff_role sr where sr.staff_id = d.from_staff_id and sr.active and sr.deleted_at is null order by sr.created_at limit 1));
  perform crm_private.new_task('DESK_ANSWER', d.centre_id, d.person_id, 'desk_ask', d.id, v_from || ' answered: ' || left(v_a, 140), v_role, d.from_staff_id);
  perform crm_private.write_event('desk.answered', d.centre_id, 'desk_ask', d.id, jsonb_build_object('desk_ask_id', d.id), d.person_id, (select health1_id from crm.person where id = d.person_id));
end $$;

-- 3. Everything open for every patient ---------------------------------------------------------------------------------------------------

create or replace view crm_private.open_item as
-- Enquiry: asked about treatment, and nothing has been booked since
select 'lead'::text as kind, 'enquiry'::text as stop, l.id, l.centre_id, l.person_id, null::uuid as consultant_id, null::text as doctor,
  coalesce(left(nullif(btrim(l.concern_text), ''), 80), sp.name) as what,
  case when l.first_response_at is null then 'Not called yet' when l.contacted_at is null then 'Called, not reached yet'
       when l.callback_at > now() then 'Asked us to call again' else 'Spoke, nothing booked yet' end as state,
  null::date as state_on, null::date as plan_on, null::timestamptz as at, l.created_at as since, null::text as ticket, false as waiting_late,
  (select k.id from crm.task k where k.subject_type = 'lead' and k.subject_id = l.id and k.status = 'open' and k.deleted_at is null order by k.due_at limit 1) as task_id,
  l.is_training
from crm.lead l left join crm.speciality sp on sp.id = l.speciality_id
where l.closed_at is null and l.deleted_at is null
  and not exists (select 1 from crm.appointment a where a.person_id = l.person_id and a.deleted_at is null and a.status in ('booked', 'arrived', 'completed') and a.created_at >= l.created_at)
  and not exists (select 1 from crm.opd_visit v where v.person_id = l.person_id and v.deleted_at is null and v.status <> 'cancelled' and v.created_at >= l.created_at)
  and not exists (select 1 from crm.task k join crm.task_type tt on tt.id = k.task_type_id where k.person_id = l.person_id and tt.code = 'NO_SHOW_CALLBACK' and k.status = 'open' and k.deleted_at is null)
union all
-- Appointment: booked. One that was missed today stays here until the evening job marks it.
select 'appointment', 'appointment', a.id, a.centre_id, a.person_id, a.consultant_id, co.full_name, ty.name,
  case when a.slot_start < now() - interval '30 minutes' then 'Not here yet, was due' when a.confirmed_at is not null then 'Confirmed for' else 'Booked for' end,
  (a.slot_start at time zone 'Asia/Kolkata')::date, (a.slot_start at time zone 'Asia/Kolkata')::date, a.slot_start, a.created_at, null, a.slot_start < now() - interval '30 minutes',
  (select k.id from crm.task k where k.subject_type = 'appointment' and k.subject_id = a.id and k.status = 'open' and k.deleted_at is null order by k.due_at limit 1), a.is_training
from crm.appointment a left join crm.consultant co on co.id = a.consultant_id left join crm.appointment_type ty on ty.id = a.appointment_type_id
where a.status = 'booked' and a.deleted_at is null
union all
select 'daycare', case when s.status = 'booked' then 'appointment' else 'bed' end, s.id, s.centre_id, s.person_id, s.consultant_id, co.full_name,
  s.purpose || case when s.cycles_total > 1 then ', ' || s.cycle_no || ' of ' || s.cycles_total else '' end,
  case s.status when 'booked' then 'Booked for' when 'arrived' then 'Waiting for the chair' else 'In the chair' end,
  case when s.status = 'booked' then (s.starts_at at time zone 'Asia/Kolkata')::date end, case when s.status = 'booked' then (s.starts_at at time zone 'Asia/Kolkata')::date end,
  s.starts_at, coalesce(s.arrived_at, s.created_at), case when s.status <> 'booked' then ch.name end, s.status = 'booked' and s.starts_at < now() - interval '30 minutes',
  (select k.id from crm.task k where k.subject_type = 'daycare_session' and k.subject_id = s.id and k.status = 'open' and k.deleted_at is null order by k.due_at limit 1), false
from crm.daycare_session s left join crm.consultant co on co.id = s.consultant_id left join crm.daycare_chair ch on ch.id = s.chair_id
where s.status in ('booked', 'arrived', 'in_chair') and s.deleted_at is null
union all
select 'health_check', case when h.status = 'booked' then 'appointment' else 'tests' end, h.id, h.centre_id, h.person_id, null, null, h.plan_name,
  case h.status when 'booked' then 'Booked for' when 'arrived' then 'Tests going on' when 'tests_done' then 'Report awaited' else 'Report ready, give it to the patient' end,
  case when h.status = 'booked' then h.booked_for end, case when h.status = 'booked' then h.booked_for end, null, coalesce(h.arrived_at, h.created_at), null, false,
  (select k.id from crm.task k where k.subject_type = 'health_check' and k.subject_id = h.id and k.status = 'open' and k.deleted_at is null order by k.due_at limit 1), false
from crm.health_check h where h.status in ('booked', 'arrived', 'tests_done', 'reviewed') and h.deleted_at is null
union all
-- Missed something, or has a problem: the open call is the thing to do
select case tt.code when 'NO_SHOW_CALLBACK' then 'missed_visit' when 'DAYCARE_MISSED' then 'missed_daycare' when 'FOLLOWUP_UNREACHED' then 'unreached' when 'SURGERY_REDATE' then 'redate' else 'problem' end,
  case when tt.code in ('NO_SHOW_CALLBACK', 'DAYCARE_MISSED') then 'appointment' when tt.code = 'SURGERY_REDATE' then 'theatre' else 'followup' end,
  k.id, k.centre_id, k.person_id, ap.consultant_id, co.full_name, null,
  case tt.code when 'NO_SHOW_CALLBACK' then 'Did not come on' when 'DAYCARE_MISSED' then 'Missed a day-care session' when 'FOLLOWUP_UNREACHED' then 'Could not be reached' when 'SURGERY_REDATE' then 'Operation cancelled, needs a new time'
               when 'FOLLOWUP_CONCERN' then 'Has a problem after going home' else 'Unhappy, to be called' end,
  (ap.slot_start at time zone 'Asia/Kolkata')::date, null, null, k.created_at, null, false, k.id, false
from crm.task k join crm.task_type tt on tt.id = k.task_type_id and tt.code in ('NO_SHOW_CALLBACK', 'DAYCARE_MISSED', 'FOLLOWUP_UNREACHED', 'FOLLOWUP_CONCERN', 'SERVICE_RECOVERY', 'SURGERY_REDATE')
left join crm.appointment ap on tt.code = 'NO_SHOW_CALLBACK' and ap.id = k.subject_id left join crm.consultant co on co.id = ap.consultant_id
where k.status = 'open' and k.deleted_at is null and k.person_id is not null and (tt.code <> 'SURGERY_REDATE' or k.subject_type = 'ot_booking')
union all
-- OPD: here now, or a past visit that was never finished
select 'opd', 'opd', v.id, v.centre_id, v.person_id, v.consultant_id, co.full_name, null,
  case when v.visit_date < crm_private.today_ist() then 'Visit not finished, from' when v.status = 'waiting' then 'Waiting' when v.status = 'vitals_done' then 'Waiting, vitals done' when v.status = 'in_consult' then 'With the doctor'
       when v.outcome_id is null then 'Seen, advice to be filled in' else 'Plan the next steps before leaving' end,
  case when v.visit_date < crm_private.today_ist() then v.visit_date end, null, null, v.arrived_at, 'Token ' || v.token_no,
  v.visit_date < crm_private.today_ist() or (v.status in ('waiting', 'vitals_done') and v.arrived_at < now() - interval '30 minutes'),
  (select k.id from crm.task k where k.subject_type = 'opd_visit' and k.subject_id = v.id and k.status = 'open' and k.deleted_at is null order by k.due_at limit 1), v.is_training
from crm.opd_visit v left join crm.consultant co on co.id = v.consultant_id where v.status not in ('left', 'cancelled') and v.deleted_at is null
union all
select 'opinion', 'opd', o.id, o.centre_id, o.person_id, o.consultant_id, co.full_name, null,
  case o.status when 'received' then 'Needs a doctor' when 'with_doctor' then 'Waiting for the doctor''s opinion' else 'Opinion ready, tell the patient' end, null, null, null, o.created_at, null, false,
  (select k.id from crm.task k where k.subject_type = 'second_opinion' and k.subject_id = o.id and k.status = 'open' and k.deleted_at is null order by k.due_at limit 1), false
from crm.second_opinion o left join crm.consultant co on co.id = o.consultant_id where o.status in ('received', 'with_doctor', 'opinion_given') and o.deleted_at is null
union all
-- Tests: from the doctor's advice until the patient has been told
select 'order', 'tests', o.id, o.centre_id, o.person_id, o.consultant_id, co.full_name, o.test_name,
  case when o.status = 'advised' and o.place = 'outside' then 'Doing it outside, report awaited' when o.status = 'advised' and o.planned_on is null then 'Advised, no plan yet'
       when o.status = 'advised' and o.planned_on > crm_private.today_ist() then 'Coming for it on' when o.status = 'advised' and o.planned_on = crm_private.today_ist() then 'Coming for it today' when o.status = 'advised' then 'Not done, was due'
       when o.status = 'ordered' then 'Waiting to be done' when o.status = 'taken' then 'Done, report awaited' when o.status = 'reported' then 'Report ready, doctor to see it' else 'Seen by the doctor, tell the patient' end,
  case when o.status = 'advised' and o.place = 'here' and o.planned_on <> crm_private.today_ist() then o.planned_on end, case when o.status = 'advised' then o.planned_on end, null,
  coalesce(o.reported_at, o.taken_at, o.started_at, o.created_at), b.code, false,
  coalesce((select k.id from crm.task k where k.id = o.task_id and k.status = 'open' and k.deleted_at is null),
           case when o.status = 'advised' then (select k.id from crm.task k join crm.task_type tt on tt.id = k.task_type_id where k.person_id = o.person_id and k.status = 'open' and k.deleted_at is null
                                                  and (tt.code = 'TEST_CALL' or (tt.code = 'EXIT_PLAN' and k.subject_id = o.opd_visit_id)) order by k.due_at limit 1) end), o.is_training
from crm.care_order o left join crm.consultant co on co.id = o.consultant_id left join crm.admission ad on ad.id = o.admission_id and ad.status = 'admitted' left join crm.bed b on b.id = ad.current_bed_id
where o.status in ('advised', 'ordered', 'taken', 'reported', 'seen') and o.deleted_at is null
union all
-- Surgery plan: advised, not admitted yet, not closed
select 'case', 'surgery', c.id, c.centre_id, c.person_id, c.consultant_id, co.full_name, coalesce(nullif(c.procedure_text, ''), pr.name),
  case when c.planned_admission_on = crm_private.today_ist() then 'Admission today' when c.planned_admission_on > crm_private.today_ist() then 'Admission on' when c.planned_admission_on is not null then 'Did not come on'
       when not exists (select 1 from crm.estimate e join crm.estimate_version ev on ev.estimate_id = e.id where e.admission_case_id = c.id and ev.shared_at is not null) then 'Estimate not shared yet'
       when c.decision = 'thinking' then 'Thinking about it' when c.decision = 'comparing' then 'Comparing hospitals' else 'Deciding' end,
  case when c.planned_admission_on <> crm_private.today_ist() then c.planned_admission_on end, c.planned_admission_on, null, c.advised_at, null, false,
  (select k.id from crm.task k where k.subject_type = 'admission_case' and k.subject_id = c.id and k.status = 'open' and k.deleted_at is null order by k.due_at limit 1), c.is_training
from crm.admission_case c left join crm.consultant co on co.id = c.consultant_id left join crm.procedure pr on pr.id = c.procedure_id
where c.closed_at is null and c.deleted_at is null and not exists (select 1 from crm.admission a where a.admission_case_id = c.id and a.deleted_at is null and a.status <> 'cancelled')
union all
select 'insurance', case when r.kind = 'final' then 'home' when r.admission_id is not null then 'bed' else 'surgery' end, r.id, r.centre_id, r.person_id, null, null, py.name,
  case r.status when 'to_send' then 'Request to be sent' when 'sent' then 'Waiting for the insurer' else 'The insurer asked a question' end, null, null, null, coalesce(r.query_at, r.sent_at, r.created_at), null, false,
  (select k.id from crm.task k where k.id = r.task_id and k.status = 'open' and k.deleted_at is null), r.is_training
from crm.insurance_request r left join crm.payer py on py.id = r.payer_id where r.status in ('to_send', 'sent', 'query') and r.deleted_at is null
union all
-- In bed, unless in theatre or on the way home
select 'stay', 'bed', a.id, a.centre_id, a.person_id, a.consultant_id, co.full_name, nullif(c.procedure_text, ''),
  case when a.status = 'arrived' then 'Arrived, waiting for a bed' when a.ward_accepted_at is null then 'On the way to the ward' else 'In the ward since' end,
  case when a.status = 'admitted' and a.ward_accepted_at is not null then (a.admitted_at at time zone 'Asia/Kolkata')::date end, null, null, coalesce(a.admitted_at, a.arrived_at), b.code,
  a.status = 'arrived' and a.arrived_at < now() - interval '60 minutes',
  (select k.id from crm.task k where k.subject_type = 'admission' and k.subject_id = a.id and k.status = 'open' and k.deleted_at is null order by k.due_at limit 1), a.is_training
from crm.admission a left join crm.consultant co on co.id = a.consultant_id left join crm.admission_case c on c.id = a.admission_case_id left join crm.bed b on b.id = a.current_bed_id
where a.status in ('arrived', 'admitted') and a.deleted_at is null
  and not exists (select 1 from crm.discharge_case d where d.admission_id = a.id and d.status = 'in_progress' and d.deleted_at is null)
  and not exists (select 1 from crm.ot_booking o where o.admission_id = a.id and o.status in ('sent_for', 'in_ot', 'anaesthesia', 'started', 'ended') and o.deleted_at is null)
union all
select 'cross_consult', 'bed', x.id, x.centre_id, x.person_id, x.to_consultant_id, co.full_name, sp.name, 'Asked to see this patient', null, null, null, x.created_at, b.code, false,
  (select k.id from crm.task k where k.id = x.task_id and k.status = 'open' and k.deleted_at is null), false
from crm.cross_consult x left join crm.consultant co on co.id = x.to_consultant_id left join crm.speciality sp on sp.id = x.to_speciality_id left join crm.admission a on a.id = x.admission_id left join crm.bed b on b.id = a.current_bed_id
where x.status = 'open' and x.deleted_at is null
union all
select 'theatre', 'theatre', o.id, o.centre_id, o.person_id, o.consultant_id, co.full_name, o.procedure_text,
  case o.status when 'booked' then 'Booked for' when 'sent_for' then 'Sent for' when 'in_ot' then 'In theatre' when 'anaesthesia' then 'In theatre, anaesthesia given' when 'started' then 'Operation going on' else 'Operation over, still in theatre' end,
  case when o.status = 'booked' then (o.slot_start at time zone 'Asia/Kolkata')::date end, case when o.status = 'booked' then (o.slot_start at time zone 'Asia/Kolkata')::date end, o.slot_start,
  coalesce(o.started_at, o.in_at, o.sent_for_at, o.created_at), b.code, o.status in ('booked', 'sent_for') and o.slot_start < now() - interval '15 minutes',
  (select k.id from crm.task k where k.subject_type = 'ot_booking' and k.subject_id = o.id and k.status = 'open' and k.deleted_at is null order by k.due_at limit 1), o.is_training
from crm.ot_booking o left join crm.consultant co on co.id = o.consultant_id left join crm.admission a on a.id = o.admission_id left join crm.bed b on b.id = a.current_bed_id
where o.status in ('booked', 'sent_for', 'in_ot', 'anaesthesia', 'started', 'ended') and o.deleted_at is null
union all
select 'home', 'home', d.id, d.centre_id, d.person_id, a.consultant_id, co.full_name, case when d.status = 'in_progress' then h.name end,
  case when d.status = 'planned' then 'Going home on' when h.name is null then 'Everything done, ready to leave' else 'Waiting for' end, case when d.status = 'planned' then d.planned_on end, case when d.status = 'planned' then d.planned_on end, null,
  coalesce(d.fit_at, d.created_at), b.code, d.status = 'in_progress' and d.fit_at + make_interval(mins => d.target_minutes) < now(),
  (select k.id from crm.task k where k.person_id = d.person_id and k.subject_type = 'discharge_step' and k.status = 'open' and k.deleted_at is null order by k.due_at limit 1), d.is_training
from crm.discharge_case d join crm.admission a on a.id = d.admission_id left join crm.consultant co on co.id = a.consultant_id left join crm.bed b on b.id = a.current_bed_id
left join lateral (select s.name from crm.discharge_step s where s.discharge_case_id = d.id and s.status = 'pending' and s.started_at is not null and s.deleted_at is null order by s.started_at + make_interval(mins => s.target_minutes) limit 1) h on true
where d.status in ('planned', 'in_progress') and d.deleted_at is null
union all
-- After going home: the next call only, not the whole plan
select 'followup', 'followup', f.id, f.centre_id, f.person_id, f.consultant_id, f.doctor, f.title, case when f.due_on < crm_private.today_ist() then 'Was due on' when f.due_on = crm_private.today_ist() then 'Due today' else 'Due on' end,
  case when f.due_on <> crm_private.today_ist() then f.due_on end, f.due_on, null, f.created_at, null, false,
  (select k.id from crm.task k where k.id = f.task_id and k.status = 'open' and k.deleted_at is null), f.is_training
from (select distinct on (x.person_id, x.centre_id) x.*, co.full_name as doctor from crm.followup_task x left join crm.consultant co on co.id = x.consultant_id
      where x.status = 'due' and x.deleted_at is null and x.step_code not in ('REVIEW', 'REFERRAL') order by x.person_id, x.centre_id, x.due_on) f
union all
-- A return visit, or a visit to another Health1 doctor, that is not booked yet
select case f.step_code when 'REVIEW' then 'review' else 'referral' end, 'followup', f.id, f.centre_id, f.person_id, f.consultant_id, co.full_name, case when f.consultant_id is null then sp.name end,
  case when f.due_on < crm_private.today_ist() then 'Not booked, was due' when f.due_on = crm_private.today_ist() then 'Not booked, due today' else 'Not booked, due' end,
  case when f.due_on <> crm_private.today_ist() then f.due_on end, f.due_on, null, f.created_at, null, false,
  coalesce((select k.id from crm.task k where k.subject_type = 'followup' and k.subject_id = f.id and k.status = 'open' and k.deleted_at is null order by k.due_at limit 1),
           (select k.id from crm.task k join crm.task_type tt on tt.id = k.task_type_id where tt.code = 'EXIT_PLAN' and k.subject_type = 'opd_visit' and k.subject_id = f.opd_visit_id and f.call_on is null and k.status = 'open' and k.deleted_at is null limit 1)), f.is_training
from crm.followup_task f left join crm.consultant co on co.id = f.consultant_id left join crm.speciality sp on sp.id = f.to_speciality_id
where f.status = 'due' and f.deleted_at is null and f.step_code in ('REVIEW', 'REFERRAL') and f.appointment_id is null
union all
select 'homecare', 'followup', r.id, r.centre_id, r.person_id, null, null, null, case r.status when 'requested' then 'Home care asked for, to be accepted' else 'Home care going on' end, null, null, null, r.created_at, null, false,
  (select k.id from crm.task k where k.person_id = r.person_id and k.subject_type in ('home_care_request', 'home_care_visit') and k.status = 'open' and k.deleted_at is null order by k.due_at limit 1), false
from crm.home_care_request r where r.status in ('requested', 'active') and r.deleted_at is null;

-- The same, with who has it and whether it is late.
create or replace view crm_private.line_item as
select i.kind, i.stop, i.id, i.centre_id, i.person_id, i.consultant_id, i.doctor, i.what, i.state, i.state_on, i.plan_on, i.at, i.since, i.ticket, i.is_training,
  t.id as task_id, tt.code as task_code, t.due_at, t.started_at as task_since, t.attempts, r.code as desk_code, r.name as desk, t.owner_staff_id, s.full_name as staff,
  coalesce(i.plan_on > crm_private.today_ist() and (t.due_at is null or t.due_at >= ((crm_private.today_ist() + 1)::timestamp at time zone 'Asia/Kolkata')), false) as later,
  (i.waiting_late or coalesce(t.due_at < now(), false) or (t.id is null and coalesce(i.plan_on < crm_private.today_ist(), false))) as late,
  (t.id is null and i.plan_on is null and i.kind in ('lead', 'order', 'case', 'insurance', 'opinion', 'review', 'referral')) as nobody,
  greatest(0, case when t.due_at is not null then floor(extract(epoch from now() - t.due_at) / 86400) when i.plan_on is not null then crm_private.today_ist() - i.plan_on
                   when i.kind in ('lead', 'order', 'case', 'insurance', 'opinion', 'opd') then floor(extract(epoch from now() - i.since) / 86400) else 0 end)::int as days_late
from crm_private.open_item i
left join lateral (select k.* from crm.task k where k.id = coalesce(i.task_id, (select n.id from crm.task n where n.subject_type = 'open_item' and n.subject_id = i.id and n.status = 'open' and n.deleted_at is null limit 1))) t on true
left join crm.task_type tt on tt.id = t.task_type_id left join crm.role r on r.id = t.owner_role_id left join crm.staff s on s.id = t.owner_staff_id;

-- 4. Helpers ------------------------------------------------------------------------------------------------------------------------------

-- Who was shown on a list: one line in the audit log per patient, screen and member of staff in a quarter of an hour.
create or replace function crm_private.log_list(p_screen text, p_people uuid[], p_centre uuid)
returns void language sql security definer set search_path = '' as $$
  insert into crm.audit_log (centre_id, actor_staff_id, actor_auth_uid, action, table_name, row_id, person_id)
  select coalesce(p_centre, (select s.centre_id from crm.staff s where s.id = crm_private.current_staff_id())), crm_private.current_staff_id(), (select auth.uid()), 'read', p_screen, x.id, x.id
  from (select distinct unnest(p_people) as id) x
  where x.id is not null and not exists (select 1 from crm.audit_log a where a.person_id = x.id and a.actor_staff_id = crm_private.current_staff_id() and a.table_name = p_screen and a.action = 'read'
                                           and a.occurred_at > now() - interval '15 minutes')
$$;

-- The centres where the signed-in person holds a right: the one asked for, or all of them.
create or replace function crm_private.my_centres(p_permission text, p_centre uuid)
returns uuid[] language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(c.id), '{}') from crm.centre c where c.deleted_at is null and (p_centre is null or c.id = p_centre) and crm_private.can(p_permission, c.id)
$$;

create or replace function crm_private.age_of(p_dob date) returns int language sql stable set search_path = '' as $$ select extract(year from age(p_dob))::int $$;

-- One short line saying what a piece of work is about: the tests, the operation, the doctor and time.
create or replace function crm_private.task_detail(p_code text, p_subject_type text, p_subject uuid, p_person uuid, p_title text)
returns text language plpgsql stable security definer set search_path = '' as $$
declare v text;
begin
  if p_code = 'TEST_CALL' then select string_agg(x.test_name, ', ' order by x.created_at) into v from crm.care_order x where x.person_id = p_person and x.status = 'advised' and x.deleted_at is null;
  elsif p_code = 'TEST_TELL' then select string_agg(x.test_name, ', ' order by x.created_at) into v from crm.care_order x where x.person_id = p_person and x.status = 'seen' and x.deleted_at is null;
  elsif p_subject_type = 'order' then
    select o.test_name || case o.urgency when 'stat' then ' (at once)' when 'urgent' then ' (urgent)' else '' end || case when p_code = 'TEST_SEE' and o.is_critical then ' (critical)' else '' end into v from crm.care_order o where o.id = p_subject;
  elsif p_subject_type in ('appointment') then
    select to_char(a.slot_start at time zone 'Asia/Kolkata', 'FMDD Mon, FMHH12:MI am') || coalesce(', ' || c.full_name, '') into v from crm.appointment a left join crm.consultant c on c.id = a.consultant_id where a.id = p_subject;
  elsif p_subject_type = 'opd_visit' then
    select 'Token ' || o.token_no || coalesce(', ' || c.full_name, '') into v from crm.opd_visit o left join crm.consultant c on c.id = o.consultant_id where o.id = p_subject;
  elsif p_subject_type in ('followup', 'followup_concern') then select f.title into v from crm.followup_task f where f.id = p_subject;
  elsif p_subject_type = 'admission_case' then
    select concat_ws(', ', coalesce(nullif(k.procedure_text, ''), 'Admission'), c.full_name, case when k.planned_admission_on is not null then to_char(k.planned_admission_on, 'FMDD Mon') end) into v
    from crm.admission_case k left join crm.consultant c on c.id = k.consultant_id where k.id = p_subject;
  elsif p_subject_type = 'checklist_item' then select x.name into v from crm.checklist_item x where x.id = p_subject;
  elsif p_subject_type = 'insurance_request' then select concat_ws(', ', py.name, case q.kind when 'preauth' then 'pre-authorisation' when 'final' then 'final approval' else 'more approval' end) into v from crm.insurance_request q left join crm.payer py on py.id = q.payer_id where q.id = p_subject;
  elsif p_subject_type = 'lead' then select concat_ws(', ', left(nullif(btrim(l.concern_text), ''), 80), case when l.concern_text is null then sp.name end, so.name) into v from crm.lead l left join crm.speciality sp on sp.id = l.speciality_id left join crm.source so on so.id = l.source_id where l.id = p_subject;
  elsif p_subject_type = 'discharge_step' then select d.name into v from crm.discharge_step d where d.id = p_subject;
  elsif p_subject_type = 'daycare_session' then
    select s.purpose || case when s.cycles_total > 1 then ', ' || s.cycle_no || ' of ' || s.cycles_total else '' end || to_char(s.starts_at at time zone 'Asia/Kolkata', ', FMDD Mon, FMHH12:MI am') into v from crm.daycare_session s where s.id = p_subject;
  elsif p_subject_type = 'desk_ask' then select case when p_code = 'DESK_ANSWER' then d.answer else d.question end into v from crm.desk_ask d where d.id = p_subject;
  elsif p_subject_type = 'ot_booking' then select o.procedure_text into v from crm.ot_booking o where o.id = p_subject;
  elsif p_subject_type in ('admission', 'critical_result') then select concat_ws(', ', b.code, c.full_name) into v from crm.admission a left join crm.bed b on b.id = a.current_bed_id left join crm.consultant c on c.id = a.consultant_id where a.id = p_subject;
  elsif p_subject_type = 'health_check' then select h.plan_name || ', ' || to_char(h.booked_for, 'FMDD Mon') into v from crm.health_check h where h.id = p_subject;
  elsif p_subject_type = 'second_opinion' then select left(o.question, 100) into v from crm.second_opinion o where o.id = p_subject;
  elsif p_subject_type = 'bed' then select concat_ws(', ', b.code, w.name) into v from crm.bed b left join crm.ward w on w.id = b.ward_id where b.id = p_subject;
  elsif p_subject_type = 'cross_consult' then select left(x.reason, 100) into v from crm.cross_consult x where x.id = p_subject;
  elsif p_subject_type = 'complaint' then select left(x.detail, 100) into v from crm.complaint x where x.id = p_subject;
  elsif p_subject_type = 'service_request' then select concat_ws(', ', t.name, left(x.note, 80)) into v from crm.service_request x left join crm.service_request_type t on t.id = x.service_request_type_id where x.id = p_subject;
  end if;
  return coalesce(v, p_title);
end $$;

-- The bed a patient is in, or their token today.
create or replace function crm_private.ticket_of(p_person uuid)
returns text language sql stable security definer set search_path = '' as $$
  select coalesce(
    (select b.code from crm.admission a join crm.bed b on b.id = a.current_bed_id where a.person_id = p_person and a.status = 'admitted' and a.deleted_at is null limit 1),
    (select 'Token ' || v.token_no from crm.opd_visit v where v.person_id = p_person and v.visit_date = crm_private.today_ist() and v.status not in ('left', 'cancelled') and v.deleted_at is null order by v.arrived_at desc limit 1))
$$;

-- 5. Sign-in facts in one call -----------------------------------------------------------------------------------------------------------

create or replace function crm.my_session() returns jsonb language sql stable set search_path = '' as $$
  select case when p.j is null then null else p.j || jsonb_build_object('permissions', to_jsonb(crm.my_permissions()),
    'consultant_id', (select c.id from crm.consultant c where c.staff_id = (p.j ->> 'staff_id')::uuid and c.active and c.deleted_at is null limit 1)) end
  from (select crm.my_profile() as j) p
$$;

-- 6. My work --------------------------------------------------------------------------------------------------------------------------------

create or replace function crm_private.desk_numbers(p_role text, p_centres uuid[])
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_today date := crm_private.today_ist(); t0 timestamptz := v_today::timestamp at time zone 'Asia/Kolkata'; t1 timestamptz := (v_today + 1)::timestamp at time zone 'Asia/Kolkata'; r jsonb := '[]'::jsonb; a int; b int; c int;
begin
  if p_role in ('call_centre_agent', 'call_centre_head') then
    select count(*) into a from crm.lead l where l.centre_id = any (p_centres) and l.closed_at is null and l.first_response_at is null and l.deleted_at is null and not l.is_training;
    select count(*) into b from crm.appointment x where x.centre_id = any (p_centres) and x.status = 'booked' and x.deleted_at is null and not x.is_training and x.slot_start >= t1 and x.slot_start < t1 + interval '1 day' and x.confirmed_at is null;
    r := jsonb_build_array(jsonb_build_object('key', 'not_called', 'n', a), jsonb_build_object('key', 'tomorrow_unconfirmed', 'n', b));
  elsif p_role = 'front_desk' then
    select count(*) filter (where v.status in ('waiting', 'vitals_done')) into a from crm.opd_visit v where v.centre_id = any (p_centres) and v.visit_date = v_today and v.deleted_at is null and not v.is_training;
    select count(*) into b from crm.appointment x where x.centre_id = any (p_centres) and x.status = 'booked' and x.deleted_at is null and not x.is_training and x.slot_start >= t0 and x.slot_start < t1;
    select count(distinct o.person_id) into c from crm.care_order o where o.centre_id = any (p_centres) and o.status = 'advised' and o.deleted_at is null and not o.is_training;
    r := jsonb_build_array(jsonb_build_object('key', 'opd_waiting', 'n', a), jsonb_build_object('key', 'coming_today', 'n', b), jsonb_build_object('key', 'tests_not_done', 'n', c));
  elsif p_role = 'diagnostics_desk' then
    select count(*) filter (where o.status = 'ordered'), count(*) filter (where o.status = 'taken') into a, b from crm.care_order o where o.centre_id = any (p_centres) and o.status in ('ordered', 'taken') and o.deleted_at is null and not o.is_training;
    r := jsonb_build_array(jsonb_build_object('key', 'tests_to_do', 'n', a), jsonb_build_object('key', 'reports_awaited', 'n', b));
  elsif p_role in ('nursing_incharge', 'billing', 'pharmacy', 'room_coordinator', 'admission_desk') then
    select count(*) into a from crm.admission x where x.centre_id = any (p_centres) and x.status = 'admitted' and x.deleted_at is null and not x.is_training;
    select count(*) into b from crm.discharge_case x where x.centre_id = any (p_centres) and x.deleted_at is null and not x.is_training and (x.status = 'in_progress' or (x.status = 'planned' and x.planned_on <= v_today));
    select count(*) into c from crm.bed x where x.centre_id = any (p_centres) and x.active and x.deleted_at is null and x.status = 'ready';
    r := case p_role when 'nursing_incharge' then jsonb_build_array(jsonb_build_object('key', 'in_bed', 'n', a), jsonb_build_object('key', 'going_home', 'n', b))
      when 'room_coordinator' then jsonb_build_array(jsonb_build_object('key', 'beds_free', 'n', c), jsonb_build_object('key', 'going_home', 'n', b))
      when 'admission_desk' then jsonb_build_array(jsonb_build_object('key', 'admissions_today', 'n', (select count(*) from crm.admission_case k where k.centre_id = any (p_centres) and k.closed_at is null and k.deleted_at is null and not k.is_training and k.planned_admission_on = v_today
             and not exists (select 1 from crm.admission y where y.admission_case_id = k.id and y.deleted_at is null))), jsonb_build_object('key', 'beds_free', 'n', c))
      else jsonb_build_array(jsonb_build_object('key', 'going_home', 'n', b)) end;
  elsif p_role = 'counsellor' then
    select count(*), count(*) filter (where k.planned_admission_on between v_today and v_today + 2) into a, b from crm.admission_case k where k.centre_id = any (p_centres) and k.closed_at is null and k.deleted_at is null and not k.is_training
      and not exists (select 1 from crm.admission y where y.admission_case_id = k.id and y.deleted_at is null);
    r := jsonb_build_array(jsonb_build_object('key', 'surgery_open', 'n', a), jsonb_build_object('key', 'surgery_soon', 'n', b));
  elsif p_role = 'cashless_desk' then
    select count(*) filter (where q.status in ('to_send', 'query')), count(*) filter (where q.status = 'sent') into a, b from crm.insurance_request q where q.centre_id = any (p_centres) and q.deleted_at is null and not q.is_training;
    r := jsonb_build_array(jsonb_build_object('key', 'ins_with_us', 'n', a), jsonb_build_object('key', 'ins_with_them', 'n', b));
  elsif p_role = 'ot_coordinator' then
    select count(*), count(*) filter (where o.status in ('in_ot', 'anaesthesia', 'started', 'ended')) into a, b from crm.ot_booking o where o.centre_id = any (p_centres) and o.deleted_at is null and not o.is_training and o.status <> 'cancelled' and o.slot_start >= t0 and o.slot_start < t1;
    r := jsonb_build_array(jsonb_build_object('key', 'ot_today', 'n', a), jsonb_build_object('key', 'ot_now', 'n', b));
  elsif p_role in ('patient_coordinator', 'followup_desk') then
    select count(distinct i.person_id) into a from crm_private.line_item i where i.centre_id = any (p_centres) and not i.is_training and (i.nobody or (i.late and i.days_late >= crm_private.rule_days('SLIPPED_AFTER', 1)));
    r := jsonb_build_array(jsonb_build_object('key', 'slipped', 'n', a));
  end if;
  return r;
end $$;

create or replace function crm_private.my_list(p_role uuid, p_centre uuid, p_tab text default 'now')
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_me uuid := crm_private.current_staff_id(); v_role crm.role; v_net boolean; v_centres uuid[]; v_end timestamptz := (crm_private.today_ist() + 1)::timestamp at time zone 'Asia/Kolkata'; v jsonb; v_people uuid[];
begin
  if v_me is null then raise exception 'Sign in first' using errcode = 'insufficient_privilege'; end if;
  select r.* into v_role from crm.role r where r.id = p_role and r.deleted_at is null;
  select coalesce(array_agg(c.id), '{}') into v_centres from crm.centre c where c.deleted_at is null and (p_centre is null or c.id = p_centre) and crm_private.has_role(p_role, c.id);
  if v_role.id is null or array_length(v_centres, 1) is null then raise exception 'You do not have this role here' using errcode = 'insufficient_privilege'; end if;
  v_net := v_role.code in ('patient_coordinator', 'unit_head');
  with mine as materialized (
    select k.id, k.centre_id, k.person_id, k.subject_type, k.subject_id, k.title, k.owner_role_id, k.owner_staff_id, k.due_at, k.warn_at, k.started_at, k.attempts, tt.code, tt.name as type_name,
      case when e.id is not null and k.owner_role_id <> p_role and k.owner_staff_id is distinct from v_me then 'up' when k.due_at >= v_end then 'later' else 'now' end as tab,
      case when k.owner_role_id <> p_role and k.owner_staff_id is distinct from v_me then ro.name end as other_desk, e.raised_at
    from crm.task k join crm.task_type tt on tt.id = k.task_type_id join crm.role ro on ro.id = k.owner_role_id
    left join lateral (select x.id, x.raised_at from crm.escalation x where x.task_id = k.id and x.to_role_id = p_role and x.closed_at is null limit 1) e on true
    where k.status = 'open' and k.deleted_at is null and k.centre_id = any (v_centres)
      and ((k.owner_role_id = p_role and (k.owner_staff_id is null or k.owner_staff_id = v_me))
        or (k.owner_staff_id = v_me and not crm_private.has_role(k.owner_role_id, k.centre_id))
        or e.id is not null
        -- A desk with nobody working at this centre: its work must still be seen.
        or (v_net and k.owner_staff_id is null and k.owner_role_id <> p_role and not exists (
              select 1 from crm.staff_role sr join crm.staff s on s.id = sr.staff_id and s.active and s.deleted_at is null and s.exited_at is null
              where sr.role_id = k.owner_role_id and sr.active and sr.deleted_at is null and (sr.centre_id is null or sr.centre_id = k.centre_id)))
        or (v_net and k.owner_staff_id is null and tt.code = 'NO_OWNER'))
  ), counts as (
    select count(distinct coalesce(person_id, id)) filter (where tab = 'now') as now, count(distinct coalesce(person_id, id)) filter (where tab = 'later') as later, count(distinct coalesce(person_id, id)) filter (where tab = 'up') as up,
      count(distinct coalesce(person_id, id)) filter (where tab = 'now' and due_at < now()) as late from mine
  ), one as (
    -- All checklist items of a patient are one line.
    select distinct on (coalesce(m.person_id, m.id), case when m.code = 'CHECKLIST_ITEM' then m.code else m.id::text end) m.*,
      count(*) over (partition by coalesce(m.person_id, m.id), case when m.code = 'CHECKLIST_ITEM' then m.code else m.id::text end) as same
    from mine m where m.tab = coalesce(nullif(p_tab, ''), 'now') order by coalesce(m.person_id, m.id), case when m.code = 'CHECKLIST_ITEM' then m.code else m.id::text end, m.due_at nulls last
  ), ranked as (
    select o.*, row_number() over (partition by coalesce(o.person_id, o.id) order by o.due_at nulls last, o.started_at) as rn, count(*) over (partition by coalesce(o.person_id, o.id)) as n from one o
  ), top as (
    select r.*, p.full_name, p.health1_id, p.date_of_birth, p.gender from ranked r left join crm.person p on p.id = r.person_id where r.rn = 1 and (r.person_id is null or p.deleted_at is null) order by r.due_at nulls last limit 100
  )
  select jsonb_build_object('counts', (select to_jsonb(c) from counts c), 'rows', coalesce((
    select jsonb_agg(jsonb_build_object('key', coalesce(t.person_id, t.id), 'task_id', t.id, 'code', t.code, 'type_name', t.type_name, 'subject_type', t.subject_type, 'subject_id', t.subject_id, 'person_id', t.person_id, 'name', t.full_name, 'h1', t.health1_id,
      'age', crm_private.age_of(t.date_of_birth), 'sex', t.gender, 'ticket', case when t.person_id is not null then crm_private.ticket_of(t.person_id) end,
      'detail', crm_private.task_detail(t.code, t.subject_type, t.subject_id, t.person_id, t.title), 'same', t.same, 'due_at', t.due_at, 'since', t.started_at, 'attempts', t.attempts,
      'colour', case when t.due_at <= now() then 'red' when t.warn_at <= now() then 'amber' else 'green' end, 'other_desk', t.other_desk, 'raised_at', t.raised_at,
      'more', case when t.n > 1 then (select jsonb_agg(jsonb_build_object('task_id', x.id, 'code', x.code, 'type_name', x.type_name, 'subject_type', x.subject_type, 'subject_id', x.subject_id, 'same', x.same, 'due_at', x.due_at,
                  'detail', crm_private.task_detail(x.code, x.subject_type, x.subject_id, x.person_id, x.title)) order by x.due_at nulls last) from ranked x where x.person_id = t.person_id and x.rn between 2 and 6) else '[]'::jsonb end
    ) order by t.due_at nulls last) from top t), '[]'::jsonb),
    'numbers', crm_private.desk_numbers(v_role.code, v_centres))
  into v;
  select array_agg(distinct (x ->> 'person_id')::uuid) into v_people from jsonb_array_elements(v -> 'rows') x where x ->> 'person_id' is not null;
  perform crm_private.log_list('my_work', v_people, p_centre);
  return v;
end $$;

-- 7. The line: Hospital now, one stop, and Not followed up ---------------------------------------------------------------------------------

create or replace function crm_private.line_list(p_centres uuid[], p_stop text, p_show text, p_desk text, p_limit int)
returns jsonb language sql stable security definer set search_path = '' as $$
  with i as materialized (
    select l.*, p.full_name, p.health1_id, p.date_of_birth, p.gender,
      row_number() over (partition by l.person_id order by l.nobody desc, l.late desc, l.days_late desc, l.due_at nulls last, l.since) as rn, count(*) over (partition by l.person_id) as n
    from crm_private.line_item l join crm.person p on p.id = l.person_id and p.deleted_at is null
    where l.centre_id = any (p_centres) and not l.is_training and (p_stop is null or l.stop = p_stop)
      and case p_show when 'late' then l.late or l.nobody when 'later' then l.later when 'slipped' then l.nobody or (l.late and l.days_late >= crm_private.rule_days('SLIPPED_AFTER', 1)) else not l.later end
      and (p_desk is null or (p_desk = 'nobody' and l.nobody) or l.desk_code = p_desk or (p_desk = 'hospital' and not l.nobody and l.desk_code is null))
  )
  select jsonb_build_object('total', (select count(*) from i where rn = 1), 'rows', coalesce((
    select jsonb_agg(jsonb_build_object('person_id', t.person_id, 'name', t.full_name, 'h1', t.health1_id, 'age', crm_private.age_of(t.date_of_birth), 'sex', t.gender, 'ticket', coalesce(t.ticket, crm_private.ticket_of(t.person_id)), 'centre_id', t.centre_id,
      'stop', t.stop, 'kind', t.kind, 'id', t.id, 'what', t.what, 'doctor', t.doctor, 'state', t.state, 'state_on', t.state_on, 'at', t.at, 'since', t.since, 'due_at', t.due_at, 'late', t.late, 'nobody', t.nobody, 'days_late', t.days_late,
      'desk', t.desk, 'desk_code', t.desk_code, 'staff', t.staff, 'task_id', t.task_id, 'task_code', t.task_code,
      'more', case when t.n > 1 then (select jsonb_agg(jsonb_build_object('stop', x.stop, 'kind', x.kind, 'id', x.id, 'what', x.what, 'doctor', x.doctor, 'state', x.state, 'state_on', x.state_on) order by x.rn) from i x where x.person_id = t.person_id and x.rn between 2 and 4) else '[]'::jsonb end
    ) order by t.nobody desc, t.late desc, t.days_late desc, t.due_at nulls last, t.at nulls last, t.since)
    from (select * from i where rn = 1 order by nobody desc, late desc, days_late desc, due_at nulls last, at nulls last, since limit p_limit) t), '[]'::jsonb))
$$;

create or replace function crm_private.hospital_now(p_centre uuid, p_stop text default null, p_show text default 'now')
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_centres uuid[] := crm_private.my_centres('line.view', p_centre); v jsonb; l jsonb; v_people uuid[];
begin
  if array_length(v_centres, 1) is null then raise exception 'You are not allowed to see the whole hospital' using errcode = 'insufficient_privilege'; end if;
  with i as materialized (select x.stop, x.person_id, x.later, x.late, x.nobody from crm_private.line_item x join crm.person p on p.id = x.person_id and p.deleted_at is null where x.centre_id = any (v_centres) and not x.is_training)
  select jsonb_build_object('stops', (select jsonb_agg(jsonb_build_object('code', s.code, 'name', s.name, 'help', s.help,
      'now', (select count(distinct i.person_id) from i where i.stop = s.code and not i.later), 'late', (select count(distinct i.person_id) from i where i.stop = s.code and (i.late or i.nobody)),
      'nobody', (select count(distinct i.person_id) from i where i.stop = s.code and i.nobody), 'later', (select count(distinct i.person_id) from i where i.stop = s.code and i.later)) order by s.display_order)
      from crm.line_stop s where s.active and s.deleted_at is null),
    'beds', (select jsonb_build_object('free', count(*) filter (where b.status = 'ready'), 'total', count(*)) from crm.bed b where b.centre_id = any (v_centres) and b.active and b.deleted_at is null),
    'people', (select count(distinct i.person_id) from i where not i.later), 'late', (select count(distinct i.person_id) from i where i.late or i.nobody)) into v;
  l := crm_private.line_list(v_centres, nullif(p_stop, ''), case when nullif(p_stop, '') is null then 'late' else p_show end, null, case when nullif(p_stop, '') is null then 8 else 200 end);
  select array_agg(distinct (x ->> 'person_id')::uuid) into v_people from jsonb_array_elements(l -> 'rows') x;
  perform crm_private.log_list('hospital_now', v_people, p_centre);
  return v || jsonb_build_object('list', l);
end $$;

create or replace function crm_private.slipping(p_centre uuid, p_stop text default null, p_desk text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_centres uuid[] := crm_private.my_centres('line.view', p_centre); v jsonb; l jsonb; v_people uuid[];
begin
  if array_length(v_centres, 1) is null then raise exception 'You are not allowed to see this list' using errcode = 'insufficient_privilege'; end if;
  with i as materialized (select x.stop, x.person_id, x.nobody, x.desk, x.desk_code from crm_private.line_item x join crm.person p on p.id = x.person_id and p.deleted_at is null
      where x.centre_id = any (v_centres) and not x.is_training and (x.nobody or (x.late and x.days_late >= crm_private.rule_days('SLIPPED_AFTER', 1))))
  select jsonb_build_object('desks', coalesce((select jsonb_agg(jsonb_build_object('code', d.code, 'name', d.name, 'n', d.n) order by d.code = 'nobody' desc, d.n desc) from (
        select case when i.nobody then 'nobody' else coalesce(i.desk_code, 'hospital') end as code, max(case when i.nobody then 'Nobody has it' else coalesce(i.desk, 'In the hospital') end) as name, count(distinct i.person_id) as n from i group by 1) d), '[]'::jsonb),
    'stops', coalesce((select jsonb_agg(jsonb_build_object('code', s.code, 'name', s.name, 'n', (select count(distinct i.person_id) from i where i.stop = s.code)) order by s.display_order) from crm.line_stop s where s.active and s.deleted_at is null), '[]'::jsonb),
    'people', (select count(distinct i.person_id) from i)) into v;
  l := crm_private.line_list(v_centres, nullif(p_stop, ''), 'slipped', nullif(p_desk, ''), 200);
  select array_agg(distinct (x ->> 'person_id')::uuid) into v_people from jsonb_array_elements(l -> 'rows') x;
  perform crm_private.log_list('not_followed_up', v_people, p_centre);
  return v || jsonb_build_object('list', l);
end $$;

-- 8. The patient's page -----------------------------------------------------------------------------------------------------------------------

create or replace function crm_private.patient_page(p_person uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare pe crm.person; v_items jsonb; v_road jsonb; v_from timestamptz := now() - interval '180 days'; v_names boolean; v_contact boolean; v_me uuid := crm_private.current_staff_id();
begin
  select * into pe from crm.person where id = p_person;
  if pe.id is null or v_me is null or not crm_private.can_any('person.view') or not crm_private.is_own_patient(p_person) then return null; end if;
  -- Names of tests and operations only for desks that work with them.
  v_names := crm_private.can_any('opd.view') or crm_private.can_any('order.view') or crm_private.can_any('case.view') or crm_private.can_any('bed.view');
  v_contact := crm_private.can('contact.view', pe.centre_id) or crm_private.can_any('contact.view');
  select coalesce(jsonb_agg(jsonb_build_object('kind', i.kind, 'stop', i.stop, 'id', i.id, 'what', case when v_names or i.kind in ('appointment', 'followup', 'lead', 'insurance', 'home') then i.what end, 'doctor', i.doctor,
      'state', i.state, 'state_on', i.state_on, 'at', i.at, 'since', i.since, 'plan_on', i.plan_on, 'ticket', i.ticket, 'later', i.later, 'late', i.late, 'nobody', i.nobody, 'days_late', i.days_late,
      'desk', i.desk, 'desk_code', i.desk_code, 'staff', i.staff, 'task_id', i.task_id, 'task_code', i.task_code, 'due_at', i.due_at, 'attempts', i.attempts, 'mine', case when i.task_id is null then false else crm_private.can_work_task(i.task_id) end)
      order by i.later, i.nobody desc, i.late desc, i.due_at nulls last, st.display_order), '[]'::jsonb)
  into v_items from crm_private.line_item i join crm.line_stop st on st.code = i.stop where i.person_id = p_person;
  -- When the patient last passed each stop, in the last half year.
  select jsonb_agg(jsonb_build_object('code', s.code, 'name', s.name, 'at', case s.code
      when 'enquiry' then (select max(l.created_at) from crm.lead l where l.person_id = p_person and l.deleted_at is null and l.created_at > v_from)
      when 'appointment' then (select max(a.slot_start) from crm.appointment a where a.person_id = p_person and a.deleted_at is null and a.status in ('arrived', 'completed') and a.slot_start > v_from)
      when 'opd' then (select max(v.arrived_at) from crm.opd_visit v where v.person_id = p_person and v.deleted_at is null and v.status = 'left' and v.arrived_at > v_from)
      when 'tests' then (select max(coalesce(o.reported_at, o.taken_at)) from crm.care_order o where o.person_id = p_person and o.deleted_at is null and coalesce(o.reported_at, o.taken_at) > v_from)
      when 'surgery' then (select max(c.advised_at) from crm.admission_case c where c.person_id = p_person and c.deleted_at is null and c.advised_at > v_from and exists (select 1 from crm.admission a where a.admission_case_id = c.id and a.deleted_at is null))
      when 'bed' then (select max(a.admitted_at) from crm.admission a where a.person_id = p_person and a.deleted_at is null and a.admitted_at > v_from)
      when 'theatre' then (select max(coalesce(o.out_at, o.ended_at)) from crm.ot_booking o where o.person_id = p_person and o.deleted_at is null and coalesce(o.out_at, o.ended_at) > v_from)
      when 'home' then (select max(d.left_at) from crm.discharge_case d where d.person_id = p_person and d.deleted_at is null and d.left_at > v_from)
      when 'followup' then (select max(f.done_at) from crm.followup_task f where f.person_id = p_person and f.deleted_at is null and f.status = 'done' and f.done_at > v_from) end) order by s.display_order)
  into v_road from crm.line_stop s where s.active and s.deleted_at is null;
  perform crm_private.log_list('person', array[p_person], pe.centre_id);
  return jsonb_build_object(
    'person', jsonb_build_object('id', pe.id, 'name', pe.full_name, 'h1', pe.health1_id, 'age', crm_private.age_of(pe.date_of_birth), 'sex', pe.gender, 'city', pe.city, 'language', pe.preferred_language, 'centre_id', pe.centre_id,
      'mobile', case when v_contact then (select x.value from crm.person_identifier x where x.person_id = pe.id and x.identifier_type = 'mobile' and x.deleted_at is null order by x.created_at limit 1) end, 'mobile_masked', pe.mobile_masked,
      'is_training', pe.is_training, 'merged_into_id', pe.merged_into_id, 'gone', pe.deleted_at is not null,
      'card', (select jsonb_build_object('tier', x.tier_name, 'priority', x.priority_opd) from crm_private.loyalty_brief(pe.id) x)),
    'items', v_items, 'road', v_road,
    'centres', (select coalesce(jsonb_agg(distinct x.c), '[]'::jsonb) from (select a.centre_id c from crm.admission a where a.person_id = p_person and a.status in ('arrived', 'admitted') and a.deleted_at is null union select v.centre_id from crm.opd_visit v where v.person_id = p_person and v.deleted_at is null union select pe.centre_id) x),
    'asks', coalesce((select jsonb_agg(to_jsonb(q)) from (select d.id, d.question, d.answer, d.status, d.created_at, d.answered_at, rf.name as from_desk, rt.name as to_desk, sf.full_name as from_name, sa.full_name as answered_by, d.from_staff_id = v_me as mine
        from crm.desk_ask d left join crm.role rf on rf.id = d.from_role_id join crm.role rt on rt.id = d.to_role_id join crm.staff sf on sf.id = d.from_staff_id left join crm.staff sa on sa.id = d.answered_by
        where d.person_id = p_person and d.deleted_at is null order by d.created_at desc limit 5) q), '[]'::jsonb),
    'family', (select count(*) from crm.person f where f.household_id = pe.household_id and pe.household_id is not null and f.id <> pe.id and f.deleted_at is null));
end $$;

-- 9. The call page ------------------------------------------------------------------------------------------------------------------------------

alter table crm.kb_article add column if not exists task_codes text[] not null default '{}';
comment on column crm.kb_article.task_codes is 'The kinds of call this script is shown for on the call page.';
update crm.kb_article a set task_codes = x.codes from (values
  ('First call to a new enquiry', array['LEAD_FIRST_CONTACT', 'LEAD_RETRY', 'LEAD_CALLBACK', 'MISSED_CALLBACK']),
  ('Confirm tomorrow''s appointment', array['APPT_CONFIRM', 'HC_CONFIRM', 'DAYCARE_CONFIRM']),
  ('Patient did not come: call back', array['NO_SHOW_CALLBACK', 'DAYCARE_MISSED']),
  ('Call the day before admission or surgery', array['PREOP_CALL']),
  ('Day-1 call after going home', array['FOLLOWUP', 'FOLLOWUP_UNREACHED'])) x(title, codes) where a.title = x.title and a.deleted_at is null;
insert into crm.kb_article (kind, desk, title, situation, body, reviewed, active, display_order, task_codes)
select 'script', x.desk, x.title, x.situation, x.body, false, true, x.ord, x.codes from (values
  ('front_desk', 'A test is not done yet', 'The doctor advised a test and it has not been done.', E'Say: "Namaste, I am <your name> from Health1 Hospital. Dr <doctor''s name> had advised a test for you. I am calling to help you get it done. Is this a good time?"\nIf they are coming: pick the day with them and tell them if they must come without eating.\nIf they did it outside: ask them to send or bring the report, so the doctor can see it.\nIf they do not want it: ask why, kindly. Cost, distance or fear can often be solved. Record the reason.\nNever say what the test may find. The doctor explains that.', 12, array['TEST_CALL']),
  ('front_desk', 'Telling a patient the result', 'The doctor has seen the report.', E'Say: "Namaste, I am <your name> from Health1 Hospital. Dr <doctor''s name> has seen your report."\nTell them only what the doctor wrote for you. If the doctor wrote "all fine", say: "The doctor has seen it and there is nothing to worry about. Please keep the report with you."\nIf they ask what the numbers mean, say: "The doctor will explain that. Shall I book a time?"\nSpeak only to the patient or the family member the patient has named.', 13, array['TEST_TELL']),
  ('call_centre', 'Booking the next visit', 'The doctor asked the patient to come back, or to see another Health1 doctor.', E'Say: "Namaste, I am <your name> from Health1 Hospital. Dr <doctor''s name> asked to see you again. Which day suits you?"\nOffer two days and times. Do not ask "do you want to come?".\nTell them to bring their old papers and reports.\nIf they feel better and do not want to come: say the doctor still likes to check, and offer a video visit. If they still say no, record the reason.', 14, array['VISIT_BOOK', 'HC_REPEAT']),
  ('any', 'Calling about an advised operation', 'Surgery or admission was advised and there is no date yet, the date was missed, or the operation was cancelled.', E'Say: "Namaste, I am <your name> from Health1 Hospital. I am calling about the treatment Dr <doctor''s name> advised. How are you feeling now?"\nListen first. Then ask: "What would help you decide?"\nIf it is money: talk about insurance, PMJAY / MA card and the estimate.\nIf it is fear or the family is not sure: offer a call or a visit with the doctor.\nIf they are comparing hospitals: ask what the other hospital offered, and note it.\nIf they agree: fix the date now.\nIf we cancelled their date: say sorry first, give the reason in simple words, and give the new date in the same call.\nNever push, and never promise a result.', 15, array['CASE_FOLLOW_UP', 'ADMIT_MISSED', 'SURGERY_REDATE']),
  ('insurance', 'Telling the patient what the insurer decided', 'The insurer approved, approved a part, or refused.', E'Approved: "Good news. <insurer> has approved your treatment. Let us fix the date."\nA part approved: "Your insurer has approved a part. Let me explain what you would pay yourself." Keep the approval paper open while you talk.\nRefused: "Your insurer has said no this time. There are other ways. Can I explain them?" Then talk about sending it again with more papers, PMJAY / MA card, or paying in cash.\nNever blame the patient or the insurer.', 16, array['INSURANCE_TELL'])
) x(desk, title, situation, body, ord, codes) where not exists (select 1 from crm.kb_article a where a.title = x.title and a.deleted_at is null);

create or replace function crm_private.call_card(p_task uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare k crm.task; v_code text; v_type text; pe crm.person; f crm.followup_task; a crm.appointment; c crm.admission_case; l crm.lead; q crm.insurance_request; v_contact boolean; v_reasons text; v_book boolean; j jsonb;
begin
  select * into k from crm.task where id = p_task and deleted_at is null;
  if k.id is null or not crm_private.can_work_task(k.id) then return null; end if;
  select code, name into v_code, v_type from crm.task_type where id = k.task_type_id;
  select * into pe from crm.person where id = k.person_id;
  v_contact := crm_private.can('contact.view', k.centre_id);
  if k.subject_type = 'appointment' then select * into a from crm.appointment where id = k.subject_id; end if;
  if k.subject_type = 'followup' then select * into f from crm.followup_task where id = k.subject_id; end if;
  if k.subject_type = 'admission_case' then select * into c from crm.admission_case where id = k.subject_id; end if;
  if k.subject_type = 'insurance_request' then
    select * into q from crm.insurance_request where id = k.subject_id;
    select * into c from crm.admission_case where id = q.admission_case_id;
  end if;
  if k.subject_type = 'ot_booking' then select x.* into c from crm.admission_case x join crm.ot_booking o on o.admission_case_id = x.id where o.id = k.subject_id; end if;
  if k.subject_type = 'lead' then select * into l from crm.lead where id = k.subject_id;
  elsif k.subject_type = 'appointment' then select * into l from crm.lead where person_id = k.person_id and closed_at is null and deleted_at is null order by created_at desc limit 1; end if;
  v_reasons := case when k.subject_type = 'lead' then 'lead' when v_code = 'APPT_CONFIRM' then 'appointment' when v_code in ('CASE_FOLLOW_UP', 'ADMIT_MISSED', 'SURGERY_REDATE') then 'admission_case' when v_code = 'TEST_CALL' then 'tests' else 'visits' end;
  v_book := k.subject_type = 'lead' or v_code in ('APPT_CONFIRM', 'NO_SHOW_CALLBACK', 'VISIT_BOOK');
  j := jsonb_build_object(
    'task', jsonb_build_object('id', k.id, 'code', v_code, 'type_name', v_type, 'title', k.title, 'detail', crm_private.task_detail(v_code, k.subject_type, k.subject_id, k.person_id, k.title), 'status', k.status, 'due_at', k.due_at, 'attempts', k.attempts, 'note', k.note,
        'subject_type', k.subject_type, 'subject_id', k.subject_id, 'centre_id', k.centre_id, 'started_at', k.started_at, 'done_by', (select full_name from crm.staff where id = k.completed_by)),
    'person', case when pe.id is null then null else jsonb_build_object('id', pe.id, 'name', pe.full_name, 'h1', pe.health1_id, 'age', crm_private.age_of(pe.date_of_birth), 'sex', pe.gender, 'city', pe.city, 'language', pe.preferred_language, 'ticket', crm_private.ticket_of(pe.id)) end,
    'phones', case when v_contact then (select coalesce(jsonb_agg(x.value order by x.created_at), '[]'::jsonb) from (select value, created_at from crm.person_identifier where person_id = k.person_id and identifier_type in ('mobile', 'phone') and deleted_at is null order by created_at limit 3) x) else '[]'::jsonb end,
    'phone_masked', pe.mobile_masked,
    'script', (select jsonb_build_object('title', s.title, 'body', s.body) from crm.kb_article s where v_code = any (s.task_codes) and s.active and s.deleted_at is null and (s.centre_id is null or s.centre_id = k.centre_id) order by s.display_order limit 1),
    'reasons', case when v_reasons in ('tests', 'visits') then (select coalesce(jsonb_agg(jsonb_build_object('code', r.code, 'name', r.name) order by r.display_order), '[]'::jsonb) from crm.decline_reason r where r.active and r.deleted_at is null and case v_reasons when 'tests' then r.for_tests else r.for_visits end)
                    else (select coalesce(jsonb_agg(jsonb_build_object('code', r.code, 'name', r.name, 'needs_date', r.needs_date) order by r.display_order), '[]'::jsonb) from crm.lost_reason r where r.active and r.deleted_at is null and r.applies_to = v_reasons) end,
    'last', coalesce((select jsonb_agg(to_jsonb(z)) from (
        select * from (select x.created_at as at, x.disposition_code as what, x.note, s.full_name as by from crm.call x left join crm.staff s on s.id = x.staff_id where x.person_id = k.person_id and x.deleted_at is null
          union all select y.contacted_at, coalesce(y.decision, y.kind), y.note, s.full_name from crm.case_contact y join crm.admission_case ac on ac.id = y.admission_case_id left join crm.staff s on s.id = y.staff_id where ac.person_id = k.person_id and y.deleted_at is null) u order by u.at desc limit 3) z), '[]'::jsonb));
  if a.id is not null then
    j := j || jsonb_build_object('appointment', jsonb_build_object('id', a.id, 'at', a.slot_start, 'status', a.status, 'consultant_id', a.consultant_id, 'doctor', (select full_name from crm.consultant where id = a.consultant_id), 'type', (select name from crm.appointment_type where id = a.appointment_type_id), 'type_code', (select code from crm.appointment_type where id = a.appointment_type_id)));
  end if;
  if l.id is not null then
    j := j || jsonb_build_object('lead', jsonb_build_object('id', l.id, 'concern', l.concern_text, 'speciality', (select name from crm.speciality where id = l.speciality_id), 'source', (select name from crm.source where id = l.source_id), 'campaign', (select name from crm.campaign where id = l.campaign_id),
        'attempts', l.attempts, 'callback_at', l.callback_at, 'since', l.created_at, 'city', l.city, 'payer', l.payer_type));
  end if;
  if f.id is not null then
    j := j || jsonb_build_object('followup', jsonb_build_object('id', f.id, 'kind', f.kind, 'step', f.step_code, 'title', f.title, 'due_on', f.due_on, 'note', f.note, 'attempts', f.attempts, 'consultant_id', f.consultant_id, 'speciality_id', f.to_speciality_id,
        'doctor', (select full_name from crm.consultant where id = f.consultant_id), 'from_doctor', (select full_name from crm.consultant where id = f.from_consultant_id)));
  end if;
  if c.id is not null then
    j := j || jsonb_build_object('case', jsonb_build_object('id', c.id, 'procedure', c.procedure_text, 'doctor', (select full_name from crm.consultant where id = c.consultant_id), 'advised_at', c.advised_at, 'planned_on', c.planned_admission_on, 'decision', c.decision, 'urgency', c.urgency,
        'estimate_shared', exists (select 1 from crm.estimate e join crm.estimate_version ev on ev.estimate_id = e.id where e.admission_case_id = c.id and ev.shared_at is not null)));
  end if;
  if q.id is not null then j := j || jsonb_build_object('insurance', jsonb_build_object('id', q.id, 'payer', (select name from crm.payer where id = q.payer_id), 'status', q.status, 'note', q.note)); end if;
  if v_code in ('TEST_CALL', 'TEST_TELL') then
    j := j || jsonb_build_object('tests', (select coalesce(jsonb_agg(jsonb_build_object('id', o.id, 'name', o.test_name, 'place', o.place, 'planned_on', o.planned_on, 'advised_at', o.created_at, 'doctor', cs.full_name, 'next_step', o.next_step, 'doctor_note', o.doctor_note, 'fasting', coalesce(ti.fasting, false)) order by o.created_at), '[]'::jsonb)
      from crm.care_order o left join crm.consultant cs on cs.id = o.consultant_id left join crm.test_item ti on ti.id = o.test_item_id where o.person_id = k.person_id and o.centre_id = k.centre_id and o.deleted_at is null and o.status = case when v_code = 'TEST_CALL' then 'advised' else 'seen' end));
  end if;
  if v_book then
    j := j || jsonb_build_object('doctors', (select coalesce(jsonb_agg(jsonb_build_object('id', d.id, 'name', d.full_name, 'speciality', sp.name, 'speciality_id', d.speciality_id) order by d.full_name), '[]'::jsonb) from crm.consultant d left join crm.speciality sp on sp.id = d.speciality_id
      where d.active and d.deleted_at is null and exists (select 1 from crm.consultant_session cs where cs.consultant_id = d.id and cs.centre_id = k.centre_id and cs.active and cs.deleted_at is null)));
  end if;
  perform crm_private.log_list('call_page', array[k.person_id], k.centre_id);
  return j;
end $$;

create or replace function crm_private.next_call(p_role uuid, p_centre uuid, p_codes text[], p_not uuid default null)
returns uuid language sql stable security definer set search_path = '' as $$
  select k.id from crm.task k join crm.task_type tt on tt.id = k.task_type_id join crm.person p on p.id = k.person_id and p.deleted_at is null
  where k.status = 'open' and k.deleted_at is null and tt.code = any (p_codes) and (p_centre is null or k.centre_id = p_centre) and crm_private.has_role(p_role, k.centre_id)
    and k.owner_role_id = p_role and (k.owner_staff_id is null or k.owner_staff_id = crm_private.current_staff_id())
    and k.due_at < (crm_private.today_ist() + 1)::timestamp at time zone 'Asia/Kolkata' and k.id is distinct from p_not
  order by k.due_at limit 1
$$;

-- What happened on a call, for the kinds of work that have no screen of their own. The others use their own functions.
create or replace function crm_private.task_answer(p_task uuid, p_answer text, p_note text default null, p_at timestamptz default null, p_reason text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare k crm.task; v_code text; v_note text := left(nullif(btrim(coalesce(p_note, '')), ''), 500); v_due timestamptz; v_hour int := extract(hour from now() at time zone 'Asia/Kolkata')::int; v_lead uuid; v_f uuid; v_open boolean; v_line text;
begin
  select * into k from crm.task where id = p_task and deleted_at is null for update;
  if k.id is null or not crm_private.can_work_task(k.id) then raise exception 'This is not on your list' using errcode = 'insufficient_privilege'; end if;
  if k.status <> 'open' then raise exception 'Someone has already done this' using errcode = 'check_violation'; end if;
  select code into v_code from crm.task_type where id = k.task_type_id;

  if p_answer = 'no_answer' then
    if k.subject_type = 'lead' then perform crm_private.lead_log_call(k.subject_id, 'no_answer', v_note); return; end if;
    if v_code = 'APPT_CONFIRM' then perform crm_private.appointment_confirm(k.subject_id, 'not_reached', v_note);
    elsif v_code = 'PREOP_CALL' then perform crm_private.preop_call(k.subject_id, 'not_reached', v_note);
    elsif v_code = 'FOLLOWUP' then perform crm_private.followup_log(k.subject_id, 'no_answer', v_note, null); end if;
    select status = 'open' into v_open from crm.task where id = k.id;
    if not v_open then return; end if;
    -- Try again in three hours, or tomorrow morning when the day is nearly over. Calls for tomorrow are tried again sooner.
    v_due := case when v_code in ('APPT_CONFIRM', 'PREOP_CALL', 'HC_CONFIRM', 'DAYCARE_CONFIRM') then case when v_hour < 19 then now() + interval '90 minutes' else (crm_private.today_ist() + 1 + time '08:30') at time zone 'Asia/Kolkata' end
                  when v_hour < 16 then now() + interval '3 hours' else (crm_private.today_ist() + 1 + time '10:30') at time zone 'Asia/Kolkata' end;
    v_line := 'No answer';
  elsif p_answer = 'again' then
    if p_at is null or p_at < now() - interval '1 minute' or p_at > now() + interval '90 days' then raise exception 'Pick when to call again' using errcode = 'check_violation'; end if;
    if k.subject_type = 'lead' then perform crm_private.lead_log_call(k.subject_id, 'spoke', v_note); perform crm_private.lead_set_callback(k.subject_id, p_at, v_note); return; end if;
    v_due := p_at; v_line := 'Asked us to call again';
  elsif p_answer = 'declined' and v_code in ('NO_SHOW_CALLBACK', 'HC_REPEAT') then
    if not exists (select 1 from crm.decline_reason r where r.code = upper(coalesce(p_reason, '')) and r.active and r.deleted_at is null) then raise exception 'Pick why the patient is not coming' using errcode = 'check_violation'; end if;
    perform crm_private.finish_task(k.id, 'done', 'Not coming: ' || lower(p_reason) || coalesce(', ' || v_note, ''), 'screen', null, null);
    if v_code = 'NO_SHOW_CALLBACK' then
      select id into v_lead from crm.lead where person_id = k.person_id and centre_id = k.centre_id and closed_at is null and deleted_at is null order by created_at desc limit 1;
      if v_lead is not null then
        perform crm_private.lead_close(v_lead, case upper(p_reason) when 'COST' then 'PRICE' when 'ELSEWHERE' then 'WENT_ELSEWHERE' when 'FAR' then 'OUTSIDE_AREA' when 'NOT_REACHED' then 'NOT_REACHABLE' else 'NOT_RELEVANT' end, coalesce(v_note, 'Did not come and does not want another appointment'), null);
      end if;
      for v_f in select f.id from crm.followup_task f where f.person_id = k.person_id and f.kind = 'visit' and f.status = 'due' and f.deleted_at is null and f.step_code in ('REVIEW', 'REFERRAL')
                   and (f.appointment_id = k.subject_id or f.consultant_id = (select consultant_id from crm.appointment where id = k.subject_id)) loop
        perform crm_private.visit_due_plan(v_f, 'declined', null, null, null, p_reason, v_note);
      end loop;
    end if;
    return;
  elsif (p_answer = 'told' and v_code = 'INSURANCE_TELL') or (p_answer = 'coming' and v_code in ('HC_CONFIRM', 'DAYCARE_CONFIRM')) then
    perform crm_private.finish_task(k.id, 'done', coalesce(v_note, case p_answer when 'told' then 'Told the patient' else 'Coming' end), 'screen', null, null); return;
  elsif p_answer = 'stopped' and v_code = 'DAYCARE_MISSED' then
    if v_note is null then raise exception 'Write what the patient said' using errcode = 'check_violation'; end if;
    perform crm_private.finish_task(k.id, 'done', 'Not coming again: ' || v_note, 'screen', null, null); return;
  elsif p_answer in ('fine', 'concern', 'not_found') and v_code = 'FOLLOWUP_UNREACHED' then
    if p_answer <> 'fine' and v_note is null then raise exception 'Write what you found out' using errcode = 'check_violation'; end if;
    if p_answer <> 'not_found' then
      update crm.followup_task set status = 'done', outcome = p_answer, note = coalesce(v_note, note), red_flag = (p_answer = 'concern'), done_at = now(), done_by = crm_private.current_staff_id() where id = k.subject_id;
      if p_answer = 'concern' then perform crm_private.new_task('FOLLOWUP_CONCERN', k.centre_id, k.person_id, 'followup_concern', k.subject_id); end if;
    end if;
    perform crm_private.finish_task(k.id, 'done', case p_answer when 'fine' then coalesce(v_note, 'Reached, all fine') when 'concern' then 'Reached, has a problem: ' || v_note else 'Could not be found: ' || v_note end, 'screen', null, null);
    return;
  else
    raise exception 'Pick what happened on the call' using errcode = 'check_violation';
  end if;

  update crm.task set attempts = attempts + 1, due_at = v_due, warn_at = v_due - interval '30 minutes', warned_at = null, missed_at = null, note = left(concat_ws(' / ', note, to_char(now() at time zone 'Asia/Kolkata', 'FMDD Mon FMHH12:MI am') || ': ' || v_line || coalesce(', ' || v_note, '')), 1000) where id = k.id;
  update crm.escalation set closed_at = now(), closed_by = crm_private.current_staff_id(), closing_note = coalesce(closing_note, v_line || ', trying again') where task_id = k.id and closed_at is null;
  perform crm_private.write_event('task.tried', k.centre_id, 'task', k.id, jsonb_build_object('task_id', k.id, 'task_code', v_code, 'answer', p_answer, 'attempt_no', k.attempts + 1), k.person_id, (select health1_id from crm.person where id = k.person_id));
end $$;

-- "I will take this one."
create or replace function crm_private.task_take(p_task uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare k crm.task;
begin
  select * into k from crm.task where id = p_task and deleted_at is null for update;
  if k.id is null or not crm_private.can_work_task(k.id) then raise exception 'This is not on your list' using errcode = 'insufficient_privilege'; end if;
  if k.status <> 'open' then raise exception 'Someone has already done this' using errcode = 'check_violation'; end if;
  update crm.task set owner_staff_id = crm_private.current_staff_id() where id = k.id;
  perform crm_private.write_event('task.assigned', k.centre_id, 'task', k.id, jsonb_build_object('task_id', k.id, 'owner_staff_id', crm_private.current_staff_id()), k.person_id);
end $$;

-- 10. Anything open with nobody goes to the patient coordinator -----------------------------------------------------------------------------------

create or replace function crm_private.nobody_sweep()
returns int language plpgsql security definer set search_path = '' as $$
declare r record; n int := 0;
begin
  -- Those that have a next step again are closed by themselves.
  for r in select k.id from crm.task k join crm.task_type tt on tt.id = k.task_type_id and tt.code = 'NO_OWNER' where k.status = 'open' and k.deleted_at is null and k.subject_type = 'open_item'
             and not exists (select 1 from crm_private.open_item i where i.id = k.subject_id and i.task_id is null and i.plan_on is null) loop
    perform crm_private.finish_task(r.id, 'done', 'It has a next step now', 'engine', null, null);
  end loop;
  for r in select i.id, i.centre_id, i.person_id, i.what, i.kind from crm_private.line_item i join crm.person p on p.id = i.person_id and p.deleted_at is null
           where i.nobody and not i.is_training and i.since < now() - interval '24 hours' limit 300 loop
    perform crm_private.new_task('NO_OWNER', r.centre_id, r.person_id, 'open_item', r.id, 'Nobody has this patient: ' || coalesce(r.what, r.kind)); n := n + 1;
  end loop;
  return n;
end $$;
select cron.schedule('crm-nobody-sweep', '7,22,37,52 * * * *', $$select crm_private.nobody_sweep()$$);

-- 11. Wrappers and rights --------------------------------------------------------------------------------------------------------------------------------

create or replace function crm.my_list(p_role uuid, p_centre uuid, p_tab text default 'now') returns jsonb language sql set search_path = '' as $$ select crm_private.my_list(p_role, p_centre, p_tab) $$;
create or replace function crm.hospital_now(p_centre uuid default null, p_stop text default null, p_show text default 'now') returns jsonb language sql set search_path = '' as $$ select crm_private.hospital_now(p_centre, p_stop, p_show) $$;
create or replace function crm.slipping(p_centre uuid default null, p_stop text default null, p_desk text default null) returns jsonb language sql set search_path = '' as $$ select crm_private.slipping(p_centre, p_stop, p_desk) $$;
create or replace function crm.patient_page(p_person uuid) returns jsonb language sql set search_path = '' as $$ select crm_private.patient_page(p_person) $$;
create or replace function crm.call_card(p_task uuid) returns jsonb language sql set search_path = '' as $$ select crm_private.call_card(p_task) $$;
create or replace function crm.next_call(p_role uuid, p_centre uuid, p_codes text[], p_not uuid default null) returns uuid language sql stable set search_path = '' as $$ select crm_private.next_call(p_role, p_centre, p_codes, p_not) $$;
create or replace function crm.task_answer(p_task uuid, p_answer text, p_note text default null, p_at timestamptz default null, p_reason text default null) returns void language sql set search_path = '' as $$ select crm_private.task_answer(p_task, p_answer, p_note, p_at, p_reason) $$;
create or replace function crm.task_take(p_task uuid) returns void language sql set search_path = '' as $$ select crm_private.task_take(p_task) $$;

do $$ declare f record; begin
  for f in select p.oid::regprocedure as sig, p.proname, n.nspname from pg_catalog.pg_proc p join pg_catalog.pg_namespace n on n.oid = p.pronamespace
           where n.nspname in ('crm', 'crm_private') and p.proname in ('my_session', 'my_list', 'hospital_now', 'slipping', 'patient_page', 'call_card', 'next_call', 'task_answer', 'task_take', 'log_list', 'my_centres', 'age_of', 'task_detail', 'ticket_of', 'desk_numbers', 'line_list', 'nobody_sweep') loop
    execute format('revoke execute on function %s from public, anon, authenticated', f.sig);
    execute format('grant execute on function %s to service_role', f.sig);
    if f.proname in ('my_session', 'my_list', 'hospital_now', 'slipping', 'patient_page', 'call_card', 'next_call', 'task_answer', 'task_take') then execute format('grant execute on function %s to authenticated', f.sig); end if;
  end loop;
end $$;
select crm_private.attach_audit();
