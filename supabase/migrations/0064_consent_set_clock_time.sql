-- Fix applied to the live database after 0062: consent is stamped with the clock time and a withdrawal writes the per-channel rows first,
-- so the latest entry always wins. Same text as in 0062. Touches nothing in public.
create or replace function crm_private.consent_set(p_person uuid, p_purpose text, p_granted boolean) returns void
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
