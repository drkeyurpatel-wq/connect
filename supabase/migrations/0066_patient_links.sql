-- Patient pages without sign-in: a bedside link (QR code) for requests, and a feedback link. Patients never get an OTP; the link itself is the key.
-- Only a scrambled form of each link is stored. Touches nothing in public.
-- Rollback: drop the ten functions named patient_link_* and api_patient_* in crm and crm_private; drop table crm.patient_link.
create table crm.patient_link (
  id uuid primary key default gen_random_uuid(),
  centre_id uuid not null references crm.centre (id),
  person_id uuid not null references crm.person (id),
  admission_id uuid not null references crm.admission (id),
  purpose text not null check (purpose in ('bedside', 'survey')),
  moment text check (moment in ('discharge', 'day30')),
  token_hash text not null unique,
  expires_at timestamptz not null,
  revoked_at timestamptz,
  last_used_at timestamptz,
  uses int not null default 0,
  created_at timestamptz not null default now(),
  created_by uuid references crm.staff (id),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  check ((purpose = 'survey') = (moment is not null))
);
comment on table crm.patient_link is 'A signed link a patient opens without signing in: the bedside page for requests, or a feedback form. Only a scrambled form of the link is stored.';
create trigger patient_link_touch before update on crm.patient_link for each row execute function crm_private.touch_updated_at();
create index patient_link_admission_idx on crm.patient_link (admission_id, purpose);
alter table crm.patient_link enable row level security;
create policy patient_link_read on crm.patient_link for select to authenticated using (crm_private.can('stay.service', centre_id) or crm_private.can('survey.take', centre_id));
revoke insert, update, delete on crm.patient_link from authenticated;
grant select (id, centre_id, person_id, admission_id, purpose, moment, expires_at, revoked_at, last_used_at, uses, created_at, created_by) on crm.patient_link to authenticated;
select crm_private.attach_audit();

create function crm_private.patient_link_issue(p_admission uuid, p_purpose text, p_moment text) returns text
language plpgsql security definer set search_path = '' as $$
declare a crm.admission; v_token text := encode(extensions.gen_random_bytes(18), 'hex'); v_moment text := case when p_purpose = 'survey' then coalesce(p_moment, 'discharge') end;
begin
  select * into a from crm.admission where id = p_admission and deleted_at is null;
  if a.id is null then raise exception 'Patient not found'; end if;
  if p_purpose = 'bedside' then
    if not crm_private.can('stay.service', a.centre_id) then raise exception 'You are not allowed to make a bedside link at this centre' using errcode = 'insufficient_privilege'; end if;
    if a.status <> 'admitted' then raise exception 'This patient is not in a bed' using errcode = 'check_violation'; end if;
  elsif p_purpose = 'survey' then
    if not crm_private.can('survey.take', a.centre_id) then raise exception 'You are not allowed to make a feedback link at this centre' using errcode = 'insufficient_privilege'; end if;
    if v_moment not in ('discharge', 'day30') then raise exception 'Pick when the feedback is taken' using errcode = 'check_violation'; end if;
    if exists (select 1 from crm.survey_response s where s.admission_id = a.id and s.moment = v_moment and s.deleted_at is null) then
      raise exception 'Feedback for this stay has already been recorded' using errcode = 'check_violation';
    end if;
  else
    raise exception 'Unknown kind of link' using errcode = 'check_violation';
  end if;
  update crm.patient_link set revoked_at = now() where admission_id = a.id and purpose = p_purpose and moment is not distinct from v_moment and revoked_at is null;
  insert into crm.patient_link (centre_id, person_id, admission_id, purpose, moment, token_hash, expires_at, created_by)
  values (a.centre_id, a.person_id, a.id, p_purpose, v_moment, encode(extensions.digest(v_token, 'sha256'), 'hex'), now() + case when p_purpose = 'bedside' then interval '30 days' else interval '14 days' end, crm_private.current_staff_id());
  return v_token;
end $$;

-- Finds the live link for a token and notes the use. Null when the link is unknown, withdrawn or past its date.
create function crm_private.patient_link_open(p_token text, p_purpose text) returns crm.patient_link
language plpgsql security definer set search_path = '' as $$
declare l crm.patient_link;
begin
  if coalesce(p_token, '') !~ '^[0-9a-f]{36}$' then return null; end if;
  select * into l from crm.patient_link where token_hash = encode(extensions.digest(p_token, 'sha256'), 'hex') and purpose = p_purpose and revoked_at is null and deleted_at is null and expires_at > now();
  if l.id is null then return null; end if;
  update crm.patient_link set uses = uses + 1, last_used_at = now() where id = l.id;
  return l;
end $$;

