-- Phase 2, slice 2: the admission case (advice to admission), estimates with versions, counselling and follow-up log,
-- decision, admission date, lost reasons, and discount approval by the unit head. Touches nothing in public.
-- Rollback: remove the functions and views below, then tables discount_request, case_contact, estimate_version, estimate,
--   admission_case, tariff_package, procedure; the ADMISSION_CASE journey with its stages and rules; the permissions,
--   task types and target times added here; restore opd_set_outcome from 0032.

create table crm.procedure (
  id uuid primary key default gen_random_uuid(),
  centre_id uuid references crm.centre (id),
  code text not null unique,
  name text not null,
  speciality_id uuid references crm.speciality (id),
  expected_stay_days int check (expected_stay_days between 0 and 365),
  active boolean not null default true,
  display_order int not null default 0
);
create table crm.tariff_package (
  id uuid primary key default gen_random_uuid(),
  centre_id uuid not null references crm.centre (id),
  procedure_id uuid not null references crm.procedure (id),
  name text not null,
  room_type text not null,
  payer_type text not null check (payer_type in ('cash', 'insurance', 'corporate', 'pmjay', 'other_scheme')),
  amount_paise bigint not null check (amount_paise >= 0),
  active boolean not null default true
);
comment on table crm.tariff_package is 'Package prices by procedure, room type and payer. Amounts in paise. Used to start an estimate.';

create table crm.admission_case (
  id uuid primary key default gen_random_uuid(),
  centre_id uuid not null references crm.centre (id),
  person_id uuid not null references crm.person (id),
  opd_visit_id uuid references crm.opd_visit (id),
  lead_id uuid references crm.lead (id),
  consultant_id uuid not null references crm.consultant (id),
  speciality_id uuid references crm.speciality (id),
  counsellor_staff_id uuid references crm.staff (id),
  procedure_id uuid references crm.procedure (id),
  procedure_text text,
  urgency text not null default 'planned' check (urgency in ('emergency', 'urgent', 'planned')),
  expected_stay_days int check (expected_stay_days between 0 and 365),
  room_type text,
  special_items text,
  payer_type text check (payer_type in ('cash', 'insurance', 'corporate', 'pmjay', 'other_scheme')),
  payer_id uuid references crm.payer (id),
  decision text check (decision in ('date_given', 'thinking', 'comparing', 'declined')),
  planned_admission_on date,
  estimate_amount_paise bigint,
  discount_approved_paise bigint not null default 0,
  advised_at timestamptz not null default now(),
  closed_at timestamptz,
  lost_reason_id uuid references crm.lost_reason (id),
  lost_to text,
  lost_quoted_paise bigint,
  close_note text,
  is_training boolean not null default false
);
comment on table crm.admission_case is 'Opened when admission or a procedure is advised. Owned by a counsellor until the patient is admitted or the case is closed with a reason.';

create table crm.estimate (
  id uuid primary key default gen_random_uuid(),
  centre_id uuid not null references crm.centre (id),
  admission_case_id uuid not null unique references crm.admission_case (id),
  latest_version_no int not null default 0,
  accepted_version_no int
);
create table crm.estimate_version (
  id uuid primary key default gen_random_uuid(),
  centre_id uuid not null references crm.centre (id),
  estimate_id uuid not null references crm.estimate (id),
  version_no int not null,
  kind text not null check (kind in ('package', 'itemised')),
  tariff_package_id uuid references crm.tariff_package (id),
  room_type text,
  payer_type text check (payer_type in ('cash', 'insurance', 'corporate', 'pmjay', 'other_scheme')),
  lines jsonb not null,
  total_paise bigint not null check (total_paise >= 0),
  change_percent numeric(7, 2),
  note text,
  shared_at timestamptz not null default now(),
  shared_by uuid references crm.staff (id),
  unique (estimate_id, version_no)
);
comment on table crm.estimate_version is 'Every estimate given to the patient is kept. lines is a list of {label, amount_paise}.';

create table crm.case_contact (
  id uuid primary key default gen_random_uuid(),
  centre_id uuid not null references crm.centre (id),
  admission_case_id uuid not null references crm.admission_case (id),
  kind text not null check (kind in ('counselling', 'follow_up', 'consultant_callback')),
  note text,
  decision text check (decision in ('date_given', 'thinking', 'comparing', 'declined')),
  staff_id uuid references crm.staff (id),
  contacted_at timestamptz not null default now()
);
create table crm.discount_request (
  id uuid primary key default gen_random_uuid(),
  centre_id uuid not null references crm.centre (id),
  admission_case_id uuid not null references crm.admission_case (id),
  estimate_version_id uuid not null references crm.estimate_version (id),
  amount_paise bigint not null check (amount_paise > 0),
  reason text not null,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  approved_paise bigint,
  decided_by uuid references crm.staff (id),
  decided_at timestamptz,
  decision_note text,
  requested_by uuid references crm.staff (id)
);

