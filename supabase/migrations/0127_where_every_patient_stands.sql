-- 0127: where every patient stands. One worked-out row for each open step of each patient (crm.line_row): stop, stage, owner desk,
-- due time, value, last contact, the risk of losing the patient (or of a delay) and the reasons for it. Work queues, the menu
-- numbers and the command centre read this one table, so they stay fast with thousands of patients. The weights of the risk
-- are in crm.risk_rule (Settings). Every event and task change brings the patient up to date when the work is saved, and
-- everyone is worked out again every five minutes because lateness grows with time.
-- Rollback: unschedule the job crm-line-refresh and disable the triggers event_line_note, task_line_note, event_line_flush and
-- task_line_flush. Nothing else reads or writes the two tables, so they can stay.

-- 1. The rules for the risk of losing a patient, or of a delay. A person can read and change every one of them.
create table crm.risk_rule (
  id uuid primary key default gen_random_uuid(),
  centre_id uuid references crm.centre (id),
  code text not null,
  stops text[] not null,
  name text not null,
  reason text not null,
  advice text,
  points numeric not null default 0,
  start_at numeric not null default 0,
  max_points numeric not null default 30 check (max_points >= 0),
  active boolean not null default true,
  display_order int not null default 0,
  created_at timestamptz not null default now(),
  created_by uuid references crm.staff (id),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index risk_rule_code_idx on crm.risk_rule (code) where active and deleted_at is null;
create index risk_rule_centre_idx on crm.risk_rule (centre_id);
create trigger risk_rule_touch before update on crm.risk_rule for each row execute function crm_private.touch_updated_at();
alter table crm.risk_rule enable row level security;
create policy risk_rule_read on crm.risk_rule for select to authenticated using ((select crm_private.current_staff_id()) is not null);
create policy risk_rule_add on crm.risk_rule for insert to authenticated with check (crm_private.can('masters.manage', centre_id));
create policy risk_rule_change on crm.risk_rule for update to authenticated using (crm_private.can('masters.manage', centre_id)) with check (crm_private.can('masters.manage', centre_id));

insert into crm.risk_rule (code, stops, name, reason, advice, points, start_at, max_points, display_order) values
  ('BASE', '{enquiry}', 'Every enquiry starts with', '', null, 20, 0, 20, 1), ('BASE', '{appointment}', 'Every appointment starts with', '', null, 8, 0, 8, 2), ('BASE', '{opd}', 'Every OPD patient starts with', '', null, 4, 0, 4, 3),
  ('BASE', '{tests}', 'Every advised test starts with', '', null, 16, 0, 16, 4), ('BASE', '{surgery}', 'Every surgery patient starts with', '', null, 22, 0, 22, 5), ('BASE', '{insurance}', 'Every insurance request starts with', '', null, 14, 0, 14, 6),
  ('BASE', '{bed,theatre}', 'Every patient in bed or theatre starts with', '', null, 4, 0, 4, 7), ('BASE', '{home,followup}', 'Every patient going home or at home starts with', '', null, 7, 0, 7, 8),
  ('NOT_CALLED', '{enquiry}', 'Minutes without a first call', 'Not called yet, {words} after asking', 'Call now. The first hospital to call usually gets the patient.', 0.5, 5, 45, 10),
  ('FIRST_CALL_SLOW', '{enquiry}', 'Minutes the first call took', 'The first call came after {words}', null, 0.1, 30, 10, 11),
  ('NO_CONTACT', '{enquiry,surgery}', 'Days since anyone spoke to the patient', 'Nobody has spoken to the patient for {n} days', 'Call today and ask what holds the family back.', 7, 1, 35, 12),
  ('NO_CONTACT', '{tests,followup}', 'Days since anyone spoke to the patient (tests and follow-up)', 'Nobody has spoken to the patient for {n} days', 'Call and ask how the patient is.', 3, 3, 15, 13),
  ('NO_ANSWER', '{enquiry,appointment,surgery,tests,followup}', 'Calls that were not answered', '{n} calls not answered', 'Try in the evening, or send a WhatsApp first.', 8, 0, 28, 14),
  ('LATE', '{enquiry,appointment,opd,tests,surgery,insurance,bed,theatre,home,followup}', 'Days the next step is late', 'The next step is {words} late', 'Do the next step now, or give it to someone who can.', 9, 0, 27, 15),
  ('NOBODY', '{enquiry,appointment,opd,tests,surgery,insurance,bed,theatre,home,followup}', 'No desk has the patient', 'No desk has this patient', 'Take the patient yourself or give the patient to a desk.', 20, 0, 20, 16),
  ('MISSED_BEFORE', '{enquiry,appointment,surgery,tests}', 'Visits missed before', 'Did not come {n} times before', 'Call the day before, and again in the morning.', 12, 0, 24, 17),
  ('FAR', '{enquiry,appointment,surgery,followup}', 'Lives in another town', 'Comes from {words}', 'Offer a video visit, or everything in one day.', 6, 0, 6, 18),
  ('UNCONFIRMED', '{appointment}', 'Coming soon and not confirmed', 'Not confirmed yet', 'Confirm by phone, or offer a video visit.', 14, 0, 14, 19),
  ('BOOKED_LONG', '{appointment}', 'Days between booking and visit', 'Booked {n} days ahead', 'Offer an earlier time if one is free.', 2, 4, 14, 20),
  ('MOVED', '{appointment,surgery}', 'Times the date was moved', 'Date moved {n} times', 'Ask why, and fix a day while on the call.', 10, 0, 25, 21),
  ('COST_NOT_TOLD', '{surgery}', 'Days without knowing the cost', 'Cost not told yet, {words} after the advice', 'Tell the cost now, with the package price.', 10, 0.5, 25, 22),
  ('COMPARING', '{surgery}', 'Comparing with another hospital', 'Comparing with another hospital', 'Ask the doctor to call the patient today.', 22, 0, 22, 23),
  ('THINKING', '{surgery}', 'Family is thinking', 'The family is still thinking', 'Ask who decides at home, and speak to that person.', 8, 0, 8, 24),
  ('HIGH_COST', '{surgery}', 'High cost without insurance, in lakh', 'High cost and no insurance', 'Offer instalments, or a smaller package.', 3, 1.5, 14, 25),
  ('INSURER_NO', '{surgery}', 'The insurer said no', 'The insurer said no', 'Tell the family, offer to pay a part, or write to the insurer again.', 28, 0, 28, 26),
  ('INSURER_WAIT', '{surgery,insurance}', 'Hours the insurer has not answered', 'The insurer has not answered for {words}', 'Call the insurer, then send a second mail.', 0.5, 24, 25, 27),
  ('INSURER_ASKED', '{surgery,insurance}', 'Hours a question of the insurer is open', 'The insurer''s question is open for {words}', 'Answer the question first. Nothing moves until then.', 1.2, 2, 35, 28),
  ('TO_SEND_WAIT', '{insurance}', 'Hours a request has not been sent', 'Request not sent yet, {words}', 'Send the request now.', 2, 1, 30, 29),
  ('TEST_NOT_DONE', '{tests}', 'Days an advised test is not done', 'Not done, {n} days after the advice', 'Call, tell the price and fix a day.', 7, 1, 35, 30),
  ('CRITICAL', '{tests}', 'Critical result not seen', 'Critical result, the doctor has not seen it', 'Call the doctor now.', 60, 0, 60, 31),
  ('REPORT_WAIT', '{tests}', 'Days a report waits for the doctor', 'The report waits for the doctor since {words}', 'Show the report to the doctor today.', 12, 0.5, 30, 32),
  ('RED_FLAG', '{followup}', 'Told us about a problem', 'Told us about a problem', 'The doctor should speak to the patient today.', 50, 0, 50, 33),
  ('UNHAPPY', '{appointment,opd,tests,surgery,bed,home,followup}', 'Was unhappy with us', 'Was unhappy with us', 'Read the complaint before you call.', 15, 0, 15, 34),
  ('PAPERS_OPEN', '{surgery}', 'Papers open when the admission is near', '{n} papers still open and the admission is near', 'Open the papers and finish what is missing.', 2, 0, 20, 35),
  ('DATE_PASSED', '{surgery}', 'Did not come on the planned day', 'Did not come on the planned day', 'Call now and fix a new date.', 25, 0, 25, 36),
  ('WAITING', '{opd}', 'Minutes waiting in the OPD', 'Waiting for {words}', 'Tell the patient how long it will take.', 0.8, 20, 60, 37),
  ('LONG_STAY', '{bed}', 'Days in bed beyond the plan', '{n} days longer than planned', 'Ask the doctor for a new going-home date.', 10, 0, 40, 38),
  ('DISCHARGE_SLOW', '{home}', 'Minutes a discharge is over its time', 'Going home is {words} over its time', 'Open the discharge and call the desk it waits for.', 0.25, 0, 60, 39),
  ('THEATRE_LATE', '{theatre}', 'Minutes an operation is late', 'Should have started {words} ago', 'Call the ward and the theatre.', 0.8, 5, 60, 40),
  ('CARD', '{enquiry,appointment,surgery,tests,followup}', 'Has a loyalty card (lowers the risk)', '', null, -6, 0, 6, 50),
  ('CONFIRMED', '{appointment}', 'Has confirmed (lowers the risk)', '', null, -6, 0, 6, 51),
  ('KNOWN', '{enquiry,appointment,surgery,tests}', 'Has been here before (lowers the risk)', '', null, -5, 1, 5, 52);

-- 2. Where every patient stands: one row for each open step. Worked out from the records, never typed.
create table crm.line_row (
  id uuid primary key default gen_random_uuid(),
  centre_id uuid not null references crm.centre (id),
  person_id uuid not null references crm.person (id),
  kind text not null,
  subject_id uuid not null,
  stop text not null,
  stage text not null,
  stage_since timestamptz not null default now(),
  what text,
  consultant_id uuid references crm.consultant (id),
  doctor text,
  speciality_id uuid references crm.speciality (id),
  payer_type text,
  payer_id uuid references crm.payer (id),
  value_paise bigint,
  state text,
  state_on date,
  plan_on date,
  at timestamptz,
  since timestamptz,
  ticket text,
  task_id uuid references crm.task (id),
  task_code text,
  desk_id uuid references crm.role (id),
  staff_id uuid references crm.staff (id),
  due_at timestamptz,
  attempts int not null default 0,
  late_from timestamptz,
  nobody boolean not null default false,
  last_contact_at timestamptz,
  risk smallint not null default 0,
  reasons jsonb not null default '[]'::jsonb,
  is_training boolean not null default false,
  open boolean not null default true,
  opened_at timestamptz not null default now(),
  closed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (kind, subject_id)
);
create index line_row_queue_idx on crm.line_row (centre_id, stop, risk desc) where open;
create index line_row_person_idx on crm.line_row (person_id);
create index line_row_desk_idx on crm.line_row (desk_id, centre_id, due_at) where open;
create index line_row_staff_idx on crm.line_row (staff_id) where open;
create index line_row_consultant_idx on crm.line_row (consultant_id) where open;
create index line_row_task_idx on crm.line_row (task_id);
create index line_row_speciality_idx on crm.line_row (speciality_id) where open;
create index line_row_payer_idx on crm.line_row (payer_id) where open;
alter table crm.line_row enable row level security;
create policy line_row_read on crm.line_row for select to authenticated using (crm_private.can('line.view', centre_id));
-- Only the app's own functions read and write it: it holds amounts, which some roles may not see.
revoke all on crm.line_row from anon, authenticated;

-- Worked-out tables are not copied into the audit log again: the records they come from already are.
create or replace function crm_private.attach_audit() returns void language plpgsql security definer set search_path = '' as $$
declare r record;
begin
  for r in
    select c.oid, c.relname from pg_catalog.pg_class c
    join pg_catalog.pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'crm' and c.relkind = 'r' and not c.relispartition
      and c.relname not in ('audit_log', 'webhook_inbox', 'line_row', 'line_day')
      and not exists (select 1 from pg_catalog.pg_trigger t where t.tgrelid = c.oid and t.tgname = c.relname || '_audit')
  loop
    execute format('create trigger %I after insert or update on crm.%I for each row execute function crm_private.audit_row()', r.relname || '_audit', r.relname);
  end loop;
end $$;
select crm_private.attach_audit();

-- A time in everyday words.
create or replace function crm_private.dur_words(p_minutes numeric) returns text language sql immutable set search_path = '' as $$
  select case when p_minutes is null then null when p_minutes < 60 then greatest(1, floor(p_minutes))::int || ' min' when p_minutes < 48 * 60 then floor(p_minutes / 60)::int || ' h' else floor(p_minutes / 1440)::int || ' days' end
$$;

-- 3. The working-out, for every open step.
create or replace view crm_private.line_calc as
select i.kind, i.id as subject_id, i.centre_id, i.person_id, st.stop, st.stage, i.what, i.consultant_id, i.doctor,
  coalesce(l.speciality_id, f.to_speciality_id, c.speciality_id, co.speciality_id) as speciality_id,
  coalesce(c.payer_type, l.payer_type, ad.payer_type) as payer_type, coalesce(q.payer_id, c.payer_id) as payer_id,
  case when i.kind = 'insurance' then coalesce(q.approved_paise, q.requested_paise) when c.id is not null then greatest(0, coalesce(e.total_paise, c.estimate_amount_paise) - coalesce(c.discount_approved_paise, 0)) end as value_paise,
  i.state, i.state_on, i.plan_on, i.at, i.since, i.ticket, i.task_id, i.task_code, t.owner_role_id as desk_id,
  coalesce(t.owner_staff_id, case when i.kind = 'case' then c.counsellor_staff_id when i.kind = 'lead' then l.owner_staff_id end) as staff_id,
  i.due_at, coalesce(i.attempts, 0) as attempts, lf.late_from, i.nobody, lc.at as last_contact_at,
  greatest(1, least(99, round(coalesce(k.risk, 1))))::smallint as risk, coalesce(k.reasons, '[]'::jsonb) as reasons, i.is_training
from crm_private.line_item i
join crm.person p on p.id = i.person_id and p.deleted_at is null and p.merged_into_id is null
join crm.centre ce on ce.id = i.centre_id
left join crm.task t on t.id = i.task_id
left join crm.consultant co on co.id = i.consultant_id
left join crm.lead l on i.kind = 'lead' and l.id = i.id
left join crm.appointment a on i.kind = 'appointment' and a.id = i.id
left join crm.opd_visit v on i.kind = 'opd' and v.id = i.id
left join crm.care_order o on i.kind = 'order' and o.id = i.id
left join crm.insurance_request q on i.kind = 'insurance' and q.id = i.id
left join crm.ot_booking ob on i.kind = 'theatre' and ob.id = i.id
left join crm.discharge_case d on i.kind = 'home' and d.id = i.id
left join crm.followup_task f on i.kind in ('followup', 'review', 'referral') and f.id = i.id
left join crm.admission ad on ad.id = case i.kind when 'stay' then i.id when 'home' then d.admission_id when 'theatre' then ob.admission_id when 'insurance' then q.admission_id end
left join crm.admission_case c on c.id = case i.kind when 'case' then i.id when 'theatre' then coalesce(ob.admission_case_id, ad.admission_case_id) when 'insurance' then coalesce(q.admission_case_id, ad.admission_case_id) else ad.admission_case_id end
left join lateral (select ev.total_paise, ev.shared_at from crm.estimate x join crm.estimate_version ev on ev.estimate_id = x.id and ev.deleted_at is null where x.admission_case_id = c.id and x.deleted_at is null order by (ev.shared_at is not null) desc, ev.version_no desc limit 1) e on true
left join lateral (select count(*) as n from crm.checklist_instance n join crm.checklist_item ci on ci.checklist_instance_id = n.id and ci.deleted_at is null and ci.status not in ('done', 'waived')
  where i.kind = 'case' and c.planned_admission_on is not null and n.admission_case_id = c.id and n.deleted_at is null) pp on true
left join lateral (select y.status, y.sent_at, y.query_at from crm.insurance_request y where i.kind = 'case' and y.admission_case_id = c.id and y.kind = 'preauth' and y.status <> 'withdrawn' and y.deleted_at is null order by y.created_at desc limit 1) pa on true
left join lateral (select greatest(l.contacted_at, e.shared_at,
    (select max(x.started_at) from crm.call x where x.person_id = i.person_id and x.disposition_code = 'spoke' and x.deleted_at is null),
    (select max(x.contacted_at) from crm.case_contact x where x.admission_case_id = c.id and x.deleted_at is null),
    (select max(x.arrived_at) from crm.opd_visit x where x.person_id = i.person_id and x.status <> 'cancelled' and x.deleted_at is null),
    (select max(x.done_at) from crm.followup_task x where x.person_id = i.person_id and x.status = 'done' and x.deleted_at is null)) as at) lc on true
left join lateral (select count(*) filter (where x.status = 'no_show') as missed, count(*) filter (where x.status = 'completed') as came from crm.appointment x where x.person_id = i.person_id and x.deleted_at is null) ap on true
left join lateral (select count(*) as n from crm.event x where i.kind = 'case' and c.planned_admission_on is not null and x.subject_type = 'admission_case' and x.subject_id = c.id and x.name = 'admission.date.booked' and x.payload ->> 'changed' = 'true') mv on true
left join lateral (select (exists (select 1 from crm.grievance g where g.person_id = i.person_id and g.status not in ('closed', 'resolved') and g.deleted_at is null) or exists (select 1 from crm.service_recovery r where r.person_id = i.person_id and r.status <> 'closed' and r.deleted_at is null))::int as n) un on true
cross join lateral (select case when i.kind = 'insurance' then 'insurance' else i.stop end as stop,
  case i.kind
    when 'lead' then case when l.first_response_at is null then 'new' when l.contacted_at is null then 'trying' when l.callback_at > now() then 'later' else 'spoke' end
    when 'appointment' then case when a.slot_start < now() - interval '30 minutes' then 'not_here' when a.confirmed_at is not null then 'confirmed' else 'booked' end
    when 'daycare' then case when i.stop = 'appointment' then 'booked' else 'chair' end
    when 'health_check' then case when i.stop = 'appointment' then 'booked' when i.state like 'Tests%' then 'to_do' when i.state like 'Report awaited%' then 'report' else 'tell' end
    when 'missed_visit' then 'missed' when 'missed_daycare' then 'missed'
    when 'opd' then case when v.visit_date < crm_private.today_ist() then 'old' when v.status in ('waiting', 'vitals_done') then 'waiting' when v.status = 'in_consult' then 'with_doctor' when v.outcome_id is null then 'advice' else 'leaving' end
    when 'opinion' then 'opinion'
    when 'order' then case when o.status = 'advised' and o.place = 'here' and o.planned_on is null then 'no_plan' when o.status = 'advised' then 'planned' when o.status = 'ordered' then 'to_do' when o.status = 'taken' then 'report' when o.status = 'reported' then 'doctor' else 'tell' end
    when 'case' then case when c.planned_admission_on < crm_private.today_ist() then 'missed' when c.planned_admission_on is not null and pp.n = 0 then 'ready' when c.planned_admission_on is not null then 'dated' when e.shared_at is null then 'advised' else 'told' end
    when 'insurance' then q.status
    when 'stay' then case when ad.status = 'arrived' then 'arrived' when ad.ward_accepted_at is null then 'to_ward' else 'in_ward' end
    when 'cross_consult' then 'asked'
    when 'theatre' then case when ob.status = 'booked' then 'booked' else 'in_theatre' end
    when 'redate' then 'redate'
    when 'home' then case when d.status = 'planned' then 'planned' when i.what is null then 'ready' else 'going' end
    when 'followup' then 'call' when 'review' then 'visit' when 'referral' then 'visit' else i.kind end as stage) st
cross join lateral (select case when i.nobody then i.since else least(i.due_at, case
    when st.stage in ('booked', 'confirmed', 'not_here') and i.kind in ('appointment', 'daycare') then i.at + interval '30 minutes'
    when st.stage = 'old' then i.since when st.stage = 'waiting' then i.since + interval '30 minutes'
    when st.stage = 'arrived' then i.since + interval '1 hour'
    when i.kind = 'theatre' and ob.status in ('booked', 'sent_for') then i.at + interval '15 minutes'
    when i.kind = 'home' and d.status = 'in_progress' then d.fit_at + make_interval(mins => d.target_minutes)
    when i.task_id is null and i.plan_on is not null then (i.plan_on + 1)::timestamp at time zone 'Asia/Kolkata' end) end as late_from) lf
left join lateral (
  select sum(z.pts) as risk, jsonb_agg(jsonb_build_object('code', z.code, 'text', z.words, 'points', round(z.pts), 'advice', z.advice) order by z.pts desc) filter (where z.words <> '' and z.pts >= 3) as reasons
  from (
    select r.code, r.advice, sign(r.points) * least(r.max_points, abs(r.points) * (x.n - r.start_at)) as pts, replace(replace(r.reason, '{n}', floor(x.n)::int::text), '{words}', coalesce(x.words, crm_private.dur_words(x.n * x.unit), '')) as words
    from (values
      ('BASE', 1::numeric, 1::numeric, null::text),
      ('NOT_CALLED', case when st.stage = 'new' then extract(epoch from now() - l.created_at) / 60 end, 1, null),
      ('FIRST_CALL_SLOW', case when i.kind = 'lead' then extract(epoch from l.first_response_at - l.created_at) / 60 end, 1, null),
      ('NO_CONTACT', case when st.stage not in ('new', 'later') then extract(epoch from now() - coalesce(lc.at, i.since)) / 86400 end, 1440, null),
      ('NO_ANSWER', case when i.kind = 'lead' and l.contacted_at is null then greatest(l.attempts, coalesce(i.attempts, 0)) else i.attempts end, 1, null),
      ('LATE', case when not i.nobody and lf.late_from < now() then extract(epoch from now() - lf.late_from) / 86400 end, 1440, null),
      ('NOBODY', i.nobody::int, 1, null),
      ('MISSED_BEFORE', ap.missed, 1, null),
      ('FAR', case when nullif(btrim(p.city), '') is not null and lower(btrim(p.city)) <> lower(btrim(ce.city)) then 1 end, 1, p.city),
      ('UNCONFIRMED', case when i.kind = 'appointment' and a.confirmed_at is null and a.slot_start between now() and now() + interval '36 hours' then 1 end, 1, null),
      ('BOOKED_LONG', case when i.kind = 'appointment' then extract(epoch from a.slot_start - a.created_at) / 86400 end, 1440, null),
      ('MOVED', coalesce(a.rescheduled_count, mv.n), 1, null),
      ('COST_NOT_TOLD', case when st.stage = 'advised' and i.kind = 'case' then extract(epoch from now() - c.advised_at) / 86400 end, 1440, null),
      ('COMPARING', case when i.kind = 'case' and c.decision = 'comparing' then 1 end, 1, null),
      ('THINKING', case when i.kind = 'case' and c.decision = 'thinking' then 1 end, 1, null),
      ('HIGH_COST', case when i.kind = 'case' and c.payer_type = 'cash' then coalesce(e.total_paise, c.estimate_amount_paise) / 10000000.0 end, 1, null),
      ('INSURER_NO', case when pa.status = 'refused' then 1 end, 1, null),
      ('INSURER_WAIT', case when i.kind = 'insurance' and q.status = 'sent' then extract(epoch from now() - q.sent_at) / 3600 when pa.status = 'sent' then extract(epoch from now() - pa.sent_at) / 3600 end, 60, null),
      ('INSURER_ASKED', case when i.kind = 'insurance' and q.status = 'query' then extract(epoch from now() - q.query_at) / 3600 when pa.status = 'query' then extract(epoch from now() - pa.query_at) / 3600 end, 60, null),
      ('TO_SEND_WAIT', case when i.kind = 'insurance' and q.status = 'to_send' then extract(epoch from now() - q.created_at) / 3600 end, 60, null),
      ('TEST_NOT_DONE', case when i.kind = 'order' and o.status = 'advised' and coalesce(o.planned_on, crm_private.today_ist()) <= crm_private.today_ist() then extract(epoch from now() - o.created_at) / 86400 end, 1440, null),
      ('CRITICAL', case when i.kind = 'order' and o.is_critical and o.seen_at is null and o.status = 'reported' then 1 end, 1, null),
      ('REPORT_WAIT', case when i.kind = 'order' and o.status = 'reported' then extract(epoch from now() - o.reported_at) / 86400 end, 1440, null),
      ('RED_FLAG', case when i.kind = 'problem' or f.red_flag then 1 end, 1, null),
      ('UNHAPPY', un.n, 1, null),
      ('PAPERS_OPEN', case when i.kind = 'case' and c.planned_admission_on between crm_private.today_ist() and crm_private.today_ist() + 2 then pp.n end, 1, null),
      ('DATE_PASSED', case when st.stage = 'missed' and i.kind = 'case' then 1 end, 1, null),
      ('WAITING', case when st.stage = 'waiting' then extract(epoch from now() - v.arrived_at) / 60 end, 1, null),
      ('LONG_STAY', case when i.kind = 'stay' then (crm_private.today_ist() - ad.expected_discharge_on) end, 1440, null),
      ('DISCHARGE_SLOW', case when i.kind = 'home' and d.status = 'in_progress' then extract(epoch from now() - d.fit_at) / 60 - d.target_minutes end, 1, null),
      ('THEATRE_LATE', case when i.kind = 'theatre' and ob.status in ('booked', 'sent_for') then extract(epoch from now() - ob.slot_start) / 60 end, 1, null),
      ('CARD', (crm_private.card_tier(i.person_id) is not null)::int, 1, null),
      ('CONFIRMED', case when i.kind = 'appointment' and a.confirmed_at is not null then 1 end, 1, null),
      ('KNOWN', ap.came, 1, null)
    ) x(code, n, unit, words)
    join crm.risk_rule r on r.code = x.code and st.stop = any (r.stops) and r.active and r.deleted_at is null and (r.centre_id is null or r.centre_id = i.centre_id)
    where x.n > r.start_at
  ) z
) k on true;

-- 4. Bring the table up to date, for some patients or for everyone.
create or replace function crm_private.line_refresh(p_people uuid[] default null) returns int language plpgsql security definer set search_path = '' as $$
declare n int; v_who text := case when p_people is null then '' else ' and person_id = any ($1)' end;
begin
  execute $q$
    with c as materialized (select * from crm_private.line_calc where true$q$ || v_who || $q$),
    gone as (update crm.line_row r set open = false, closed_at = now(), updated_at = now() where r.open$q$ || replace(v_who, 'person_id', 'r.person_id') || $q$ and not exists (select 1 from c where c.kind = r.kind and c.subject_id = r.subject_id) returning 1),
    up as (
      insert into crm.line_row as r (kind, subject_id, centre_id, person_id, stop, stage, stage_since, what, consultant_id, doctor, speciality_id, payer_type, payer_id, value_paise, state, state_on, plan_on, at, since, ticket, task_id, task_code, desk_id, staff_id, due_at, attempts, late_from, nobody, last_contact_at, risk, reasons, is_training, opened_at)
      select kind, subject_id, centre_id, person_id, stop, stage, coalesce(since, now()), what, consultant_id, doctor, speciality_id, payer_type, payer_id, value_paise, state, state_on, plan_on, at, since, ticket, task_id, task_code, desk_id, staff_id, due_at, attempts, late_from, nobody, last_contact_at, risk, reasons, is_training, coalesce(since, now()) from c
      on conflict (kind, subject_id) do update set centre_id = excluded.centre_id, person_id = excluded.person_id, stop = excluded.stop, stage = excluded.stage, stage_since = case when r.stage <> excluded.stage or not r.open then now() else r.stage_since end,
        what = excluded.what, consultant_id = excluded.consultant_id, doctor = excluded.doctor, speciality_id = excluded.speciality_id, payer_type = excluded.payer_type, payer_id = excluded.payer_id, value_paise = excluded.value_paise,
        state = excluded.state, state_on = excluded.state_on, plan_on = excluded.plan_on, at = excluded.at, since = excluded.since, ticket = excluded.ticket, task_id = excluded.task_id, task_code = excluded.task_code, desk_id = excluded.desk_id, staff_id = excluded.staff_id,
        due_at = excluded.due_at, attempts = excluded.attempts, late_from = excluded.late_from, nobody = excluded.nobody, last_contact_at = excluded.last_contact_at, risk = excluded.risk, reasons = excluded.reasons, is_training = excluded.is_training, open = true, closed_at = null, updated_at = now()
      where (r.centre_id, r.person_id, r.stop, r.stage, r.what, r.consultant_id, r.doctor, r.speciality_id, r.payer_type, r.payer_id, r.value_paise, r.state, r.state_on, r.plan_on, r.at, r.since, r.ticket, r.task_id, r.task_code, r.desk_id, r.staff_id, r.due_at, r.attempts, r.late_from, r.nobody, r.last_contact_at, r.risk, r.reasons, r.is_training, r.open)
        is distinct from (excluded.centre_id, excluded.person_id, excluded.stop, excluded.stage, excluded.what, excluded.consultant_id, excluded.doctor, excluded.speciality_id, excluded.payer_type, excluded.payer_id, excluded.value_paise, excluded.state, excluded.state_on, excluded.plan_on, excluded.at, excluded.since, excluded.ticket, excluded.task_id, excluded.task_code, excluded.desk_id, excluded.staff_id, excluded.due_at, excluded.attempts, excluded.late_from, excluded.nobody, excluded.last_contact_at, excluded.risk, excluded.reasons, excluded.is_training, true)
      returning 1)
    select (select count(*) from up) + (select count(*) from gone)$q$ into n using p_people;
  return n;
end $$;

-- 5. Every change ends by bringing the patients it touched up to date, once, when the work is saved.
create or replace function crm_private.line_note() returns trigger language plpgsql security definer set search_path = '' as $$
declare v text;
begin
  if new.person_id is null then return null; end if;
  v := coalesce(current_setting('crm.line_people', true), '');
  if length(v) < 40000 and position(new.person_id::text in v) = 0 then perform set_config('crm.line_people', v || new.person_id::text || ',', true); end if;
  return null;
end $$;
create or replace function crm_private.line_flush() returns trigger language plpgsql security definer set search_path = '' as $$
declare v text := coalesce(current_setting('crm.line_people', true), '');
begin
  if v = '' then return null; end if;
  perform set_config('crm.line_people', '', true);
  begin
    perform crm_private.line_refresh(string_to_array(rtrim(v, ','), ',')::uuid[]);
  exception when others then raise warning 'line refresh skipped: %', sqlerrm;
  end;
  return null;
end $$;
create trigger event_line_note after insert on crm.event for each row execute function crm_private.line_note();
create trigger task_line_note after insert or update of status, owner_role_id, owner_staff_id, due_at, attempts, deleted_at on crm.task for each row execute function crm_private.line_note();
create constraint trigger event_line_flush after insert on crm.event deferrable initially deferred for each row execute function crm_private.line_flush();
create constraint trigger task_line_flush after insert or update on crm.task deferrable initially deferred for each row execute function crm_private.line_flush();
revoke execute on function crm_private.line_refresh(uuid[]), crm_private.line_note(), crm_private.line_flush(), crm_private.dur_words(numeric) from public, anon, authenticated;

select crm_private.line_refresh(null);
-- Lateness and risk grow with time, so everyone is worked out again every five minutes.
select cron.schedule('crm-line-refresh', '*/5 * * * *', 'select crm_private.line_refresh(null)');
