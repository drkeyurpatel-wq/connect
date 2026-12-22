-- Teleconsult and second opinion.
-- Teleconsult: on a Teleconsult or Second opinion appointment, staff paste the doctor's video-call link (Google Meet, Zoom,
-- WhatsApp video, ...). Health1 Connect makes a signed patient link; the patient's page shows the doctor and the time and
-- opens the call from 15 minutes before until an hour after the start. No video service is added: the doctor's own is used.
-- Second opinion: a request with the patient's question, assigned to a doctor, who writes the opinion and advice; the
-- coordinator then tells the patient. Each step has a task with a target time.
-- Touches nothing in public.
-- Rollback: revoke execute on and remove the teleconsult_* / second_opinion_* / api_teleconsult_* functions; remove tables
-- crm.teleconsult and crm.second_opinion, view crm.second_opinion_live, sequence crm.second_opinion_seq; remove permissions
-- opinion.view and opinion.manage, task types SO_ASSIGN, SO_OPINION, SO_SHARE and their target times; restore
-- crm_private.own_patient_ids from 0092b.

insert into crm.permission (code, name, permission_group, display_order) values
  ('opinion.view', 'See second-opinion requests', 'general', 93),
  ('opinion.manage', 'Take and run second-opinion requests', 'general', 94)
on conflict (code) do nothing;
insert into crm.role_permission (role_id, permission_id)
select r.id, p.id from crm.role r, crm.permission p
where ((p.code = 'opinion.view' and r.code in ('patient_coordinator', 'front_desk', 'counsellor', 'call_centre_agent', 'call_centre_head', 'unit_head', 'cmd', 'medical_director', 'consultant', 'app_admin'))
    or (p.code = 'opinion.manage' and r.code in ('patient_coordinator', 'front_desk', 'counsellor', 'call_centre_head', 'unit_head', 'cmd', 'medical_director', 'app_admin')))
  and not exists (select 1 from crm.role_permission x where x.role_id = r.id and x.permission_id = p.id);

