-- Patient screen gaps: change a patient's details, change the main mobile number, and record or withdraw consent. Touches nothing in public.
-- This file holds the corrected text. On the live database it went in three steps: 0062, then 0063 (a list-append fault in person_update)
-- and 0064 (consent stamped with the clock time, so a withdrawal always counts as the latest entry).
-- Rollback: drop function crm.person_update(uuid, jsonb), crm.person_set_mobile(uuid, text), crm.consent_set(uuid, text, boolean) and their crm_private twins.

create function crm_private.person_update(p_person uuid, p jsonb) returns text[]
language plpgsql security definer set search_path = '' as $$
declare o crm.person; v_name text := btrim(coalesce(p ->> 'full_name', '')); v_dob date := nullif(p ->> 'date_of_birth', '')::date; v_gender text := nullif(p ->> 'gender', '');
  v_city text := left(nullif(btrim(coalesce(p ->> 'city', '')), ''), 80); v_area text := left(nullif(btrim(coalesce(p ->> 'area', '')), ''), 80); v_pin text := nullif(btrim(coalesce(p ->> 'pincode', '')), '');
  v_lang text := coalesce(nullif(p ->> 'preferred_language', ''), 'en'); v_changed text[] := '{}';
begin
  if not crm_private.can_any('person.edit') then raise exception 'You are not allowed to change patient records' using errcode = 'insufficient_privilege'; end if;
  select * into o from crm.person where id = p_person for update;
  if o.id is null or o.deleted_at is not null then raise exception 'Patient not found'; end if;
  if o.merged_into_id is not null then raise exception 'This record was merged into another. Open that record to change details.' using errcode = 'check_violation'; end if;
  if crm_private.normalise_name(v_name) is null or char_length(v_name) > 120 then raise exception 'Enter the patient''s name' using errcode = 'check_violation'; end if;
  if v_dob is not null and (v_dob > (now() at time zone 'Asia/Kolkata')::date or v_dob < date '1900-01-01') then raise exception 'Check the date of birth' using errcode = 'check_violation'; end if;
  if v_gender is not null and v_gender not in ('male', 'female', 'other') then raise exception 'Pick the gender from the list' using errcode = 'check_violation'; end if;
  if v_lang not in ('en', 'gu', 'hi') then raise exception 'Pick the language from the list' using errcode = 'check_violation'; end if;
  if v_pin is not null and v_pin !~ '^[1-9][0-9]{5}$' then raise exception 'A pincode has 6 digits' using errcode = 'check_violation'; end if;
  if o.full_name is distinct from v_name then v_changed := array_append(v_changed, 'full_name'); end if;
  if o.date_of_birth is distinct from v_dob then v_changed := array_append(v_changed, 'date_of_birth'); end if;
  if o.gender is distinct from v_gender then v_changed := array_append(v_changed, 'gender'); end if;
  if o.city is distinct from v_city then v_changed := array_append(v_changed, 'city'); end if;
  if o.area is distinct from v_area then v_changed := array_append(v_changed, 'area'); end if;
  if o.pincode is distinct from v_pin then v_changed := array_append(v_changed, 'pincode'); end if;
  if o.preferred_language is distinct from v_lang then v_changed := array_append(v_changed, 'preferred_language'); end if;
  if array_length(v_changed, 1) is null then return v_changed; end if;
  update crm.person set full_name = v_name, date_of_birth = v_dob, gender = v_gender, city = v_city, area = v_area, pincode = v_pin, preferred_language = v_lang where id = o.id;
  perform crm_private.write_event('person.updated', o.centre_id, 'person', o.id, jsonb_build_object('fields_changed', to_jsonb(v_changed)), o.id, o.health1_id);
  return v_changed;
end $$;

