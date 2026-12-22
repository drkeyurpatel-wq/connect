-- Events: check-in by scanning a delegate's QR code, certificates for delegates who came, and a download of the delegate list.
-- Touches nothing in public. No new tables.
-- Rollback: drop the six functions below.

-- Finds the delegate a scanned or typed code stands for (H1EV:<registration id>, the id alone, or the registration number) and records the check-in.
-- Always answers with what happened, so the gate screen can show it in one glance.
create function crm_private.programme_scan(p_programme uuid, p_code text, p_scan_type text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare pr crm.programme; r crm.programme_registration; v_code text := btrim(coalesce(p_code, '')); v_id uuid; v_name text; v_cat text; v_out jsonb;
begin
  select * into pr from crm.programme where id = p_programme and deleted_at is null;
  if pr.id is null then raise exception 'Event not found'; end if;
  if not crm_private.can('programme.manage', pr.centre_id) then
    raise exception 'You are not allowed to check in delegates of this event' using errcode = 'insufficient_privilege';
  end if;
  v_code := regexp_replace(v_code, '^H1EV:', '', 'i');
  if v_code ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    select * into r from crm.programme_registration where id = v_code::uuid and deleted_at is null;
  elsif char_length(v_code) between 3 and 40 then
    select * into r from crm.programme_registration where programme_id = pr.id and deleted_at is null and upper(registration_number) = upper(v_code) limit 1;
  end if;
  if r.id is null then return jsonb_build_object('result', 'not_found'); end if;
  select p.full_name into v_name from crm.person p where p.id = r.person_id;
  select c.name into v_cat from crm.programme_category c where c.id = r.category_id;
  v_out := jsonb_build_object('registration_id', r.id, 'name', v_name, 'organisation', r.organisation, 'city', r.city, 'category', v_cat, 'status', r.status);
  if r.programme_id <> pr.id then return v_out || jsonb_build_object('result', 'other_event'); end if;
  if r.status <> 'registered' then return v_out || jsonb_build_object('result', 'not_registered'); end if;
  begin
    v_id := crm_private.programme_check_in(r.id, p_scan_type);
  exception when check_violation then
    return v_out || jsonb_build_object('result', 'already');
  end;
  return v_out || jsonb_build_object('result', 'ok', 'checkin_id', v_id);
end $$;

-- How many delegates would get a certificate now: registered, checked in at the gate at least once, and none issued yet.
create function crm.programme_certificates_due(p_programme uuid) returns int
language sql stable set search_path = '' as $$
  select count(*)::int from crm.programme_registration r
  where r.programme_id = p_programme and r.deleted_at is null and r.status = 'registered'
    and exists (select 1 from crm.programme_checkin k where k.registration_id = r.id and k.scan_type = 'checkin' and k.deleted_at is null)
    and not exists (select 1 from crm.programme_certificate c where c.registration_id = r.id and c.deleted_at is null)
$$;

-- Issues a numbered attendance certificate to every delegate who came and has none. Safe to press again: nobody gets two.
create function crm_private.programme_certificates_issue(p_programme uuid, p_cme_hours numeric) returns int
language plpgsql security definer set search_path = '' as $$
declare pr crm.programme; r record; v_n int; v_done int := 0; v_id uuid; v_prefix text;
begin
  select * into pr from crm.programme where id = p_programme and deleted_at is null for update;
  if pr.id is null then raise exception 'Event not found'; end if;
  if not crm_private.can('programme.manage', pr.centre_id) then
    raise exception 'You are not allowed to issue certificates for this event' using errcode = 'insufficient_privilege';
  end if;
  if p_cme_hours is not null and (p_cme_hours < 0 or p_cme_hours > 100) then raise exception 'CME hours must be from 0 to 100' using errcode = 'check_violation'; end if;
  v_prefix := upper(regexp_replace(left(pr.code, 24), '[^A-Za-z0-9]+', '', 'g')) || '-C';
  select coalesce(max(substring(c.certificate_number from '([0-9]+)$')::int), 0) into v_n
  from crm.programme_certificate c where c.programme_id = pr.id and c.certificate_number like v_prefix || '%' and c.certificate_number ~ '[0-9]+$';
  for r in
    select g.id, g.person_id, p.full_name, p.health1_id
    from crm.programme_registration g join crm.person p on p.id = g.person_id
    where g.programme_id = pr.id and g.deleted_at is null and g.status = 'registered'
      and exists (select 1 from crm.programme_checkin k where k.registration_id = g.id and k.scan_type = 'checkin' and k.deleted_at is null)
      and not exists (select 1 from crm.programme_certificate c where c.registration_id = g.id and c.deleted_at is null)
    order by p.full_name, g.id
  loop
    v_n := v_n + 1;
    insert into crm.programme_certificate (centre_id, programme_id, registration_id, certificate_number, recipient_name, role_label, cme_hours, status, issued_at, created_by)
    values (pr.centre_id, pr.id, r.id, v_prefix || lpad(v_n::text, 4, '0'), r.full_name, 'Delegate', p_cme_hours, 'generated', now(), crm_private.current_staff_id())
    returning id into v_id;
    perform crm_private.write_event('programme.certificate.issued', pr.centre_id, 'programme_registration', r.id,
      jsonb_build_object('certificate_id', v_id, 'registration_id', r.id), r.person_id, r.health1_id);
    v_done := v_done + 1;
  end loop;
  return v_done;
end $$;

-- The delegate list for a download. Needs the "Download lists" permission; the mobile number is included only for roles that may see contact details.
-- Every download is written to the audit log with the number of rows.
create function crm_private.programme_export(p_programme uuid)
returns table (full_name text, health1_id text, mobile text, status text, category text, organisation text, city text, speciality text, registration_number text,
  registered_at timestamptz, days_checked_in int, last_check_in timestamptz, certificate_number text)
language plpgsql security definer set search_path = '' as $$
declare pr crm.programme; v_contact boolean; v_rows int;
begin
  select * into pr from crm.programme where id = p_programme and deleted_at is null;
  if pr.id is null then raise exception 'Event not found'; end if;
  if not (crm_private.can('programme.manage', pr.centre_id) and crm_private.can('export.bulk', pr.centre_id)) then
    raise exception 'You are not allowed to download this list' using errcode = 'insufficient_privilege';
  end if;
  v_contact := crm_private.can('contact.view', pr.centre_id);
  select count(*) into v_rows from crm.programme_registration g where g.programme_id = pr.id and g.deleted_at is null;
  insert into crm.audit_log (centre_id, actor_staff_id, actor_auth_uid, action, table_name, row_id, diff)
  values (pr.centre_id, crm_private.current_staff_id(), auth.uid(), 'export', 'programme_registration', pr.id, jsonb_build_object('rows', v_rows, 'with_mobile', v_contact));
  return query
    select p.full_name, p.health1_id, case when v_contact then g.mobile_as_entered else p.mobile_masked end, g.status, c.name, g.organisation, g.city, g.speciality_text, g.registration_number,
      g.registered_at,
      (select count(distinct k.day_number)::int from crm.programme_checkin k where k.registration_id = g.id and k.scan_type = 'checkin' and k.deleted_at is null),
      (select max(k.scanned_at) from crm.programme_checkin k where k.registration_id = g.id and k.scan_type = 'checkin' and k.deleted_at is null),
      (select x.certificate_number from crm.programme_certificate x where x.registration_id = g.id and x.deleted_at is null order by x.issued_at desc nulls last limit 1)
    from crm.programme_registration g
    join crm.person p on p.id = g.person_id
    left join crm.programme_category c on c.id = g.category_id
    where g.programme_id = pr.id and g.deleted_at is null
    order by p.full_name, g.id;
end $$;

create function crm.programme_scan(p_programme uuid, p_code text, p_scan_type text default 'checkin') returns jsonb
language sql set search_path = '' as $$ select crm_private.programme_scan(p_programme, p_code, p_scan_type) $$;
create function crm.programme_certificates_issue(p_programme uuid, p_cme_hours numeric default null) returns int
language sql set search_path = '' as $$ select crm_private.programme_certificates_issue(p_programme, p_cme_hours) $$;
create function crm.programme_export(p_programme uuid)
returns table (full_name text, health1_id text, mobile text, status text, category text, organisation text, city text, speciality text, registration_number text,
  registered_at timestamptz, days_checked_in int, last_check_in timestamptz, certificate_number text)
language sql set search_path = '' as $$ select * from crm_private.programme_export(p_programme) $$;

revoke execute on function crm_private.programme_scan(uuid, text, text), crm_private.programme_certificates_issue(uuid, numeric), crm_private.programme_export(uuid),
  crm.programme_scan(uuid, text, text), crm.programme_certificates_issue(uuid, numeric), crm.programme_export(uuid), crm.programme_certificates_due(uuid) from public, anon;
grant execute on function crm_private.programme_scan(uuid, text, text), crm_private.programme_certificates_issue(uuid, numeric), crm_private.programme_export(uuid),
  crm.programme_scan(uuid, text, text), crm.programme_certificates_issue(uuid, numeric), crm.programme_export(uuid), crm.programme_certificates_due(uuid) to authenticated, service_role;
