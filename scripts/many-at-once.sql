-- For a THROWAWAY copy only (docs/LOCAL_TEST_COPY.md, "Everybody at once"): a sign-in for every colleague, and a colleague for every doctor.
-- The passwords stay empty: the test signs its own tokens, nobody can sign in with these.
insert into crm.staff (centre_id, full_name, mobile, active) select c.centre_id, c.full_name, '+9188' || lpad((row_number() over (order by c.id))::text, 8, '0'), true from crm.consultant c where c.deleted_at is null and c.staff_id is null;
update crm.consultant c set staff_id = s.id from crm.staff s where c.staff_id is null and c.deleted_at is null and s.mobile like '+9188%' and s.full_name = c.full_name and not exists (select 1 from crm.consultant x where x.staff_id = s.id);
insert into crm.staff_role (staff_id, role_id, centre_id, active) select c.staff_id, (select id from crm.role where code = 'consultant'), c.centre_id, true from crm.consultant c join crm.staff s on s.id = c.staff_id and s.mobile like '+9188%' where c.deleted_at is null and not exists (select 1 from crm.staff_role x where x.staff_id = c.staff_id);
create temporary table w as select s.id, gen_random_uuid() as uid from crm.staff s where s.deleted_at is null and s.active and s.auth_user_id is null;
insert into auth.users (id, instance_id, aud, role, email, encrypted_password, confirmation_token, recovery_token, email_change_token_new, email_change, created_at, updated_at, raw_app_meta_data, raw_user_meta_data)
  select uid, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', uid || '@load.test', '', '', '', '', '', now(), now(), '{}', '{}' from w;
update crm.staff s set auth_user_id = w.uid from w where w.id = s.id;
analyze;
