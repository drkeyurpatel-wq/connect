-- 0138: who may see a row is worked out once per question, not once per row. Nobody sees more or less than before.
-- Before: every row of a list asked again "may this person see this hospital?", about 0.05 ms each. With thousands of patients a month that made
-- reports and the cockpit take one to three seconds. Now the hospitals of a right are read once and compared with each row.
-- Rollback: run the policies again from the migrations that made them (0004 to 0136); the functions may stay.

-- The hospitals where the signed-in person holds a right. A right for all hospitals gives every hospital.
create or replace function crm_private.centres_with(p_permission text) returns uuid[] language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(c.id), '{}') from crm.centre c
  where exists (select 1 from crm.staff_role sr join crm.role r on r.id = sr.role_id and r.active and r.deleted_at is null join crm.role_permission rp on rp.role_id = r.id and rp.deleted_at is null join crm.permission p on p.id = rp.permission_id and p.deleted_at is null
                where sr.staff_id = crm_private.current_staff_id() and sr.active and sr.deleted_at is null and p.code = p_permission and (sr.centre_id is null or sr.centre_id = c.id))
$$;
-- The hospitals where the person works at all.
create or replace function crm_private.centres_seen() returns uuid[] language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(c.id), '{}') from crm.centre c
  where exists (select 1 from crm.staff_role sr where sr.staff_id = crm_private.current_staff_id() and sr.active and sr.deleted_at is null and (sr.centre_id is null or sr.centre_id = c.id))
$$;
-- The same for the functions behind the screens: one look instead of one per hospital.
create or replace function crm_private.my_centres(p_permission text, p_centre uuid) returns uuid[] language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(c.id), '{}') from crm.centre c where c.deleted_at is null and (p_centre is null or c.id = p_centre) and c.id = any ((select crm_private.centres_with(p_permission))::uuid[])
$$;
revoke execute on function crm_private.centres_with(text), crm_private.centres_seen() from public, anon;
grant execute on function crm_private.centres_with(text), crm_private.centres_seen() to authenticated, service_role;

do $$
declare r record; v text; v_null boolean; n int := 0;
begin
  for r in select c.relname, p.polname, pg_get_expr(p.polqual, p.polrelid) as q, c.oid as rel from pg_policy p join pg_class c on c.oid = p.polrelid
           where c.relnamespace = 'crm'::regnamespace and p.polcmd = 'r' and pg_get_expr(p.polqual, p.polrelid) ~ 'crm_private\.(can\(''[a-z_.]+''::text, centre_id\)|sees_centre\(centre_id\))' loop
    select not a.attnotnull into v_null from pg_attribute a where a.attrelid = r.rel and a.attname = 'centre_id';
    -- A row without a hospital counts for all hospitals: only a right for all hospitals opens it.
    v := regexp_replace(r.q, 'crm_private\.can\((''[a-z_.]+'')::text, centre_id\)',
      case when v_null then '((centre_id = any ((select crm_private.centres_with(\1))::uuid[])) or (centre_id is null and (select crm_private.can(\1, null::uuid))))' else '(centre_id = any ((select crm_private.centres_with(\1))::uuid[]))' end, 'g');
    v := regexp_replace(v, 'crm_private\.sees_centre\(centre_id\)',
      case when v_null then '((centre_id = any ((select crm_private.centres_seen())::uuid[])) or (centre_id is null and (select crm_private.sees_centre(null::uuid))))' else '(centre_id = any ((select crm_private.centres_seen())::uuid[]))' end, 'g');
    execute format('alter policy %I on crm.%I using (%s)', r.polname, r.relname, v);
    n := n + 1;
  end loop;
  raise notice '% rules now ask once', n;
end $$;

-- The reports asked the same once per row.
do $$
declare r record; v text; n int := 0;
begin
  for r in select p.oid from pg_proc p join pg_language l on l.oid = p.prolang
           where l.lanname = 'sql' and ((p.pronamespace = 'crm'::regnamespace and p.proname like 'report\_%') or (p.pronamespace = 'crm_private'::regnamespace and p.proname in ('consultant_grid', 'dash_feed')))
             and p.prosrc ~ 'crm_private\.can\(''[a-z_.]+'', [a-z0-9]+\.centre_id\)' loop
    v := regexp_replace(pg_get_functiondef(r.oid), 'crm_private\.can\((''[a-z_.]+''), ([a-z0-9]+)\.centre_id\)', '\2.centre_id = any ((select crm_private.centres_with(\1))::uuid[])', 'g');
    execute v; n := n + 1;
  end loop;
  raise notice '% reports now ask once', n;
end $$;

-- Calls by person: every call and booking is read once and counted, instead of once per member of staff.
create or replace function crm.report_calls(p_from date, p_to date, p_centre uuid default null) returns table (staff_name text, calls_out integer, calls_in integer, connected integer, talk_minutes integer, appointments integer) language sql stable set search_path = '' as $$
  with ce as materialized (select crm_private.centres_with('cockpit.view') as ids),
  k as (
    select c.staff_id, (count(*) filter (where c.direction = 'out'))::int as calls_out, (count(*) filter (where c.direction = 'in'))::int as calls_in,
      (count(*) filter (where c.status = 'answered'))::int as connected, (coalesce(sum(c.duration_seconds) filter (where c.status = 'answered'), 0) / 60)::int as talk
    from crm.call c, ce
    where c.staff_id is not null and c.deleted_at is null and (c.started_at at time zone 'Asia/Kolkata')::date between p_from and p_to and (p_centre is null or c.centre_id = p_centre) and c.centre_id = any (ce.ids)
      and not exists (select 1 from crm.lead l where l.id = c.lead_id and l.is_training)
    group by c.staff_id),
  a as (
    select x.created_by as staff_id, count(*)::int as n from crm.appointment x, ce
    where x.created_by is not null and x.deleted_at is null and not x.is_training and (x.created_at at time zone 'Asia/Kolkata')::date between p_from and p_to and (p_centre is null or x.centre_id = p_centre) and x.centre_id = any (ce.ids)
    group by x.created_by)
  select s.full_name, coalesce(k.calls_out, 0), coalesce(k.calls_in, 0), coalesce(k.connected, 0), coalesce(k.talk, 0), coalesce(a.n, 0)
  from crm.staff s left join k on k.staff_id = s.id left join a on a.staff_id = s.id
  where coalesce(k.calls_out, 0) + coalesce(k.calls_in, 0) + coalesce(a.n, 0) > 0
  order by coalesce(k.calls_out, 0) + coalesce(k.calls_in, 0) desc, s.full_name
$$;
