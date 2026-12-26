-- 0194: a sign-in is written down with where it came from, and a new PIN ends the older sign-ins.
--   1. The log already kept who signed in and when; its columns for the address and the device stayed empty. The app now says from which address and with which browser somebody signs in, and marks each computer or phone
--      with a number of its own (a cookie that means nothing elsewhere), so that "first time on this device" can be shown. "Who looked at what" shows it for the people whose accounts the reader manages.
--   2. Whoever was signed in with the old PIN stayed signed in after the PIN was changed. A new PIN now ends every open sign-in of that person: at the latest within the hour, when the browser asks for a fresh key.
--   3. A new PIN and a new PIN link are written into the log, and changes of an account say whose account it was.
-- The two older functions, crm.staff_sign_in(mobile, pin) and crm.staff_set_pin(token, pin), stay and do the same as before; the app that is live today uses them.
-- After a later change of crm_private.audit_look (0192) run this file again. Touches nothing in public. Adds one table (crm_private.staff_device); ends sign-ins only through the end time that the sign-in server keeps for each of them.
-- Rollback: revoke execute on the two functions that end in _from and put back staff_sign_in from 0073, staff_set_pin and issue_pin_link from 0013 and audit_look from 0192.

create table if not exists crm_private.staff_device (
  staff_id uuid not null references crm.staff (id),
  device_id text not null,
  first_at timestamptz not null default now(),
  last_at timestamptz not null default now(),
  times int not null default 1,
  user_agent text,
  ip_address inet,
  primary key (staff_id, device_id)
);
alter table crm_private.staff_device enable row level security;
revoke all on crm_private.staff_device from public, anon, authenticated;
do $$ begin
  if not exists (select 1 from pg_policy where polrelid = 'crm_private.staff_device'::regclass) then
    create policy staff_device_no_direct_access on crm_private.staff_device for all to authenticated, anon using (false) with check (false);
  end if;
end $$;

-- What the app says about the browser, checked. "via" is the address that really asked the database: the app's own server, or somebody who goes past the app.
create or replace function crm_private.asked_from(p_from jsonb)
returns jsonb language plpgsql stable set search_path to ''
as $$
declare h jsonb; v_said inet; v_via inet;
begin
  begin h := nullif(current_setting('request.headers', true), '')::jsonb; exception when others then h := null; end;
  begin v_said := nullif(trim(p_from ->> 'ip'), '')::inet; exception when others then v_said := null; end;
  begin v_via := nullif(trim(coalesce(h ->> 'cf-connecting-ip', split_part(h ->> 'x-forwarded-for', ',', 1))), '')::inet; exception when others then v_via := null; end;
  return jsonb_strip_nulls(jsonb_build_object('ip', host(coalesce(v_said, v_via)), 'via', case when v_said is not null and v_via is distinct from v_said then host(v_via) end,
    'agent', left(coalesce(nullif(trim(p_from ->> 'agent'), ''), h ->> 'user-agent'), 300), 'device', case when p_from ->> 'device' ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' then p_from ->> 'device' end,
    'past_the_app', case when p_from is null or jsonb_typeof(p_from) <> 'object' then true end));
end $$;
revoke all on function crm_private.asked_from(jsonb) from public, anon, authenticated;

-- The same steps as 0073; new is only what is written into the log.
create or replace function crm_private.staff_sign_in_from(p_mobile text, p_pin text, p_from jsonb)
returns jsonb language plpgsql security definer set search_path to ''
as $$
declare
  v_mobile text := crm_private.normalise_mobile(p_mobile); v_from jsonb := crm_private.asked_from(p_from); v_new boolean;
  v_staff crm.staff; v_pin crm_private.staff_pin; v_uid uuid; v_email text; v_right boolean; v_lock interval;
  v_secret text := encode(extensions.gen_random_bytes(24), 'hex');
