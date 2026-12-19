-- Phase 1, slice 1: sources, campaigns, touches, leads, calls, lost reasons, scoring, assignment, the lead journey.
-- Touches nothing in public.
-- Rollback: drop the crm tables, views and functions created below; re-create crm_private.create_task and
--           crm_private.process_event from 0008; set active = false on journey LEAD.

-- ---------------------------------------------------------------- lists
create table crm.source (
  id uuid primary key default gen_random_uuid(),
  centre_id uuid references crm.centre (id),
  code text not null unique,
  name text not null,
  channel text not null check (channel in ('website', 'landing_page', 'meta', 'google', 'whatsapp', 'call', 'missed_call', 'chat',
    'gbp', 'social', 'listing', 'camp', 'referrer', 'corporate', 'walk_in', 'manual', 'import', 'other')),
  quality_score int not null default 50 check (quality_score between 0 and 100),
  active boolean not null default true,
  display_order int not null default 0
);
comment on column crm.source.quality_score is 'How good leads from this source usually are, 0 to 100. Half of it goes into the lead score.';

create table crm.campaign (
  id uuid primary key default gen_random_uuid(),
  centre_id uuid references crm.centre (id),
  source_id uuid not null references crm.source (id),
  code text not null unique,
  name text not null,
  external_id text,
  starts_on date,
  ends_on date,
  active boolean not null default true
);

create table crm.lost_reason (
  id uuid primary key default gen_random_uuid(),
  centre_id uuid references crm.centre (id),
  code text not null unique,
  name text not null,
  applies_to text not null default 'lead' check (applies_to in ('lead', 'admission_case')),
  needs_date boolean not null default false,
  active boolean not null default true,
  display_order int not null default 0
);

create table crm.scoring_rule (
  id uuid primary key default gen_random_uuid(),
  centre_id uuid references crm.centre (id),
  factor text not null check (factor in ('concern', 'payer', 'history')),
  match_value text not null,
  points int not null check (points between -100 and 100),
  active boolean not null default true,
  unique (factor, match_value)
);
comment on table crm.scoring_rule is 'Points added to a lead score. Score = half the source quality + points for concern, payer and history, kept between 0 and 100.';

create table crm.assignment_rule (
  id uuid primary key default gen_random_uuid(),
  centre_id uuid references crm.centre (id),
  role_id uuid not null references crm.role (id),
  max_open_leads int not null default 40 check (max_open_leads > 0),
  active boolean not null default true
);
comment on table crm.assignment_rule is 'Who new leads go to: staff holding this role at the lead''s centre, least loaded first, up to the cap. centre empty = all centres.';

-- ---------------------------------------------------------------- running data
create table crm.lead (
  id uuid primary key default gen_random_uuid(),
  centre_id uuid not null references crm.centre (id),
  person_id uuid not null references crm.person (id),
  source_id uuid not null references crm.source (id),
  campaign_id uuid references crm.campaign (id),
  speciality_id uuid references crm.speciality (id),
  concern_text text,
  concern_type text check (concern_type in ('surgical', 'medical', 'health_check', 'other')),
  payer_type text check (payer_type in ('cash', 'insurance', 'corporate', 'pmjay', 'other_scheme')),
  preferred_language text check (preferred_language in ('en', 'gu', 'hi')),
  city text,
  owner_staff_id uuid references crm.staff (id),
  assigned_at timestamptz,
  score int not null default 0 check (score between 0 and 100),
  attempts int not null default 0,
  first_response_at timestamptz,
  contacted_at timestamptz,
  callback_at timestamptz,
  closed_at timestamptz,
  lost_reason_id uuid references crm.lost_reason (id),
  deferred_until date,
  close_note text,
  first_touch_id uuid,
  last_touch_id uuid,
  is_training boolean not null default false
);
comment on table crm.lead is 'One enquiry. The stage is held by the lead journey, not here; read crm.lead_live.';

create table crm.touch (
  id uuid primary key default gen_random_uuid(),
  centre_id uuid not null references crm.centre (id),
  person_id uuid references crm.person (id),
  lead_id uuid references crm.lead (id),
  source_id uuid not null references crm.source (id),
  campaign_id uuid references crm.campaign (id),
  kind text not null check (kind in ('form', 'call', 'message', 'click', 'walk_in', 'import', 'manual')),
  occurred_at timestamptz not null default now(),
  utm_source text, utm_medium text, utm_campaign text, utm_term text, utm_content text,
  click_id_type text check (click_id_type in ('gclid', 'fbclid', 'wbraid', 'gbraid', 'msclkid')),
  click_id text,
  landing_page_url text,
  device text,
  raw jsonb not null default '{}'::jsonb
);
comment on table crm.touch is 'Every click and contact with its campaign tags and click ids. A lead keeps its first and its last touch.';

