-- Phase 0, slice 7: staff sign-in with mobile number and PIN.
-- Touches nothing in public. Writes to auth.users and auth.identities only for staff logins it creates.
-- Rollback: drop the functions and the two crm_private tables below; revoke usage on schema crm from anon.

create table crm_private.staff_pin (
  staff_id uuid primary key references crm.staff (id),
  pin_hash text not null,
  failed_attempts int not null default 0,
  locked_until timestamptz,
  set_at timestamptz not null default now()
);
create table crm_private.staff_pin_link (
  id uuid primary key default gen_random_uuid(),
  staff_id uuid not null references crm.staff (id),
  token_hash text not null unique,
  expires_at timestamptz not null,
  used_at timestamptz,
  created_by uuid references crm.staff (id),
  created_at timestamptz not null default now()
);
create index staff_pin_link_staff_idx on crm_private.staff_pin_link (staff_id);
alter table crm_private.staff_pin enable row level security;
alter table crm_private.staff_pin_link enable row level security;
revoke all on crm_private.staff_pin, crm_private.staff_pin_link from public, anon, authenticated;
create policy staff_pin_no_direct_access on crm_private.staff_pin for all to authenticated, anon using (false) with check (false);
create policy staff_pin_link_no_direct_access on crm_private.staff_pin_link for all to authenticated, anon using (false) with check (false);

-- A PIN is six digits, not one digit repeated and not a plain run.
create function crm_private.pin_ok(p_pin text) returns boolean
language sql immutable set search_path = '' as $$
  select p_pin ~ '^[0-9]{6}$'
    and p_pin !~ '^([0-9])\1{5}$'
    and p_pin not in ('123456', '654321', '012345', '543210')
$$;

-- Makes a one-time link token for setting a PIN. Valid for 48 hours. Only the hash is stored.
create function crm_private.issue_pin_link(p_staff uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare v_token text := encode(extensions.gen_random_bytes(24), 'hex');
begin
  if not exists (select 1 from crm.staff where id = p_staff and active and deleted_at is null) then
    raise exception 'Staff member not found';
  end if;
  update crm_private.staff_pin_link set used_at = now() where staff_id = p_staff and used_at is null;
  insert into crm_private.staff_pin_link (staff_id, token_hash, expires_at, created_by)
  values (p_staff, encode(extensions.digest(v_token, 'sha256'), 'hex'), now() + interval '48 hours', crm_private.current_staff_id());
  return v_token;
end $$;

create function crm_private.staff_issue_pin_link(p_staff uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare v_centre uuid;
begin
  select centre_id into v_centre from crm.staff where id = p_staff;
  if not crm_private.can('staff.manage', v_centre) then
    raise exception 'You are not allowed to reset a PIN' using errcode = 'insufficient_privilege';
  end if;
  return crm_private.issue_pin_link(p_staff);
end $$;

create function crm_private.staff_set_pin(p_token text, p_pin text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_link crm_private.staff_pin_link;
begin
  select * into v_link from crm_private.staff_pin_link
  where token_hash = encode(extensions.digest(coalesce(p_token, ''), 'sha256'), 'hex') for update;
  if v_link.id is null or v_link.used_at is not null or v_link.expires_at < now() then
    return jsonb_build_object('ok', false, 'reason', 'link');
  end if;
  if not crm_private.pin_ok(p_pin) then
    return jsonb_build_object('ok', false, 'reason', 'pin');
  end if;
  insert into crm_private.staff_pin (staff_id, pin_hash)
  values (v_link.staff_id, extensions.crypt(p_pin, extensions.gen_salt('bf', 10)))
  on conflict (staff_id) do update
    set pin_hash = excluded.pin_hash, failed_attempts = 0, locked_until = null, set_at = now();
  update crm_private.staff_pin_link set used_at = now() where id = v_link.id;
  return jsonb_build_object('ok', true);
end $$;

-- Checks mobile and PIN. Five wrong tries lock the account for 15 minutes. On success it gives the
-- server a one-time password for the staff member's login, which the server uses at once to open the session.
create function crm_private.staff_sign_in(p_mobile text, p_pin text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_mobile text := crm_private.normalise_mobile(p_mobile);
  v_staff crm.staff; v_pin crm_private.staff_pin; v_uid uuid; v_email text;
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
  if v_pin.locked_until is not null and v_pin.locked_until > now() then
    return jsonb_build_object('ok', false, 'reason', 'locked',
      'minutes', ceil(extract(epoch from v_pin.locked_until - now()) / 60)::int);
  end if;
  if v_pin.pin_hash <> extensions.crypt(coalesce(p_pin, ''), v_pin.pin_hash) then
    update crm_private.staff_pin set
      failed_attempts = case when failed_attempts + 1 >= 5 then 0 else failed_attempts + 1 end,
      locked_until = case when failed_attempts + 1 >= 5 then now() + interval '15 minutes' end
    where staff_id = v_staff.id;
    return jsonb_build_object('ok', false, 'reason', case when v_pin.failed_attempts + 1 >= 5 then 'locked' else 'wrong' end,
      'minutes', 15);
  end if;
  update crm_private.staff_pin set failed_attempts = 0, locked_until = null where staff_id = v_staff.id;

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

-- Who am I: name, roles and centres, for the header and the role and centre switcher.
create function crm.my_profile() returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'staff_id', s.id, 'full_name', s.full_name, 'preferred_language', s.preferred_language,
    'home_centre_id', s.centre_id,
    'roles', coalesce((
      select jsonb_agg(jsonb_build_object(
        'staff_role_id', sr.id, 'role_code', r.code, 'role_name', r.name, 'scope', r.scope,
        'centre_id', sr.centre_id, 'centre_name', c.name, 'team_id', sr.team_id) order by r.display_order, c.name)
      from crm.staff_role sr
      join crm.role r on r.id = sr.role_id
      left join crm.centre c on c.id = sr.centre_id
      where sr.staff_id = s.id and sr.active and sr.deleted_at is null), '[]'::jsonb))
  from crm.staff s where s.id = crm_private.current_staff_id()
$$;

create function crm.staff_issue_pin_link(p_staff uuid) returns text
language sql set search_path = '' as $$ select crm_private.staff_issue_pin_link(p_staff) $$;
create function crm.staff_set_pin(p_token text, p_pin text) returns jsonb
language sql set search_path = '' as $$ select crm_private.staff_set_pin(p_token, p_pin) $$;
create function crm.staff_sign_in(p_mobile text, p_pin text) returns jsonb
language sql set search_path = '' as $$ select crm_private.staff_sign_in(p_mobile, p_pin) $$;

revoke execute on all functions in schema crm_private from public, anon;
revoke execute on all functions in schema crm from public, anon;
grant execute on all functions in schema crm to authenticated, service_role;
grant execute on function crm_private.staff_issue_pin_link(uuid) to authenticated, service_role;
grant execute on function crm_private.has_role(uuid, uuid), crm_private.can_work_task(uuid) to authenticated, service_role;

-- Signing in and setting a PIN happen before there is a session, so these two alone are open to callers
-- who are not signed in. They can reach no table.
grant usage on schema crm, crm_private to anon;
grant execute on function crm.staff_sign_in(text, text), crm.staff_set_pin(text, text) to anon;
grant execute on function crm_private.staff_sign_in(text, text), crm_private.staff_set_pin(text, text) to anon, authenticated, service_role;
