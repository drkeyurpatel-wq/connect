-- Phase 0, slice 5: Events module tables (programme_*) and the RoboLapCon 2026 copy function.
-- Reads public.events and public.rlc_*; changes nothing in public. The copy runs only when
-- crm_private.copy_robolapcon() is called.
-- Rollback: drop function crm_private.copy_robolapcon(); drop the crm.programme* tables.

create table crm.programme (
  id uuid primary key default gen_random_uuid(),
  centre_id uuid not null references crm.centre (id),
  code text not null unique,
  name text not null,
  programme_type text not null check (programme_type in ('conference', 'workshop', 'public_talk', 'enclave', 'staff_event', 'camp')),
  tagline text,
  description text,
  venue_name text,
  venue_city text,
  start_date date,
  end_date date,
  registration_open boolean not null default false,
  is_published boolean not null default false,
  capacity int,
  budget_paise bigint,
  organiser_name text,
  organiser_whatsapp text,
  organiser_email text,
  settings jsonb not null default '{}'::jsonb
);
comment on table crm.programme is 'A conference, workshop, talk or camp. Named programme so it is not confused with crm.event, the system log.';

create table crm.programme_category (
  id uuid primary key default gen_random_uuid(),
  centre_id uuid not null references crm.centre (id),
  programme_id uuid not null references crm.programme (id),
  code text not null,
  name text not null,
  fee_paise bigint not null default 0,
  capacity int,
  display_order int not null default 0,
  active boolean not null default true,
  unique (programme_id, code)
);

create table crm.programme_track (
  id uuid primary key default gen_random_uuid(),
  centre_id uuid not null references crm.centre (id),
  programme_id uuid not null references crm.programme (id),
  code text not null,
  name text not null,
  short_label text,
  day_number int,
  description text,
  cme_credit_hours numeric,
  display_order int not null default 0,
  active boolean not null default true,
  unique (programme_id, code)
);

create table crm.programme_invite_code (
  id uuid primary key default gen_random_uuid(),
  centre_id uuid not null references crm.centre (id),
  programme_id uuid not null references crm.programme (id),
  code text not null,
  status text not null check (status in ('active', 'used', 'partial', 'expired', 'revoked')),
  max_uses int not null default 1,
  used_count int not null default 0,
  batch_label text,
  notes text,
  expires_at timestamptz,
  unique (programme_id, code)
);

create table crm.programme_faculty (
  id uuid primary key default gen_random_uuid(),
  centre_id uuid not null references crm.centre (id),
  programme_id uuid not null references crm.programme (id),
  person_id uuid references crm.person (id),
  full_name text not null,
  designation text,
  qualifications text,
  bio text,
  photo_url text,
  role text not null,
  speciality_text text,
  organisation text,
  city text,
  day_numbers int[] not null default '{}',
  track_codes text[] not null default '{}',
  invitation_status text,
  display_order int not null default 0,
  is_featured boolean not null default false,
  active boolean not null default true
);

create table crm.programme_session (
  id uuid primary key default gen_random_uuid(),
  centre_id uuid not null references crm.centre (id),
  programme_id uuid not null references crm.programme (id),
  track_id uuid references crm.programme_track (id),
  day_number int not null,
  start_time time not null,
  end_time time not null,
  session_type text not null,
  title text not null,
  subtitle text,
  description text,
  case_number int,
  procedure_name text,
  modality text,
  hall text,
  lead_faculty_id uuid references crm.programme_faculty (id),
  panel_faculty_ids uuid[] not null default '{}',
  display_order int not null default 0,
  visible boolean not null default true
);

create table crm.programme_registration (
  id uuid primary key default gen_random_uuid(),
  centre_id uuid not null references crm.centre (id),
  programme_id uuid not null references crm.programme (id),
  person_id uuid not null references crm.person (id),
  category_id uuid references crm.programme_category (id),
  invite_code_id uuid references crm.programme_invite_code (id),
  status text not null check (status in ('pending', 'registered', 'cancelled', 'no_show', 'rejected', 'blacklisted')),
  status_notes text,
  status_changed_at timestamptz,
  organisation text,
  city text,
  registration_number text,
  speciality_text text,
  speciality_other text,
  experience_band text,
  dietary text,
  dietary_other text,
  referred_by text,
  utm_source text,
  utm_medium text,
  utm_campaign text,
  wants_drylab boolean not null default false,
  notes text,
  mobile_as_entered text,
  needs_review boolean not null default false,
  registered_at timestamptz not null default now(),
  unique (programme_id, person_id)
);
comment on column crm.programme_registration.registration_number is 'Medical council registration number, as the delegate entered it.';
comment on column crm.programme_registration.mobile_as_entered is 'Filled only when the mobile number given could not be used. The usable number is on the person.';

