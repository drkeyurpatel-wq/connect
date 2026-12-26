-- 0220: the numbers beside the menu cost a third of what they did.
-- Every open screen asks for them once a minute and after every step. With 150 people signed in they were most of the work of the database.
-- 1. "Who am I" was looked up once for every open task of the hospital, instead of once. The lists of "My work" gain by it too.
-- 2. The list of the desk's work was worked out twice: once for the numbers, once for the red lines (an emergency on its way). And the open patients of all hospitals were read to count those of one.
-- 3. The helpers that say at which hospitals somebody may do something were plain SQL inside plain SQL: the database made their plan anew at every call, up to 17 times for one chart. As PL/pgSQL the plan is kept. The conditions are the same, word for word.
-- 4. Who is signed in, asked at every opening of a page, went through the row rules of six tables. It now reads the own record directly.
-- No number and no right changes (tests/db-same-rights.test.ts). Safe to run twice. Run it again after every file that writes my_tasks, alerts, pulse, centres_with, my_centres, my_stops, own_consultant_id, own_patient_ids or my_session. Rollback: run those files again.

create or replace function crm_private.centres_with(p_permission text)
returns uuid[] language plpgsql stable security definer set search_path to '' as $function$
declare v_me uuid := crm_private.current_staff_id();
begin
  return coalesce((select array_agg(c.id) from crm.centre c
    where exists (select 1 from crm.staff_role sr join crm.role r on r.id = sr.role_id and r.active and r.deleted_at is null join crm.role_permission rp on rp.role_id = r.id and rp.deleted_at is null join crm.permission p on p.id = rp.permission_id and p.deleted_at is null
                  where sr.staff_id = v_me and sr.active and sr.deleted_at is null and p.code = p_permission and (sr.centre_id is null or sr.centre_id = c.id))), '{}');
end $function$;

create or replace function crm_private.my_centres(p_permission text, p_centre uuid)
returns uuid[] language plpgsql stable security definer set search_path to '' as $function$
declare v_me uuid := crm_private.current_staff_id();
begin
  return coalesce((select array_agg(c.id) from crm.centre c where c.deleted_at is null and (p_centre is null or c.id = p_centre)
    and exists (select 1 from crm.staff_role sr join crm.role r on r.id = sr.role_id and r.active and r.deleted_at is null join crm.role_permission rp on rp.role_id = r.id and rp.deleted_at is null join crm.permission p on p.id = rp.permission_id and p.deleted_at is null
                where sr.staff_id = v_me and sr.active and sr.deleted_at is null and p.code = p_permission and (sr.centre_id is null or sr.centre_id = c.id))), '{}');
end $function$;

-- Null for somebody who may see more than the own patients; the doctor behind the sign-in otherwise, or nobody's id when no doctor is joined to it.
create or replace function crm_private.own_consultant_id()
returns uuid language plpgsql stable security definer set search_path to '' as $function$
declare v_me uuid := crm_private.current_staff_id();
begin
  if v_me is null then return null; end if;
  if not exists (select 1 from crm.staff_role sr where sr.staff_id = v_me and sr.active and sr.deleted_at is null) then return null; end if;
  if exists (select 1 from crm.staff_role sr join crm.role r on r.id = sr.role_id where sr.staff_id = v_me and sr.active and sr.deleted_at is null and r.active and r.deleted_at is null and r.scope <> 'own') then return null; end if;
  return coalesce((select c.id from crm.consultant c where c.staff_id = v_me and c.deleted_at is null limit 1), '00000000-0000-0000-0000-000000000000'::uuid);
end $function$;