create function crm_private.person_set_mobile(p_person uuid, p_mobile text) returns void
language plpgsql security definer set search_path = '' as $$
declare o crm.person; v_id uuid;
begin
  if not crm_private.can_any('person.edit') then raise exception 'You are not allowed to change patient records' using errcode = 'insufficient_privilege'; end if;
  select * into o from crm.person where id = p_person for update;
  if o.id is null or o.deleted_at is not null then raise exception 'Patient not found'; end if;
  if o.merged_into_id is not null then raise exception 'This record was merged into another. Open that record to change details.' using errcode = 'check_violation'; end if;
  if coalesce(p_mobile, '') !~ '^\+91[6-9][0-9]{9}$' then raise exception 'Enter a 10-digit mobile number' using errcode = 'check_violation'; end if;
  select id into v_id from crm.person_contact where person_id = o.id and kind = 'mobile' and value = p_mobile;
  if v_id is not null and exists (select 1 from crm.person_contact where id = v_id and is_primary and deleted_at is null) then return; end if;
  update crm.person_contact set is_primary = false where person_id = o.id and kind = 'mobile' and is_primary and id is distinct from v_id;
  if v_id is not null then
    update crm.person_contact set is_primary = true, deleted_at = null where id = v_id;
  else
    insert into crm.person_contact (centre_id, person_id, kind, value, is_primary, created_by) values (o.centre_id, o.id, 'mobile', p_mobile, true, crm_private.current_staff_id());
  end if;
  perform crm_private.write_event('person.updated', o.centre_id, 'person', o.id, jsonb_build_object('fields_changed', jsonb_build_array('mobile')), o.id, o.health1_id);
end $$;

create function crm_private.consent_set(p_person uuid, p_purpose text, p_granted boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare o crm.person; ch text; v_now boolean;
begin
  if not crm_private.can_any('person.edit') then raise exception 'You are not allowed to record consent' using errcode = 'insufficient_privilege'; end if;
  select * into o from crm.person where id = p_person;
  if o.id is null or o.deleted_at is not null or o.merged_into_id is not null then raise exception 'Patient not found'; end if;
  if p_purpose not in ('care_communication', 'reminders', 'marketing', 'testimonial', 'referrer_status') or p_granted is null then raise exception 'Pick what the consent is for' using errcode = 'check_violation'; end if;
  select granted into v_now from crm.consent_current where person_id = o.id and purpose = p_purpose and channel = 'all';
  if v_now is not distinct from p_granted and (p_granted or not exists (select 1 from crm.consent_current where person_id = o.id and purpose = p_purpose and granted)) then return; end if;
  if not p_granted then
    -- A withdrawal takes effect on every channel at once.
    for ch in select channel from crm.consent_current where person_id = o.id and purpose = p_purpose and channel <> 'all' and granted loop
      insert into crm.consent (centre_id, person_id, purpose, channel, granted, wording_version, captured_via, captured_at, created_by)
      values (o.centre_id, o.id, p_purpose, ch, false, 'staff-recorded-v1', 'staff_screen', clock_timestamp(), crm_private.current_staff_id());
    end loop;
  end if;
  insert into crm.consent (centre_id, person_id, purpose, channel, granted, wording_version, captured_via, captured_at, created_by)
  values (o.centre_id, o.id, p_purpose, 'all', p_granted, 'staff-recorded-v1', 'staff_screen', clock_timestamp(), crm_private.current_staff_id());
  perform crm_private.write_event(case when p_granted then 'consent.granted' else 'consent.withdrawn' end, o.centre_id, 'person', o.id,
    jsonb_build_object('purpose', p_purpose, 'channel', 'all', 'wording_version', 'staff-recorded-v1'), o.id, o.health1_id);
end $$;

create function crm.person_update(p_person uuid, p jsonb) returns text[] language sql set search_path = '' as $$ select crm_private.person_update(p_person, p) $$;
create function crm.person_set_mobile(p_person uuid, p_mobile text) returns void language sql set search_path = '' as $$ select crm_private.person_set_mobile(p_person, p_mobile) $$;
create function crm.consent_set(p_person uuid, p_purpose text, p_granted boolean) returns void language sql set search_path = '' as $$ select crm_private.consent_set(p_person, p_purpose, p_granted) $$;
revoke execute on function crm_private.person_update(uuid, jsonb), crm_private.person_set_mobile(uuid, text), crm_private.consent_set(uuid, text, boolean),
  crm.person_update(uuid, jsonb), crm.person_set_mobile(uuid, text), crm.consent_set(uuid, text, boolean) from public, anon;
grant execute on function crm_private.person_update(uuid, jsonb), crm_private.person_set_mobile(uuid, text), crm_private.consent_set(uuid, text, boolean),
  crm.person_update(uuid, jsonb), crm.person_set_mobile(uuid, text), crm.consent_set(uuid, text, boolean) to authenticated, service_role;