create table crm.programme_attendance (
  id uuid primary key default gen_random_uuid(),
  centre_id uuid not null references crm.centre (id),
  programme_id uuid not null references crm.programme (id),
  registration_id uuid not null references crm.programme_registration (id),
  day_number int not null,
  track_codes text[] not null default '{}',
  confirmed_at timestamptz,
  checked_in_at timestamptz,
  attendance_verified boolean not null default false,
  cancelled_at timestamptz,
  cancelled_reason text,
  unique (registration_id, day_number)
);

create table crm.programme_checkin (
  id uuid primary key default gen_random_uuid(),
  centre_id uuid not null references crm.centre (id),
  programme_id uuid not null references crm.programme (id),
  registration_id uuid not null references crm.programme_registration (id),
  session_id uuid references crm.programme_session (id),
  scan_type text not null check (scan_type in ('checkin', 'food', 'gift', 'session')),
  day_number int,
  scanned_at timestamptz not null default now(),
  scanned_by_name text,
  notes text
);

create table crm.programme_slot (
  id uuid primary key default gen_random_uuid(),
  centre_id uuid not null references crm.centre (id),
  programme_id uuid not null references crm.programme (id),
  session_id uuid references crm.programme_session (id),
  slot_type text not null default 'drylab',
  day_number int not null,
  start_time time not null,
  end_time time not null,
  registration_id uuid references crm.programme_registration (id),
  assigned_at timestamptz,
  notes text
);

create table crm.programme_print_job (
  id uuid primary key default gen_random_uuid(),
  centre_id uuid not null references crm.centre (id),
  programme_id uuid not null references crm.programme (id),
  registration_id uuid not null references crm.programme_registration (id),
  kind text not null check (kind in ('badge', 'certificate')),
  day_number int,
  name_snapshot text,
  status text not null,
  requested_by text,
  error text,
  requested_at timestamptz not null default now(),
  printed_at timestamptz
);

create table crm.programme_certificate (
  id uuid primary key default gen_random_uuid(),
  centre_id uuid not null references crm.centre (id),
  programme_id uuid not null references crm.programme (id),
  registration_id uuid references crm.programme_registration (id),
  faculty_id uuid references crm.programme_faculty (id),
  certificate_number text not null,
  recipient_name text not null,
  role_label text,
  cme_hours numeric,
  status text not null default 'pending' check (status in ('pending', 'generated', 'sent', 'failed')),
  file_url text,
  issued_at timestamptz,
  sent_at timestamptz,
  unique (programme_id, certificate_number)
);

create table crm.programme_message (
  id uuid primary key default gen_random_uuid(),
  centre_id uuid not null references crm.centre (id),
  programme_id uuid not null references crm.programme (id),
  registration_id uuid references crm.programme_registration (id),
  person_id uuid references crm.person (id),
  channel text not null default 'whatsapp' check (channel in ('whatsapp', 'sms', 'email')),
  direction text not null check (direction in ('in', 'out')),
  message_kind text not null,
  to_mobile text,
  recipient_name text,
  body text,
  template_variables jsonb,
  media_url text,
  provider text,
  provider_message_id text,
  status text,
  scheduled_for timestamptz,
  sent_at timestamptz,
  delivered_at timestamptz,
  read_at timestamptz,
  failed_at timestamptz,
  failure_reason text,
  retry_count int not null default 0
);

create table crm.programme_feedback (
  id uuid primary key default gen_random_uuid(),
  centre_id uuid not null references crm.centre (id),
  programme_id uuid not null references crm.programme (id),
  registration_id uuid references crm.programme_registration (id),
  overall_rating int not null,
  surgery_quality int,
  venue_rating int,
  food_rating int,
  drylab_rating int,
  would_recommend boolean,
  best_part text,
  improve text,
  attend_next_year text,
  additional_comments text,
  speciality_text text,
  submitted_at timestamptz not null default now()
);

create table crm.programme_sponsor (
  id uuid primary key default gen_random_uuid(),
  centre_id uuid not null references crm.centre (id),
  programme_id uuid not null references crm.programme (id),
  tier text,
  name text not null,
  logo_url text,
  website_url text,
  description text,
  contact_name text,
  contact_email text,
  contact_phone text,
  stall text,
  package_value_paise bigint,
  deliverables jsonb not null default '[]'::jsonb,
  notes text,
  display_order int not null default 0,
  visible boolean not null default true
);