create or replace function crm_private.own_patient_ids()
returns setof uuid language plpgsql stable security definer set search_path to '' as $function$
declare v_c uuid := crm_private.own_consultant_id();
begin
  return query select a.person_id from crm.appointment a where a.consultant_id = v_c and a.deleted_at is null
  union select v.person_id from crm.opd_visit v where v.consultant_id = v_c and v.status <> 'cancelled' and v.deleted_at is null
  union select k.person_id from crm.admission_case k where k.consultant_id = v_c and k.deleted_at is null
  union select d.person_id from crm.admission d where d.consultant_id = v_c and d.deleted_at is null
  union select o.person_id from crm.ot_booking o where o.consultant_id = v_c and o.deleted_at is null
  union select x.person_id from crm.cross_consult x where x.to_consultant_id = v_c and x.deleted_at is null
  union select s.person_id from crm.daycare_session s where s.consultant_id = v_c and s.deleted_at is null
  union select q.person_id from crm.second_opinion q where q.consultant_id = v_c and q.deleted_at is null
  union select co.person_id from crm.care_order co where co.consultant_id = v_c and co.deleted_at is null
  union select f.person_id from crm.followup_task f where f.consultant_id = v_c and f.deleted_at is null;
end $function$;

create or replace function crm_private.my_stops(p_centre uuid default null)
returns table(stop text, centres uuid[]) language plpgsql stable security definer set search_path to '' as $function$
#variable_conflict use_column
declare v_me uuid := crm_private.current_staff_id();
begin
  return query
  with mine as materialized (
    select distinct p.code, sr.centre_id from crm.staff_role sr join crm.role r on r.id = sr.role_id and r.active and r.deleted_at is null join crm.role_permission rp on rp.role_id = r.id and rp.deleted_at is null join crm.permission p on p.id = rp.permission_id and p.deleted_at is null
    where sr.staff_id = v_me and sr.active and sr.deleted_at is null and p.code in ('line.view', 'lead.view', 'appointment.view', 'opd.view', 'order.view', 'case.view', 'cashless.view', 'bed.view', 'ot.view', 'followup.view', 'financial.view', 'contact.view'))
  select s.stop, array_agg(distinct c.id) from (values ('enquiry', 'lead.view'), ('appointment', 'appointment.view'), ('opd', 'opd.view'), ('tests', 'order.view'), ('tests', 'opd.view'), ('surgery', 'case.view'), ('insurance', 'cashless.view'), ('bed', 'bed.view'), ('theatre', 'ot.view'), ('home', 'bed.view'), ('followup', 'followup.view'),
      ('money', 'financial.view'), ('contact', 'contact.view'), ('enquiry', 'line.view'), ('appointment', 'line.view'), ('opd', 'line.view'), ('tests', 'line.view'), ('surgery', 'line.view'), ('insurance', 'line.view'), ('bed', 'line.view'), ('theatre', 'line.view'), ('home', 'line.view'), ('followup', 'line.view')) s(stop, perm)
  join mine m on m.code = s.perm join crm.centre c on c.deleted_at is null and c.active and (m.centre_id is null or m.centre_id = c.id) and (p_centre is null or c.id = p_centre) group by 1;
end $function$;

-- The own roles are read once as well: has_role() asked the database again for every piece of work that a person has taken.
select crm_private.put_in('crm_private.my_tasks(uuid,uuid)', 'me as materialized', array[
  $a$with me as (select crm_private.current_staff_id() as id)$a$, $b$with me as materialized (select crm_private.current_staff_id() as id), mr as materialized (select sr.role_id, sr.centre_id from me join crm.staff_role sr on sr.staff_id = me.id and sr.active and sr.deleted_at is null)$b$,
  $a$not crm_private.has_role(k.owner_role_id, k.centre_id)$a$, $b$not exists (select 1 from mr where mr.role_id = k.owner_role_id and (mr.centre_id is null or mr.centre_id = k.centre_id))$b$]);

