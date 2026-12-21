-- Fixes from the security review of 21 Dec 2026. Touches nothing in public.
-- Rollback: restore crm.raise_event from 0008, crm_private.staff_sign_in and staff_issue_pin_link from 0013; alter the policies below back to
-- their earlier conditions; grant insert, update on the person tables and select on crm.programme_registration back to authenticated;
-- drop trigger consent_public_keeps_choice, function crm_private.consent_public_keeps_choice, crm_private.staff_role_allowed and column crm_private.staff_pin.lock_count.

-- 1. Staff could raise any event for any patient and so move stages and close work. The only use of this function is to start a practice journey
--    on a practice record, so that is now all it does.
create or replace function crm.raise_event(p_name text, p_centre_id uuid, p_subject_type text, p_subject_id uuid, p_payload jsonb default '{}'::jsonb, p_person_id uuid default null, p_idempotency_key text default null)
returns uuid language plpgsql set search_path = '' as $$
begin
  if not crm_private.sees_centre(p_centre_id) then
    raise exception 'You do not work at this centre' using errcode = 'insufficient_privilege';
  end if;
  if p_subject_type <> 'person' or p_person_id is distinct from p_subject_id
     or not exists (select 1 from crm.person p where p.id = p_subject_id and p.is_training and p.centre_id = p_centre_id and p.deleted_at is null)
     or not exists (select 1 from crm.journey_definition jd where jd.start_event_name = p_name and jd.subject_type = 'person' and jd.is_training and jd.active and jd.deleted_at is null) then
    raise exception 'Only a practice journey on a practice record can be started this way' using errcode = 'insufficient_privilege';
  end if;
  return crm_private.write_event(p_name, p_centre_id, 'person', p_subject_id, '{}'::jsonb, p_person_id,
    (select health1_id from crm.person where id = p_person_id), p_idempotency_key);
end $$;

-- 2. Patient records were writable column by column by anyone who may edit patients. Every screen goes through the checked functions,
--    so direct writes are closed.
revoke insert, update on crm.person, crm.person_contact, crm.person_identifier, crm.household, crm.consent from authenticated;

-- 3. Delegates' mobile numbers as typed were readable by any staff at the centre. The column is now closed; screens show the masked number.
revoke select on crm.programme_registration from authenticated;
grant select (id, centre_id, programme_id, person_id, category_id, invite_code_id, status, status_notes, status_changed_at, organisation, city, registration_number,
  speciality_text, speciality_other, experience_band, dietary, dietary_other, referred_by, utm_source, utm_medium, utm_campaign, wants_drylab, notes, needs_review,
  registered_at, created_at, created_by, updated_at, deleted_at) on crm.programme_registration to authenticated;
alter policy programme_payment_read on crm.programme_payment using (crm_private.can('programme.manage', centre_id));
alter policy programme_invite_code_read on crm.programme_invite_code using (crm_private.can('programme.manage', centre_id));

-- 4. A unit head could make themselves a group admin. Roles and their rights are group-wide, so only a group-level holder may change them;
--    a group-wide role, or a role with no centre, can be given only by a group-level holder; and a PIN link for someone who holds one
--    can be made only by a group-level holder.
alter policy role_permission_add on crm.role_permission with check (crm_private.can('masters.manage', null));
alter policy role_permission_change on crm.role_permission using (crm_private.can('masters.manage', null)) with check (crm_private.can('masters.manage', null));
alter policy role_add on crm.role with check (crm_private.can('masters.manage', null));
alter policy role_change on crm.role using (crm_private.can('masters.manage', null)) with check (crm_private.can('masters.manage', null));
alter policy permission_add on crm.permission with check (crm_private.can('masters.manage', null));
alter policy permission_change on crm.permission using (crm_private.can('masters.manage', null)) with check (crm_private.can('masters.manage', null));