create table crm.programme_payment (
  id uuid primary key default gen_random_uuid(),
  centre_id uuid not null references crm.centre (id),
  programme_id uuid not null references crm.programme (id),
  registration_id uuid references crm.programme_registration (id),
  sponsor_id uuid references crm.programme_sponsor (id),
  kind text not null check (kind in ('registration', 'sponsorship', 'expense')),
  amount_paise bigint not null check (amount_paise >= 0),
  status text not null default 'received' check (status in ('pending', 'received', 'refunded', 'failed')),
  method text,
  reference text,
  paid_at timestamptz,
  notes text
);

insert into crm.permission (code, name, permission_group, display_order)
values ('programme.manage', 'Run events: delegates, check-in, messages', 'general', 14)
on conflict (code) do nothing;
insert into crm.role_permission (role_id, permission_id)
select r.id, p.id from crm.role r, crm.permission p
where r.code in ('cmd', 'unit_head', 'marketing_head', 'app_admin') and p.code = 'programme.manage'
  and not exists (select 1 from crm.role_permission x where x.role_id = r.id and x.permission_id = p.id);

-- Common columns, indexes, row-level security and policies for every programme table.
do $$
declare t text;
begin
  for t in select c.relname from pg_catalog.pg_class c join pg_catalog.pg_namespace n on n.oid = c.relnamespace
           where n.nspname = 'crm' and c.relkind = 'r' and c.relname like 'programme%' order by 1
  loop
    execute format('alter table crm.%I add column created_at timestamptz not null default now(), add column created_by uuid references crm.staff (id), add column updated_at timestamptz not null default now(), add column deleted_at timestamptz', t);
    execute format('create index %I on crm.%I (centre_id)', t || '_centre_idx', t);
    if t <> 'programme' then
      execute format('create index %I on crm.%I (programme_id)', t || '_programme_idx', t);
    end if;
    execute format('create trigger %I before update on crm.%I for each row execute function crm_private.touch_updated_at()', t || '_touch', t);
    execute format('alter table crm.%I enable row level security', t);
    if t = 'programme_message' then
      execute format('create policy %I on crm.%I for select to authenticated using (crm_private.can(''contact.view'', centre_id))', t || '_read', t);
    else
      execute format('create policy %I on crm.%I for select to authenticated using (crm_private.sees_centre(centre_id))', t || '_read', t);
    end if;
    execute format('create policy %I on crm.%I for insert to authenticated with check (crm_private.can(''programme.manage'', centre_id))', t || '_add', t);
    execute format('create policy %I on crm.%I for update to authenticated using (crm_private.can(''programme.manage'', centre_id)) with check (crm_private.can(''programme.manage'', centre_id))', t || '_change', t);
  end loop;
end $$;
create index programme_registration_person_idx on crm.programme_registration (person_id);
create index programme_attendance_registration_idx on crm.programme_attendance (registration_id);
create index programme_checkin_registration_idx on crm.programme_checkin (registration_id, scanned_at);
create index programme_print_job_registration_idx on crm.programme_print_job (registration_id);
create index programme_message_registration_idx on crm.programme_message (registration_id);
create index programme_message_person_idx on crm.programme_message (person_id);
create index programme_feedback_registration_idx on crm.programme_feedback (registration_id);
select crm_private.attach_audit();

-- Copies RoboLapCon 2026 from public into crm. Old rows keep their ids. Every delegate is matched to a
-- person (same mobile and a similar name) or a new person is made. Changes nothing in public.
create function crm_private.copy_robolapcon() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_centre uuid; v_prog uuid; d record; v_mobile text; v_person uuid; v_h1 text; v_review boolean;
  n_new int := 0; n_matched int := 0; n_review int := 0;