do $$
declare t text;
begin
  foreach t in array array['procedure', 'tariff_package', 'admission_case', 'estimate', 'estimate_version', 'case_contact', 'discount_request'] loop
    execute format('alter table crm.%I add column created_at timestamptz not null default now(), add column created_by uuid references crm.staff (id), add column updated_at timestamptz not null default now(), add column deleted_at timestamptz', t);
    execute format('create trigger %I before update on crm.%I for each row execute function crm_private.touch_updated_at()', t || '_touch', t);
    execute format('alter table crm.%I enable row level security', t);
  end loop;
  foreach t in array array['procedure', 'tariff_package'] loop
    execute format('create policy %I on crm.%I for select to authenticated using ((select crm_private.current_staff_id()) is not null)', t || '_read', t);
    execute format('create policy %I on crm.%I for insert to authenticated with check (crm_private.can(''masters.manage'', centre_id))', t || '_add', t);
    execute format('create policy %I on crm.%I for update to authenticated using (crm_private.can(''masters.manage'', centre_id)) with check (crm_private.can(''masters.manage'', centre_id))', t || '_change', t);
    execute format('revoke delete on crm.%I from authenticated', t);
  end loop;
  foreach t in array array['admission_case', 'estimate', 'estimate_version', 'case_contact', 'discount_request'] loop
    execute format('revoke insert, update, delete on crm.%I from authenticated', t);
    execute format('create policy %I on crm.%I for select to authenticated using (crm_private.can(''case.view'', centre_id))', t || '_read', t);
  end loop;
end $$;
create index admission_case_open_idx on crm.admission_case (centre_id, advised_at desc) where closed_at is null;
create index admission_case_person_idx on crm.admission_case (person_id);
create index admission_case_visit_idx on crm.admission_case (opd_visit_id);
create index admission_case_lead_idx on crm.admission_case (lead_id);
create index admission_case_counsellor_idx on crm.admission_case (counsellor_staff_id) where closed_at is null;
create index admission_case_consultant_idx on crm.admission_case (consultant_id);
create index estimate_version_estimate_idx on crm.estimate_version (estimate_id, version_no desc);
create index case_contact_case_idx on crm.case_contact (admission_case_id, contacted_at desc);
create index discount_request_case_idx on crm.discount_request (admission_case_id);
create index tariff_package_lookup_idx on crm.tariff_package (procedure_id, centre_id);
select crm_private.attach_audit();

insert into crm.permission (code, name, permission_group, display_order) values
  ('case.view', 'See admission cases and estimates', 'general', 27),
  ('case.work', 'Work admission cases: estimate, follow up, book the date', 'general', 28),
  ('discount.approve', 'Approve or refuse discounts', 'general', 29)
on conflict (code) do nothing;
insert into crm.role_permission (role_id, permission_id)
select r.id, p.id from crm.role r, crm.permission p
where ((p.code = 'case.view' and r.code in ('cmd', 'unit_head', 'team_lead', 'medical_director', 'consultant', 'counsellor', 'cashless_desk', 'admission_desk', 'patient_coordinator', 'app_admin'))
    or (p.code = 'case.work' and r.code in ('counsellor', 'patient_coordinator', 'app_admin'))
    or (p.code = 'discount.approve' and r.code in ('cmd', 'unit_head')))
  and not exists (select 1 from crm.role_permission x where x.role_id = r.id and x.permission_id = p.id);

insert into crm.lost_reason (code, name, applies_to, needs_date, display_order) values
  ('CASE_COST', 'Cost', 'admission_case', false, 1),
  ('CASE_OTHER_HOSPITAL', 'Went to another hospital', 'admission_case', false, 2),
  ('CASE_SECOND_OPINION', 'Wants a second opinion', 'admission_case', false, 3),
  ('CASE_INSURANCE', 'Insurance problem', 'admission_case', false, 4),
  ('CASE_FAMILY', 'Family has not decided', 'admission_case', false, 5),
  ('CASE_FEAR', 'Afraid of the procedure', 'admission_case', false, 6),
  ('CASE_IMPROVED', 'Better with medicines', 'admission_case', false, 7),
  ('CASE_NOT_REACHABLE', 'Cannot be reached', 'admission_case', false, 8)
on conflict (code) do nothing;

insert into crm.sla_policy (code, name, target_minutes, warn_percent) values
  ('ESTIMATE_30', 'Admission case: share the estimate', 30, 60),
  ('CASE_FOLLOW_UP_DAY', 'Admission case: follow-up call', 1440, 90),
  ('DISCOUNT_240', 'Discount: decide', 240, 75)
on conflict (code) do nothing;
insert into crm.sla_escalation_level (sla_policy_id, level, after_minutes, to_role_id)
select sp.id, 1, x.after, r.id
from crm.sla_policy sp join (values ('ESTIMATE_30', 30, 'unit_head'), ('CASE_FOLLOW_UP_DAY', 1440, 'unit_head'), ('DISCOUNT_240', 240, 'cmd')) x(code, after, role_code) on x.code = sp.code
join crm.role r on r.code = x.role_code
on conflict (sla_policy_id, level) do nothing;
insert into crm.task_type (code, name, owner_role_id, sla_policy_id)
select x.code, x.name, r.id, sp.id
from (values ('CASE_ESTIMATE', 'Counsel the patient and share the estimate', 'counsellor', 'ESTIMATE_30'),
             ('CASE_FOLLOW_UP', 'Follow-up call on an advised admission', 'counsellor', 'CASE_FOLLOW_UP_DAY'),
             ('DISCOUNT_DECIDE', 'Decide a discount request', 'unit_head', 'DISCOUNT_240')) x(code, name, role_code, policy)
join crm.role r on r.code = x.role_code join crm.sla_policy sp on sp.code = x.policy
on conflict (code) do nothing;

insert into crm.journey_definition (code, name, subject_type, start_event_name)
values ('ADMISSION_CASE', 'Advised admissions', 'admission_case', 'admission.advised')
on conflict (code) do nothing;
insert into crm.stage (journey_definition_id, code, name, display_order, is_start, is_end)
select jd.id, x.code, x.name, x.ord, x.is_start, x.is_end
from crm.journey_definition jd
join (values ('ADVISED', 'Advised', 1, true, false), ('ESTIMATE_SHARED', 'Estimate shared', 2, false, false), ('DECIDING', 'Deciding', 3, false, false),
             ('DATE_BOOKED', 'Date booked', 4, false, false), ('ADMITTED', 'Admitted', 5, false, true), ('LOST', 'Lost', 6, false, true)) as x(code, name, ord, is_start, is_end) on true
