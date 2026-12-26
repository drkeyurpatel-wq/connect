-- 0196: a colleague is added on one page: name, number, hospital, role, and for a doctor which doctor it is. So far that took three lists, and a doctor could not be joined to the own sign-in on any screen: without that a
-- doctor signs in to an empty day.
--   crm.staff_add          a new person with roles, in one step
--   crm.staff_card         everything about one account: roles, doctor, PIN, last sign-in, and what the reader may change
--   crm.staff_give_role, crm.staff_take_role, crm.staff_is_doctor
--   crm.staff_list         the people of the hospitals the reader manages, with what is still missing: a role, a PIN, the doctor
-- Who may do what is unchanged: crm_private.staff_role_allowed (0012, 0073) and crm_private.staff_may_change (0191) decide. Every change is written into the log by the tables themselves.
-- Touches nothing in public. Changes no table. Rollback: revoke execute on the functions below; the settings lists still work without them.

create or replace function crm_private.staff_give_role(p_staff uuid, p_role uuid, p_centre uuid)
returns void language plpgsql security definer set search_path to ''
as $$
declare v_role crm.role; v_centre uuid := p_centre;
begin
  select * into v_role from crm.role where id = p_role and active and deleted_at is null;
  if v_role.id is null then raise exception 'Choose the role'; end if;
  -- A role for the whole group has no hospital of its own.
  if v_role.scope = 'group' then v_centre := null; end if;
  if not crm_private.staff_role_allowed(p_role, v_centre) then
    raise exception '%', case when v_centre is null then 'Only the app admin or the CMD gives a role for all hospitals.' else 'You are not allowed to give a role at this hospital.' end using errcode = 'insufficient_privilege';
  end if;
  if not exists (select 1 from crm.staff s where s.id = p_staff and s.deleted_at is null and s.exited_at is null) then raise exception 'This person is no longer on the list'; end if;
  update crm.staff_role set active = true, deleted_at = null where staff_id = p_staff and role_id = p_role and centre_id is not distinct from v_centre and team_id is null and (not active or deleted_at is not null);
  if not found and not exists (select 1 from crm.staff_role where staff_id = p_staff and role_id = p_role and centre_id is not distinct from v_centre and active and deleted_at is null) then
    insert into crm.staff_role (staff_id, role_id, centre_id, active) values (p_staff, p_role, v_centre, true);
  end if;
end $$;

create or replace function crm_private.staff_take_role(p_id uuid)
returns void language plpgsql security definer set search_path to ''
as $$
declare r crm.staff_role;
begin
  select * into r from crm.staff_role where id = p_id and deleted_at is null;
  if r.id is null or not crm_private.staff_role_allowed(r.role_id, r.centre_id) then raise exception 'You are not allowed to take this role away' using errcode = 'insufficient_privilege'; end if;
  if r.staff_id = crm_private.current_staff_id() then raise exception 'Your own role is taken away by somebody else, so that nobody locks the door behind themselves.'; end if;
  update crm.staff_role set active = false where id = p_id;
end $$;

-- Which doctor of the list this person is. Empty: none. A doctor sees the own patients only when this is set.
create or replace function crm_private.staff_is_doctor(p_staff uuid, p_doctor uuid)
returns void language plpgsql security definer set search_path to ''
as $$
declare d crm.consultant;
begin
  if not exists (select 1 from crm.staff s where s.id = p_staff and s.deleted_at is null and crm_private.can('staff.manage', s.centre_id)) or not crm_private.staff_may_change(p_staff) then
    raise exception 'You are not allowed to change this account' using errcode = 'insufficient_privilege';
  end if;
  if p_doctor is not null then
    select * into d from crm.consultant where id = p_doctor and deleted_at is null;
    if d.id is null or not crm_private.can('masters.manage', d.centre_id) then raise exception 'You are not allowed to change this doctor' using errcode = 'insufficient_privilege'; end if;
    if d.staff_id is not null and d.staff_id <> p_staff then raise exception 'Somebody else already signs in as this doctor: %', (select s.full_name from crm.staff s where s.id = d.staff_id); end if;
  end if;
  update crm.consultant set staff_id = null where staff_id = p_staff and id is distinct from p_doctor;
  update crm.consultant set staff_id = p_staff where id = p_doctor and staff_id is distinct from p_staff;