create table crm.call (
  id uuid primary key default gen_random_uuid(),
  centre_id uuid not null references crm.centre (id),
  person_id uuid references crm.person (id),
  lead_id uuid references crm.lead (id),
  staff_id uuid references crm.staff (id),
  direction text not null check (direction in ('in', 'out')),
  started_at timestamptz not null default now(),
  duration_seconds int,
  disposition_code text not null check (disposition_code in ('spoke', 'no_answer', 'busy', 'switched_off', 'wrong_number', 'missed')),
  note text,
  provider text not null default 'manual',
  provider_call_id text,
  recording_url text
);
comment on table crm.call is 'Every call. Until telephony is connected, staff log the outcome by hand and provider is manual.';

do $$
declare t text;
begin
  foreach t in array array['source','campaign','lost_reason','scoring_rule','assignment_rule','lead','touch','call'] loop
    execute format('alter table crm.%I add column created_at timestamptz not null default now(), add column created_by uuid references crm.staff (id), add column updated_at timestamptz not null default now(), add column deleted_at timestamptz', t);
    execute format('create trigger %I before update on crm.%I for each row execute function crm_private.touch_updated_at()', t || '_touch', t);
    execute format('alter table crm.%I enable row level security', t);
  end loop;
  foreach t in array array['source','campaign','lost_reason','scoring_rule','assignment_rule'] loop
    execute format('create policy %I on crm.%I for select to authenticated using ((select crm_private.current_staff_id()) is not null)', t || '_read', t);
    execute format('create policy %I on crm.%I for insert to authenticated with check (crm_private.can(''masters.manage'', centre_id))', t || '_add', t);
    execute format('create policy %I on crm.%I for update to authenticated using (crm_private.can(''masters.manage'', centre_id)) with check (crm_private.can(''masters.manage'', centre_id))', t || '_change', t);
  end loop;
  foreach t in array array['lead','touch','call'] loop
    execute format('revoke insert, update, delete on crm.%I from authenticated', t);
    execute format('create policy %I on crm.%I for select to authenticated using (crm_private.can(''lead.view'', centre_id))', t || '_read', t);
  end loop;
end $$;
alter table crm.lead add constraint lead_first_touch_fkey foreign key (first_touch_id) references crm.touch (id);
alter table crm.lead add constraint lead_last_touch_fkey foreign key (last_touch_id) references crm.touch (id);
create index lead_person_idx on crm.lead (person_id);
create index lead_centre_open_idx on crm.lead (centre_id, created_at desc) where closed_at is null;
create index lead_owner_open_idx on crm.lead (owner_staff_id) where closed_at is null;
create index lead_source_idx on crm.lead (source_id);
create index touch_person_idx on crm.touch (person_id, occurred_at desc);
create index touch_lead_idx on crm.touch (lead_id);
create index touch_centre_idx on crm.touch (centre_id, occurred_at desc);
create index call_lead_idx on crm.call (lead_id, started_at desc);
create index call_person_idx on crm.call (person_id);
create index call_centre_idx on crm.call (centre_id, started_at desc);
create index campaign_source_idx on crm.campaign (source_id);
select crm_private.attach_audit();

-- ---------------------------------------------------------------- starting lists
insert into crm.permission (code, name, permission_group, display_order) values
  ('lead.view', 'See leads', 'general', 15),
  ('lead.work', 'Work on leads: call, set callback, close', 'general', 16),
  ('lead.assign', 'Give a lead to another person', 'general', 17)
on conflict (code) do nothing;
insert into crm.role_permission (role_id, permission_id)
select r.id, p.id from crm.role r, crm.permission p
where ((p.code = 'lead.view' and r.code in ('cmd', 'unit_head', 'team_lead', 'marketing_head', 'call_centre_agent', 'front_desk', 'counsellor', 'patient_coordinator', 'followup_desk', 'consultant', 'app_admin'))
    or (p.code = 'lead.work' and r.code in ('cmd', 'unit_head', 'marketing_head', 'call_centre_agent', 'front_desk', 'counsellor', 'patient_coordinator', 'followup_desk', 'app_admin'))
    or (p.code = 'lead.assign' and r.code in ('cmd', 'unit_head', 'marketing_head', 'app_admin')))
  and not exists (select 1 from crm.role_permission x where x.role_id = r.id and x.permission_id = p.id);

