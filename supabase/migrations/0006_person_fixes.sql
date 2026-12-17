-- Phase 0, slice 3 fixes found in testing. Touches nothing in public.
-- Rollback: revoke usage on sequence crm.health1_id_seq from authenticated, service_role;
--           and soft-delete the app_admin / contact.view row in crm.role_permission.

-- Staff create people through crm.person_create, which runs with their own rights,
-- so they need to draw the next Health1 ID.
grant usage on sequence crm.health1_id_seq to authenticated, service_role;

-- The App admin can already add and merge people; both need the full mobile number.
insert into crm.role_permission (role_id, permission_id)
select r.id, p.id from crm.role r, crm.permission p
where r.code = 'app_admin' and p.code = 'contact.view'
  and not exists (select 1 from crm.role_permission x where x.role_id = r.id and x.permission_id = p.id);
