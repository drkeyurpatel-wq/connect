-- Home screen numbers for the newer screens: health checks today and reports awaited, home care to accept and home
-- visits due, and visitors inside now. A second function beside crm.home_numbers (0096); the home page reads both.
-- Read with the caller's own rights (security invoker): each count only includes what that person may see.
-- Rollback: revoke execute on and remove crm.home_numbers_more.

create or replace function crm.home_numbers_more(p_centre uuid default null) returns jsonb
language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    'hc_today', (select count(*) from crm.health_check h where h.deleted_at is null and h.status <> 'cancelled' and h.booked_for = (now() at time zone 'Asia/Kolkata')::date and (p_centre is null or h.centre_id = p_centre)),
    'hc_reports', (select count(*) from crm.health_check h where h.deleted_at is null and h.status = 'tests_done' and (p_centre is null or h.centre_id = p_centre)),
    'homecare_accept', (select count(*) from crm.home_care_request r where r.deleted_at is null and r.status = 'requested' and (p_centre is null or r.centre_id = p_centre)),
    'homecare_visits', (select count(*) from crm.home_care_visit v where v.deleted_at is null and v.status = 'planned' and v.visit_on <= (now() at time zone 'Asia/Kolkata')::date and (p_centre is null or v.centre_id = p_centre)),
    'visitors_inside', (select count(*) from crm.visitor_pass p where p.deleted_at is null and p.inside and p.stopped_at is null and (p_centre is null or p.centre_id = p_centre))
  )
$$;
revoke execute on function crm.home_numbers_more(uuid) from public, anon;
grant execute on function crm.home_numbers_more(uuid) to authenticated, service_role;
