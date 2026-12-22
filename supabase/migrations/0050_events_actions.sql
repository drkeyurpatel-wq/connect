-- Phase 5, slice 2: the Events tab. Rules for adding a delegate, changing a delegate's status and recording a check-in, and the views the screens read.
-- Touches nothing in public.
-- Rollback: drop view crm.programme_summary, crm.programme_registration_live; drop function crm.programme_register(jsonb),
--   crm.programme_registration_set_status(uuid, text, text), crm.programme_check_in(uuid, text) and their crm_private twins.

create function crm_private.programme_register(p jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare pr crm.programme; v_person uuid; v_h1 text; v_id uuid; v_mobile text := p ->> 'mobile'; v_cat uuid := nullif(p ->> 'category_id', '')::uuid;
begin
  select * into pr from crm.programme where id = nullif(p ->> 'programme_id', '')::uuid and deleted_at is null;
  if pr.id is null then raise exception 'Event not found'; end if;
  if not crm_private.can('programme.manage', pr.centre_id) then
    raise exception 'You are not allowed to add delegates to this event' using errcode = 'insufficient_privilege';
  end if;
  if char_length(btrim(coalesce(p ->> 'full_name', ''))) < 2 then raise exception 'Enter the delegate''s name' using errcode = 'check_violation'; end if;
  if coalesce(v_mobile, '') !~ '^\+91[6-9][0-9]{9}$' then raise exception 'Enter a 10-digit mobile number' using errcode = 'check_violation'; end if;
  if v_cat is not null and not exists (select 1 from crm.programme_category c where c.id = v_cat and c.programme_id = pr.id) then
    raise exception 'Pick a category of this event' using errcode = 'check_violation';
  end if;
  select r.person_id, r.health1_id into v_person, v_h1
  from crm_private.person_resolve(pr.centre_id, btrim(p ->> 'full_name'), v_mobile, null, nullif(btrim(coalesce(p ->> 'city', '')), ''), null, 'programme:' || pr.code, coalesce((p ->> 'is_training')::boolean, false)) r;
  if exists (select 1 from crm.programme_registration x where x.programme_id = pr.id and x.person_id = v_person and x.deleted_at is null and x.status not in ('cancelled', 'rejected')) then
    raise exception 'This person is already registered for this event' using errcode = 'check_violation';
  end if;
  insert into crm.programme_registration (centre_id, programme_id, person_id, category_id, status, organisation, city, speciality_text, notes, mobile_as_entered, registered_at, created_by)
  values (pr.centre_id, pr.id, v_person, v_cat, 'registered', left(nullif(btrim(coalesce(p ->> 'organisation', '')), ''), 200), left(nullif(btrim(coalesce(p ->> 'city', '')), ''), 80),
    left(nullif(btrim(coalesce(p ->> 'speciality_text', '')), ''), 120), left(nullif(btrim(coalesce(p ->> 'notes', '')), ''), 500), v_mobile, now(), crm_private.current_staff_id())
  returning id into v_id;
  perform crm_private.write_event('programme.registration.created', pr.centre_id, 'programme_registration', v_id,
    jsonb_build_object('registration_id', v_id, 'programme_id', pr.id, 'category_id', v_cat), v_person, v_h1, null, null, null, 'screen');
  return v_id;
end $$;

create function crm_private.programme_registration_set_status(p_registration uuid, p_status text, p_note text) returns void
language plpgsql security definer set search_path = '' as $$
declare r crm.programme_registration; v_h1 text;
begin
  select * into r from crm.programme_registration where id = p_registration and deleted_at is null for update;
  if r.id is null then raise exception 'Delegate not found'; end if;
  if not crm_private.can('programme.manage', r.centre_id) then
    raise exception 'You are not allowed to change delegates of this event' using errcode = 'insufficient_privilege';
  end if;
  if coalesce(p_status, '') not in ('pending', 'registered', 'cancelled', 'no_show', 'rejected') then
    raise exception 'Pick a status' using errcode = 'check_violation';
  end if;
  if p_status = r.status then return; end if;
  if p_status in ('cancelled', 'rejected') and nullif(btrim(coalesce(p_note, '')), '') is null then
    raise exception 'Write the reason' using errcode = 'check_violation';
  end if;
  update crm.programme_registration set status = p_status, status_notes = left(nullif(btrim(coalesce(p_note, '')), ''), 300), status_changed_at = now() where id = r.id;
  select health1_id into v_h1 from crm.person where id = r.person_id;
  perform crm_private.write_event('programme.registration.status.changed', r.centre_id, 'programme_registration', r.id,
    jsonb_build_object('registration_id', r.id, 'from_status', r.status, 'to_status', p_status), r.person_id, v_h1, null, null, null, 'screen');
end $$;

create function crm_private.programme_check_in(p_registration uuid, p_scan_type text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare r crm.programme_registration; pr crm.programme; v_h1 text; v_id uuid; v_day int; v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v_type text := coalesce(nullif(p_scan_type, ''), 'checkin'); v_staff text;
begin
  select * into r from crm.programme_registration where id = p_registration and deleted_at is null;
  if r.id is null then raise exception 'Delegate not found'; end if;
  if not crm_private.can('programme.manage', r.centre_id) then
    raise exception 'You are not allowed to check in delegates of this event' using errcode = 'insufficient_privilege';
  end if;
  if r.status <> 'registered' then raise exception 'Only a registered delegate can be checked in' using errcode = 'check_violation'; end if;
  if v_type not in ('checkin', 'food', 'gift') then raise exception 'Pick what is being recorded' using errcode = 'check_violation'; end if;
  select * into pr from crm.programme where id = r.programme_id;
  v_day := case when pr.start_date is null then 1 else greatest(1, v_today - pr.start_date + 1) end;
  if exists (select 1 from crm.programme_checkin c where c.registration_id = r.id and c.scan_type = v_type and c.day_number = v_day and c.deleted_at is null) then
    raise exception 'Already recorded for this delegate today' using errcode = 'check_violation';
  end if;
  select full_name into v_staff from crm.staff where id = crm_private.current_staff_id();
  insert into crm.programme_checkin (centre_id, programme_id, registration_id, scan_type, day_number, scanned_at, scanned_by_name, created_by)
  values (r.centre_id, r.programme_id, r.id, v_type, v_day, now(), v_staff, crm_private.current_staff_id()) returning id into v_id;
  select health1_id into v_h1 from crm.person where id = r.person_id;
  perform crm_private.write_event('programme.checkin.recorded', r.centre_id, 'programme_registration', r.id,
    jsonb_build_object('checkin_id', v_id, 'registration_id', r.id, 'scan_type', v_type, 'day_number', v_day), r.person_id, v_h1, null, null, null, 'screen');
  return v_id;
end $$;

create function crm.programme_register(p jsonb) returns uuid language sql set search_path = '' as $$ select crm_private.programme_register(p) $$;
create function crm.programme_registration_set_status(p_registration uuid, p_status text, p_note text default null) returns void
language sql set search_path = '' as $$ select crm_private.programme_registration_set_status(p_registration, p_status, p_note) $$;
create function crm.programme_check_in(p_registration uuid, p_scan_type text default 'checkin') returns uuid
language sql set search_path = '' as $$ select crm_private.programme_check_in(p_registration, p_scan_type) $$;

create view crm.programme_registration_live with (security_invoker = true) as
  select r.id, r.centre_id, r.programme_id, r.person_id, p.full_name, p.health1_id, p.mobile_masked, r.category_id, c.name as category_name, r.status, r.status_notes,
    r.organisation, r.city, r.speciality_text, r.experience_band, r.dietary, r.wants_drylab, r.referred_by, r.notes, r.needs_review, r.registered_at, r.registration_number,
    (select count(*)::int from crm.programme_checkin k where k.registration_id = r.id and k.scan_type = 'checkin' and k.deleted_at is null) as checkins,
    (select max(k.scanned_at) from crm.programme_checkin k where k.registration_id = r.id and k.scan_type = 'checkin' and k.deleted_at is null) as last_checkin_at
  from crm.programme_registration r
  join crm.person p on p.id = r.person_id
  left join crm.programme_category c on c.id = r.category_id
  where r.deleted_at is null;

create view crm.programme_summary with (security_invoker = true) as
  select pr.id, pr.centre_id, ce.name as centre_name, pr.code, pr.name, pr.programme_type, pr.tagline, pr.venue_name, pr.venue_city, pr.start_date, pr.end_date,
    pr.registration_open, pr.is_published, pr.capacity, pr.budget_paise, pr.organiser_name,
    (select count(*)::int from crm.programme_registration r where r.programme_id = pr.id and r.deleted_at is null) as registrations,
    (select count(*)::int from crm.programme_registration r where r.programme_id = pr.id and r.deleted_at is null and r.status = 'registered') as registered,
    (select count(*)::int from crm.programme_registration r where r.programme_id = pr.id and r.deleted_at is null and r.status = 'pending') as pending,
    (select count(distinct k.registration_id)::int from crm.programme_checkin k where k.programme_id = pr.id and k.scan_type = 'checkin' and k.deleted_at is null) as attended
  from crm.programme pr join crm.centre ce on ce.id = pr.centre_id
  where pr.deleted_at is null;

revoke execute on function crm_private.programme_register(jsonb), crm_private.programme_registration_set_status(uuid, text, text), crm_private.programme_check_in(uuid, text),
  crm.programme_register(jsonb), crm.programme_registration_set_status(uuid, text, text), crm.programme_check_in(uuid, text) from public, anon;
grant execute on function crm_private.programme_register(jsonb), crm_private.programme_registration_set_status(uuid, text, text), crm_private.programme_check_in(uuid, text),
  crm.programme_register(jsonb), crm.programme_registration_set_status(uuid, text, text), crm.programme_check_in(uuid, text) to authenticated, service_role;