create function crm_private.staff_role_allowed(p_role uuid, p_centre uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select crm_private.can('staff.manage', p_centre)
    and (crm_private.can('staff.manage', null)
      or (p_centre is not null and not exists (select 1 from crm.role r where r.id = p_role and r.scope = 'group')))
$$;
revoke execute on function crm_private.staff_role_allowed(uuid, uuid) from public, anon;
grant execute on function crm_private.staff_role_allowed(uuid, uuid) to authenticated, service_role;
alter policy staff_role_add on crm.staff_role with check (crm_private.staff_role_allowed(role_id, centre_id));
alter policy staff_role_change on crm.staff_role using (crm_private.staff_role_allowed(role_id, centre_id)) with check (crm_private.staff_role_allowed(role_id, centre_id));

create or replace function crm_private.staff_issue_pin_link(p_staff uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare v_centre uuid;
begin
  select centre_id into v_centre from crm.staff where id = p_staff;
  if not crm_private.can('staff.manage', v_centre) then
    raise exception 'You are not allowed to reset a PIN' using errcode = 'insufficient_privilege';
  end if;
  if not crm_private.can('staff.manage', null) and exists (
    select 1 from crm.staff_role sr join crm.role r on r.id = sr.role_id
    where sr.staff_id = p_staff and sr.active and sr.deleted_at is null and (sr.centre_id is null or r.scope = 'group')) then
    raise exception 'Only a group admin can reset the PIN of someone with a group-wide role' using errcode = 'insufficient_privilege';
  end if;
  return crm_private.issue_pin_link(p_staff);
end $$;

-- 5. A public form could switch a patient's consent back on after they had withdrawn it. A public form now records consent only for a
--    person who has no recorded choice yet for that purpose.
create function crm_private.consent_public_keeps_choice() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.captured_via = 'public_form' and exists (select 1 from crm.consent c where c.person_id = new.person_id and c.purpose = new.purpose and c.deleted_at is null) then
    return null;
  end if;
  return new;
end $$;
create trigger consent_public_keeps_choice before insert on crm.consent for each row execute function crm_private.consent_public_keeps_choice();

-- 6. Sign-in: the lock after five wrong PINs now grows each time (15 minutes, 1 hour, 4 hours, 16 hours, then a day) until a correct sign-in,
--    and the answer no longer tells a stranger whether a mobile number belongs to a staff member: "locked" is said only to someone who typed the right PIN.
alter table crm_private.staff_pin add column lock_count int not null default 0;

create or replace function crm_private.staff_sign_in(p_mobile text, p_pin text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_mobile text := crm_private.normalise_mobile(p_mobile);
  v_staff crm.staff; v_pin crm_private.staff_pin; v_uid uuid; v_email text; v_right boolean; v_lock interval;
  v_secret text := encode(extensions.gen_random_bytes(24), 'hex');
begin
  select * into v_staff from crm.staff
  where mobile = v_mobile and active and deleted_at is null and exited_at is null;
  if v_staff.id is null then
    return jsonb_build_object('ok', false, 'reason', 'wrong');
  end if;
  select * into v_pin from crm_private.staff_pin where staff_id = v_staff.id for update;
  if v_pin.staff_id is null then
    return jsonb_build_object('ok', false, 'reason', 'wrong');
  end if;
  v_right := v_pin.pin_hash = extensions.crypt(coalesce(p_pin, ''), v_pin.pin_hash);
  if v_pin.locked_until is not null and v_pin.locked_until > now() then
    if v_right then
      return jsonb_build_object('ok', false, 'reason', 'locked', 'minutes', ceil(extract(epoch from v_pin.locked_until - now()) / 60)::int);
    end if;
    return jsonb_build_object('ok', false, 'reason', 'wrong');
  end if;
  if not v_right then
    if v_pin.failed_attempts + 1 >= 5 then
      v_lock := least(interval '15 minutes' * power(4, least(v_pin.lock_count, 4)), interval '24 hours');
      update crm_private.staff_pin set failed_attempts = 0, locked_until = now() + v_lock, lock_count = lock_count + 1 where staff_id = v_staff.id;
      insert into crm.audit_log (centre_id, actor_staff_id, action, table_name, row_id, diff)
      values (v_staff.centre_id, v_staff.id, 'sign_in', 'staff_lock', v_staff.id, jsonb_build_object('locked_minutes', (extract(epoch from v_lock) / 60)::int, 'times_locked', v_pin.lock_count + 1));
    else
      update crm_private.staff_pin set failed_attempts = failed_attempts + 1 where staff_id = v_staff.id;
    end if;
    return jsonb_build_object('ok', false, 'reason', 'wrong');
  end if;
  update crm_private.staff_pin set failed_attempts = 0, locked_until = null, lock_count = 0 where staff_id = v_staff.id;

  v_uid := v_staff.auth_user_id;
  v_email := 'staff-' || v_staff.id || '@staff.h1connect.invalid';
  if v_uid is null then
    v_uid := gen_random_uuid();
    insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
      raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
      confirmation_token, recovery_token, email_change, email_change_token_new)
    values ('00000000-0000-0000-0000-000000000000', v_uid, 'authenticated', 'authenticated', v_email,
      extensions.crypt(v_secret, extensions.gen_salt('bf', 10)), now(),
      '{"provider":"email","providers":["email"]}'::jsonb, jsonb_build_object('full_name', v_staff.full_name), now(), now(),
      '', '', '', '');
    insert into auth.identities (id, user_id, provider_id, provider, identity_data, created_at, updated_at)
    values (gen_random_uuid(), v_uid, v_uid::text, 'email',
      jsonb_build_object('sub', v_uid::text, 'email', v_email, 'email_verified', true), now(), now());
    update crm.staff set auth_user_id = v_uid where id = v_staff.id;
  else
    update auth.users set encrypted_password = extensions.crypt(v_secret, extensions.gen_salt('bf', 10)), updated_at = now()
    where id = v_uid
    returning email into v_email;
  end if;

  insert into crm.audit_log (centre_id, actor_staff_id, actor_auth_uid, action, table_name, row_id)
  values (v_staff.centre_id, v_staff.id, v_uid, 'sign_in', 'staff', v_staff.id);
  return jsonb_build_object('ok', true, 'email', v_email, 'secret', v_secret);
end $$;