end $$;

create or replace function crm_private.staff_add(p jsonb)
returns uuid language plpgsql security definer set search_path to ''
as $$
declare v_centre uuid := nullif(p ->> 'centre', '')::uuid; v_mobile text := crm_private.normalise_mobile(p ->> 'mobile'); v_name text := nullif(trim(regexp_replace(p ->> 'name', '\s+', ' ', 'g')), ''); v_there crm.staff; v_id uuid; v_role text; v_roles text[];
begin
  if v_centre is null or not crm_private.can('staff.manage', v_centre) then raise exception 'You are not allowed to add people at this hospital' using errcode = 'insufficient_privilege'; end if;
  if v_name is null or length(v_name) > 120 then raise exception 'Write the full name'; end if;
  if v_mobile is null then raise exception 'That mobile number does not look right. Enter all 10 digits.'; end if;
  select array_agg(x) into v_roles from jsonb_array_elements_text(case when jsonb_typeof(p -> 'roles') = 'array' then p -> 'roles' else '[]'::jsonb end) as x where x <> '';
  if v_roles is null then raise exception 'Choose the role'; end if;
  select * into v_there from crm.staff where mobile = v_mobile and deleted_at is null;
  if v_there.id is not null then
    -- The name is told only to those who manage that person.
    raise exception '%', case when crm_private.can('staff.manage', v_there.centre_id) then v_there.full_name || ' already signs in with this number. Open that person and give the role there.' else 'Somebody at another hospital already signs in with this number. The app admin or the CMD can give that person a role here.' end;
  end if;
  insert into crm.staff (full_name, mobile, centre_id, hrms_employee_id, preferred_language, active) values (v_name, v_mobile, v_centre, nullif(trim(p ->> 'employee'), ''), case when p ->> 'language' in ('gu', 'hi') then p ->> 'language' else 'en' end, true) returning id into v_id;
  foreach v_role in array v_roles loop perform crm_private.staff_give_role(v_id, v_role::uuid, v_centre); end loop;
  if nullif(p ->> 'doctor', '') is not null then perform crm_private.staff_is_doctor(v_id, (p ->> 'doctor')::uuid); end if;
  return v_id;
end $$;

-- What can be chosen when a person is added or changed: roles, hospitals, and the doctors nobody signs in as yet.
create or replace function crm_private.staff_choices()
returns jsonb language plpgsql stable security definer set search_path to ''
as $$
declare v_all boolean := crm_private.can('staff.manage', null); v_c uuid[] := crm_private.centres_with('staff.manage'); v_d uuid[] := crm_private.centres_with('masters.manage');
begin
  if cardinality(v_c) = 0 then raise exception 'You are not allowed to manage staff' using errcode = 'insufficient_privilege'; end if;
  return jsonb_build_object('all', v_all,
    'roles', (select jsonb_agg(jsonb_build_object('id', r.id, 'code', r.code, 'name', r.name, 'group', r.scope = 'group') order by r.display_order, r.name) from crm.role r where r.active and r.deleted_at is null and (v_all or r.scope <> 'group')),
    'places', (select jsonb_agg(jsonb_build_object('id', c.id, 'name', replace(c.name, 'Health1 ', '')) order by c.display_order, c.name) from crm.centre c where c.id = any (v_c) and c.active and c.deleted_at is null),
    'doctors', coalesce((select jsonb_agg(jsonb_build_object('id', d.id, 'name', d.full_name, 'speciality', sp.name, 'centre', d.centre_id) order by d.full_name) from crm.consultant d join crm.speciality sp on sp.id = d.speciality_id where d.centre_id = any (v_d) and d.staff_id is null and d.active and d.deleted_at is null), '[]'::jsonb));
end $$;

