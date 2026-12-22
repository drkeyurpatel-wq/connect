-- Adds the role id to each role in crm.my_profile, so the work list can be filtered by the role in use.
-- Rollback: re-create the function from 0013.
create or replace function crm.my_profile() returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'staff_id', s.id, 'full_name', s.full_name, 'preferred_language', s.preferred_language,
    'home_centre_id', s.centre_id,
    'roles', coalesce((
      select jsonb_agg(jsonb_build_object(
        'staff_role_id', sr.id, 'role_id', r.id, 'role_code', r.code, 'role_name', r.name, 'scope', r.scope,
        'centre_id', sr.centre_id, 'centre_name', c.name, 'team_id', sr.team_id) order by r.display_order, c.name)
      from crm.staff_role sr
      join crm.role r on r.id = sr.role_id
      left join crm.centre c on c.id = sr.centre_id
      where sr.staff_id = s.id and sr.active and sr.deleted_at is null), '[]'::jsonb))
  from crm.staff s where s.id = crm_private.current_staff_id()
$$;