-- Teleconsult --------------------------------------------------------------------------------------------------------
create table crm.teleconsult (
  id uuid primary key default gen_random_uuid(),
  centre_id uuid not null references crm.centre (id),
  appointment_id uuid not null references crm.appointment (id),
  person_id uuid not null references crm.person (id),
  video_url text not null check (video_url ~ '^https://[^\s]{4,500}$'),
  token_hash text not null,
  link_expires_at timestamptz not null,
  link_revoked_at timestamptz,
  patient_joined_at timestamptz,
  created_at timestamptz not null default now(),
  created_by uuid references crm.staff (id),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
comment on table crm.teleconsult is 'The video-call link of a teleconsult appointment and the signed link the patient opens.';
create unique index teleconsult_appointment_uq on crm.teleconsult (appointment_id) where deleted_at is null;
create unique index teleconsult_token_uq on crm.teleconsult (token_hash);
create trigger teleconsult_touch before update on crm.teleconsult for each row execute function crm_private.touch_updated_at();
alter table crm.teleconsult enable row level security;
create policy teleconsult_read on crm.teleconsult for select to authenticated using (crm_private.can('appointment.view', centre_id));
create policy teleconsult_own_scope on crm.teleconsult as restrictive for select to authenticated
  using ((select crm_private.own_consultant_id()) is null or person_id in (select crm_private.own_patient_ids()));
revoke insert, update, delete on crm.teleconsult from authenticated;
grant select on crm.teleconsult to authenticated;
select crm_private.attach_audit();

-- Sets (or changes) the call link for a teleconsult appointment and returns a fresh patient token; any older link stops.
create or replace function crm_private.teleconsult_set(p_appointment uuid, p_url text) returns text
language plpgsql security definer set search_path = '' as $$
declare a crm.appointment; v_code text; v_url text := btrim(coalesce(p_url, '')); v_token text := encode(extensions.gen_random_bytes(18), 'hex'); v_id uuid;
begin
  select * into a from crm.appointment where id = p_appointment and deleted_at is null;
  if a.id is null then raise exception 'Appointment not found' using errcode = 'check_violation'; end if;
  if not crm_private.can('appointment.manage', a.centre_id) then raise exception 'You are not allowed to change this appointment' using errcode = 'insufficient_privilege'; end if;
  select code into v_code from crm.appointment_type where id = a.appointment_type_id;
  if coalesce(v_code, '') not in ('TELECONSULT', 'SECOND_OPINION') then raise exception 'Only a Teleconsult or Second opinion appointment has a video call' using errcode = 'check_violation'; end if;
  if a.status <> 'booked' then raise exception 'This appointment is no longer booked' using errcode = 'check_violation'; end if;
  if v_url !~ '^https://[^\s]{4,500}$' then raise exception 'Paste the full call link, starting with https://' using errcode = 'check_violation'; end if;
  update crm.teleconsult set link_revoked_at = now(), deleted_at = now() where appointment_id = a.id and deleted_at is null;
  insert into crm.teleconsult (centre_id, appointment_id, person_id, video_url, token_hash, link_expires_at, created_by)
  values (a.centre_id, a.id, a.person_id, v_url, encode(extensions.digest(v_token, 'sha256'), 'hex'), a.slot_end + interval '1 day', crm_private.current_staff_id())
  returning id into v_id;
  perform crm_private.write_event('teleconsult.link.issued', a.centre_id, 'appointment', a.id, jsonb_build_object('teleconsult_id', v_id, 'appointment_id', a.id),
    a.person_id, (select health1_id from crm.person where id = a.person_id));
  return v_token;
end $$;

-- The patient's page, without signing in. The call link itself is only given inside the joining window.
create or replace function crm_private.api_teleconsult_page(p_token text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare t crm.teleconsult; a crm.appointment; v_open boolean;
begin
  if p_token is null or p_token !~ '^[0-9a-f]{36}$' then return null; end if;
  select * into t from crm.teleconsult where token_hash = encode(extensions.digest(p_token, 'sha256'), 'hex') and deleted_at is null and link_revoked_at is null and link_expires_at > now();
  if t.id is null then return null; end if;
  select * into a from crm.appointment where id = t.appointment_id;
  v_open := a.status = 'booked' and now() between a.slot_start - interval '15 minutes' and a.slot_start + interval '1 hour';
  return jsonb_build_object(
    'name', (select split_part(full_name, ' ', 1) from crm.person where id = t.person_id),
    'language', coalesce((select preferred_language from crm.person where id = t.person_id), 'en'),
    'doctor', (select full_name from crm.consultant where id = a.consultant_id),
    'centre', (select name from crm.centre where id = a.centre_id),
    'slot_start', a.slot_start, 'status', a.status, 'can_join', v_open,
    'too_early', a.status = 'booked' and now() < a.slot_start - interval '15 minutes');
end $$;

-- The patient taps Join: noted once, and the call link is returned only inside the window.
create or replace function crm_private.api_teleconsult_join(p_token text) returns text
language plpgsql security definer set search_path = '' as $$
declare t crm.teleconsult; a crm.appointment;
begin
  if p_token is null or p_token !~ '^[0-9a-f]{36}$' then return null; end if;
  select * into t from crm.teleconsult where token_hash = encode(extensions.digest(p_token, 'sha256'), 'hex') and deleted_at is null and link_revoked_at is null and link_expires_at > now();
  if t.id is null then return null; end if;
  select * into a from crm.appointment where id = t.appointment_id;
  if not (a.status = 'booked' and now() between a.slot_start - interval '15 minutes' and a.slot_start + interval '1 hour') then return null; end if;
  if t.patient_joined_at is null then
    update crm.teleconsult set patient_joined_at = now() where id = t.id;
    perform crm_private.write_event('teleconsult.patient_joined', t.centre_id, 'appointment', a.id, jsonb_build_object('appointment_id', a.id),
      t.person_id, (select health1_id from crm.person where id = t.person_id), null, null, null, 'patient-link', 'patient');
  end if;
  return t.video_url;
end $$;

-- Second opinion ---------------------------------------------------------------------------------------------------
create sequence crm.second_opinion_seq start 1;
create table crm.second_opinion (
  id uuid primary key default gen_random_uuid(),
  centre_id uuid not null references crm.centre (id),
  ref text not null unique,
  person_id uuid not null references crm.person (id),
  speciality_id uuid references crm.speciality (id),
  consultant_id uuid references crm.consultant (id),
  source text not null default 'desk' check (source in ('desk', 'phone', 'whatsapp', 'website', 'referrer', 'camp', 'other')),
  question text not null,
  current_advice text,
  status text not null default 'received' check (status in ('received', 'with_doctor', 'opinion_given', 'shared', 'cancelled')),
  opinion text,
  advice text check (advice in ('agree', 'surgery_advised', 'change_treatment', 'more_tests', 'visit_needed', 'no_action')),
  opinion_by uuid references crm.staff (id),
  opinion_at timestamptz,
  shared_how text check (shared_how in ('call', 'visit', 'whatsapp', 'video', 'letter')),
  shared_at timestamptz,
  appointment_id uuid references crm.appointment (id),
  cancel_note text,
  created_at timestamptz not null default now(),
  created_by uuid references crm.staff (id),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
comment on table crm.second_opinion is 'A request for a second opinion: the question, the doctor, the opinion and when the patient was told.';
create index second_opinion_status_idx on crm.second_opinion (centre_id, status, created_at desc);
create index second_opinion_person_idx on crm.second_opinion (person_id);
create trigger second_opinion_touch before update on crm.second_opinion for each row execute function crm_private.touch_updated_at();
alter table crm.second_opinion enable row level security;
create policy second_opinion_read on crm.second_opinion for select to authenticated using (crm_private.can('opinion.view', centre_id));
create policy second_opinion_own_scope on crm.second_opinion as restrictive for select to authenticated
  using ((select crm_private.own_consultant_id()) is null or consultant_id = (select crm_private.own_consultant_id()));
revoke insert, update, delete on crm.second_opinion from authenticated;
grant select on crm.second_opinion to authenticated;
select crm_private.attach_audit();

create or replace view crm.second_opinion_live with (security_invoker = true) as
  select o.id, o.centre_id, o.ref, o.person_id, p.full_name, p.health1_id, o.speciality_id, sp.name as speciality_name, o.consultant_id, k.full_name as consultant_name,
    o.source, o.question, o.current_advice, o.status, o.opinion, o.advice, o.opinion_at, s.full_name as opinion_by_name, o.shared_how, o.shared_at, o.appointment_id,
    o.cancel_note, o.created_at
  from crm.second_opinion o
  join crm.person p on p.id = o.person_id
  left join crm.speciality sp on sp.id = o.speciality_id
  left join crm.consultant k on k.id = o.consultant_id
  left join crm.staff s on s.id = o.opinion_by
  where o.deleted_at is null;
grant select on crm.second_opinion_live to authenticated;

insert into crm.sla_policy (code, name, target_minutes, warn_percent) values
  ('SO_ASSIGN_4H', 'Second opinion: give it to a doctor', 240, 75),
  ('SO_OPINION_48H', 'Second opinion: doctor writes the opinion', 2880, 75),
  ('SO_SHARE_4H', 'Second opinion: tell the patient', 240, 75)
on conflict (code) do nothing;
insert into crm.task_type (code, name, owner_role_id, sla_policy_id)
select x.code, x.name, r.id, sp.id from (values
  ('SO_ASSIGN', 'Give the second-opinion request to a doctor', 'patient_coordinator', 'SO_ASSIGN_4H'),
  ('SO_OPINION', 'Write the second opinion', 'consultant', 'SO_OPINION_48H'),
  ('SO_SHARE', 'Tell the patient the second opinion', 'patient_coordinator', 'SO_SHARE_4H')) as x(code, name, role_code, policy)
join crm.role r on r.code = x.role_code join crm.sla_policy sp on sp.code = x.policy
where not exists (select 1 from crm.task_type t where t.code = x.code);

create or replace function crm_private.so_task(p_code text, o crm.second_opinion, p_owner uuid default null) returns void
language plpgsql security definer set search_path = '' as $$
declare v_task uuid;
begin
  v_task := crm_private.create_task((select id from crm.task_type where code = p_code), o.centre_id, o.person_id, null, 'second_opinion', o.id, null, null);
  if p_owner is not null then update crm.task set owner_staff_id = p_owner where id = v_task; end if;
end $$;

create or replace function crm_private.so_close_tasks(p_id uuid, p_status text, p_note text) returns void
language plpgsql security definer set search_path = '' as $$
declare tk record;
begin
  for tk in select t.id from crm.task t where t.subject_type = 'second_opinion' and t.subject_id = p_id and t.status = 'open' and t.deleted_at is null loop
    perform crm_private.finish_task(tk.id, p_status, p_note, 'second-opinion', null, null);
  end loop;
end $$;

-- New request. p: person_id, speciality_id, consultant_id (optional), source, question, current_advice.
create or replace function crm_private.second_opinion_add(p jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare pe crm.person; o crm.second_opinion; v_centre uuid; v_cons crm.consultant; v_q text := left(btrim(coalesce(p ->> 'question', '')), 2000);
begin
  select * into pe from crm.person where id = nullif(p ->> 'person_id', '')::uuid and deleted_at is null and merged_into_id is null;
  if pe.id is null then raise exception 'Patient not found' using errcode = 'check_violation'; end if;
  if nullif(p ->> 'consultant_id', '') is not null then
    select * into v_cons from crm.consultant where id = (p ->> 'consultant_id')::uuid and deleted_at is null and active;
    if v_cons.id is null then raise exception 'Doctor not found' using errcode = 'check_violation'; end if;
  end if;
  v_centre := coalesce(v_cons.centre_id, nullif(p ->> 'centre_id', '')::uuid, pe.centre_id);
  if not crm_private.can('opinion.manage', v_centre) then raise exception 'You are not allowed to take second-opinion requests here' using errcode = 'insufficient_privilege'; end if;
  if char_length(v_q) < 10 then raise exception 'Write the patient''s question in a sentence or two' using errcode = 'check_violation'; end if;
  insert into crm.second_opinion (centre_id, ref, person_id, speciality_id, consultant_id, source, question, current_advice, status, created_by)
  values (v_centre, 'SO-' || to_char(now() at time zone 'Asia/Kolkata', 'YY') || '-' || lpad(nextval('crm.second_opinion_seq')::text, 5, '0'), pe.id,
    coalesce(nullif(p ->> 'speciality_id', '')::uuid, v_cons.speciality_id), v_cons.id, coalesce(nullif(p ->> 'source', ''), 'desk'), v_q,
    left(nullif(btrim(coalesce(p ->> 'current_advice', '')), ''), 1000), case when v_cons.id is null then 'received' else 'with_doctor' end, crm_private.current_staff_id())
  returning * into o;
  perform crm_private.write_event('second_opinion.received', o.centre_id, 'second_opinion', o.id,
    jsonb_build_object('second_opinion_id', o.id, 'ref', o.ref, 'source', o.source, 'consultant_id', o.consultant_id), pe.id, pe.health1_id);
  if v_cons.id is null then perform crm_private.so_task('SO_ASSIGN', o); else perform crm_private.so_task('SO_OPINION', o, v_cons.staff_id); end if;
  return o.id;
end $$;

-- Steps: assign (p_consultant), opinion (p_text, p_advice), share (p_how), cancel (p_text = reason).
create or replace function crm_private.second_opinion_step(p_id uuid, p_step text, p_consultant uuid default null, p_text text default null, p_advice text default null, p_how text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare o crm.second_opinion; v_cons crm.consultant; v_text text := left(nullif(btrim(coalesce(p_text, '')), ''), 4000); v_me uuid := crm_private.current_staff_id(); v_doctor boolean;
begin
  select * into o from crm.second_opinion where id = p_id and deleted_at is null for update;
  if o.id is null then raise exception 'Request not found' using errcode = 'check_violation'; end if;
  v_doctor := o.consultant_id is not null and exists (select 1 from crm.consultant c where c.id = o.consultant_id and c.staff_id = v_me);
  if not (crm_private.can('opinion.manage', o.centre_id) or (p_step = 'opinion' and v_doctor)) then
    raise exception 'You are not allowed to change this request' using errcode = 'insufficient_privilege';
  end if;
  if p_step = 'assign' then
    if o.status not in ('received', 'with_doctor') then raise exception 'The opinion is already given' using errcode = 'check_violation'; end if;
    select * into v_cons from crm.consultant where id = p_consultant and deleted_at is null and active;
    if v_cons.id is null then raise exception 'Pick a doctor' using errcode = 'check_violation'; end if;
    update crm.second_opinion set consultant_id = v_cons.id, speciality_id = coalesce(speciality_id, v_cons.speciality_id), status = 'with_doctor' where id = o.id returning * into o;
    perform crm_private.so_close_tasks(o.id, 'done', 'Given to ' || v_cons.full_name);
    perform crm_private.so_task('SO_OPINION', o, v_cons.staff_id);
    perform crm_private.write_event('second_opinion.assigned', o.centre_id, 'second_opinion', o.id, jsonb_build_object('second_opinion_id', o.id, 'consultant_id', v_cons.id), o.person_id, (select health1_id from crm.person where id = o.person_id));
  elsif p_step = 'opinion' then
    if o.status <> 'with_doctor' then raise exception 'Give the request to a doctor first' using errcode = 'check_violation'; end if;
    if v_text is null or char_length(v_text) < 10 then raise exception 'Write the opinion in a sentence or more' using errcode = 'check_violation'; end if;
    if p_advice is null or p_advice not in ('agree', 'surgery_advised', 'change_treatment', 'more_tests', 'visit_needed', 'no_action') then raise exception 'Pick the advice' using errcode = 'check_violation'; end if;
    update crm.second_opinion set opinion = v_text, advice = p_advice, opinion_by = v_me, opinion_at = now(), status = 'opinion_given' where id = o.id returning * into o;
    perform crm_private.so_close_tasks(o.id, 'done', 'Opinion written');
    perform crm_private.so_task('SO_SHARE', o);
    perform crm_private.write_event('second_opinion.given', o.centre_id, 'second_opinion', o.id, jsonb_build_object('second_opinion_id', o.id, 'advice', p_advice), o.person_id, (select health1_id from crm.person where id = o.person_id));
  elsif p_step = 'share' then
    if o.status <> 'opinion_given' then raise exception 'There is no opinion to tell yet' using errcode = 'check_violation'; end if;
    if p_how is null or p_how not in ('call', 'visit', 'whatsapp', 'video', 'letter') then raise exception 'Say how the patient was told' using errcode = 'check_violation'; end if;
    update crm.second_opinion set shared_how = p_how, shared_at = now(), status = 'shared' where id = o.id;
    perform crm_private.so_close_tasks(o.id, 'done', 'Patient told');
    perform crm_private.write_event('second_opinion.shared', o.centre_id, 'second_opinion', o.id, jsonb_build_object('second_opinion_id', o.id, 'how', p_how), o.person_id, (select health1_id from crm.person where id = o.person_id));
  elsif p_step = 'cancel' then
    if o.status in ('shared', 'cancelled') then raise exception 'This request is already closed' using errcode = 'check_violation'; end if;
    if v_text is null then raise exception 'Say why it is cancelled' using errcode = 'check_violation'; end if;
    update crm.second_opinion set status = 'cancelled', cancel_note = v_text where id = o.id;
    perform crm_private.so_close_tasks(o.id, 'cancelled', v_text);
    perform crm_private.write_event('second_opinion.cancelled', o.centre_id, 'second_opinion', o.id, jsonb_build_object('second_opinion_id', o.id, 'note', v_text), o.person_id, (select health1_id from crm.person where id = o.person_id));
  else
    raise exception 'Unknown step' using errcode = 'check_violation';
  end if;
end $$;

-- A doctor asked for a second opinion can see that patient.
create or replace function crm_private.own_patient_ids() returns setof uuid
language sql stable security definer set search_path = '' as $$
  with me as (select crm_private.own_consultant_id() as c)
  select a.person_id from crm.appointment a, me where a.consultant_id = me.c and a.deleted_at is null
  union select v.person_id from crm.opd_visit v, me where v.consultant_id = me.c and v.deleted_at is null
  union select k.person_id from crm.admission_case k, me where k.consultant_id = me.c and k.deleted_at is null
  union select d.person_id from crm.admission d, me where d.consultant_id = me.c and d.deleted_at is null
  union select o.person_id from crm.ot_booking o, me where o.consultant_id = me.c and o.deleted_at is null
  union select x.person_id from crm.cross_consult x, me where x.to_consultant_id = me.c and x.deleted_at is null
  union select s.person_id from crm.daycare_session s, me where s.consultant_id = me.c and s.deleted_at is null
  union select q.person_id from crm.second_opinion q, me where q.consultant_id = me.c and q.deleted_at is null
$$;

create or replace function crm.teleconsult_set(p_appointment uuid, p_url text) returns text language sql set search_path = '' as $$ select crm_private.teleconsult_set(p_appointment, p_url) $$;
create or replace function crm.api_teleconsult_page(p_token text) returns jsonb language sql set search_path = '' as $$ select crm_private.api_teleconsult_page(p_token) $$;
create or replace function crm.api_teleconsult_join(p_token text) returns text language sql set search_path = '' as $$ select crm_private.api_teleconsult_join(p_token) $$;
create or replace function crm.second_opinion_add(p jsonb) returns uuid language sql set search_path = '' as $$ select crm_private.second_opinion_add(p) $$;
create or replace function crm.second_opinion_step(p_id uuid, p_step text, p_consultant uuid default null, p_text text default null, p_advice text default null, p_how text default null)
returns void language sql set search_path = '' as $$ select crm_private.second_opinion_step(p_id, p_step, p_consultant, p_text, p_advice, p_how) $$;

revoke execute on function crm_private.teleconsult_set(uuid, text), crm_private.api_teleconsult_page(text), crm_private.api_teleconsult_join(text),
  crm_private.so_task(text, crm.second_opinion, uuid), crm_private.so_close_tasks(uuid, text, text), crm_private.second_opinion_add(jsonb),
  crm_private.second_opinion_step(uuid, text, uuid, text, text, text),
  crm.teleconsult_set(uuid, text), crm.api_teleconsult_page(text), crm.api_teleconsult_join(text), crm.second_opinion_add(jsonb),
  crm.second_opinion_step(uuid, text, uuid, text, text, text) from public, anon;
grant execute on function crm_private.teleconsult_set(uuid, text), crm_private.second_opinion_add(jsonb), crm_private.second_opinion_step(uuid, text, uuid, text, text, text),
  crm.teleconsult_set(uuid, text), crm.second_opinion_add(jsonb), crm.second_opinion_step(uuid, text, uuid, text, text, text) to authenticated, service_role;
grant execute on function crm_private.api_teleconsult_page(text), crm_private.api_teleconsult_join(text), crm.api_teleconsult_page(text), crm.api_teleconsult_join(text) to anon, authenticated, service_role;