begin
  select * into v_staff from crm.staff where mobile = v_mobile and active and deleted_at is null and exited_at is null;
  if v_staff.id is null then return jsonb_build_object('ok', false, 'reason', 'wrong'); end if;
  select * into v_pin from crm_private.staff_pin where staff_id = v_staff.id for update;
  if v_pin.staff_id is null then return jsonb_build_object('ok', false, 'reason', 'wrong'); end if;
  v_right := v_pin.pin_hash = extensions.crypt(coalesce(p_pin, ''), v_pin.pin_hash);
  if v_pin.locked_until is not null and v_pin.locked_until > now() then
    if v_right then return jsonb_build_object('ok', false, 'reason', 'locked', 'minutes', ceil(extract(epoch from v_pin.locked_until - now()) / 60)::int); end if;
    return jsonb_build_object('ok', false, 'reason', 'wrong');
  end if;
  if not v_right then
    if v_pin.failed_attempts + 1 >= 5 then
      v_lock := least(interval '15 minutes' * power(4, least(v_pin.lock_count, 4)), interval '24 hours');
      update crm_private.staff_pin set failed_attempts = 0, locked_until = now() + v_lock, lock_count = lock_count + 1 where staff_id = v_staff.id;
      insert into crm.audit_log (centre_id, actor_staff_id, action, table_name, row_id, diff, ip_address, user_agent, device_id)
      values (v_staff.centre_id, v_staff.id, 'sign_in', 'staff_lock', v_staff.id, jsonb_strip_nulls(jsonb_build_object('locked_minutes', (extract(epoch from v_lock) / 60)::int, 'times_locked', v_pin.lock_count + 1, 'via', v_from ->> 'via', 'past_the_app', v_from -> 'past_the_app')),
        (v_from ->> 'ip')::inet, v_from ->> 'agent', v_from ->> 'device');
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
    insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at, confirmation_token, recovery_token, email_change, email_change_token_new)
    values ('00000000-0000-0000-0000-000000000000', v_uid, 'authenticated', 'authenticated', v_email, extensions.crypt(v_secret, extensions.gen_salt('bf', 10)), now(), '{"provider":"email","providers":["email"]}'::jsonb, jsonb_build_object('full_name', v_staff.full_name), now(), now(), '', '', '', '');
    insert into auth.identities (id, user_id, provider_id, provider, identity_data, created_at, updated_at)
    values (gen_random_uuid(), v_uid, v_uid::text, 'email', jsonb_build_object('sub', v_uid::text, 'email', v_email, 'email_verified', true), now(), now());
    update crm.staff set auth_user_id = v_uid where id = v_staff.id;
  else
    update auth.users set encrypted_password = extensions.crypt(v_secret, extensions.gen_salt('bf', 10)), updated_at = now() where id = v_uid returning email into v_email;
  end if;

  if v_from ->> 'device' is not null then
    insert into crm_private.staff_device as d (staff_id, device_id, user_agent, ip_address) values (v_staff.id, v_from ->> 'device', v_from ->> 'agent', (v_from ->> 'ip')::inet)
    on conflict (staff_id, device_id) do update set last_at = now(), times = d.times + 1, user_agent = excluded.user_agent, ip_address = excluded.ip_address returning d.times = 1 into v_new;
  end if;
  insert into crm.audit_log (centre_id, actor_staff_id, actor_auth_uid, action, table_name, row_id, diff, ip_address, user_agent, device_id)
  values (v_staff.centre_id, v_staff.id, v_uid, 'sign_in', 'staff', v_staff.id, nullif(jsonb_strip_nulls(jsonb_build_object('new_device', case when v_new then true end, 'via', v_from ->> 'via', 'past_the_app', v_from -> 'past_the_app')), '{}'::jsonb), (v_from ->> 'ip')::inet, v_from ->> 'agent', v_from ->> 'device');
  return jsonb_build_object('ok', true, 'email', v_email, 'secret', v_secret);
end $$;
create or replace function crm_private.staff_sign_in(p_mobile text, p_pin text)
returns jsonb language sql security definer set search_path to ''
as $$ select crm_private.staff_sign_in_from(p_mobile, p_pin, null) $$;
create or replace function crm.staff_sign_in_from(p_mobile text, p_pin text, p_from jsonb)
returns jsonb language sql set search_path to ''
as $$ select crm_private.staff_sign_in_from(p_mobile, p_pin, coalesce(p_from, '{}'::jsonb)) $$;

create or replace function crm_private.staff_set_pin_from(p_token text, p_pin text, p_from jsonb)
returns jsonb language plpgsql security definer set search_path to ''
as $$
declare v_link crm_private.staff_pin_link; v_staff crm.staff; v_from jsonb := crm_private.asked_from(p_from); v_again boolean;
begin
  select * into v_link from crm_private.staff_pin_link where token_hash = encode(extensions.digest(coalesce(p_token, ''), 'sha256'), 'hex') for update;
  if v_link.id is null or v_link.used_at is not null or v_link.expires_at < now() then return jsonb_build_object('ok', false, 'reason', 'link'); end if;
  if not crm_private.pin_ok(p_pin) then return jsonb_build_object('ok', false, 'reason', 'pin'); end if;
  v_again := exists (select 1 from crm_private.staff_pin where staff_id = v_link.staff_id);
  insert into crm_private.staff_pin (staff_id, pin_hash) values (v_link.staff_id, extensions.crypt(p_pin, extensions.gen_salt('bf', 10)))
  on conflict (staff_id) do update set pin_hash = excluded.pin_hash, failed_attempts = 0, locked_until = null, lock_count = 0, set_at = now();
  update crm_private.staff_pin_link set used_at = now() where id = v_link.id;
  select * into v_staff from crm.staff where id = v_link.staff_id;
  -- Whoever is still signed in with the old PIN, on whatever computer or phone, has to type the new one.
  update auth.sessions set not_after = now() where user_id = v_staff.auth_user_id and (not_after is null or not_after > now());
  insert into crm.audit_log (centre_id, actor_staff_id, action, table_name, row_id, diff, ip_address, user_agent, device_id)
  values (v_staff.centre_id, v_staff.id, case when v_again then 'update' else 'create' end, 'staff_pin', v_staff.id, jsonb_strip_nulls(jsonb_build_object('via', v_from ->> 'via')), (v_from ->> 'ip')::inet, v_from ->> 'agent', v_from ->> 'device');
  return jsonb_build_object('ok', true);