where jd.code = 'ADMISSION_CASE'
on conflict (journey_definition_id, code) do nothing;
insert into crm.stage_rule (journey_definition_id, on_event_name, from_stage_id, to_stage_id, display_order)
select jd.id, x.event_name, f.id, t.id, x.ord
from crm.journey_definition jd
join (values ('estimate.shared', 'ADVISED', 'ESTIMATE_SHARED', 1), ('decision.captured', 'ADVISED', 'DECIDING', 2), ('decision.captured', 'ESTIMATE_SHARED', 'DECIDING', 3),
             ('admission.date.booked', 'ADVISED', 'DATE_BOOKED', 4), ('admission.date.booked', 'ESTIMATE_SHARED', 'DATE_BOOKED', 5), ('admission.date.booked', 'DECIDING', 'DATE_BOOKED', 6),
             ('admission.case.lost', null, 'LOST', 7)) as x(event_name, from_code, to_code, ord) on true
left join crm.stage f on f.journey_definition_id = jd.id and f.code = x.from_code
join crm.stage t on t.journey_definition_id = jd.id and t.code = x.to_code
where jd.code = 'ADMISSION_CASE'
  and not exists (select 1 from crm.stage_rule sr where sr.journey_definition_id = jd.id and sr.on_event_name = x.event_name and sr.from_stage_id is not distinct from f.id);
insert into crm.automation_rule (journey_definition_id, on_event_name, action, task_type_id, display_order)
select jd.id, x.event_name, x.action, tt.id, x.ord
from crm.journey_definition jd
join (values ('admission.advised', 'create_task', 'CASE_ESTIMATE', 1), ('estimate.shared', 'complete_task', 'CASE_ESTIMATE', 2),
             ('admission.date.booked', 'complete_task', 'CASE_FOLLOW_UP', 3), ('admission.case.lost', 'cancel_tasks', null, 4)) as x(event_name, action, task_code, ord) on true
left join crm.task_type tt on tt.code = x.task_code
where jd.code = 'ADMISSION_CASE'
  and not exists (select 1 from crm.automation_rule a where a.journey_definition_id = jd.id and a.on_event_name = x.event_name and a.action = x.action and a.task_type_id is not distinct from tt.id);
-- The lead follows: advice moves it to "Admission advised".
insert into crm.stage_rule (journey_definition_id, on_event_name, from_stage_id, to_stage_id, display_order)
select jd.id, 'admission.advised', f.id, t.id, 20
from crm.journey_definition jd
join crm.stage f on f.journey_definition_id = jd.id and f.code = 'VISIT_DONE'
join crm.stage t on t.journey_definition_id = jd.id and t.code = 'ADMISSION_ADVISED'
where jd.code = 'LEAD'
  and not exists (select 1 from crm.stage_rule sr where sr.journey_definition_id = jd.id and sr.on_event_name = 'admission.advised');

create function crm_private.case_for_work(p_case uuid) returns crm.admission_case
language plpgsql security definer set search_path = '' as $$
declare c crm.admission_case;
begin
  select * into c from crm.admission_case where id = p_case and deleted_at is null for update;
  if c.id is null then
    raise exception 'Case not found';
  end if;
  if not crm_private.can('case.work', c.centre_id) then
    raise exception 'You are not allowed to work admission cases at this centre' using errcode = 'insufficient_privilege';
  end if;
  if c.closed_at is not null then
    raise exception 'This case is closed';
  end if;
  return c;
end $$;

