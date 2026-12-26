-- 0183: the grievance desk and the page of one grievance.
--   1. grievance_desk: what the screen "Record a grievance" needs, in one call: the hospitals of the desk, who may look into it, and the time limits as they stand in Settings.
--   2. grievance_take: records it and, when the complainant was told at once who looks into it and by when, acknowledges it in the same step. Both or nothing.
--      A patient who is in a bed: the grievance belongs to that stay unless the desk says otherwise.
--   3. grievance_page: one grievance with the patient behind it, what the same patient said before, and what was found when the same kind came up at this hospital.
--   4. The chart of a patient shows an open grievance of the register, and grievances stand in the history.
-- Touches nothing in public. Changes no table.
-- Rollback: revoke execute on crm.grievance_desk(uuid), crm.grievance_take(jsonb), crm.grievance_page(uuid); the older functions grievance_add and grievance_step stay as they are.

create or replace function crm_private.grievance_limits() returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('ack', (select sp.target_minutes from crm.task_type tt join crm.sla_policy sp on sp.id = tt.sla_policy_id where tt.code = 'GRIEVANCE_ACK'))
    || (select coalesce(jsonb_object_agg(x.s, sp.target_minutes), '{}'::jsonb) from (values ('minor'), ('major'), ('critical')) x(s) join crm.task_type tt on tt.code = crm_private.grievance_resolve_code(x.s) join crm.sla_policy sp on sp.id = tt.sla_policy_id) $$;

create or replace function crm_private.grievance_desk(p_centre uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_may uuid[] := (select crm_private.centres_with('grievance.manage'))::uuid[]; v_c uuid;
begin
  if coalesce(cardinality(v_may), 0) = 0 then raise exception 'You are not allowed to record grievances' using errcode = 'insufficient_privilege'; end if;
  v_c := case when p_centre = any (v_may) then p_centre else (select c.id from crm.centre c where c.id = any (v_may) and c.active and c.deleted_at is null order by c.display_order, c.name limit 1) end;
  return jsonb_build_object('at', now(), 'centre', v_c, 'me', crm_private.current_staff_id(), 'limits', crm_private.grievance_limits(),
    'hospitals', (select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name) order by c.display_order, c.name), '[]'::jsonb) from crm.centre c where c.id = any (v_may) and c.active and c.deleted_at is null),
    'people', (select coalesce(jsonb_agg(jsonb_build_object('id', x.staff_id, 'name', x.full_name, 'roles', x.role_names) order by x.full_name), '[]'::jsonb) from crm_private.grievance_people(v_c) x));
end $$;