begin
  select id into v_centre from crm.centre where code = 'SHILAJ';
  select id into v_prog from public.events where slug = 'robolapcon-2026';
  if v_prog is null then
    raise exception 'RoboLapCon event row not found';
  end if;
  if exists (select 1 from crm.programme where id = v_prog) then
    raise exception 'RoboLapCon is already copied';
  end if;

  insert into crm.programme (id, centre_id, code, name, programme_type, tagline, description, venue_name, venue_city,
    start_date, end_date, registration_open, is_published, capacity, organiser_name, organiser_whatsapp, organiser_email,
    settings, created_at)
  select e.id, v_centre, e.slug, e.name, 'conference', e.tagline, e.description, e.venue_name, e.venue_city,
    e.start_date, e.end_date, e.registration_open, e.is_published, e.max_delegates, e.organizer_name, e.organizer_whatsapp,
    e.organizer_email,
    jsonb_strip_nulls(jsonb_build_object(
      'theme', jsonb_build_object('accent', e.theme_accent, 'amber', e.theme_amber, 'bg', e.theme_bg),
      'banner_url', e.banner_url, 'logo_url', e.logo_url, 'meta', e.meta,
      'certificate_signatories', (select jsonb_build_object('organizing_chairman', c.organizing_chairman,
          'organizing_secretary', c.organizing_secretary, 'scientific_chair', c.scientific_chair)
        from public.rlc_cert_config c where c.event_id = e.id))),
    e.created_at
  from public.events e where e.id = v_prog;

  insert into crm.programme_track (centre_id, programme_id, code, name, short_label, day_number, description,
    cme_credit_hours, display_order, active, created_at)
  select v_centre, v_prog, t.code, t.display_name, t.short_label, t.day_number, t.description,
    t.cme_credit_hours, t.display_order, t.active, t.created_at
  from public.rlc_tracks t;

  insert into crm.programme_invite_code (id, centre_id, programme_id, code, status, max_uses, used_count, batch_label,
    notes, expires_at, created_at)
  select i.id, v_centre, v_prog, i.code, i.status::text, i.max_uses, i.used_count, i.batch_label, i.notes, i.expires_at, i.created_at
  from public.rlc_invite_codes i;

  insert into crm.programme_faculty (id, centre_id, programme_id, full_name, designation, qualifications, bio, photo_url,
    role, speciality_text, organisation, city, day_numbers, track_codes, display_order, is_featured, active, created_at)
  select f.id, v_centre, v_prog, f.full_name, f.designation, f.qualifications, f.bio, f.photo_url,
    f.role::text, f.primary_specialty::text, f.hospital, f.city, f.day_assignment::int[], f.track_codes::text[],
    f.display_order, f.is_featured, f.active, f.created_at
  from public.rlc_faculty f;

  insert into crm.programme_session (id, centre_id, programme_id, track_id, day_number, start_time, end_time, session_type,
    title, subtitle, description, case_number, procedure_name, modality, hall, lead_faculty_id, panel_faculty_ids,
    display_order, visible, created_at)
  select s.id, v_centre, v_prog,
    (select t.id from crm.programme_track t where t.programme_id = v_prog and t.code = s.track_code),
    s.day_number, s.start_time, s.end_time, s.type::text, s.title, s.subtitle, s.description, s.case_number,
    s.procedure_name, s.modality, s.ot_room, s.lead_surgeon_id, s.panel_faculty_ids::uuid[], s.display_order, s.visible, s.created_at
  from public.rlc_sessions s;

  for d in select * from public.rlc_delegates order by created_at, id loop
    v_mobile := crm_private.normalise_mobile(d.phone);
    v_review := v_mobile is null or crm_private.normalise_name(d.full_name) is null;
    v_person := null;
    if v_mobile is not null then
      select p.id, p.health1_id into v_person, v_h1
      from crm.person p join crm.person_contact c on c.person_id = p.id
      where c.kind = 'mobile' and c.value = v_mobile and c.deleted_at is null
        and p.deleted_at is null and p.merged_into_id is null
        and public.similarity(p.name_normalised, coalesce(crm_private.normalise_name(d.full_name), '')) >= 0.6
      order by p.created_at limit 1;
    end if;
    if v_person is null then
      insert into crm.person (centre_id, full_name, name_normalised, city, created_at)
      values (v_centre, d.full_name, '', nullif(btrim(d.city), ''), d.created_at)
      returning id, health1_id into v_person, v_h1;
      if v_mobile is not null then
        insert into crm.person_contact (centre_id, person_id, kind, value, is_primary)
        values (v_centre, v_person, 'mobile', v_mobile, true);
      end if;
      perform crm_private.write_event('person.created', v_centre, 'person', v_person,
        jsonb_build_object('entry_point', 'import:robolapcon'), v_person, v_h1, 'import:rlc:person:' || d.id,
        null, null, 'import', 'engine', null, null, null, null, d.created_at);
      n_new := n_new + 1;
    else
      n_matched := n_matched + 1;
    end if;
    if nullif(btrim(d.email), '') is not null then
      insert into crm.person_contact (centre_id, person_id, kind, value)
      values (v_centre, v_person, 'email', lower(btrim(d.email)))
      on conflict (person_id, kind, value) do nothing;
    end if;
    if v_review then
      n_review := n_review + 1;
    end if;

    insert into crm.programme_registration (id, centre_id, programme_id, person_id, invite_code_id, status, status_notes,
      status_changed_at, organisation, city, registration_number, speciality_text, speciality_other, experience_band,
      dietary, dietary_other, referred_by, utm_source, utm_medium, utm_campaign, wants_drylab, notes,
      mobile_as_entered, needs_review, registered_at, created_at)
    values (d.id, v_centre, v_prog, v_person, d.invite_code_id, d.status::text, d.status_notes,
      d.status_changed_at, d.hospital, d.city, d.mcr_number, d.specialty::text, d.specialty_other, d.years_of_experience::text,
      d.dietary::text, d.dietary_other, d.referrer, d.utm_source, d.utm_medium, d.utm_campaign, d.drylab_interest, d.notes,
      case when v_mobile is null then d.phone end, v_review, d.created_at, d.created_at);
    perform crm_private.write_event('programme.registration.created', v_centre, 'programme_registration', d.id,
      jsonb_build_object('registration_id', d.id, 'programme_id', v_prog), v_person, v_h1, 'import:rlc:registration:' || d.id,
      null, null, 'import', 'engine', null, null, null, null, d.created_at);
  end loop;

  insert into crm.programme_attendance (id, centre_id, programme_id, registration_id, day_number, track_codes, confirmed_at,
    checked_in_at, attendance_verified, cancelled_at, cancelled_reason, created_at)
  select a.id, v_centre, v_prog, a.delegate_id, a.day_number, a.tracks::text[], a.confirmed_at,
    a.checked_in_at, a.attendance_verified, a.cancelled_at, a.cancelled_reason, a.created_at
  from public.rlc_delegate_attendance a;

  insert into crm.programme_checkin (id, centre_id, programme_id, registration_id, scan_type, day_number, scanned_at,
    scanned_by_name, notes, created_at)
  select s.id, v_centre, v_prog, s.delegate_id, s.scan_type::text, s.day_number, s.scanned_at, s.scanned_by_name, s.notes, s.scanned_at
  from public.rlc_checkin_scans s;

  insert into crm.programme_slot (id, centre_id, programme_id, slot_type, day_number, start_time, end_time, registration_id,
    assigned_at, notes, created_at)
  select s.id, v_centre, v_prog, 'drylab', s.day_number, s.start_time, s.end_time, s.delegate_id, s.assigned_at, s.notes, s.created_at
  from public.rlc_drylab_slots s;

  insert into crm.programme_print_job (id, centre_id, programme_id, registration_id, kind, day_number, status, requested_by,
    error, requested_at, printed_at, created_at)
  select j.id, v_centre, v_prog, j.delegate_id, 'badge', j.day_number, j.status, j.requested_by, j.error, j.created_at, j.printed_at, j.created_at
  from public.rlc_print_jobs j;

  insert into crm.programme_print_job (id, centre_id, programme_id, registration_id, kind, day_number, name_snapshot, status,
    requested_by, error, requested_at, printed_at, created_at)
  select j.id, v_centre, v_prog, j.delegate_id, 'certificate', j.day_number, j.name_snapshot, j.status, j.requested_by, j.error,
    j.created_at, j.printed_at, j.created_at
  from public.rlc_cert_print_jobs j;

  insert into crm.programme_feedback (id, centre_id, programme_id, registration_id, overall_rating, surgery_quality, venue_rating,
    food_rating, drylab_rating, would_recommend, best_part, improve, attend_next_year, additional_comments, speciality_text,
    submitted_at, created_at)
  select f.id, v_centre, v_prog, f.delegate_id, f.overall_rating, f.surgery_quality, f.venue_rating,
    f.food_rating, f.drylab_rating, f.would_recommend, f.best_part, f.improve, f.attend_next_year, f.additional_comments,
    f.speciality, f.created_at, f.created_at
  from public.rlc_feedback f;

  insert into crm.programme_message (id, centre_id, programme_id, registration_id, person_id, channel, direction, message_kind,
    to_mobile, recipient_name, body, template_variables, media_url, provider, provider_message_id, status, scheduled_for,
    sent_at, delivered_at, read_at, failed_at, failure_reason, retry_count, created_at)
  select m.id, v_centre, v_prog, m.delegate_id,
    (select r.person_id from crm.programme_registration r where r.id = m.delegate_id),
    'whatsapp', m.direction::text, m.message_kind::text, m.delegate_phone, m.delegate_name, m.body, m.template_variables,
    m.media_url, 'aisensy', m.aisensy_message_id, m.status, m.scheduled_for, m.sent_at, m.delivered_at, m.read_at,
    m.failed_at, m.failure_reason, m.retry_count, m.created_at
  from public.rlc_whatsapp_messages m;

  return jsonb_build_object('people_created', n_new, 'people_matched', n_matched, 'delegates_to_review', n_review);
end $$;

revoke execute on all functions in schema crm_private from public, anon;
grant execute on function crm_private.copy_robolapcon() to service_role;