-- The red lines for work that is known already: `p_tasks` is what stands on the list of the desk now or was sent up to it.
create or replace function crm_private.alerts_of(p_tasks uuid[], p_centre uuid)
returns jsonb language sql stable security definer set search_path to '' as $function$
  select coalesce(jsonb_agg(z.j order by z.at), '[]'::jsonb) from (
    select coalesce(e.expected_at, k.due_at) as at, jsonb_build_object('id', k.id, 'code', tt.code, 'title', k.title, 'name', p.full_name, 'ticket', crm_private.ticket_of(p.id), 'at', coalesce(e.expected_at, k.due_at), 'late', k.due_at < now(), 'sid', e.id, 'practice', p.is_training) as j
    from crm.task k join crm.task_type tt on tt.id = k.task_type_id and tt.interrupts join crm.person p on p.id = k.person_id left join crm.emergency_coming e on e.id = k.subject_id and tt.code = 'EMERGENCY_COMING'
    where k.status = 'open' and k.deleted_at is null and (k.id = any (p_tasks)
      -- An emergency on the way counts for everybody who may give a bed there, not only for the admission desk.
      or (tt.code = 'EMERGENCY_COMING' and k.centre_id = any ((select crm_private.my_centres('admission.manage', p_centre))::uuid[])))
    order by 1 limit 20) z
$function$;
create or replace function crm_private.alerts(p_role uuid, p_centre uuid)
returns jsonb language sql stable security definer set search_path to '' as $function$
  select crm_private.alerts_of(array(select m.id from crm_private.my_tasks(p_role, p_centre) m where m.tab in ('now', 'up') and m.own), p_centre)
$function$;

select crm_private.put_in('crm_private.pulse(uuid,uuid)', 'crm_private.alerts_of', array[
  $a$  t as materialized (select m.tab, m.own,$a$, $b$  mt as materialized (select * from crm_private.my_tasks(p_role, p_centre)),
  t as materialized (select m.tab, m.own,$b$,
  $a$from crm_private.my_tasks(p_role, p_centre) m join crm.task k$a$, $b$from mt m join crm.task k$b$,
  $a$from crm.line_row r join st on st.stop = r.stop and r.centre_id = any (st.centres) where r.open$a$, $b$from st cross join lateral unnest(st.centres) c0(id) join crm.line_row r on r.stop = st.stop and r.centre_id = c0.id where r.open$b$,
  $a$'alerts', crm_private.alerts(p_role, p_centre)$a$, $b$'alerts', crm_private.alerts_of(array(select m.id from mt m where m.tab in ('now', 'up') and m.own), p_centre)$b$]);

-- Who is signed in, with roles and rights: asked at the opening of every page. It gives only what belongs to the person who asks.
create or replace function crm_private.my_session()
returns jsonb language plpgsql stable security definer set search_path to '' as $function$
declare v_me uuid := crm_private.current_staff_id();
begin
  if v_me is null then return null; end if;
  return (select jsonb_build_object('staff_id', s.id, 'full_name', s.full_name, 'preferred_language', s.preferred_language, 'home_centre_id', s.centre_id,
    'roles', coalesce((select jsonb_agg(jsonb_build_object('staff_role_id', sr.id, 'role_id', r.id, 'role_code', r.code, 'role_name', r.name, 'scope', r.scope, 'centre_id', sr.centre_id, 'centre_name', c.name, 'team_id', sr.team_id) order by r.display_order, c.name)
      from crm.staff_role sr join crm.role r on r.id = sr.role_id left join crm.centre c on c.id = sr.centre_id where sr.staff_id = v_me and sr.active and sr.deleted_at is null), '[]'::jsonb),
    'permissions', to_jsonb(coalesce((select array_agg(distinct p.code) from crm.staff_role sr join crm.role r on r.id = sr.role_id and r.active and r.deleted_at is null join crm.role_permission rp on rp.role_id = r.id and rp.deleted_at is null join crm.permission p on p.id = rp.permission_id and p.deleted_at is null
      where sr.staff_id = v_me and sr.active and sr.deleted_at is null), '{}')),
    'consultant_id', (select c.id from crm.consultant c where c.staff_id = v_me and c.active and c.deleted_at is null limit 1)) from crm.staff s where s.id = v_me);
end $function$;
create or replace function crm.my_session()
returns jsonb language sql stable set search_path to '' as $function$ select crm_private.my_session() $function$;

revoke all on function crm_private.alerts_of(uuid[], uuid) from public, anon, authenticated;
revoke all on function crm_private.my_session() from public, anon;
grant execute on function crm_private.my_session() to authenticated, service_role;
grant execute on function crm_private.alerts_of(uuid[], uuid) to service_role;