-- Opens the case for a visit that ended with admission or a procedure advised. One open case per visit.
create function crm_private.case_open_from_visit(p_visit uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v crm.opd_visit; v_id uuid; v_h1 text; v_counsellor uuid;
begin
  select * into v from crm.opd_visit where id = p_visit;
  select id into v_id from crm.admission_case where opd_visit_id = p_visit and deleted_at is null;
  if v_id is not null then
    return v_id;
  end if;
  select s.id into v_counsellor
  from crm.staff_role sr join crm.role r on r.id = sr.role_id and r.code = 'counsellor' join crm.staff s on s.id = sr.staff_id
  cross join lateral (select count(*) n from crm.admission_case c where c.counsellor_staff_id = s.id and c.closed_at is null and c.deleted_at is null) load
  where sr.active and sr.deleted_at is null and (sr.centre_id is null or sr.centre_id = v.centre_id) and s.active and s.deleted_at is null and s.exited_at is null
  order by load.n, s.full_name limit 1;
  select health1_id into v_h1 from crm.person where id = v.person_id;
  insert into crm.admission_case (centre_id, person_id, opd_visit_id, lead_id, consultant_id, speciality_id, counsellor_staff_id, is_training, created_by)
  values (v.centre_id, v.person_id, v.id, v.lead_id, v.consultant_id, v.speciality_id, v_counsellor, v.is_training, crm_private.current_staff_id())
  returning id into v_id;
  perform crm_private.write_event('admission.advised', v.centre_id, 'admission_case', v_id,
    jsonb_build_object('admission_case_id', v_id, 'visit_id', v.id, 'lead_id', v.lead_id, 'urgency_code', 'planned'),
    v.person_id, v_h1, null, null, null, 'screen', null, null, v.speciality_id, v.consultant_id);
  update crm.task set owner_staff_id = v_counsellor where subject_type = 'admission_case' and subject_id = v_id and status = 'open' and v_counsellor is not null;
  return v_id;
end $$;

-- The advice in detail: procedure, urgency, expected stay, room type, special items, payer.
create function crm_private.case_set_advice(p_case uuid, p jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare c crm.admission_case := crm_private.case_for_work(p_case);
begin
  if p ->> 'urgency' not in ('emergency', 'urgent', 'planned') then
    raise exception 'Pick how urgent it is' using errcode = 'check_violation';
  end if;
  if nullif(btrim(p ->> 'procedure_text'), '') is null and nullif(p ->> 'procedure_id', '') is null then
    raise exception 'Say what was advised' using errcode = 'check_violation';
  end if;
  update crm.admission_case set
    procedure_id = nullif(p ->> 'procedure_id', '')::uuid, procedure_text = left(nullif(btrim(p ->> 'procedure_text'), ''), 200),
    urgency = p ->> 'urgency', expected_stay_days = nullif(p ->> 'expected_stay_days', '')::int,
    room_type = left(nullif(btrim(p ->> 'room_type'), ''), 60), special_items = left(nullif(btrim(p ->> 'special_items'), ''), 300),
    payer_type = nullif(p ->> 'payer_type', ''), payer_id = nullif(p ->> 'payer_id', '')::uuid
  where id = c.id;
end $$;

-- Next follow-up call: day 1, 3, 7, 15 and 30 after the estimate was first shared.
create function crm_private.case_schedule_follow_up(p_case uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare c crm.admission_case; v_tt uuid; v_n int; v_first timestamptz; v_days int[] := array[1, 3, 7, 15, 30]; v_due timestamptz; v_task uuid;
begin
  select * into c from crm.admission_case where id = p_case;
  if c.closed_at is not null or c.decision = 'date_given' then
    return;
  end if;
  select id into v_tt from crm.task_type where code = 'CASE_FOLLOW_UP' and active and deleted_at is null;
  if v_tt is null or exists (select 1 from crm.task k where k.task_type_id = v_tt and k.status = 'open' and k.subject_type = 'admission_case' and k.subject_id = p_case) then
    return;
  end if;
  select min(ev.shared_at) into v_first from crm.estimate e join crm.estimate_version ev on ev.estimate_id = e.id where e.admission_case_id = p_case;
  select count(*) into v_n from crm.case_contact where admission_case_id = p_case and kind = 'follow_up' and deleted_at is null;
  if v_first is null or v_n >= 5 then
    return;
  end if;
  v_due := greatest(v_first + make_interval(days => v_days[v_n + 1]), now() + interval '1 hour');
  v_task := crm_private.create_task(v_tt, c.centre_id, c.person_id, null, 'admission_case', c.id, null, null);
  update crm.task set due_at = v_due, warn_at = v_due - interval '2 hours', owner_staff_id = c.counsellor_staff_id,
    title = 'Follow-up call ' || (v_n + 1) || ' of 5 on an advised admission'
  where id = v_task;
end $$;

-- Shares an estimate. p: kind (package|itemised), tariff_package_id, room_type, payer_type, lines [{label, amount_paise}], note.
-- Every version is kept. A rise of more than 10% over the last version needs a note about the talk with the family.
create function crm_private.estimate_share(p_case uuid, p jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare c crm.admission_case := crm_private.case_for_work(p_case); e crm.estimate; v_total bigint; v_prev bigint; v_change numeric; v_id uuid; v_h1 text;
  v_lines jsonb := p -> 'lines'; v_note text := nullif(btrim(p ->> 'note'), ''); v_no int;
begin
  if jsonb_typeof(v_lines) <> 'array' or jsonb_array_length(v_lines) not between 1 and 40 then
    raise exception 'Add at least one line to the estimate' using errcode = 'check_violation';
  end if;
  if exists (select 1 from jsonb_array_elements(v_lines) l where nullif(btrim(l ->> 'label'), '') is null
             or (l ->> 'amount_paise') !~ '^[0-9]{1,12}$') then
    raise exception 'Every line needs a name and an amount' using errcode = 'check_violation';
  end if;
  select sum((l ->> 'amount_paise')::bigint) into v_total from jsonb_array_elements(v_lines) l;
  if v_total <= 0 then
    raise exception 'The estimate cannot be zero' using errcode = 'check_violation';
  end if;
  if p ->> 'kind' not in ('package', 'itemised') then
    raise exception 'Pick package or itemised' using errcode = 'check_violation';
  end if;
  insert into crm.estimate (centre_id, admission_case_id, created_by) values (c.centre_id, c.id, crm_private.current_staff_id())
  on conflict (admission_case_id) do nothing;
  select * into e from crm.estimate where admission_case_id = c.id for update;
  select total_paise into v_prev from crm.estimate_version where estimate_id = e.id and version_no = e.latest_version_no;
  v_change := case when v_prev is not null and v_prev > 0 then round((v_total - v_prev) * 100.0 / v_prev, 2) end;
  if v_change > 10 and v_note is null then
    raise exception 'This is more than 10%% above the last estimate. Write a note on what was explained to the family.' using errcode = 'check_violation';
  end if;
  v_no := e.latest_version_no + 1;
  insert into crm.estimate_version (centre_id, estimate_id, version_no, kind, tariff_package_id, room_type, payer_type, lines, total_paise, change_percent, note, shared_by, created_by)
  values (c.centre_id, e.id, v_no, p ->> 'kind', nullif(p ->> 'tariff_package_id', '')::uuid, left(nullif(btrim(p ->> 'room_type'), ''), 60),
          nullif(p ->> 'payer_type', ''), v_lines, v_total, v_change, left(v_note, 500), crm_private.current_staff_id(), crm_private.current_staff_id())
  returning id into v_id;
  update crm.estimate set latest_version_no = v_no where id = e.id;
  update crm.admission_case set estimate_amount_paise = v_total, room_type = coalesce(left(nullif(btrim(p ->> 'room_type'), ''), 60), room_type),
    payer_type = coalesce(nullif(p ->> 'payer_type', ''), payer_type), counsellor_staff_id = coalesce(counsellor_staff_id, crm_private.current_staff_id())
  where id = c.id;
  select health1_id into v_h1 from crm.person where id = c.person_id;
  perform crm_private.write_event(case when v_no = 1 then 'estimate.shared' else 'estimate.revised' end, c.centre_id, 'admission_case', c.id,
    jsonb_build_object('admission_case_id', c.id, 'estimate_id', e.id, 'version_no', v_no, 'amount_paise', v_total, 'payer_type', p ->> 'payer_type', 'change_percent', v_change),
    c.person_id, v_h1, null, null, null, 'screen', null, null, c.speciality_id, c.consultant_id);
  perform crm_private.queue_notification(c.centre_id, 'whatsapp', 'estimate_shared', null, null, c.person_id, null, null,
    jsonb_build_object('admission_case_id', c.id, 'estimate_version_id', v_id, 'version_no', v_no), null, null);
  perform crm_private.case_schedule_follow_up(c.id);
  return v_id;
end $$;

-- Logs a counselling session, a follow-up call or the consultant's call-back, with the patient's position if it was said.
create function crm_private.case_log_contact(p_case uuid, p_kind text, p_note text, p_decision text) returns void
language plpgsql security definer set search_path = '' as $$
declare c crm.admission_case := crm_private.case_for_work(p_case); v_h1 text; t record;
begin
  if p_kind not in ('counselling', 'follow_up', 'consultant_callback') then
    raise exception 'Pick the kind of contact' using errcode = 'check_violation';
  end if;
  if nullif(p_decision, '') is not null and p_decision not in ('thinking', 'comparing', 'declined') then
    raise exception 'Pick where the patient stands' using errcode = 'check_violation';
  end if;
  if nullif(btrim(coalesce(p_note, '')), '') is null and nullif(p_decision, '') is null then
    raise exception 'Write a note or pick where the patient stands' using errcode = 'check_violation';
  end if;
  insert into crm.case_contact (centre_id, admission_case_id, kind, note, decision, staff_id, created_by)
  values (c.centre_id, c.id, p_kind, left(nullif(btrim(p_note), ''), 1000), nullif(p_decision, ''), crm_private.current_staff_id(), crm_private.current_staff_id());
  select health1_id into v_h1 from crm.person where id = c.person_id;
  if p_kind = 'counselling' then
    perform crm_private.write_event('counselling.done', c.centre_id, 'admission_case', c.id, jsonb_build_object('admission_case_id', c.id),
      c.person_id, v_h1, null, null, null, 'screen', null, null, c.speciality_id, c.consultant_id);
  elsif p_kind = 'consultant_callback' then
    perform crm_private.write_event('consultant.callback.done', c.centre_id, 'admission_case', c.id, jsonb_build_object('admission_case_id', c.id),
      c.person_id, v_h1, null, null, null, 'screen', null, null, c.speciality_id, c.consultant_id);
  end if;
  if nullif(p_decision, '') is not null then
    update crm.admission_case set decision = p_decision where id = c.id;
    perform crm_private.write_event('decision.captured', c.centre_id, 'admission_case', c.id,
      jsonb_build_object('admission_case_id', c.id, 'decision_code', p_decision), c.person_id, v_h1, null, null, null, 'screen', null, null, c.speciality_id, c.consultant_id);
  end if;
  if p_kind = 'follow_up' then
    for t in select k.id from crm.task k join crm.task_type tt on tt.id = k.task_type_id
             where tt.code = 'CASE_FOLLOW_UP' and k.status = 'open' and k.subject_type = 'admission_case' and k.subject_id = c.id loop
      perform crm_private.finish_task(t.id, 'done', 'Follow-up call logged', 'screen', null, null);
    end loop;
    perform crm_private.case_schedule_follow_up(c.id);
  end if;
end $$;

create function crm_private.case_book_date(p_case uuid, p_on date) returns void
language plpgsql security definer set search_path = '' as $$
declare c crm.admission_case := crm_private.case_for_work(p_case); v_h1 text;
begin
  if p_on is null or p_on < (now() at time zone 'Asia/Kolkata')::date then
    raise exception 'Pick the admission date, today or later' using errcode = 'check_violation';
  end if;
  update crm.admission_case set planned_admission_on = p_on, decision = 'date_given' where id = c.id;
  select health1_id into v_h1 from crm.person where id = c.person_id;
  if c.decision is distinct from 'date_given' then
    perform crm_private.write_event('decision.captured', c.centre_id, 'admission_case', c.id,
      jsonb_build_object('admission_case_id', c.id, 'decision_code', 'date_given'), c.person_id, v_h1, null, null, null, 'screen', null, null, c.speciality_id, c.consultant_id);
  end if;
  perform crm_private.write_event('admission.date.booked', c.centre_id, 'admission_case', c.id,
    jsonb_build_object('admission_case_id', c.id, 'admit_on', p_on, 'changed', c.planned_admission_on is not null),
    c.person_id, v_h1, null, null, null, 'screen', null, null, c.speciality_id, c.consultant_id);
end $$;

create function crm_private.case_close_lost(p_case uuid, p_reason_code text, p_lost_to text, p_quoted_paise bigint, p_note text) returns void
language plpgsql security definer set search_path = '' as $$
declare c crm.admission_case := crm_private.case_for_work(p_case); r crm.lost_reason; v_h1 text;
begin
  select * into r from crm.lost_reason where code = upper(coalesce(p_reason_code, '')) and applies_to = 'admission_case' and active and deleted_at is null;
  if r.id is null then
    raise exception 'Pick why the patient is not coming' using errcode = 'check_violation';
  end if;
  if r.code = 'CASE_OTHER_HOSPITAL' and nullif(btrim(coalesce(p_lost_to, '')), '') is null then
    raise exception 'Write which hospital they went to' using errcode = 'check_violation';
  end if;
  update crm.admission_case set closed_at = now(), lost_reason_id = r.id, lost_to = left(nullif(btrim(p_lost_to), ''), 120),
    lost_quoted_paise = p_quoted_paise, close_note = left(nullif(btrim(p_note), ''), 500), decision = coalesce(decision, 'declined')
  where id = c.id;
  update crm.discount_request set status = 'rejected', decided_at = now(), decision_note = 'Case closed' where admission_case_id = c.id and status = 'pending';
  select health1_id into v_h1 from crm.person where id = c.person_id;
  perform crm_private.write_event('admission.case.lost', c.centre_id, 'admission_case', c.id,
    jsonb_build_object('admission_case_id', c.id, 'reason_code', r.code, 'went_to', nullif(btrim(p_lost_to), ''), 'quoted_amount_paise', p_quoted_paise),
    c.person_id, v_h1, null, null, null, 'screen', null, null, c.speciality_id, c.consultant_id);
end $$;

create function crm_private.case_assign(p_case uuid, p_staff uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare c crm.admission_case := crm_private.case_for_work(p_case);
begin
  if not exists (select 1 from crm.staff where id = p_staff and active and deleted_at is null) then
    raise exception 'That staff member is not active';
  end if;
  update crm.admission_case set counsellor_staff_id = p_staff where id = c.id;
  update crm.task k set owner_staff_id = p_staff from crm.task_type tt
  where tt.id = k.task_type_id and tt.code in ('CASE_ESTIMATE', 'CASE_FOLLOW_UP') and k.subject_type = 'admission_case' and k.subject_id = c.id and k.status = 'open';
end $$;

create function crm_private.discount_request_create(p_case uuid, p_amount_paise bigint, p_reason text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare c crm.admission_case := crm_private.case_for_work(p_case); v_ev crm.estimate_version; v_id uuid; v_h1 text; v_tt uuid;
begin
  select ev.* into v_ev from crm.estimate e join crm.estimate_version ev on ev.estimate_id = e.id and ev.version_no = e.latest_version_no where e.admission_case_id = c.id;
  if v_ev.id is null then
    raise exception 'Share an estimate first' using errcode = 'check_violation';
  end if;
  if p_amount_paise is null or p_amount_paise <= 0 or p_amount_paise >= v_ev.total_paise then
    raise exception 'The discount must be more than zero and less than the estimate' using errcode = 'check_violation';
  end if;
  if nullif(btrim(coalesce(p_reason, '')), '') is null then
    raise exception 'Write why the discount is asked for' using errcode = 'check_violation';
  end if;
  if exists (select 1 from crm.discount_request where admission_case_id = c.id and status = 'pending' and deleted_at is null) then
    raise exception 'A discount request is already waiting for this case' using errcode = 'check_violation';
  end if;
  insert into crm.discount_request (centre_id, admission_case_id, estimate_version_id, amount_paise, reason, requested_by, created_by)
  values (c.centre_id, c.id, v_ev.id, p_amount_paise, left(btrim(p_reason), 500), crm_private.current_staff_id(), crm_private.current_staff_id())
  returning id into v_id;
  select health1_id into v_h1 from crm.person where id = c.person_id;
  perform crm_private.write_event('discount.requested', c.centre_id, 'admission_case', c.id,
    jsonb_build_object('discount_request_id', v_id, 'admission_case_id', c.id, 'amount_paise', p_amount_paise), c.person_id, v_h1, null, null, null, 'screen');
  select id into v_tt from crm.task_type where code = 'DISCOUNT_DECIDE' and active and deleted_at is null;
  if v_tt is not null then
    perform crm_private.create_task(v_tt, c.centre_id, c.person_id, null, 'admission_case', c.id, null, null);
  end if;
  return v_id;
end $$;

create function crm_private.discount_decide(p_request uuid, p_approve boolean, p_approved_paise bigint, p_note text) returns void
language plpgsql security definer set search_path = '' as $$
declare d crm.discount_request; c crm.admission_case; v_h1 text; v_amount bigint; t record;
begin
  select * into d from crm.discount_request where id = p_request and deleted_at is null for update;
  if d.id is null or not crm_private.can('discount.approve', d.centre_id) then
    raise exception 'You are not allowed to decide discounts at this centre' using errcode = 'insufficient_privilege';
  end if;
  if d.status <> 'pending' then
    raise exception 'This request is already decided';
  end if;
  if not p_approve and nullif(btrim(coalesce(p_note, '')), '') is null then
    raise exception 'Write why it is refused' using errcode = 'check_violation';
  end if;
  v_amount := coalesce(p_approved_paise, d.amount_paise);
  if p_approve and (v_amount <= 0 or v_amount > d.amount_paise) then
    raise exception 'Approve the amount asked for or less' using errcode = 'check_violation';
  end if;
  select * into c from crm.admission_case where id = d.admission_case_id;
  update crm.discount_request set status = case when p_approve then 'approved' else 'rejected' end, approved_paise = case when p_approve then v_amount end,
    decided_by = crm_private.current_staff_id(), decided_at = now(), decision_note = left(nullif(btrim(p_note), ''), 500)
  where id = d.id;
  if p_approve then
    update crm.admission_case set discount_approved_paise = v_amount where id = c.id;
  end if;
  select health1_id into v_h1 from crm.person where id = c.person_id;
  perform crm_private.write_event(case when p_approve then 'discount.approved' else 'discount.rejected' end, c.centre_id, 'admission_case', c.id,
    jsonb_build_object('discount_request_id', d.id, 'approved_amount_paise', case when p_approve then v_amount end), c.person_id, v_h1, null, null, null, 'screen');
  for t in select k.id from crm.task k join crm.task_type tt on tt.id = k.task_type_id
           where tt.code = 'DISCOUNT_DECIDE' and k.status = 'open' and k.subject_type = 'admission_case' and k.subject_id = c.id loop
    perform crm_private.finish_task(t.id, 'done', case when p_approve then 'Approved' else 'Refused' end, 'screen', null, null);
  end loop;
end $$;

-- The outcome function from 0032, now opening the admission case when the outcome calls for one.
create or replace function crm_private.opd_set_outcome(p_visit uuid, p_outcome_code text, p_note text, p_followup_on date) returns void
language plpgsql security definer set search_path = '' as $$
declare v crm.opd_visit; o crm.visit_outcome; v_h1 text; v_tt uuid; v_first boolean;
begin
  select * into v from crm.opd_visit where id = p_visit and deleted_at is null for update;
  if v.id is null then
    raise exception 'Visit not found';
  end if;
  if not crm_private.can('opd.outcome', v.centre_id) then
    raise exception 'You are not allowed to record the outcome at this centre' using errcode = 'insufficient_privilege';
  end if;
  if v.status in ('left', 'cancelled') then
    raise exception 'This visit is already closed';
  end if;
  if v.status not in ('in_consult', 'consult_done') then
    raise exception 'The patient has not been seen yet' using errcode = 'check_violation';
  end if;
  select * into o from crm.visit_outcome where code = upper(coalesce(p_outcome_code, '')) and active and deleted_at is null;
  if o.id is null then
    raise exception 'Pick what the visit ended with' using errcode = 'check_violation';
  end if;
  if o.needs_date and (p_followup_on is null or p_followup_on <= (now() at time zone 'Asia/Kolkata')::date) then
    raise exception 'Give the date to come back, after today' using errcode = 'check_violation';
  end if;
  v_first := v.outcome_id is null;
  select health1_id into v_h1 from crm.person where id = v.person_id;
  update crm.opd_visit set outcome_id = o.id, outcome_note = nullif(btrim(p_note), ''), followup_on = case when o.needs_date then p_followup_on end,
    outcome_by = crm_private.current_staff_id(), outcome_at = now(),
    status = 'consult_done', consult_ended_at = coalesce(consult_ended_at, now())
  where id = v.id;
  perform crm_private.write_event('opd.visit.outcome.recorded', v.centre_id, 'opd_visit', v.id,
    jsonb_build_object('visit_id', v.id, 'outcome_code', o.code, 'followup_on', case when o.needs_date then p_followup_on end, 'corrected', not v_first),
    v.person_id, v_h1, null, null, null, 'screen', null, null, v.speciality_id, v.consultant_id);
  if o.makes_investigation_task and not exists (select 1 from crm.task k where k.subject_type = 'opd_visit' and k.subject_id = v.id and k.status = 'open') then
    select id into v_tt from crm.task_type where code = 'OPD_INVESTIGATION_CHECK' and active and deleted_at is null;
    if v_tt is not null then
      perform crm_private.create_task(v_tt, v.centre_id, v.person_id, null, 'opd_visit', v.id, null, null);
    end if;
    perform crm_private.write_event('investigation.advised', v.centre_id, 'opd_visit', v.id, jsonb_build_object('visit_id', v.id),
      v.person_id, v_h1, null, null, null, 'screen', null, null, v.speciality_id, v.consultant_id);
  end if;
  if o.opens_admission_case then
    perform crm_private.case_open_from_visit(v.id);
  end if;
end $$;

create function crm.case_set_advice(p_case uuid, p jsonb) returns void
language sql set search_path = '' as $$ select crm_private.case_set_advice(p_case, p) $$;
create function crm.estimate_share(p_case uuid, p jsonb) returns uuid
language sql set search_path = '' as $$ select crm_private.estimate_share(p_case, p) $$;
create function crm.case_log_contact(p_case uuid, p_kind text, p_note text default null, p_decision text default null) returns void
language sql set search_path = '' as $$ select crm_private.case_log_contact(p_case, p_kind, p_note, p_decision) $$;
create function crm.case_book_date(p_case uuid, p_on date) returns void
language sql set search_path = '' as $$ select crm_private.case_book_date(p_case, p_on) $$;
create function crm.case_close_lost(p_case uuid, p_reason_code text, p_lost_to text default null, p_quoted_paise bigint default null, p_note text default null) returns void
language sql set search_path = '' as $$ select crm_private.case_close_lost(p_case, p_reason_code, p_lost_to, p_quoted_paise, p_note) $$;
create function crm.case_assign(p_case uuid, p_staff uuid) returns void
language sql set search_path = '' as $$ select crm_private.case_assign(p_case, p_staff) $$;
create function crm.discount_request_create(p_case uuid, p_amount_paise bigint, p_reason text) returns uuid
language sql set search_path = '' as $$ select crm_private.discount_request_create(p_case, p_amount_paise, p_reason) $$;
create function crm.discount_decide(p_request uuid, p_approve boolean, p_approved_paise bigint default null, p_note text default null) returns void
language sql set search_path = '' as $$ select crm_private.discount_decide(p_request, p_approve, p_approved_paise, p_note) $$;

create view crm.admission_case_live with (security_invoker = true) as
  select c.id, c.centre_id, ce.name as centre_name, c.person_id, p.full_name, p.health1_id, p.mobile_masked, c.opd_visit_id, c.lead_id,
    c.consultant_id, co.full_name as consultant_name, c.speciality_id, sp.name as speciality_name, c.counsellor_staff_id, s.full_name as counsellor_name,
    c.procedure_id, coalesce(pr.name, c.procedure_text) as procedure_name, c.procedure_text, c.urgency, c.expected_stay_days, c.room_type, c.special_items,
    c.payer_type, c.payer_id, c.decision, c.planned_admission_on, c.estimate_amount_paise, c.discount_approved_paise, c.advised_at, c.closed_at,
    lr.name as lost_reason_name, c.lost_to, c.close_note, c.is_training,
    coalesce(st.code, 'ADVISED') as stage_code, coalesce(st.name, 'Advised') as stage_name, coalesce(st.display_order, 1) as stage_order,
    ((now() at time zone 'Asia/Kolkata')::date - (c.advised_at at time zone 'Asia/Kolkata')::date) as days_open,
    t.title as next_task, t.due_at as next_due_at,
    case when t.id is null then 'none' when t.due_at is not null and now() >= t.due_at then 'red'
         when t.warn_at is not null and now() >= t.warn_at then 'amber' else 'green' end as colour,
    exists (select 1 from crm.discount_request d where d.admission_case_id = c.id and d.status = 'pending' and d.deleted_at is null) as discount_waiting
  from crm.admission_case c
  join crm.person p on p.id = c.person_id
  join crm.centre ce on ce.id = c.centre_id
  join crm.consultant co on co.id = c.consultant_id
  left join crm.speciality sp on sp.id = c.speciality_id
  left join crm.staff s on s.id = c.counsellor_staff_id
  left join crm.procedure pr on pr.id = c.procedure_id
  left join crm.lost_reason lr on lr.id = c.lost_reason_id
  left join lateral (select ji.stage_id from crm.journey_instance ji
    where ji.subject_type = 'admission_case' and ji.subject_id = c.id and ji.deleted_at is null order by ji.started_at desc limit 1) ji on true
  left join crm.stage st on st.id = ji.stage_id
  left join lateral (select k.id, k.title, k.due_at, k.warn_at from crm.task k
    where k.subject_type = 'admission_case' and k.subject_id = c.id and k.status = 'open' and k.deleted_at is null order by k.due_at nulls last limit 1) t on true
  where c.deleted_at is null;

revoke execute on function crm_private.case_for_work(uuid), crm_private.case_open_from_visit(uuid), crm_private.case_schedule_follow_up(uuid),
  crm_private.case_set_advice(uuid, jsonb), crm_private.estimate_share(uuid, jsonb), crm_private.case_log_contact(uuid, text, text, text),
  crm_private.case_book_date(uuid, date), crm_private.case_close_lost(uuid, text, text, bigint, text), crm_private.case_assign(uuid, uuid),
  crm_private.discount_request_create(uuid, bigint, text), crm_private.discount_decide(uuid, boolean, bigint, text),
  crm.case_set_advice(uuid, jsonb), crm.estimate_share(uuid, jsonb), crm.case_log_contact(uuid, text, text, text), crm.case_book_date(uuid, date),
  crm.case_close_lost(uuid, text, text, bigint, text), crm.case_assign(uuid, uuid), crm.discount_request_create(uuid, bigint, text),
  crm.discount_decide(uuid, boolean, bigint, text) from public, anon;
grant execute on function crm_private.case_set_advice(uuid, jsonb), crm_private.estimate_share(uuid, jsonb), crm_private.case_log_contact(uuid, text, text, text),
  crm_private.case_book_date(uuid, date), crm_private.case_close_lost(uuid, text, text, bigint, text), crm_private.case_assign(uuid, uuid),
  crm_private.discount_request_create(uuid, bigint, text), crm_private.discount_decide(uuid, boolean, bigint, text),
  crm.case_set_advice(uuid, jsonb), crm.estimate_share(uuid, jsonb), crm.case_log_contact(uuid, text, text, text), crm.case_book_date(uuid, date),
  crm.case_close_lost(uuid, text, text, bigint, text), crm.case_assign(uuid, uuid), crm.discount_request_create(uuid, bigint, text),
  crm.discount_decide(uuid, boolean, bigint, text) to authenticated, service_role;

-- Applied as two migrations (tables, then functions). Also part of this slice: a task made for any record now joins that
-- record's running journey, so the journey rules can finish or cancel it (was leads only in 0031).
create or replace function crm_private.task_join_journey() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.journey_instance_id is null and new.subject_type is not null and new.subject_id is not null then
    select ji.id into new.journey_instance_id from crm.journey_instance ji
    where ji.subject_type = new.subject_type and ji.subject_id = new.subject_id and ji.ended_at is null and ji.deleted_at is null
    order by ji.started_at desc limit 1;
  end if;
  return new;
end $$;