insert into crm.source (code, name, channel, quality_score, display_order) values
  ('WEBSITE', 'Website form', 'website', 60, 1),
  ('LANDING_PAGE', 'Landing page', 'landing_page', 60, 2),
  ('META_LEAD_FORM', 'Facebook or Instagram lead form', 'meta', 45, 3),
  ('GOOGLE_LEAD_FORM', 'Google lead form', 'google', 55, 4),
  ('WHATSAPP', 'WhatsApp', 'whatsapp', 65, 5),
  ('INBOUND_CALL', 'Phone call', 'call', 75, 6),
  ('MISSED_CALL', 'Missed call', 'missed_call', 60, 7),
  ('WEBSITE_CHAT', 'Website chat', 'chat', 50, 8),
  ('GOOGLE_BUSINESS', 'Google Business Profile', 'gbp', 60, 9),
  ('SOCIAL', 'Social media message or comment', 'social', 35, 10),
  ('PRACTO', 'Practo', 'listing', 55, 11),
  ('JUSTDIAL', 'Justdial', 'listing', 40, 12),
  ('CAMP', 'Camp', 'camp', 50, 13),
  ('REFERRER', 'Referring doctor', 'referrer', 85, 14),
  ('CORPORATE', 'Corporate desk', 'corporate', 70, 15),
  ('WALK_IN', 'Walk-in enquiry', 'walk_in', 80, 16),
  ('MANUAL', 'Entered by staff', 'manual', 60, 17),
  ('LEADSQUARED', 'LeadSquared import', 'import', 50, 18),
  ('OTHER', 'Other', 'other', 40, 19)
on conflict (code) do nothing;

insert into crm.lost_reason (code, name, applies_to, needs_date, display_order) values
  ('PRICE', 'Price', 'lead', false, 1),
  ('WENT_ELSEWHERE', 'Went elsewhere', 'lead', false, 2),
  ('NOT_REACHABLE', 'Not reachable', 'lead', false, 3),
  ('NOT_RELEVANT', 'Not relevant', 'lead', false, 4),
  ('WRONG_NUMBER', 'Wrong number', 'lead', false, 5),
  ('OUTSIDE_AREA', 'Outside service area', 'lead', false, 6),
  ('DEFERRED', 'Will decide later', 'lead', true, 7)
on conflict (code) do nothing;

insert into crm.scoring_rule (factor, match_value, points) values
  ('concern', 'surgical', 30), ('concern', 'medical', 15), ('concern', 'health_check', 10), ('concern', 'other', 5),
  ('payer', 'cash', 10), ('payer', 'insurance', 10), ('payer', 'corporate', 8), ('payer', 'pmjay', 5), ('payer', 'other_scheme', 5),
  ('history', 'known_person', 10)
on conflict (factor, match_value) do nothing;

insert into crm.assignment_rule (role_id, max_open_leads)
select r.id, 40 from crm.role r
where r.code = 'call_centre_agent' and not exists (select 1 from crm.assignment_rule);

insert into crm.sla_policy (code, name, target_minutes, warn_percent) values
  ('LEAD_FIRST_5', 'New lead: first call or message', 5, 60),
  ('LEAD_RETRY_120', 'Lead: try again', 120, 75),
  ('CALLBACK_10', 'Callback', 10, 50)
on conflict (code) do nothing;
insert into crm.sla_escalation_level (sla_policy_id, level, after_minutes, to_role_id)
select sp.id, x.level, x.after_minutes, r.id
from crm.sla_policy sp
join (values ('LEAD_FIRST_5', 1, 5, 'marketing_head'), ('LEAD_FIRST_5', 2, 30, 'unit_head'),
             ('LEAD_RETRY_120', 1, 60, 'marketing_head'),
             ('CALLBACK_10', 1, 10, 'marketing_head'), ('CALLBACK_10', 2, 60, 'unit_head')) as x(policy, level, after_minutes, role_code)
  on x.policy = sp.code