create function crm_private.api_patient_bedside(p_token text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare l crm.patient_link := crm_private.patient_link_open(p_token, 'bedside'); a crm.admission; v_lang text;
begin
  if l.id is null then return null; end if;
  select * into a from crm.admission where id = l.admission_id and deleted_at is null;
  if a.id is null or a.status <> 'admitted' then return jsonb_build_object('ended', true); end if;
  select preferred_language into v_lang from crm.person where id = a.person_id;
  return jsonb_build_object('ended', false, 'language', v_lang,
    'centre', (select name from crm.centre where id = a.centre_id),
    'bed', (select b.code from crm.bed b where b.id = a.current_bed_id),
    'types', coalesce((select jsonb_agg(jsonb_build_object('code', t.code, 'name', t.name) order by t.display_order) from crm.service_request_type t where t.active and t.deleted_at is null), '[]'::jsonb),
    'open', coalesce((select jsonb_agg(jsonb_build_object('name', t.name, 'at', r.created_at) order by r.created_at)
                      from crm.service_request r join crm.service_request_type t on t.id = r.service_request_type_id where r.admission_id = a.id and r.status = 'open' and r.deleted_at is null), '[]'::jsonb));
end $$;

create function crm_private.api_patient_request(p_token text, p_type_code text, p_note text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare l crm.patient_link := crm_private.patient_link_open(p_token, 'bedside'); a crm.admission; ty crm.service_request_type; v_id uuid; v_tt uuid; v_task uuid; v_h1 text; v_bed text;
  v_gone constant jsonb := jsonb_build_object('ok', false, 'error', 'This page is no longer in use. Please ask the nurse.');
begin
  if l.id is null then return v_gone; end if;
  select * into a from crm.admission where id = l.admission_id and deleted_at is null;
  if a.id is null or a.status <> 'admitted' then return v_gone; end if;
  select * into ty from crm.service_request_type where code = upper(coalesce(p_type_code, '')) and active and deleted_at is null;
  if ty.id is null then return jsonb_build_object('ok', false, 'error', 'Please pick what you need.'); end if;
  if exists (select 1 from crm.service_request r where r.admission_id = a.id and r.service_request_type_id = ty.id and r.status = 'open' and r.deleted_at is null) then
    return jsonb_build_object('ok', true, 'already', true);
  end if;
  if (select count(*) from crm.service_request r where r.admission_id = a.id and r.created_at > now() - interval '1 minute') >= 5
     or (select count(*) from crm.service_request r where r.admission_id = a.id and r.status = 'open' and r.deleted_at is null) >= 8 then
    return jsonb_build_object('ok', false, 'error', 'We already have several requests from you. Our team is on the way.');
  end if;
  insert into crm.service_request (centre_id, admission_id, person_id, service_request_type_id, note, raised_via)
  values (a.centre_id, a.id, a.person_id, ty.id, left(nullif(btrim(coalesce(p_note, '')), ''), 300), 'bedside_qr') returning id into v_id;
  select code into v_bed from crm.bed where id = a.current_bed_id;
  select id into v_tt from crm.task_type where code = 'SERVICE_REQUEST' and active and deleted_at is null;
  if v_tt is not null then
    v_task := crm_private.create_task(v_tt, a.centre_id, a.person_id, null, 'service_request', v_id, null, null);
    update crm.task set title = ty.name || coalesce(' · bed ' || v_bed, '') || ' (asked by the patient)', owner_role_id = ty.owner_role_id,
      due_at = now() + make_interval(mins => ty.target_minutes), warn_at = now() + make_interval(mins => (ty.target_minutes * 2 / 3)) where id = v_task;
    update crm.service_request set task_id = v_task where id = v_id;
  end if;
  select health1_id into v_h1 from crm.person where id = a.person_id;
  perform crm_private.write_event('service_request.raised', a.centre_id, 'service_request', v_id,
    jsonb_build_object('service_request_id', v_id, 'type_code', ty.code, 'raised_via', 'bedside_qr', 'admission_id', a.id), a.person_id, v_h1, null, null, null, 'patient_link', 'patient');
  return jsonb_build_object('ok', true);
end $$;

create function crm_private.api_patient_survey_open(p_token text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare l crm.patient_link := crm_private.patient_link_open(p_token, 'survey');
begin
  if l.id is null then return null; end if;
  return jsonb_build_object('language', (select preferred_language from crm.person where id = l.person_id), 'centre', (select name from crm.centre where id = l.centre_id), 'moment', l.moment,
    'answered', exists (select 1 from crm.survey_response s where s.admission_id = l.admission_id and s.moment = l.moment and s.deleted_at is null),
    'tags', coalesce((select jsonb_agg(jsonb_build_object('code', t.code, 'name', t.name) order by t.display_order) from crm.survey_reason_tag t where t.active and t.deleted_at is null), '[]'::jsonb));
end $$;

-- The patient's own answer. The same follow-through as a score taken by staff: a score of 6 or lower opens a service recovery case.
-- It does not tick the discharge "feedback" step or close a follow-up; staff still do those.
create function crm_private.api_patient_survey(p_token text, p_score int, p_tags jsonb, p_comment text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare l crm.patient_link := crm_private.patient_link_open(p_token, 'survey'); a crm.admission; v_tags text[]; v_id uuid; v_h1 text; v_training boolean; v_url text; v_rec uuid; v_tt uuid; v_task uuid;
begin
  if l.id is null then return jsonb_build_object('ok', false, 'error', 'This link is no longer in use.'); end if;
  if p_score is null or p_score not between 0 and 10 then return jsonb_build_object('ok', false, 'error', 'Please pick a score from 0 to 10.'); end if;
  if exists (select 1 from crm.survey_response s where s.admission_id = l.admission_id and s.moment = l.moment and s.deleted_at is null) then return jsonb_build_object('ok', true, 'already', true); end if;
  select * into a from crm.admission where id = l.admission_id;
  select coalesce(array_agg(t.code order by t.display_order), '{}') into v_tags from crm.survey_reason_tag t
  where t.active and t.deleted_at is null and t.code in (select upper(x) from jsonb_array_elements_text(case when jsonb_typeof(p_tags) = 'array' then p_tags else '[]'::jsonb end) x);
  select url into v_url from crm.review_link where centre_id = l.centre_id and active and deleted_at is null and (consultant_id = a.consultant_id or consultant_id is null) order by (consultant_id is null) limit 1;
  select health1_id, is_training into v_h1, v_training from crm.person where id = l.person_id;
  insert into crm.survey_response (centre_id, person_id, admission_id, consultant_id, moment, score, tags, comment, review_url, is_training)
  values (l.centre_id, l.person_id, l.admission_id, a.consultant_id, l.moment, p_score, v_tags, left(nullif(btrim(coalesce(p_comment, '')), ''), 1000), v_url, v_training) returning id into v_id;
  perform crm_private.write_event('feedback.received', l.centre_id, 'survey_response', v_id,
    jsonb_build_object('response_id', v_id, 'score', p_score, 'tag_codes', to_jsonb(v_tags), 'moment', l.moment), l.person_id, v_h1, null, null, null, 'patient_link', 'patient', null, null, a.consultant_id);
  if p_score <= 6 then
    insert into crm.service_recovery (centre_id, person_id, survey_response_id) values (l.centre_id, l.person_id, v_id) returning id into v_rec;
    select id into v_tt from crm.task_type where code = 'SERVICE_RECOVERY' and active and deleted_at is null;
    if v_tt is not null then
      v_task := crm_private.create_task(v_tt, l.centre_id, l.person_id, null, 'service_recovery', v_rec, null, null);
      update crm.task set title = 'Unhappy patient (score ' || p_score || ' of 10): call and put it right' where id = v_task;
      update crm.service_recovery set task_id = v_task where id = v_rec;
    end if;
    perform crm_private.write_event('service_recovery.opened', l.centre_id, 'service_recovery', v_rec, jsonb_build_object('case_id', v_rec, 'response_id', v_id), l.person_id, v_h1, null, null, null, 'engine', 'engine');
  end if;
  update crm.patient_link set revoked_at = now() where id = l.id;
  return jsonb_build_object('ok', true, 'review_url', case when p_score > 6 then v_url end);
end $$;

create function crm.patient_link_issue(p_admission uuid, p_purpose text, p_moment text default null) returns text language sql set search_path = '' as $$ select crm_private.patient_link_issue(p_admission, p_purpose, p_moment) $$;
create function crm.api_patient_bedside(p_token text) returns jsonb language sql set search_path = '' as $$ select crm_private.api_patient_bedside(p_token) $$;
create function crm.api_patient_request(p_token text, p_type_code text, p_note text) returns jsonb language sql set search_path = '' as $$ select crm_private.api_patient_request(p_token, p_type_code, p_note) $$;
create function crm.api_patient_survey_open(p_token text) returns jsonb language sql set search_path = '' as $$ select crm_private.api_patient_survey_open(p_token) $$;
create function crm.api_patient_survey(p_token text, p_score int, p_tags jsonb, p_comment text) returns jsonb language sql set search_path = '' as $$ select crm_private.api_patient_survey(p_token, p_score, p_tags, p_comment) $$;

revoke execute on function crm_private.patient_link_issue(uuid, text, text), crm.patient_link_issue(uuid, text, text), crm_private.patient_link_open(text, text),
  crm_private.api_patient_bedside(text), crm.api_patient_bedside(text), crm_private.api_patient_request(text, text, text), crm.api_patient_request(text, text, text),
  crm_private.api_patient_survey_open(text), crm.api_patient_survey_open(text), crm_private.api_patient_survey(text, int, jsonb, text), crm.api_patient_survey(text, int, jsonb, text) from public, anon, authenticated;
grant execute on function crm_private.patient_link_issue(uuid, text, text), crm.patient_link_issue(uuid, text, text) to authenticated, service_role;
grant execute on function crm_private.api_patient_bedside(text), crm.api_patient_bedside(text), crm_private.api_patient_request(text, text, text), crm.api_patient_request(text, text, text),
  crm_private.api_patient_survey_open(text), crm.api_patient_survey_open(text), crm_private.api_patient_survey(text, int, jsonb, text), crm.api_patient_survey(text, int, jsonb, text) to anon, authenticated, service_role;