end $$;
create or replace function crm_private.staff_set_pin(p_token text, p_pin text)
returns jsonb language sql security definer set search_path to ''
as $$ select crm_private.staff_set_pin_from(p_token, p_pin, null) $$;
create or replace function crm.staff_set_pin_from(p_token text, p_pin text, p_from jsonb)
returns jsonb language sql set search_path to ''
as $$ select crm_private.staff_set_pin_from(p_token, p_pin, coalesce(p_from, '{}'::jsonb)) $$;

revoke all on function crm_private.staff_sign_in_from(text, text, jsonb), crm_private.staff_set_pin_from(text, text, jsonb), crm.staff_sign_in_from(text, text, jsonb), crm.staff_set_pin_from(text, text, jsonb) from public;
grant execute on function crm_private.staff_sign_in_from(text, text, jsonb), crm_private.staff_set_pin_from(text, text, jsonb), crm.staff_sign_in_from(text, text, jsonb), crm.staff_set_pin_from(text, text, jsonb) to anon, authenticated, service_role;

-- A PIN link opens an account, so making one belongs into the log.
select crm_private.put_in('crm_private.issue_pin_link(uuid)', 'staff_pin_link''', array[
  $a$  return v_token;$a$,
  $a$  insert into crm.audit_log (centre_id, actor_staff_id, actor_auth_uid, action, table_name, row_id) select s.centre_id, crm_private.current_staff_id(), auth.uid(), 'create', 'staff_pin_link', s.id from crm.staff s where s.id = p_staff;
  return v_token;$a$]);

-- The log screen: from where and with what somebody signed in, and whose account was changed.
select crm_private.put_in('crm_private.audit_look(jsonb)', 'staff_pin_link', array[
  $a$l.centre_id, l.diff, date_trunc('minute', l.occurred_at) as minute from crm.audit_log l$a$,
  $a$l.centre_id, l.diff, l.row_id, l.ip_address, l.user_agent, date_trunc('minute', l.occurred_at) as minute from crm.audit_log l$a$,
  $a$      case when r.action in ('update', 'sign_in') then (array_agg(r.diff))[1] end as diff,$a$,
  $a$      case when r.action in ('update', 'sign_in') then (array_agg(r.diff))[1] end as diff, case when count(distinct r.row_id) = 1 then (array_agg(r.row_id))[1] end as row_id,
      case when r.action = 'sign_in' or r.table_name = 'staff_pin' then (array_agg(r.ip_address))[1] end as ip, case when r.action = 'sign_in' or r.table_name = 'staff_pin' then (array_agg(r.user_agent))[1] end as agent,$a$,
  $a$      'locked', case when g.table_name = 'staff_lock' then g.diff ->> 'locked_minutes' end)$a$,
  $a$      'locked', case when g.table_name = 'staff_lock' then g.diff ->> 'locked_minutes' end,
      'about', case when g.action <> 'read' then (select t.full_name from crm.staff t where t.id = case when g.table_name in ('staff', 'staff_pin_link') and g.action <> 'sign_in' then g.row_id when g.table_name = 'staff_role' then (select sr.staff_id from crm.staff_role sr where sr.id = g.row_id) end) end,
      'from', case when m.mine then host(g.ip) end, 'agent', case when m.mine then g.agent end, 'first', case when g.diff ->> 'new_device' = 'true' then true end, 'past', case when g.action = 'sign_in' and g.diff ->> 'past_the_app' = 'true' then true end)$a$,
  $a$  from g cross join cut c where$a$,
  -- Where the CMD signs in is not for the manager of one hospital: only for those who may change that account.
  $a$  from g cross join cut c cross join lateral (select g.ip is not null and (v_all or crm_private.staff_may_change(g.actor_staff_id)) as mine) m where$a$]);
notify pgrst, 'reload schema';