join crm.role r on r.code = x.role_code
on conflict (sla_policy_id, level) do nothing;

insert into crm.task_type (code, name, owner_role_id, sla_policy_id)
select x.code, x.name, r.id, sp.id
from (values ('LEAD_FIRST_CONTACT', 'Call the new enquiry', 'LEAD_FIRST_5'),
             ('LEAD_RETRY', 'Try the enquiry again', 'LEAD_RETRY_120'),
             ('LEAD_CALLBACK', 'Call back', 'CALLBACK_10')) as x(code, name, policy)
join crm.role r on r.code = 'call_centre_agent'
join crm.sla_policy sp on sp.code = x.policy
on conflict (code) do nothing;

insert into crm.journey_definition (code, name, subject_type, start_event_name)
values ('LEAD', 'Leads', 'lead', 'lead.created')
on conflict (code) do nothing;

insert into crm.stage (journey_definition_id, code, name, display_order, is_start, is_end)
select jd.id, x.code, x.name, x.ord, x.is_start, x.is_end
from crm.journey_definition jd
join (values ('NEW', 'New', 1, true, false), ('ATTEMPTED', 'Attempted', 2, false, false), ('CONTACTED', 'Contacted', 3, false, false),
             ('APPOINTMENT_BOOKED', 'Appointment booked', 4, false, false), ('VISIT_DONE', 'Visit done', 5, false, false),
             ('ADMISSION_ADVISED', 'Admission advised', 6, false, false), ('ADMITTED', 'Admitted', 7, false, true),
             ('CLOSED', 'Closed', 8, false, true)) as x(code, name, ord, is_start, is_end) on true
where jd.code = 'LEAD'
on conflict (journey_definition_id, code) do nothing;

insert into crm.stage_rule (journey_definition_id, on_event_name, from_stage_id, to_stage_id, display_order)
select jd.id, x.event_name, f.id, t.id, x.ord
from crm.journey_definition jd
join (values ('lead.contact.attempted', 'NEW', 'ATTEMPTED', 1),
             ('lead.contacted', 'NEW', 'CONTACTED', 2), ('lead.contacted', 'ATTEMPTED', 'CONTACTED', 3),
             ('appointment.booked', 'NEW', 'APPOINTMENT_BOOKED', 4), ('appointment.booked', 'ATTEMPTED', 'APPOINTMENT_BOOKED', 5),
             ('appointment.booked', 'CONTACTED', 'APPOINTMENT_BOOKED', 6),
             ('lead.closed', null, 'CLOSED', 7)) as x(event_name, from_code, to_code, ord) on true
left join crm.stage f on f.journey_definition_id = jd.id and f.code = x.from_code
join crm.stage t on t.journey_definition_id = jd.id and t.code = x.to_code
where jd.code = 'LEAD'
  and not exists (select 1 from crm.stage_rule sr where sr.journey_definition_id = jd.id and sr.on_event_name = x.event_name
                    and sr.from_stage_id is not distinct from f.id and sr.to_stage_id = t.id);

insert into crm.automation_rule (journey_definition_id, on_event_name, action, task_type_id, display_order)
select jd.id, x.event_name, x.action, tt.id, x.ord
from crm.journey_definition jd
join (values ('journey.started', 'create_task', 'LEAD_FIRST_CONTACT', 1),
             ('lead.contact.attempted', 'complete_task', 'LEAD_FIRST_CONTACT', 1), ('lead.contact.attempted', 'complete_task', 'LEAD_CALLBACK', 2),
             ('lead.contact.attempted', 'complete_task', 'LEAD_RETRY', 3), ('lead.contact.attempted', 'create_task', 'LEAD_RETRY', 4),
             ('lead.contacted', 'complete_task', 'LEAD_FIRST_CONTACT', 1), ('lead.contacted', 'complete_task', 'LEAD_CALLBACK', 2),
             ('lead.contacted', 'complete_task', 'LEAD_RETRY', 3),
             ('journey.ended', 'cancel_tasks', null, 9)) as x(event_name, action, task_code, ord) on true
left join crm.task_type tt on tt.code = x.task_code
where jd.code = 'LEAD'
  and not exists (select 1 from crm.automation_rule a where a.journey_definition_id = jd.id and a.on_event_name = x.event_name
                    and a.action = x.action and a.task_type_id is not distinct from tt.id);
