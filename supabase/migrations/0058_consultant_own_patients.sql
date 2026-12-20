-- A consultant sees their own patients (plan section 4). Someone whose only roles are "own" in scope sees, on the lists that carry a consultant,
-- only the rows of their own consultant record. Anyone with a wider role as well (unit head, Medical Director, App admin) is not limited.
-- Applies to reading appointments, OPD visits, admission cases, admissions, theatre bookings, follow-ups and feedback. Touches nothing in public.
-- Rollback: drop policy <table>_own_scope on each of the seven tables; drop function crm_private.own_consultant_id().
create function crm_private.own_consultant_id() returns uuid
language sql stable security definer set search_path = '' as $$
  select case
    when (select crm_private.current_staff_id()) is null then null
    when not exists (select 1 from crm.staff_role sr where sr.staff_id = crm_private.current_staff_id() and sr.active and sr.deleted_at is null) then null
    when exists (select 1 from crm.staff_role sr join crm.role r on r.id = sr.role_id
                 where sr.staff_id = crm_private.current_staff_id() and sr.active and sr.deleted_at is null and r.active and r.deleted_at is null and r.scope <> 'own') then null
    else coalesce((select c.id from crm.consultant c where c.staff_id = crm_private.current_staff_id() and c.deleted_at is null limit 1), '00000000-0000-0000-0000-000000000000'::uuid)
  end
$$;
comment on function crm_private.own_consultant_id() is 'For someone whose only roles are "own" in scope (a consultant): their consultant id, so lists can be limited to their own patients. Null for everyone else, which means no limit.';
revoke execute on function crm_private.own_consultant_id() from public, anon;
grant execute on function crm_private.own_consultant_id() to authenticated, service_role;

do $$
declare t text;
begin
  foreach t in array array['appointment', 'opd_visit', 'admission_case', 'admission', 'ot_booking', 'followup_task', 'survey_response'] loop
    execute format('create policy %I on crm.%I as restrictive for select to authenticated using ((select crm_private.own_consultant_id()) is null or consultant_id = (select crm_private.own_consultant_id()))', t || '_own_scope', t);
  end loop;
end $$;