create or replace function crm_private.grievance_take(p jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_id uuid; v_p uuid := nullif(p ->> 'person_id', '')::uuid; v_c uuid := nullif(p ->> 'centre_id', '')::uuid; v_stay uuid; g crm.grievance;
begin
  if v_p is not null and not crm_private.is_own_patient(v_p) then raise exception 'Patient not found' using errcode = 'check_violation'; end if;
  if v_p is not null and coalesce((p ->> 'stay')::boolean, true) then
    select a.id into v_stay from crm.admission a where a.person_id = v_p and a.status = 'admitted' and a.deleted_at is null and (v_c is null or a.centre_id = v_c) order by a.admitted_at desc limit 1;
  end if;
  v_id := crm_private.grievance_add(p || jsonb_build_object('admission_id', v_stay));
  -- Told at once: who looks into it, and by when.
  if coalesce((p ->> 'told')::boolean, false) then perform crm_private.grievance_step(v_id, 'acknowledge', jsonb_build_object('owner_staff_id', p ->> 'owner_staff_id', 'severity', p ->> 'severity')); end if;
  select * into g from crm.grievance where id = v_id;
  return jsonb_build_object('id', g.id, 'ref', g.ref_no, 'status', g.status, 'target_at', g.target_at, 'person_id', g.person_id);
end $$;

create or replace function crm_private.grievance_page(p_id uuid) returns jsonb language plpgsql security definer set search_path = '' as $$
declare g crm.grievance; pe crm.person; v_name jsonb; v_manage boolean; v_contact boolean;
begin
  select * into g from crm.grievance where id = p_id and deleted_at is null;
  if g.id is null or not crm_private.can('grievance.view', g.centre_id) or (crm_private.own_consultant_id() is not null and (g.person_id is null or not crm_private.is_own_patient(g.person_id))) then return null; end if;
  if g.person_id is not null then select * into pe from crm.person where id = g.person_id and deleted_at is null; perform crm_private.log_list('grievance', array[g.person_id], g.centre_id); end if;
  v_manage := crm_private.can('grievance.manage', g.centre_id); v_contact := crm_private.can('contact.view', g.centre_id);
  select jsonb_object_agg(s.id, s.full_name) into v_name from crm.staff s where s.id in (g.created_by, g.acknowledged_by, g.owner_staff_id, g.resolved_by, g.reviewed_by);
  return jsonb_build_object('at', now(), 'manage', v_manage, 'close', crm_private.can('grievance.close', g.centre_id), 'me', crm_private.current_staff_id(), 'limits', crm_private.grievance_limits(),
    'g', jsonb_build_object('id', g.id, 'ref', g.ref_no, 'centre_id', g.centre_id, 'centre', (select c.name from crm.centre c where c.id = g.centre_id), 'channel', g.channel, 'category', g.category, 'severity', g.severity, 'detail', g.detail, 'status', g.status,
      'who', g.complainant_name, 'phone', coalesce(g.complainant_phone, case when v_contact and pe.id is not null then crm_private.mobiles_of(pe.id) ->> 0 end), 'relation', g.complainant_relation, 'stay', g.admission_id, 'ward', g.complaint_id is not null,
      'received_at', g.received_at, 'received_by', v_name ->> g.created_by::text, 'ack_at', g.acknowledged_at, 'ack_by', v_name ->> g.acknowledged_by::text, 'ack_due', g.received_at + make_interval(mins => (crm_private.grievance_limits() ->> 'ack')::int),
      'owner_id', g.owner_staff_id, 'owner', v_name ->> g.owner_staff_id::text, 'target_at', g.target_at, 'cause', g.root_cause, 'fix', g.corrective_action, 'prevent', g.preventive_action, 'outcome', g.resolution_note,
      'resolved_at', g.resolved_at, 'resolved_by', v_name ->> g.resolved_by::text, 'informed', g.complainant_informed, 'satisfied', g.complainant_satisfied, 'reviewed_at', g.reviewed_at, 'reviewed_by', v_name ->> g.reviewed_by::text, 'review_note', g.review_note),
    'person', case when pe.id is not null then crm_private.person_head(pe.id) || jsonb_build_object('here', crm_private.here_of(pe.id, g.centre_id), 'practice', pe.is_training, 'died_on', pe.died_on) end,
    'people', case when v_manage and g.status in ('open', 'acknowledged', 'investigating') then (select coalesce(jsonb_agg(jsonb_build_object('id', x.staff_id, 'name', x.full_name, 'roles', x.role_names) order by x.full_name), '[]'::jsonb) from crm_private.grievance_people(g.centre_id) x) else '[]'::jsonb end,
    'open', case when pe.id is not null then coalesce(crm_private.patient_aside(pe.id, g.centre_id) -> 'open', '[]'::jsonb) else '[]'::jsonb end,
    -- What the same patient, or the same number, said before.
    'before', (select coalesce(jsonb_agg(z.j order by z.received_at desc), '[]'::jsonb) from (select b.received_at, jsonb_build_object('id', b.id, 'ref', b.ref_no, 'category', b.category, 'severity', b.severity, 'status', b.status, 'at', b.received_at, 'detail', left(b.detail, 160)) as j
        from crm.grievance b where b.id <> g.id and b.deleted_at is null and crm_private.can('grievance.view', b.centre_id) and ((g.person_id is not null and b.person_id = g.person_id) or (g.person_id is null and g.complainant_phone is not null and right(regexp_replace(b.complainant_phone, '[^0-9]', '', 'g'), 10) = right(regexp_replace(g.complainant_phone, '[^0-9]', '', 'g'), 10)))
        order by b.received_at desc limit 5) z),
    -- The same kind at this hospital: how often in 90 days, and what was found the last times.
    'same', jsonb_build_object('n', (select count(*) from crm.grievance s where s.centre_id = g.centre_id and s.category = g.category and s.deleted_at is null and s.received_at > now() - interval '90 days'),
      'open', (select count(*) from crm.grievance s where s.centre_id = g.centre_id and s.category = g.category and s.deleted_at is null and s.id <> g.id and s.status in ('open', 'acknowledged', 'investigating')),
      'found', (select coalesce(jsonb_agg(z.j order by z.resolved_at desc), '[]'::jsonb) from (select s.resolved_at, jsonb_build_object('id', s.id, 'ref', s.ref_no, 'at', s.resolved_at, 'cause', left(s.root_cause, 200), 'prevent', left(s.preventive_action, 200)) as j
        from crm.grievance s where s.centre_id = g.centre_id and s.category = g.category and s.deleted_at is null and s.id <> g.id and s.resolved_at is not null and nullif(btrim(s.root_cause), '') is not null order by s.resolved_at desc limit 3) z)));
end $$;

create or replace function crm.grievance_desk(p_centre uuid default null) returns jsonb language sql stable security invoker set search_path = '' as $$ select crm_private.grievance_desk(p_centre) $$;
create or replace function crm.grievance_take(p jsonb) returns jsonb language sql security invoker set search_path = '' as $$ select crm_private.grievance_take(p) $$;
create or replace function crm.grievance_page(p_id uuid) returns jsonb language sql security invoker set search_path = '' as $$ select crm_private.grievance_page(p_id) $$;
revoke execute on function crm_private.grievance_limits(), crm_private.grievance_desk(uuid), crm.grievance_desk(uuid), crm_private.grievance_take(jsonb), crm.grievance_take(jsonb), crm_private.grievance_page(uuid), crm.grievance_page(uuid) from public, anon;
revoke execute on function crm_private.grievance_limits() from authenticated;
grant execute on function crm_private.grievance_desk(uuid), crm.grievance_desk(uuid), crm_private.grievance_take(jsonb), crm.grievance_take(jsonb), crm_private.grievance_page(uuid), crm.grievance_page(uuid) to authenticated, service_role;

-- 4. On the chart: everybody who may read grievances sees that one is open, before they speak to the patient. Until now only complaints raised on the ward stood there, not those of the register.
create or replace function crm_private.open_grievance(p_person uuid) returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', z.id, 'what', z.what, 'at', z.at, 'href', z.href) from (
    select g.id, g.category as what, g.received_at as at, '/grievances/' || g.id as href from crm.grievance g where g.person_id = p_person and g.deleted_at is null and g.status in ('open', 'acknowledged', 'investigating') and crm_private.can('grievance.view', g.centre_id)
    union all select c.id, c.department, c.created_at, '/complaints/' || c.id from crm.complaint c where c.person_id = p_person and c.deleted_at is null and c.closed_at is null and crm_private.can('grievance.view', c.centre_id) and not exists (select 1 from crm.grievance g where g.complaint_id = c.id and g.deleted_at is null)) z order by z.at desc limit 1 $$;
revoke execute on function crm_private.open_grievance(uuid) from public, anon, authenticated;
select crm_private.put_in('crm_private.chart(uuid)', 'open_grievance', array[
E'''complaint'', (select jsonb_build_object(''id'', g.id, ''what'', g.department, ''at'', g.created_at) from crm.complaint g where g.person_id = p_person and g.deleted_at is null and g.closed_at is null and crm_private.can(''grievance.view'', g.centre_id) order by g.created_at desc limit 1),\n', E'''complaint'', crm_private.open_grievance(p_person),\n']);
select crm_private.put_in('crm_private.chart_log(uuid, integer)', 'crm.grievance g', array[
E' from crm.complaint g where g.centre_id = any (v_gr) and g.person_id = p_person and g.deleted_at is null\n', E' from crm.complaint g where g.centre_id = any (v_gr) and g.person_id = p_person and g.deleted_at is null\n    union all select g.received_at, ''complaint'', ''calls'', g.category, g.detail, null, ''/grievances/'' || g.id, case when g.status in (''resolved'', ''closed'') then ''warn'' else ''bad'' end from crm.grievance g where g.centre_id = any (v_gr) and g.person_id = p_person and g.deleted_at is null and g.complaint_id is null\n']);
