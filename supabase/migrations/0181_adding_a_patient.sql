-- 0181: adding a patient by hand, and writing down what a patient agrees to, work again.
--   0073 (21 December) took away the right to write patients, numbers, families and consents directly, because everything goes through checked steps. Two of these
--   steps still wrote with the rights of the signed-in person, so they were refused for every desk: "You are not allowed to add patients". They now check the right
--   themselves and write as the app, like all the others. A test looks for this in every function from now on.
-- Touches nothing in public.
-- Rollback: the text of both functions is in 0005; they would be refused again.

-- The step itself, for other steps of the database (health camps). Checks no right, and nobody can call it from outside.
create or replace function crm_private.person_add(p_centre_id uuid, p_full_name text, p_mobile text, p_date_of_birth date, p_gender text, p_city text, p_preferred_language text, p_relationship text, p_entry_point text, p_confirm_new boolean, p_is_training boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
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
revoke execute on function crm_private.person_add(uuid, text, text, date, text, text, text, text, text, boolean, boolean) from public, anon, authenticated;
grant execute on function crm_private.person_add(uuid, text, text, date, text, text, text, text, text, boolean, boolean) to service_role;

create or replace function crm_private.person_create(p_centre_id uuid, p_full_name text, p_mobile text, p_date_of_birth date, p_gender text, p_city text, p_preferred_language text, p_relationship text, p_entry_point text, p_confirm_new boolean, p_is_training boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  if not crm_private.can('person.edit', p_centre_id) or not crm_private.can('contact.view', p_centre_id) then raise exception 'You are not allowed to add patients' using errcode = 'insufficient_privilege'; end if;
  return crm_private.person_add(p_centre_id, p_full_name, p_mobile, p_date_of_birth, p_gender, p_city, p_preferred_language, p_relationship, p_entry_point, p_confirm_new, p_is_training);
end $$;
create or replace function crm.person_create(p_centre_id uuid, p_full_name text, p_mobile text, p_date_of_birth date default null, p_gender text default null, p_city text default null, p_preferred_language text default 'en', p_relationship text default null, p_entry_point text default 'manual', p_confirm_new boolean default false, p_is_training boolean default false)
returns jsonb language sql security invoker set search_path = '' as $$ select crm_private.person_create(p_centre_id, p_full_name, p_mobile, p_date_of_birth, p_gender, p_city, p_preferred_language, p_relationship, p_entry_point, p_confirm_new, p_is_training) $$;

create or replace function crm_private.consent_record(p_person_id uuid, p_centre_id uuid, p_purpose text, p_channel text, p_granted boolean, p_wording_version text, p_captured_via text) returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid; v_h1 text;
begin
  if not crm_private.can('person.edit', p_centre_id) or not crm_private.is_own_patient(p_person_id) then raise exception 'You are not allowed to change what a patient agreed to' using errcode = 'insufficient_privilege'; end if;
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
create or replace function crm.consent_record(p_person_id uuid, p_centre_id uuid, p_purpose text, p_channel text, p_granted boolean, p_wording_version text, p_captured_via text) returns uuid language sql security invoker set search_path = '' as $$ select crm_private.consent_record(p_person_id, p_centre_id, p_purpose, p_channel, p_granted, p_wording_version, p_captured_via) $$;

revoke execute on function crm_private.person_create(uuid, text, text, date, text, text, text, text, text, boolean, boolean), crm.person_create(uuid, text, text, date, text, text, text, text, text, boolean, boolean), crm_private.consent_record(uuid, uuid, text, text, boolean, text, text), crm.consent_record(uuid, uuid, text, text, boolean, text, text) from public, anon;
grant execute on function crm_private.person_create(uuid, text, text, date, text, text, text, text, text, boolean, boolean), crm.person_create(uuid, text, text, date, text, text, text, text, text, boolean, boolean), crm_private.consent_record(uuid, uuid, text, text, boolean, text, text), crm.consent_record(uuid, uuid, text, text, boolean, text, text) to authenticated, service_role;

-- A health camp adds patients with the right to work on enquiries, as before.
select crm_private.put_in(f.oid::regprocedure::text, 'crm_private.person_add(', array['crm.person_create(', 'crm_private.person_add('])
  from pg_proc f where f.pronamespace = 'crm_private'::regnamespace and position('crm.person_create(' in f.prosrc) > 0;
