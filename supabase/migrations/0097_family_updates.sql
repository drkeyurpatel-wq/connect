-- Family updates during a hospital stay.
-- Staff add the family members to keep informed (name, relation, mobile, language). Staff post updates (daily update, doctor's
-- round, condition, shifted, general); updates are also posted by themselves when the patient goes into theatre, comes out,
-- is shifted, is fit to go home and goes home. The family opens a signed link (no sign-in) that shows the updates in their
-- language. Each update is also queued as a WhatsApp message to each family member, sent once a provider is connected.
-- At 17:00 India, nursing gets "Send today's update to the family" for every stay with family members and no update today.
-- Touches nothing in public.
-- Rollback: unschedule crm-family-daily; disable and remove trigger event_family_update on crm.event; revoke execute on
-- and remove the family_* functions; remove tables crm.family_contact, crm.family_update, crm.family_link; remove task type
-- FAMILY_DAILY, target time FAMILY_DAILY_3H and message template family_update.

create table crm.family_contact (
  id uuid primary key default gen_random_uuid(),
  centre_id uuid not null references crm.centre (id),
  admission_id uuid not null references crm.admission (id),
  person_id uuid not null references crm.person (id),
  name text not null,
  relation text not null,
  mobile text not null,
  language text not null default 'gu' check (language in ('en', 'gu', 'hi')),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  created_by uuid references crm.staff (id),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
comment on table crm.family_contact is 'A family member kept informed during a hospital stay.';
create index family_contact_admission_idx on crm.family_contact (admission_id) where deleted_at is null;

create table crm.family_update (
  id uuid primary key default gen_random_uuid(),
  centre_id uuid not null references crm.centre (id),
  admission_id uuid not null references crm.admission (id),
  person_id uuid not null references crm.person (id),
  kind text not null check (kind in ('daily', 'round', 'condition', 'shifted', 'theatre_in', 'theatre_out', 'fit_to_go', 'left', 'general')),
  note text,
  source text not null default 'staff' check (source in ('staff', 'auto')),
  created_at timestamptz not null default now(),
  created_by uuid references crm.staff (id),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
comment on table crm.family_update is 'One update to the family about a stay, by staff or posted by itself at a step.';
create index family_update_admission_idx on crm.family_update (admission_id, created_at desc) where deleted_at is null;

create table crm.family_link (
  id uuid primary key default gen_random_uuid(),
  centre_id uuid not null references crm.centre (id),
  admission_id uuid not null references crm.admission (id),
  person_id uuid not null references crm.person (id),
  language text not null default 'gu' check (language in ('en', 'gu', 'hi')),
  token_hash text not null unique,
  expires_at timestamptz not null,
  revoked_at timestamptz,
  last_used_at timestamptz,
  uses int not null default 0,
  created_at timestamptz not null default now(),
  created_by uuid references crm.staff (id),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
comment on table crm.family_link is 'The signed link a family opens to read the updates. Only its hash is kept.';

do $$ declare t text; begin
  foreach t in array array['family_contact', 'family_update', 'family_link'] loop
    execute format('create trigger %I before update on crm.%I for each row execute function crm_private.touch_updated_at()', t || '_touch', t);
    execute format('alter table crm.%I enable row level security', t);
    execute format('create policy %I on crm.%I for select to authenticated using (crm_private.can(''bed.view'', centre_id))', t || '_read', t);
    execute format('create policy %I on crm.%I as restrictive for select to authenticated using ((select crm_private.own_consultant_id()) is null or person_id in (select crm_private.own_patient_ids()))', t || '_own_scope', t);
    execute format('revoke insert, update, delete on crm.%I from authenticated', t);
    execute format('grant select on crm.%I to authenticated', t);
  end loop;
end $$;
select crm_private.attach_audit();

insert into crm.message_template (code, name, channel, language, body, approval_status, is_promotional)
select x.code, x.name, 'whatsapp', x.lang, x.body, 'draft', false from (values
  ('family_update', 'Family update during a stay', 'en', 'Health1: an update about {{patient}}: {{update}} See all updates: {{link}}'),
  ('family_update', 'Family update during a stay', 'gu', 'Health1: {{patient}} વિશે માહિતી: {{update}} બધી માહિતી: {{link}}'),
  ('family_update', 'Family update during a stay', 'hi', 'Health1: {{patient}} के बारे में जानकारी: {{update}} सारी जानकारी: {{link}}')) as x(code, name, lang, body)
where not exists (select 1 from crm.message_template m where m.code = x.code and m.language = x.lang and m.deleted_at is null);

insert into crm.sla_policy (code, name, target_minutes, warn_percent) values ('FAMILY_DAILY_3H', 'Send today''s update to the family', 180, 75) on conflict (code) do nothing;
insert into crm.task_type (code, name, owner_role_id, sla_policy_id)
select 'FAMILY_DAILY', 'Send today''s update to the family', r.id, sp.id from crm.role r, crm.sla_policy sp
where r.code = 'nursing_incharge' and sp.code = 'FAMILY_DAILY_3H' and not exists (select 1 from crm.task_type where code = 'FAMILY_DAILY');

create or replace function crm_private.family_can(p_centre uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select crm_private.can('stay.service', p_centre) or crm_private.can('stay.plan', p_centre) or crm_private.can('admission.manage', p_centre)
$$;

-- Adds an update and queues the WhatsApp message to each family member; a staff update closes today's reminder.
create or replace function crm_private.family_post(p_admission uuid, p_kind text, p_note text, p_source text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare d crm.admission; v_id uuid; c record; tk record; v_note text := left(nullif(btrim(coalesce(p_note, '')), ''), 500);
begin
  select * into d from crm.admission where id = p_admission and deleted_at is null;
  if d.id is null then raise exception 'Stay not found' using errcode = 'check_violation'; end if;
  insert into crm.family_update (centre_id, admission_id, person_id, kind, note, source, created_by)
  values (d.centre_id, d.id, d.person_id, p_kind, v_note, p_source, case when p_source = 'staff' then crm_private.current_staff_id() end) returning id into v_id;
  for c in select * from crm.family_contact where admission_id = d.id and active and deleted_at is null loop
    perform crm_private.queue_notification(d.centre_id, 'whatsapp', 'family_update', null, null, d.person_id, null, null,
      jsonb_build_object('to_mobile', c.mobile, 'to_name', c.name, 'language', c.language, 'kind', p_kind, 'note', v_note, 'family_update_id', v_id), null, null);
  end loop;
  if p_source = 'staff' then
    for tk in select t.id from crm.task t join crm.task_type tt on tt.id = t.task_type_id
              where tt.code = 'FAMILY_DAILY' and t.subject_type = 'family_update_due' and t.subject_id = d.id and t.status = 'open' and t.deleted_at is null loop
      perform crm_private.finish_task(tk.id, 'done', 'Update sent', 'family', null, null);
    end loop;
  end if;
  perform crm_private.write_event('family.update.posted', d.centre_id, 'admission', d.id,
    jsonb_build_object('family_update_id', v_id, 'kind', p_kind, 'source', p_source), d.person_id, (select health1_id from crm.person where id = d.person_id),
    null, null, null, 'family', case when p_source = 'staff' then 'staff' else 'engine' end);
  return v_id;
end $$;

create or replace function crm_private.family_update_post(p_admission uuid, p_kind text, p_note text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare d crm.admission;
begin
  select * into d from crm.admission where id = p_admission and deleted_at is null;
  if d.id is null then raise exception 'Stay not found' using errcode = 'check_violation'; end if;
  if not crm_private.family_can(d.centre_id) then raise exception 'You are not allowed to send family updates here' using errcode = 'insufficient_privilege'; end if;
  if p_kind not in ('daily', 'round', 'condition', 'shifted', 'general') then raise exception 'Pick what kind of update it is' using errcode = 'check_violation'; end if;
  if char_length(btrim(coalesce(p_note, ''))) < 5 then raise exception 'Write the update in a sentence' using errcode = 'check_violation'; end if;
  return crm_private.family_post(d.id, p_kind, p_note, 'staff');
end $$;

create or replace function crm_private.family_contact_save(p_admission uuid, p_name text, p_relation text, p_mobile text, p_language text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare d crm.admission; v_mobile text := crm_private.normalise_mobile(p_mobile); v_id uuid;
begin
  select * into d from crm.admission where id = p_admission and deleted_at is null;
  if d.id is null then raise exception 'Stay not found' using errcode = 'check_violation'; end if;
  if not crm_private.family_can(d.centre_id) then raise exception 'You are not allowed to add family members here' using errcode = 'insufficient_privilege'; end if;
  if char_length(btrim(coalesce(p_name, ''))) < 2 then raise exception 'Write the name' using errcode = 'check_violation'; end if;
  if char_length(btrim(coalesce(p_relation, ''))) < 2 then raise exception 'Write how they are related, for example son' using errcode = 'check_violation'; end if;
  if v_mobile is null then raise exception 'Enter a 10-digit mobile number' using errcode = 'check_violation'; end if;
  if (select count(*) from crm.family_contact where admission_id = d.id and active and deleted_at is null) >= 5 then raise exception 'Up to 5 family members per stay' using errcode = 'check_violation'; end if;
  insert into crm.family_contact (centre_id, admission_id, person_id, name, relation, mobile, language, created_by)
  values (d.centre_id, d.id, d.person_id, left(btrim(p_name), 80), left(btrim(p_relation), 40), v_mobile, coalesce(nullif(p_language, ''), 'gu'), crm_private.current_staff_id())
  returning id into v_id;
  perform crm_private.write_event('family.contact.added', d.centre_id, 'admission', d.id, jsonb_build_object('family_contact_id', v_id, 'relation', left(btrim(p_relation), 40)),
    d.person_id, (select health1_id from crm.person where id = d.person_id));
  return v_id;
end $$;

create or replace function crm_private.family_contact_stop(p_contact uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare c crm.family_contact;
begin
  select * into c from crm.family_contact where id = p_contact and deleted_at is null;
  if c.id is null then raise exception 'Not found' using errcode = 'check_violation'; end if;
  if not crm_private.family_can(c.centre_id) then raise exception 'You are not allowed to change this' using errcode = 'insufficient_privilege'; end if;
  update crm.family_contact set active = false where id = c.id;
  perform crm_private.write_event('family.contact.stopped', c.centre_id, 'admission', c.admission_id, jsonb_build_object('family_contact_id', c.id), c.person_id, (select health1_id from crm.person where id = c.person_id));
end $$;

-- The family's link. A new link stops the old one. Valid until three days after going home (or 30 days).
create or replace function crm_private.family_link_issue(p_admission uuid, p_language text) returns text
language plpgsql security definer set search_path = '' as $$
declare d crm.admission; v_token text := encode(extensions.gen_random_bytes(18), 'hex'); v_id uuid;
begin
  select * into d from crm.admission where id = p_admission and deleted_at is null;
  if d.id is null then raise exception 'Stay not found' using errcode = 'check_violation'; end if;
  if not crm_private.family_can(d.centre_id) then raise exception 'You are not allowed to share updates here' using errcode = 'insufficient_privilege'; end if;
  update crm.family_link set revoked_at = now() where admission_id = d.id and revoked_at is null;
  insert into crm.family_link (centre_id, admission_id, person_id, language, token_hash, expires_at, created_by)
  values (d.centre_id, d.id, d.person_id, coalesce(nullif(p_language, ''), 'gu'), encode(extensions.digest(v_token, 'sha256'), 'hex'),
    coalesce(d.discharged_at + interval '3 days', now() + interval '30 days'), crm_private.current_staff_id()) returning id into v_id;
  perform crm_private.write_event('family.link.issued', d.centre_id, 'admission', d.id, jsonb_build_object('family_link_id', v_id), d.person_id, (select health1_id from crm.person where id = d.person_id));
  return v_token;
end $$;

-- The family's page: first name, doctor, centre, admitted on, expected to go home, and the updates newest first.
create or replace function crm_private.api_family_page(p_token text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare l crm.family_link; d crm.admission;
begin
  if p_token is null or p_token !~ '^[0-9a-f]{36}$' then return null; end if;
  select * into l from crm.family_link where token_hash = encode(extensions.digest(p_token, 'sha256'), 'hex') and revoked_at is null and deleted_at is null and expires_at > now();
  if l.id is null then return null; end if;
  select * into d from crm.admission where id = l.admission_id;
  update crm.family_link set uses = uses + 1, last_used_at = now() where id = l.id;
  return jsonb_build_object(
    'language', l.language,
    'name', (select split_part(full_name, ' ', 1) from crm.person where id = d.person_id),
    'doctor', (select full_name from crm.consultant where id = d.consultant_id),
    'centre', (select name from crm.centre where id = d.centre_id),
    'admitted_on', d.admitted_at, 'expected_home', d.expected_discharge_on, 'home', d.discharged_at is not null,
    'updates', coalesce((select jsonb_agg(jsonb_build_object('kind', u.kind, 'note', u.note, 'at', u.created_at) order by u.created_at desc)
                         from (select * from crm.family_update u where u.admission_id = d.id and u.deleted_at is null order by u.created_at desc limit 60) u), '[]'::jsonb));
end $$;

-- Updates that post themselves at a step, only for stays with family members. Never stops the step itself.
create or replace function crm_private.event_family_update() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_adm uuid; v_kind text; v_note text;
begin
  v_kind := case new.name when 'ot.case.in' then 'theatre_in' when 'ot.case.out' then 'theatre_out' when 'bed.transferred' then 'shifted'
                          when 'discharge.marked' then 'fit_to_go' when 'patient.left' then 'left' end;
  if v_kind is null then return null; end if;
  begin
    v_adm := case new.subject_type
      when 'ot_booking' then (select admission_id from crm.ot_booking where id = new.subject_id)
      when 'admission' then new.subject_id
      when 'discharge_case' then (select admission_id from crm.discharge_case where id = new.subject_id) end;
    if v_adm is null or not exists (select 1 from crm.family_contact where admission_id = v_adm and active and deleted_at is null) then return null; end if;
    if v_kind = 'theatre_out' then v_note := case coalesce(new.payload ->> 'out_to', '') when 'icu' then 'Moved to the ICU for close watch' else 'Moved back to the ward' end; end if;
    perform crm_private.family_post(v_adm, v_kind, v_note, 'auto');
  exception when others then
    raise warning 'family update skipped: %', sqlerrm;
  end;
  return null;
end $$;
create trigger event_family_update after insert on crm.event for each row
  when (new.name in ('ot.case.in', 'ot.case.out', 'bed.transferred', 'discharge.marked', 'patient.left'))
  execute function crm_private.event_family_update();

-- 17:00 India: a reminder for each stay with family members and no update from staff today.
create or replace function crm_private.family_daily() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_tt uuid; r record; n int := 0; v_t0 timestamptz := ((now() at time zone 'Asia/Kolkata')::date)::timestamp at time zone 'Asia/Kolkata';
begin
  select id into v_tt from crm.task_type where code = 'FAMILY_DAILY' and active and deleted_at is null;
  for r in select d.id, d.centre_id, d.person_id from crm.admission d
           where d.deleted_at is null and d.discharged_at is null and d.admitted_at is not null and not d.is_training
             and exists (select 1 from crm.family_contact c where c.admission_id = d.id and c.active and c.deleted_at is null)
             and not exists (select 1 from crm.family_update u where u.admission_id = d.id and u.source = 'staff' and u.created_at >= v_t0 and u.deleted_at is null)
             and not exists (select 1 from crm.task t where t.task_type_id = v_tt and t.subject_type = 'family_update_due' and t.subject_id = d.id and t.created_at >= v_t0) loop
    perform crm_private.create_task(v_tt, r.centre_id, r.person_id, null, 'family_update_due', r.id, null, null); n := n + 1;
  end loop;
  return jsonb_build_object('reminders', n);
end $$;
select cron.schedule('crm-family-daily', '30 11 * * *', 'select crm_private.family_daily()');

create or replace function crm.family_contact_save(p_admission uuid, p_name text, p_relation text, p_mobile text, p_language text) returns uuid language sql set search_path = '' as $$ select crm_private.family_contact_save(p_admission, p_name, p_relation, p_mobile, p_language) $$;
create or replace function crm.family_contact_stop(p_contact uuid) returns void language sql set search_path = '' as $$ select crm_private.family_contact_stop(p_contact) $$;
create or replace function crm.family_update_post(p_admission uuid, p_kind text, p_note text) returns uuid language sql set search_path = '' as $$ select crm_private.family_update_post(p_admission, p_kind, p_note) $$;
create or replace function crm.family_link_issue(p_admission uuid, p_language text) returns text language sql set search_path = '' as $$ select crm_private.family_link_issue(p_admission, p_language) $$;
create or replace function crm.api_family_page(p_token text) returns jsonb language sql set search_path = '' as $$ select crm_private.api_family_page(p_token) $$;

revoke execute on function crm_private.family_can(uuid), crm_private.family_post(uuid, text, text, text), crm_private.family_update_post(uuid, text, text),
  crm_private.family_contact_save(uuid, text, text, text, text), crm_private.family_contact_stop(uuid), crm_private.family_link_issue(uuid, text),
  crm_private.api_family_page(text), crm_private.event_family_update(), crm_private.family_daily(),
  crm.family_contact_save(uuid, text, text, text, text), crm.family_contact_stop(uuid), crm.family_update_post(uuid, text, text), crm.family_link_issue(uuid, text),
  crm.api_family_page(text) from public, anon;
grant execute on function crm_private.family_can(uuid), crm_private.family_update_post(uuid, text, text), crm_private.family_contact_save(uuid, text, text, text, text),
  crm_private.family_contact_stop(uuid), crm_private.family_link_issue(uuid, text),
  crm.family_contact_save(uuid, text, text, text, text), crm.family_contact_stop(uuid), crm.family_update_post(uuid, text, text), crm.family_link_issue(uuid, text) to authenticated, service_role;
grant execute on function crm_private.api_family_page(text), crm.api_family_page(text) to anon, authenticated, service_role;
grant execute on function crm_private.family_daily() to service_role;
