-- Phase 0, slice 8: what the patient screens read. Touches nothing in public.
-- Rollback: drop function crm.person_search(text, uuid, date, date, int);
--           drop function crm.person_possible_duplicates(uuid); drop function crm.my_permissions();

-- Find people by name, Health1 ID, full mobile number or the last four digits of the mobile.
create function crm.person_search(
  p_query text default null, p_centre uuid default null, p_from date default null, p_to date default null, p_limit int default 50
) returns table (id uuid, health1_id text, full_name text, date_of_birth date, gender text, city text,
                 mobile_masked text, centre_id uuid, created_at timestamptz)
language sql stable set search_path = '' as $$
  with q as (
    select nullif(btrim(p_query), '') as t,
           crm_private.normalise_mobile(p_query) as m,
           crm_private.normalise_name(p_query) as n
  )
  select p.id, p.health1_id, p.full_name, p.date_of_birth, p.gender, p.city, p.mobile_masked, p.centre_id, p.created_at
  from crm.person p, q
  where p.deleted_at is null and p.merged_into_id is null
    and (p_centre is null or p.centre_id = p_centre)
    and (p_from is null or (p.created_at at time zone 'Asia/Kolkata')::date >= p_from)
    and (p_to is null or (p.created_at at time zone 'Asia/Kolkata')::date <= p_to)
    and (q.t is null
      or upper(p.health1_id) = upper(q.t)
      or (q.n is not null and (p.name_normalised like '%' || q.n || '%' or public.similarity(p.name_normalised, q.n) >= 0.45))
      or (q.m is not null and exists (select 1 from crm.person_contact c
                                      where c.person_id = p.id and c.kind = 'mobile' and c.value = q.m and c.deleted_at is null))
      or (q.t ~ '^[0-9]{4}$' and p.mobile_masked = 'XXXXXX' || q.t))
  order by case when q.n is not null then public.similarity(p.name_normalised, q.n) else 0 end desc, p.created_at desc
  limit least(greatest(coalesce(p_limit, 50), 1), 200)
$$;

-- Other records that may be the same person as this one (family members on the same mobile are left out).
create function crm.person_possible_duplicates(p_person uuid)
returns table (person_id uuid, health1_id text, full_name text, date_of_birth date, mobile_masked text, score int, strength text)
language sql stable set search_path = '' as $$
  select m.person_id, m.health1_id, m.full_name, m.date_of_birth, m.mobile_masked, m.score, m.strength
  from crm.person p
  cross join lateral crm.person_find_matches(
    (select c.value from crm.person_contact c
     where c.person_id = p.id and c.kind = 'mobile' and c.deleted_at is null
     order by c.is_primary desc, c.created_at limit 1),
    p.full_name, p.date_of_birth) m
  where p.id = p_person and m.person_id <> p_person and m.strength <> 'family'
$$;

-- The permission codes the signed-in staff member holds in any of their roles.
create function crm.my_permissions() returns text[]
language sql stable set search_path = '' as $$
  select coalesce(array_agg(distinct p.code), '{}')
  from crm.staff_role sr
  join crm.role r on r.id = sr.role_id and r.active and r.deleted_at is null
  join crm.role_permission rp on rp.role_id = r.id and rp.deleted_at is null
  join crm.permission p on p.id = rp.permission_id and p.deleted_at is null
  where sr.staff_id = crm_private.current_staff_id() and sr.active and sr.deleted_at is null
$$;

revoke execute on function crm.person_search(text, uuid, date, date, int), crm.person_possible_duplicates(uuid), crm.my_permissions() from public, anon;
grant execute on function crm.person_search(text, uuid, date, date, int), crm.person_possible_duplicates(uuid), crm.my_permissions() to authenticated, service_role;