create or replace function crm_private.staff_card(p_staff uuid)
returns jsonb language plpgsql stable security definer set search_path to ''
as $$
declare s crm.staff; v_all boolean := crm_private.can('staff.manage', null); v_c uuid[] := crm_private.centres_with('staff.manage'); v_may boolean;
begin
  select * into s from crm.staff where id = p_staff and deleted_at is null;
  if s.id is null or not (v_all or s.centre_id = any (v_c) or exists (select 1 from crm.staff_role sr where sr.staff_id = p_staff and sr.centre_id = any (v_c) and sr.active and sr.deleted_at is null)) then return null; end if;
  v_may := (v_all or s.centre_id = any (v_c)) and crm_private.staff_may_change(s.id);
  return jsonb_build_object('id', s.id, 'name', s.full_name, 'active', s.active and s.exited_at is null, 'home', s.centre_id, 'may_change', v_may, 'me', s.id = crm_private.current_staff_id(),
    'pin_since', (select p.set_at from crm_private.staff_pin p where p.staff_id = s.id), 'locked_until', (select p.locked_until from crm_private.staff_pin p where p.staff_id = s.id and p.locked_until > now()),
    'link_until', case when v_may then (select max(l.expires_at) from crm_private.staff_pin_link l where l.staff_id = s.id and l.used_at is null and l.expires_at > now()) end,
    'last_in', (select l.occurred_at from crm.audit_log l where l.actor_staff_id = s.id and l.action = 'sign_in' and l.table_name = 'staff' order by l.occurred_at desc limit 1),
    'roles', coalesce((select jsonb_agg(jsonb_build_object('id', sr.id, 'code', r.code, 'name', r.name, 'centre', replace(c.name, 'Health1 ', ''), 'mine', crm_private.staff_role_allowed(sr.role_id, sr.centre_id) and s.id <> crm_private.current_staff_id()) order by r.display_order, c.display_order)
      from crm.staff_role sr join crm.role r on r.id = sr.role_id left join crm.centre c on c.id = sr.centre_id where sr.staff_id = s.id and sr.active and sr.deleted_at is null), '[]'::jsonb),
    'doctor', (select jsonb_build_object('id', d.id, 'name', d.full_name, 'speciality', sp.name, 'centre', replace(c.name, 'Health1 ', '')) from crm.consultant d join crm.speciality sp on sp.id = d.speciality_id join crm.centre c on c.id = d.centre_id where d.staff_id = s.id and d.deleted_at is null limit 1));
end $$;

