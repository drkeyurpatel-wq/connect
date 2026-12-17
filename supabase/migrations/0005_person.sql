-- Phase 0, slice 3: person, household, contacts, identifiers, consent, duplicate check, merge with log.
-- Touches nothing in public (it only calls public.similarity from the pg_trgm extension).
-- Rollback: drop the crm functions below, then drop tables crm.person_merge_log, crm.consent,
--           crm.person_identifier, crm.person_contact, crm.person, crm.household; drop sequence crm.health1_id_seq.

create sequence crm.health1_id_seq as bigint start 1;

-- ---------------------------------------------------------------- helpers

create function crm_private.normalise_mobile(p text) returns text
language sql immutable set search_path = '' as $$
  select case
    when d ~ '^[6-9][0-9]{9}$' then '+91' || d
    when d ~ '^0[6-9][0-9]{9}$' then '+91' || substr(d, 2)
    when d ~ '^91[6-9][0-9]{9}$' then '+' || d
    when p ~ '^\s*\+' and d ~ '^[1-9][0-9]{7,14}$' then '+' || d
    else null
  end
  from (select regexp_replace(coalesce(p, ''), '[^0-9]', '', 'g') as d) x
$$;

-- Lower case, no titles, no punctuation, single spaces. Used only for matching.
create function crm_private.normalise_name(p text) returns text
language sql immutable set search_path = '' as $$
  select nullif(btrim(regexp_replace(
    regexp_replace(
      regexp_replace(lower(coalesce(p, '')), '[^a-z\s]', ' ', 'g'),
      '^\s*(mr|mrs|ms|miss|dr|shri|smt|kumari|master|baby)\s+', '', 'g'),
    '\s+', ' ', 'g')), '')
$$;

create function crm_private.can_any(p_permission text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
    from crm.staff_role sr
    join crm.role r on r.id = sr.role_id and r.active and r.deleted_at is null
    join crm.role_permission rp on rp.role_id = r.id and rp.deleted_at is null
    join crm.permission p on p.id = rp.permission_id and p.deleted_at is null
    where sr.staff_id = crm_private.current_staff_id()
      and sr.active and sr.deleted_at is null
      and p.code = p_permission
  )
$$;

-- ---------------------------------------------------------------- tables

