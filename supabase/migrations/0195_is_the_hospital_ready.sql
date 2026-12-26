-- 0195: what a hospital still needs before the first patient is entered, and the numbers that patients call.
--   1. A hospital has a number that patients call and one for emergencies (Settings, Centres). They stand on every page a patient opens from a link, and in the call scripts. So far no page could say which number to call.
--   2. crm.hospital_ready: for each hospital, how much of its set-up is there: doctors and their OPD hours, somebody at every desk that work is sent to, PINs, wards, beds, theatres, prices, and practice data that is still in.
--      Work for a desk where nobody sits is seen by nobody, so an empty desk is named.
-- After a later change of crm_private.call_card (0185, 0187) run this file again. Touches nothing in public. Adds two columns to crm.centre.
-- Rollback: revoke execute on the functions below; the two columns can stay, they are empty until somebody fills them in.

alter table crm.centre add column if not exists phone text, add column if not exists emergency_phone text;
do $$ begin
  if not exists (select 1 from pg_constraint where conrelid = 'crm.centre'::regclass and conname = 'centre_phones_ok') then
    alter table crm.centre add constraint centre_phones_ok check ((phone is null or phone ~ '^\+?[0-9][0-9 -]{3,17}$') and (emergency_phone is null or emergency_phone ~ '^\+?[0-9][0-9 -]{2,17}$'));
  end if;
end $$;

-- For the pages of patients: open to everybody, because the numbers of a hospital are public.
create or replace function crm_private.hospital_numbers()
returns jsonb language sql stable security definer set search_path to ''
as $$
  select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object('names', jsonb_build_array(c.name, crm_private.centre_in(c.id, 'gu'), crm_private.centre_in(c.id, 'hi')), 'phone', c.phone, 'emergency', c.emergency_phone)) order by c.display_order, c.name), '[]'::jsonb)
  from crm.centre c where c.active and c.deleted_at is null and (c.phone is not null or c.emergency_phone is not null)
$$;
create or replace function crm.api_hospital_numbers()
returns jsonb language sql stable set search_path to ''
as $$ select crm_private.hospital_numbers() $$;
revoke all on function crm_private.hospital_numbers(), crm.api_hospital_numbers() from public;
grant execute on function crm_private.hospital_numbers(), crm.api_hospital_numbers() to anon, authenticated, service_role;

create or replace function crm_private.hospital_ready(p_centre uuid)
returns jsonb language plpgsql stable security definer set search_path to ''
as $$
declare v_c uuid[] := array(select distinct x from unnest(crm_private.my_centres('masters.manage', p_centre) || crm_private.my_centres('staff.manage', p_centre)) as x); v jsonb; d0 date := crm_private.today_ist();
begin
  if cardinality(v_c) = 0 then raise exception 'You are not allowed to see how a hospital is set up' using errcode = 'insufficient_privilege'; end if;
  with who as materialized (
    -- People who can sign in and have a role. A role for all hospitals counts for each of them.
    select s.id, sr.role_id, sr.centre_id, s.auth_user_id is not null or exists (select 1 from crm_private.staff_pin p where p.staff_id = s.id) as has_pin, s.mobile like '+9190000000%' as practice
    from crm.staff_role sr join crm.staff s on s.id = sr.staff_id and s.active and s.deleted_at is null and s.exited_at is null where sr.active and sr.deleted_at is null),
  desks as materialized (
    -- The desks that work is sent to. A doctor is counted as a doctor, not as a desk.
    select r.id, r.name, count(*) as kinds from crm.role r join crm.task_type tt on tt.owner_role_id = r.id and tt.active and tt.deleted_at is null where r.deleted_at is null and r.scope = 'centre' group by 1, 2)
  select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name, 'hospital', c.kind = 'hospital', 'phone', c.phone, 'emergency', c.emergency_phone,
      'doctors', (select count(*) from crm.consultant d where d.centre_id = c.id and d.active and d.deleted_at is null),
      'timed', (select count(distinct t.consultant_id) from crm.consultant_session t join crm.consultant d on d.id = t.consultant_id and d.active and d.deleted_at is null where t.centre_id = c.id and t.active and t.deleted_at is null and coalesce(t.valid_to, d0) >= d0),
      'no_login', (select count(*) from crm.consultant d where d.centre_id = c.id and d.active and d.deleted_at is null and d.staff_id is null),
      'staff', (select count(distinct w.id) from who w where w.centre_id = c.id), 'with_pin', (select count(distinct w.id) from who w where w.centre_id = c.id and w.has_pin),
      'empty_desks', coalesce((select jsonb_agg(k.name order by k.kinds desc, k.name) from desks k where not exists (select 1 from who w where w.role_id = k.id and (w.centre_id = c.id or w.centre_id is null))), '[]'::jsonb), 'desks', (select count(*) from desks),
      'wards', (select count(*) from crm.ward w where w.centre_id = c.id and w.active and w.deleted_at is null), 'beds', (select count(*) from crm.bed b where b.centre_id = c.id and b.active and b.deleted_at is null),
      'theatres', (select count(*) from crm.theatre t where t.centre_id = c.id and t.active and t.deleted_at is null), 'chairs', (select count(*) from crm.daycare_chair t where t.centre_id = c.id and t.active and t.deleted_at is null),
      'prices', (select count(*) from crm.tariff_package t where (t.centre_id = c.id or t.centre_id is null) and t.active and t.deleted_at is null), 'hours', (select count(*) from crm.desk_hours h where (h.centre_id = c.id or h.centre_id is null) and h.active and h.deleted_at is null),
      'visiting', (select count(*) from crm.visiting_hours h where (h.centre_id = c.id or h.centre_id is null) and h.active and h.deleted_at is null), 'review', exists (select 1 from crm.review_link l where l.centre_id = c.id and l.active and l.deleted_at is null),
      'practice', (select count(*) from crm.consultant d where d.centre_id = c.id and d.active and d.deleted_at is null and d.full_name ilike '%(demo)%') + (select count(distinct w.id) from who w where w.centre_id = c.id and w.practice),
      'patients', (select count(*) from (select 1 from crm.line_row l where l.centre_id = c.id and not l.is_training limit 1) z) > 0) order by c.display_order, c.name), '[]'::jsonb) into v
  from crm.centre c where c.id = any (v_c) and c.active;
  return v;
end $$;
create or replace function crm.hospital_ready(p_centre uuid default null)
returns jsonb language sql stable set search_path to ''
as $$ select crm_private.hospital_ready(p_centre) $$;
revoke all on function crm_private.hospital_ready(uuid), crm.hospital_ready(uuid) from public, anon;
grant execute on function crm_private.hospital_ready(uuid), crm.hospital_ready(uuid) to authenticated, service_role;

-- The script of a call reads out the number of the hospital.
do $$ declare v_sig text; begin
  select p.oid::regprocedure::text into v_sig from pg_proc p where p.pronamespace = 'crm_private'::regnamespace and p.proname = 'call_card';
  perform crm_private.put_in(v_sig, '''number'', (select x.phone', array[$a$'hospital', (select x.name from crm.centre x where x.id = k.centre_id))$a$, $a$'hospital', (select x.name from crm.centre x where x.id = k.centre_id), 'number', (select x.phone from crm.centre x where x.id = k.centre_id))$a$]);
end $$;
notify pgrst, 'reload schema';