-- The people of the hospitals the reader manages. "need": role, pin or doctor shows only those to whom that is missing; "off" those who no longer sign in.
create or replace function crm_private.staff_list(p jsonb)
returns jsonb language plpgsql stable security definer set search_path to '' set plan_cache_mode to 'force_custom_plan'
as $$
declare v_c uuid[] := crm_private.my_centres('staff.manage', nullif(p ->> 'centre', '')::uuid); v_q text := nullif(trim(p ->> 'q'), ''); v_role text := nullif(p ->> 'role', ''); v_need text := nullif(p ->> 'need', ''); v_page int := greatest(coalesce((p ->> 'page')::int, 0), 0); v_like text; v jsonb; v_size constant int := 50;
begin
  if cardinality(v_c) = 0 then raise exception 'You are not allowed to manage staff' using errcode = 'insufficient_privilege'; end if;
  v_like := '%' || replace(replace(replace(v_q, '\', '\\'), '%', '\%'), '_', '\_') || '%';
  with r as materialized (
    select sr.staff_id, string_agg(o.name || case when sr.centre_id is null and o.scope <> 'group' then ' (all hospitals)' else '' end, ', ' order by o.display_order) as names, array_agg(o.code) as codes, bool_or(o.code = 'consultant') as doctor from crm.staff_role sr join crm.role o on o.id = sr.role_id where sr.active and sr.deleted_at is null group by 1),
  a as materialized (
    select s.id, s.full_name, s.centre_id, s.mobile, s.active and s.exited_at is null as on_, r.names, r.codes, r.names is null as no_role, not exists (select 1 from crm_private.staff_pin x where x.staff_id = s.id) as no_pin,
      coalesce(r.doctor, false) and not exists (select 1 from crm.consultant d where d.staff_id = s.id and d.deleted_at is null) as no_doctor from crm.staff s left join r on r.staff_id = s.id where s.deleted_at is null and s.centre_id = any (v_c)),
  f as materialized (
    select * from a where (v_q is null or a.full_name ilike v_like or a.names ilike v_like or (v_q ~ '^[0-9 +-]{4,}$' and a.mobile like '%' || regexp_replace(v_q, '[^0-9]', '', 'g'))) and (v_role is null or v_role = any (a.codes))
      and case v_need when 'role' then a.on_ and a.no_role when 'pin' then a.on_ and a.no_pin when 'doctor' then a.on_ and a.no_doctor when 'off' then not a.on_ else a.on_ end),
  g as (select f.* from f order by f.full_name, f.id offset v_page * v_size limit v_size)
  select jsonb_build_object('total', (select count(*) from f), 'size', v_size,
    'counts', (select jsonb_build_object('all', count(*) filter (where a.on_), 'role', count(*) filter (where a.on_ and a.no_role), 'pin', count(*) filter (where a.on_ and a.no_pin), 'doctor', count(*) filter (where a.on_ and a.no_doctor), 'off', count(*) filter (where not a.on_)) from a),
    'rows', coalesce((select jsonb_agg(jsonb_build_object('id', g.id, 'name', g.full_name, 'centre', (select replace(c.name, 'Health1 ', '') from crm.centre c where c.id = g.centre_id), 'last4', right(g.mobile, 4), 'roles', g.names, 'on', g.on_, 'no_role', g.no_role, 'no_pin', g.no_pin, 'no_doctor', g.no_doctor,
      'last_in', (select l.occurred_at from crm.audit_log l where l.actor_staff_id = g.id and l.action = 'sign_in' and l.table_name = 'staff' order by l.occurred_at desc limit 1)) order by g.full_name, g.id) from g), '[]'::jsonb)) into v;
  return v;
end $$;

create or replace function crm.staff_add(p jsonb) returns uuid language sql set search_path to '' as $$ select crm_private.staff_add(p) $$;
create or replace function crm.staff_choices() returns jsonb language sql stable set search_path to '' as $$ select crm_private.staff_choices() $$;
create or replace function crm.staff_card(p_staff uuid) returns jsonb language sql stable set search_path to '' as $$ select crm_private.staff_card(p_staff) $$;
create or replace function crm.staff_list(p jsonb) returns jsonb language sql stable set search_path to '' as $$ select crm_private.staff_list(p) $$;
create or replace function crm.staff_give_role(p_staff uuid, p_role uuid, p_centre uuid default null) returns void language sql set search_path to '' as $$ select crm_private.staff_give_role(p_staff, p_role, p_centre) $$;
create or replace function crm.staff_take_role(p_id uuid) returns void language sql set search_path to '' as $$ select crm_private.staff_take_role(p_id) $$;
create or replace function crm.staff_is_doctor(p_staff uuid, p_doctor uuid default null) returns void language sql set search_path to '' as $$ select crm_private.staff_is_doctor(p_staff, p_doctor) $$;
revoke all on function crm_private.staff_add(jsonb), crm_private.staff_choices(), crm_private.staff_card(uuid), crm_private.staff_list(jsonb), crm_private.staff_give_role(uuid, uuid, uuid), crm_private.staff_take_role(uuid), crm_private.staff_is_doctor(uuid, uuid),
  crm.staff_add(jsonb), crm.staff_choices(), crm.staff_card(uuid), crm.staff_list(jsonb), crm.staff_give_role(uuid, uuid, uuid), crm.staff_take_role(uuid), crm.staff_is_doctor(uuid, uuid) from public, anon;
grant execute on function crm_private.staff_add(jsonb), crm_private.staff_choices(), crm_private.staff_card(uuid), crm_private.staff_list(jsonb), crm_private.staff_give_role(uuid, uuid, uuid), crm_private.staff_take_role(uuid), crm_private.staff_is_doctor(uuid, uuid),
  crm.staff_add(jsonb), crm.staff_choices(), crm.staff_card(uuid), crm.staff_list(jsonb), crm.staff_give_role(uuid, uuid, uuid), crm.staff_take_role(uuid), crm.staff_is_doctor(uuid, uuid) to authenticated, service_role;
notify pgrst, 'reload schema';