create table crm.household (
  id uuid primary key default gen_random_uuid(),
  centre_id uuid not null references crm.centre (id),
  label text,
  created_at timestamptz not null default now(),
  created_by uuid references crm.staff (id),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create table crm.person (
  id uuid primary key default gen_random_uuid(),
  centre_id uuid not null references crm.centre (id),
  health1_id text not null unique default ('H1-' || lpad(nextval('crm.health1_id_seq')::text, 8, '0')),
  full_name text not null check (btrim(full_name) <> ''),
  name_normalised text not null,
  date_of_birth date,
  gender text check (gender in ('male', 'female', 'other')),
  city text,
  area text,
  pincode text,
  preferred_language text not null default 'en' check (preferred_language in ('en', 'gu', 'hi')),
  mobile_masked text,
  household_id uuid references crm.household (id),
  relationship text,
  is_training boolean not null default false,
  merged_into_id uuid references crm.person (id),
  created_at timestamptz not null default now(),
  created_by uuid references crm.staff (id),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
comment on column crm.person.centre_id is 'Centre of first contact. The record itself is shared by every centre.';
comment on column crm.person.mobile_masked is 'Last four digits only. Full numbers are in crm.person_contact, behind the contact permission.';
comment on column crm.person.is_training is 'Dummy patient for staff practice. Left out of every report.';

create index person_name_trgm_idx on crm.person using gin (name_normalised public.gin_trgm_ops);
create index person_dob_idx on crm.person (date_of_birth);
create index person_household_idx on crm.person (household_id);
create index person_centre_idx on crm.person (centre_id);
create index person_merged_into_idx on crm.person (merged_into_id);

create table crm.person_contact (
  id uuid primary key default gen_random_uuid(),
  centre_id uuid not null references crm.centre (id),
  person_id uuid not null references crm.person (id),
  kind text not null check (kind in ('mobile', 'email')),
  value text not null,
  is_primary boolean not null default false,
  label text,
  created_at timestamptz not null default now(),
  created_by uuid references crm.staff (id),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  unique (person_id, kind, value),
  check (kind <> 'mobile' or value ~ '^\+[1-9][0-9]{7,14}$')
);
create index person_contact_value_idx on crm.person_contact (value);
create index person_contact_centre_idx on crm.person_contact (centre_id);

create table crm.person_identifier (
  id uuid primary key default gen_random_uuid(),
  centre_id uuid not null references crm.centre (id),
  person_id uuid not null references crm.person (id),
  identifier_type text not null check (identifier_type in ('abha', 'pmjay', 'policy', 'hmis_uhid', 'leadsquared', 'other')),
  value text not null,
  created_at timestamptz not null default now(),
  created_by uuid references crm.staff (id),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  unique (identifier_type, value)
);
create index person_identifier_person_idx on crm.person_identifier (person_id);
create index person_identifier_centre_idx on crm.person_identifier (centre_id);

-- One row each time consent is given or withdrawn. The latest row per purpose and channel is the current answer.
create table crm.consent (
  id uuid primary key default gen_random_uuid(),
  centre_id uuid not null references crm.centre (id),
  person_id uuid not null references crm.person (id),
  purpose text not null check (purpose in ('care_communication', 'reminders', 'marketing', 'testimonial', 'referrer_status')),
  channel text not null check (channel in ('all', 'whatsapp', 'sms', 'call', 'email')),
  granted boolean not null,
  wording_version text not null,
  captured_via text not null,
  captured_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  created_by uuid references crm.staff (id),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index consent_person_idx on crm.consent (person_id, purpose, channel, captured_at desc);
create index consent_centre_idx on crm.consent (centre_id);

create view crm.consent_current with (security_invoker = true) as
  select distinct on (person_id, purpose, channel)
    person_id, purpose, channel, granted, wording_version, captured_via, captured_at
  from crm.consent
  where deleted_at is null
  order by person_id, purpose, channel, captured_at desc;

create table crm.person_merge_log (
  id uuid primary key default gen_random_uuid(),
  centre_id uuid not null references crm.centre (id),
  kept_person_id uuid not null references crm.person (id),
  merged_person_id uuid not null references crm.person (id),
  reason text not null check (btrim(reason) <> ''),
  moved jsonb not null default '{}'::jsonb,
  merged_at timestamptz not null default now(),
  undone_at timestamptz,
  undone_by uuid references crm.staff (id),
  created_at timestamptz not null default now(),
  created_by uuid references crm.staff (id),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
comment on column crm.person_merge_log.moved is 'For each table, the ids of the rows that were moved to the kept person, so a merge can be undone.';
create index person_merge_log_kept_idx on crm.person_merge_log (kept_person_id);
create index person_merge_log_merged_idx on crm.person_merge_log (merged_person_id);
create index person_merge_log_centre_idx on crm.person_merge_log (centre_id);

alter table crm.event add constraint event_person_fkey foreign key (person_id) references crm.person (id);
alter table crm.audit_log add constraint audit_log_person_fkey foreign key (person_id) references crm.person (id);

-- ---------------------------------------------------------------- triggers

create function crm_private.person_before_write() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.full_name := btrim(regexp_replace(new.full_name, '\s+', ' ', 'g'));
  new.name_normalised := coalesce(crm_private.normalise_name(new.full_name), lower(new.full_name));
  return new;
end $$;
create trigger person_before_write before insert or update of full_name on crm.person
  for each row execute function crm_private.person_before_write();

-- Keeps person.mobile_masked in step with the primary mobile number.
create function crm_private.person_contact_after_write() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update crm.person p
  set mobile_masked = (
    select 'XXXXXX' || right(c.value, 4) from crm.person_contact c
    where c.person_id = p.id and c.kind = 'mobile' and c.deleted_at is null
    order by c.is_primary desc, c.created_at limit 1)
  where p.id in (new.person_id, old.person_id);
  return null;
end $$;
create trigger person_contact_after_write after insert or update on crm.person_contact
  for each row execute function crm_private.person_contact_after_write();

do $$
declare t text;
begin
  foreach t in array array['household','person','person_contact','person_identifier','consent','person_merge_log'] loop
    execute format('create trigger %I before update on crm.%I for each row execute function crm_private.touch_updated_at()',
                   t || '_touch', t);
    execute format('alter table crm.%I enable row level security', t);
  end loop;
end $$;
select crm_private.attach_audit();

-- ---------------------------------------------------------------- row-level security
-- A person is one record for the whole group, so access goes by permission, not by centre.

create policy person_read on crm.person for select to authenticated using ((select crm_private.can_any('person.view')));
create policy person_add on crm.person for insert to authenticated with check ((select crm_private.can_any('person.edit')));
create policy person_change on crm.person for update to authenticated
  using ((select crm_private.can_any('person.edit'))) with check ((select crm_private.can_any('person.edit')));

create policy household_read on crm.household for select to authenticated using ((select crm_private.can_any('person.view')));
create policy household_add on crm.household for insert to authenticated with check ((select crm_private.can_any('person.edit')));
create policy household_change on crm.household for update to authenticated
  using ((select crm_private.can_any('person.edit'))) with check ((select crm_private.can_any('person.edit')));

-- Full mobile numbers and emails need the contact permission as well.
create policy person_contact_read on crm.person_contact for select to authenticated using ((select crm_private.can_any('contact.view')));
create policy person_contact_add on crm.person_contact for insert to authenticated
  with check ((select crm_private.can_any('person.edit')) and (select crm_private.can_any('contact.view')));
create policy person_contact_change on crm.person_contact for update to authenticated
  using ((select crm_private.can_any('person.edit')) and (select crm_private.can_any('contact.view')))
  with check ((select crm_private.can_any('person.edit')) and (select crm_private.can_any('contact.view')));

create policy person_identifier_read on crm.person_identifier for select to authenticated using ((select crm_private.can_any('person.view')));
create policy person_identifier_add on crm.person_identifier for insert to authenticated with check ((select crm_private.can_any('person.edit')));
create policy person_identifier_change on crm.person_identifier for update to authenticated
  using ((select crm_private.can_any('person.edit'))) with check ((select crm_private.can_any('person.edit')));

create policy consent_read on crm.consent for select to authenticated using ((select crm_private.can_any('person.view')));
create policy consent_add on crm.consent for insert to authenticated with check ((select crm_private.can_any('person.edit')));
revoke update on crm.consent from authenticated;

create policy person_merge_log_read on crm.person_merge_log for select to authenticated using ((select crm_private.can_any('person.view')));
revoke insert, update on crm.person_merge_log from authenticated;

-- ---------------------------------------------------------------- duplicate check

-- Likely matches for a new entry, best first. Runs with the caller's own access.
-- strength: 'same_person' blocks a new record unless staff confirm; 'possible' is shown as a warning;
-- 'family' means the mobile number is already used by someone with a different name.
create function crm.person_find_matches(p_mobile text, p_name text, p_date_of_birth date default null)
returns table (person_id uuid, health1_id text, full_name text, date_of_birth date, mobile_masked text,
               household_id uuid, match_on text[], score int, strength text)
language sql stable set search_path = '' as $$
  with input as (
    select crm_private.normalise_mobile(p_mobile) as mobile, crm_private.normalise_name(p_name) as name
  ),
  scored as (
    select p.id, p.health1_id, p.full_name, p.date_of_birth, p.mobile_masked, p.household_id,
      exists (select 1 from crm.person_contact c
              where c.person_id = p.id and c.kind = 'mobile' and c.deleted_at is null and c.value = i.mobile) as same_mobile,
      public.similarity(p.name_normalised, coalesce(i.name, '')) as name_sim,
      (p_date_of_birth is not null and p.date_of_birth = p_date_of_birth) as same_dob,
      (p_date_of_birth is not null and p.date_of_birth is not null and p.date_of_birth <> p_date_of_birth) as other_dob
    from crm.person p, input i
    where p.deleted_at is null and p.merged_into_id is null
      and (
        exists (select 1 from crm.person_contact c
                where c.person_id = p.id and c.kind = 'mobile' and c.deleted_at is null and c.value = i.mobile)
        or (p_date_of_birth is not null and p.date_of_birth = p_date_of_birth
            and public.similarity(p.name_normalised, coalesce(i.name, '')) >= 0.6)
      )
  ),
  graded as (
    select s.*,
      case
        when same_mobile and name_sim >= 0.6 and not other_dob then 80 + case when same_dob then 20 else 0 end
        when same_mobile and name_sim >= 0.6 and other_dob then 50
        when not same_mobile and same_dob and name_sim >= 0.8 then 70
        when not same_mobile and same_dob then 40
        else 30
      end as score
    from scored s
  )
  select g.id, g.health1_id, g.full_name, g.date_of_birth, g.mobile_masked, g.household_id,
    array_remove(array[case when same_mobile then 'mobile' end,
                       case when name_sim >= 0.6 then 'name' end,
                       case when same_dob then 'dob' end], null),
    g.score,
    case when g.score >= 70 then 'same_person' when g.score >= 40 then 'possible' else 'family' end
  from graded g
  order by g.score desc, g.full_name
  limit 20
$$;

-- ---------------------------------------------------------------- create

-- Creates a person after the duplicate check. Returns
--   {"status":"duplicate_suspected","matches":[…]} when a likely match exists and p_confirm_new is false, or
--   {"status":"created","person_id":…,"health1_id":…,"household_id":…}.
create function crm.person_create(
  p_centre_id uuid,
  p_full_name text,
  p_mobile text,
  p_date_of_birth date default null,
  p_gender text default null,
  p_city text default null,
  p_preferred_language text default 'en',
  p_relationship text default null,
  p_entry_point text default 'manual',
  p_confirm_new boolean default false,
  p_is_training boolean default false
) returns jsonb
language plpgsql set search_path = '' as $$
declare
  v_mobile text := crm_private.normalise_mobile(p_mobile);
  v_staff uuid := crm_private.current_staff_id();
  v_matches jsonb;
  v_household uuid;
  v_person crm.person;
begin
  if v_mobile is null then
    raise exception 'Mobile number is not valid' using errcode = 'check_violation';
  end if;
  if crm_private.normalise_name(p_full_name) is null then
    raise exception 'Name is required' using errcode = 'check_violation';
  end if;

  select coalesce(jsonb_agg(to_jsonb(m)), '[]'::jsonb) into v_matches
  from crm.person_find_matches(v_mobile, p_full_name, p_date_of_birth) m;

  if not p_confirm_new and exists (select 1 from jsonb_array_elements(v_matches) e where e ->> 'strength' = 'same_person') then
    for v_person in
      select p.* from crm.person p
      where p.id in (select (e ->> 'person_id')::uuid from jsonb_array_elements(v_matches) e where e ->> 'strength' = 'same_person')
    loop
      perform crm_private.write_event('person.duplicate.flagged', p_centre_id, 'person', v_person.id,
        jsonb_build_object('entry_point', p_entry_point), v_person.id, v_person.health1_id);
    end loop;
    return jsonb_build_object('status', 'duplicate_suspected', 'matches', v_matches);
  end if;

  -- A mobile number already in use puts the new person in the same household.
  select p.household_id into v_household
  from crm.person p join crm.person_contact c on c.person_id = p.id
  where c.kind = 'mobile' and c.value = v_mobile and c.deleted_at is null
    and p.deleted_at is null and p.household_id is not null
  limit 1;
  if v_household is null and exists (
      select 1 from crm.person_contact c join crm.person p on p.id = c.person_id
      where c.kind = 'mobile' and c.value = v_mobile and c.deleted_at is null and p.deleted_at is null) then
    insert into crm.household (centre_id, created_by) values (p_centre_id, v_staff) returning id into v_household;
    update crm.person p set household_id = v_household
    where p.deleted_at is null and p.household_id is null
      and exists (select 1 from crm.person_contact c
                  where c.person_id = p.id and c.kind = 'mobile' and c.value = v_mobile and c.deleted_at is null);
  end if;

  insert into crm.person (centre_id, full_name, name_normalised, date_of_birth, gender, city, preferred_language,
                          household_id, relationship, is_training, created_by)
  values (p_centre_id, p_full_name, '', p_date_of_birth, p_gender, p_city, coalesce(p_preferred_language, 'en'),
          v_household, p_relationship, p_is_training, v_staff)
  returning * into v_person;

  insert into crm.person_contact (centre_id, person_id, kind, value, is_primary, created_by)
  values (p_centre_id, v_person.id, 'mobile', v_mobile, true, v_staff);

  perform crm_private.write_event('person.created', p_centre_id, 'person', v_person.id,
    jsonb_build_object('entry_point', p_entry_point, 'household_id', v_household), v_person.id, v_person.health1_id);
  if v_household is not null then
    perform crm_private.write_event('household.linked', p_centre_id, 'person', v_person.id,
      jsonb_build_object('household_id', v_household, 'relationship', p_relationship), v_person.id, v_person.health1_id);
  end if;

  return jsonb_build_object('status', 'created', 'person_id', v_person.id, 'health1_id', v_person.health1_id,
                            'household_id', v_household, 'other_matches', v_matches);
end $$;

-- ---------------------------------------------------------------- consent

create function crm.consent_record(p_person_id uuid, p_centre_id uuid, p_purpose text, p_channel text,
                                   p_granted boolean, p_wording_version text, p_captured_via text)
returns uuid
language plpgsql set search_path = '' as $$
declare v_id uuid; v_h1 text;
begin
  insert into crm.consent (centre_id, person_id, purpose, channel, granted, wording_version, captured_via, created_by)
  values (p_centre_id, p_person_id, p_purpose, p_channel, p_granted, p_wording_version, p_captured_via,
          crm_private.current_staff_id())
  returning id into v_id;
  select health1_id into v_h1 from crm.person where id = p_person_id;
  perform crm_private.write_event(case when p_granted then 'consent.granted' else 'consent.withdrawn' end,
    p_centre_id, 'person', p_person_id,
    jsonb_build_object('purpose', p_purpose, 'channel', p_channel, 'wording_version', p_wording_version),
    p_person_id, v_h1);
  return v_id;
end $$;

-- ---------------------------------------------------------------- merge and undo

-- Moves every row that points at the duplicate to the kept person, retires the duplicate, and logs what moved.
create function crm_private.person_merge(p_keep uuid, p_merge uuid, p_reason text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_staff uuid := crm_private.current_staff_id();
  v_keep crm.person; v_merge crm.person;
  v_moved jsonb := '{}'::jsonb; v_ids jsonb; v_log uuid; r record;
begin
  if not crm_private.can_any('person.merge') then
    raise exception 'You are not allowed to merge patients' using errcode = 'insufficient_privilege';
  end if;
  if p_keep = p_merge then
    raise exception 'Pick two different patients';
  end if;
  if nullif(btrim(p_reason), '') is null then
    raise exception 'A reason is required';
  end if;
  select * into v_keep from crm.person where id = p_keep and deleted_at is null and merged_into_id is null for update;
  select * into v_merge from crm.person where id = p_merge and deleted_at is null and merged_into_id is null for update;
  if v_keep.id is null or v_merge.id is null then
    raise exception 'One of the patients was not found or is already merged';
  end if;

  -- Contacts and identifiers the kept person already has are retired on the duplicate, not moved.
  with retired as (
    update crm.person_contact c set deleted_at = now()
    where c.person_id = p_merge and c.deleted_at is null
      and exists (select 1 from crm.person_contact k where k.person_id = p_keep and k.kind = c.kind and k.value = c.value)
    returning c.id)
  select coalesce(jsonb_agg(id), '[]'::jsonb) into v_ids from retired;
  if jsonb_array_length(v_ids) > 0 then
    v_moved := v_moved || jsonb_build_object('_retired_contact', v_ids);
  end if;
  update crm.person_contact set is_primary = false where person_id = p_merge and is_primary;

  for r in
    select c.table_name from information_schema.columns c
    join pg_catalog.pg_class k on k.relname = c.table_name
    join pg_catalog.pg_namespace n on n.oid = k.relnamespace and n.nspname = 'crm'
    where c.table_schema = 'crm' and c.column_name = 'person_id'
      and k.relkind = 'r' and not k.relispartition
      and c.table_name not in ('audit_log')
  loop
    execute format('with moved as (update crm.%I set person_id = $1 where person_id = $2 and deleted_at is null returning id)
                    select coalesce(jsonb_agg(id), ''[]''::jsonb) from moved', r.table_name)
      into v_ids using p_keep, p_merge;
    if jsonb_array_length(v_ids) > 0 then
      v_moved := v_moved || jsonb_build_object(r.table_name, v_ids);
    end if;
  end loop;

  update crm.person set merged_into_id = p_keep, deleted_at = now() where id = p_merge;
  update crm.person set
    date_of_birth = coalesce(date_of_birth, v_merge.date_of_birth),
    gender = coalesce(gender, v_merge.gender),
    city = coalesce(city, v_merge.city),
    household_id = coalesce(household_id, v_merge.household_id)
  where id = p_keep;

  insert into crm.person_merge_log (centre_id, kept_person_id, merged_person_id, reason, moved, created_by)
  values (v_keep.centre_id, p_keep, p_merge, btrim(p_reason), v_moved, v_staff)
  returning id into v_log;

  perform crm_private.write_event('person.merged', v_keep.centre_id, 'person', p_keep,
    jsonb_build_object('kept_person_id', p_keep, 'merged_person_id', p_merge, 'merge_log_id', v_log),
    p_keep, v_keep.health1_id);
  return v_log;
end $$;

create function crm_private.person_unmerge(p_merge_log_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_log crm.person_merge_log; v_keep crm.person; r record;
begin
  if not crm_private.can_any('person.merge') then
    raise exception 'You are not allowed to undo a merge' using errcode = 'insufficient_privilege';
  end if;
  select * into v_log from crm.person_merge_log where id = p_merge_log_id and undone_at is null for update;
  if v_log.id is null then
    raise exception 'Merge not found or already undone';
  end if;
  update crm.person_contact set deleted_at = null
  where id in (select (jsonb_array_elements_text(coalesce(v_log.moved -> '_retired_contact', '[]'::jsonb)))::uuid);
  for r in select key, value from jsonb_each(v_log.moved - '_retired_contact') loop
    execute format('update crm.%I set person_id = $1 where id in (select (jsonb_array_elements_text($2))::uuid)', r.key)
      using v_log.merged_person_id, r.value;
  end loop;
  update crm.person set merged_into_id = null, deleted_at = null where id = v_log.merged_person_id;
  update crm.person_merge_log set undone_at = now(), undone_by = crm_private.current_staff_id() where id = v_log.id;
  select * into v_keep from crm.person where id = v_log.kept_person_id;
  perform crm_private.write_event('person.unmerged', v_log.centre_id, 'person', v_log.kept_person_id,
    jsonb_build_object('merge_log_id', v_log.id), v_log.kept_person_id, v_keep.health1_id);
end $$;

create function crm.person_merge(p_keep uuid, p_merge uuid, p_reason text) returns uuid
language sql set search_path = '' as $$ select crm_private.person_merge(p_keep, p_merge, p_reason) $$;

create function crm.person_unmerge(p_merge_log_id uuid) returns void
language sql set search_path = '' as $$ select crm_private.person_unmerge(p_merge_log_id) $$;

-- ---------------------------------------------------------------- grants

revoke execute on all functions in schema crm_private from public, anon;
revoke execute on all functions in schema crm from public, anon;
grant execute on all functions in schema crm to authenticated, service_role;
grant execute on function crm_private.current_staff_id(), crm_private.sees_centre(uuid), crm_private.can(text, uuid),
  crm_private.can_any(text), crm_private.normalise_mobile(text), crm_private.normalise_name(text),
  crm_private.person_merge(uuid, uuid, text), crm_private.person_unmerge(uuid),
  crm_private.write_event(text, uuid, text, uuid, jsonb, uuid, text, text, uuid, uuid, text, text, uuid, uuid, uuid, text, timestamptz)
  to authenticated, service_role;
