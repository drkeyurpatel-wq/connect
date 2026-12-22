-- Fixes 0093: the teleconsult link check used a repeat count over 255, which Postgres cannot compile, so no link could be saved.
-- The empty, never-used table is set aside under another name (no DROP, by house rule) and created again with a working check;
-- the three teleconsult functions are recompiled against it.
-- Rollback: none needed beyond 0093's; crm.teleconsult_set_aside_0093 is empty and has no grants.

alter table crm.teleconsult rename to teleconsult_set_aside_0093;
alter index crm.teleconsult_appointment_uq rename to teleconsult_set_aside_0093_appointment_uq;
alter index crm.teleconsult_token_uq rename to teleconsult_set_aside_0093_token_uq;
alter index crm.teleconsult_pkey rename to teleconsult_set_aside_0093_pkey;
revoke all on crm.teleconsult_set_aside_0093 from authenticated, anon;
comment on table crm.teleconsult_set_aside_0093 is 'Empty, never used: replaced by crm.teleconsult in 0093b because its link check could not run.';

create table crm.teleconsult (
  id uuid primary key default gen_random_uuid(),
  centre_id uuid not null references crm.centre (id),
  appointment_id uuid not null references crm.appointment (id),
  person_id uuid not null references crm.person (id),
  video_url text not null check (video_url ~ '^https://\S+$' and char_length(video_url) between 12 and 500),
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
  if v_url !~ '^https://\S+$' or char_length(v_url) not between 12 and 500 then raise exception 'Paste the full call link, starting with https://' using errcode = 'check_violation'; end if;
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
