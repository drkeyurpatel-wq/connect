-- A search with digits in it (a Health1 ID or a mobile number) was also being matched as a name, so it returned everyone.
-- Names are now matched only when the search has no digits and at least two letters.
-- Rollback: re-create the function from 0015.
create or replace function crm.person_search(
  p_query text default null, p_centre uuid default null, p_from date default null, p_to date default null, p_limit int default 50
) returns table (id uuid, health1_id text, full_name text, date_of_birth date, gender text, city text,
                 mobile_masked text, centre_id uuid, created_at timestamptz)
language sql stable set search_path = '' as $$
  with q as (
    select t, m, case when t !~ '[0-9]' and length(n) >= 2 then n end as n
    from (select nullif(btrim(p_query), '') as t,
                 crm_private.normalise_mobile(p_query) as m,
                 crm_private.normalise_name(p_query) as n) x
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
