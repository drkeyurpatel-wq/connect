-- The enquiry list and one enquiry in one call each, and stage names a new agent understands.
-- Touches nothing in public. Rollback: revoke execute on the new functions; the stage names can be changed back in Settings.
-- The list of enquiries in one call: who still has to be called, who is booked, everyone open, and the ones closed in the last 60 days.
create or replace function crm_private.leads_board(p_centre uuid, p_tab text, p_speciality uuid default null, p_source uuid default null, p_from date default null, p_to date default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_centres uuid[] := crm_private.my_centres('lead.view', p_centre); v_me uuid := crm_private.current_staff_id(); v_many boolean; v jsonb; v_people uuid[]; v_tab text := case when p_tab in ('call', 'booked', 'nobody', 'open', 'closed') then p_tab else 'call' end;
begin
  if array_length(v_centres, 1) is null then raise exception 'You are not allowed to see enquiries' using errcode = 'insufficient_privilege'; end if;
  v_many := array_length(v_centres, 1) > 1;
  with l as materialized (
    select x.* from crm.lead x where x.centre_id = any (v_centres) and x.deleted_at is null and (x.closed_at is null or (v_tab = 'closed' and x.closed_at > now() - interval '60 days'))
      and (p_speciality is null or x.speciality_id = p_speciality) and (p_source is null or x.source_id = p_source) and (p_from is null or x.created_at >= p_from::timestamp at time zone 'Asia/Kolkata') and (p_to is null or x.created_at < (p_to + 1)::timestamp at time zone 'Asia/Kolkata')
  ), k as materialized (
    select l.id as lead_id, t.id, tt.code, t.due_at, t.attempts, t.owner_staff_id from l join lateral (select * from crm.task z where z.subject_type = 'lead' and z.subject_id = l.id and z.status = 'open' and z.deleted_at is null order by z.due_at limit 1) t on true join crm.task_type tt on tt.id = t.task_type_id where l.closed_at is null
  ), a as materialized (
    select l.id as lead_id, x.id, x.slot_start, x.doctor from l join lateral (select ap.id, ap.slot_start, co.full_name as doctor from crm.appointment ap left join crm.consultant co on co.id = ap.consultant_id where ap.lead_id = l.id and ap.status = 'booked' and ap.deleted_at is null order by ap.slot_start desc limit 1) x on true where l.closed_at is null
  ), p as (
    select l.*, k.id as task_id, k.code as task_code, k.due_at, k.attempts as tried, a.id as appt_id, a.slot_start, a.doctor from l left join k on k.lead_id = l.id left join a on a.lead_id = l.id
    where case v_tab when 'call' then k.id is not null when 'booked' then l.closed_at is null and a.id is not null when 'nobody' then l.closed_at is null and l.owner_staff_id is null when 'open' then l.closed_at is null else l.closed_at is not null end
  ), r as (
    select row_number() over (order by case when v_tab = 'closed' then p.closed_at end desc nulls last, p.due_at nulls last, p.slot_start nulls last, p.created_at desc) as n, p.* from p order by 1 limit 200
  )
  select jsonb_build_object('counts', jsonb_build_object('call', jsonb_build_object('n', (select count(*) from k), 'late', (select count(*) from k where k.due_at < now())), 'booked', jsonb_build_object('n', (select count(*) from a)), 'nobody', jsonb_build_object('n', (select count(*) from l where l.closed_at is null and l.owner_staff_id is null)), 'open', jsonb_build_object('n', (select count(*) from l where l.closed_at is null))),
    'rows', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'person_id', r.person_id, 'name', pe.full_name, 'h1', pe.health1_id, 'age', crm_private.age_of(pe.date_of_birth), 'sex', pe.gender, 'practice', r.is_training, 'since', r.created_at, 'source', s.name, 'speciality', sp.name, 'concern', r.concern_text, 'centre', case when v_many then c.name end,
        'owner', o.full_name, 'mine', coalesce(r.owner_staff_id = v_me, false), 'stage', st.name, 'stage_code', st.code, 'called', r.first_response_at is not null, 'closed_at', r.closed_at, 'reason', lr.name, 'until', r.deferred_until,
        'task_id', case when r.task_id is not null and crm_private.can_work_task(r.task_id) then r.task_id end, 'due_at', r.due_at, 'tried', greatest(coalesce(r.tried, 0), coalesce(r.attempts, 0)), 'appt_id', r.appt_id, 'appt_at', r.slot_start, 'doctor', r.doctor) order by r.n)
      from r join crm.person pe on pe.id = r.person_id join crm.source s on s.id = r.source_id join crm.centre c on c.id = r.centre_id left join crm.speciality sp on sp.id = r.speciality_id left join crm.staff o on o.id = r.owner_staff_id left join crm.lost_reason lr on lr.id = r.lost_reason_id
        left join lateral (select ji.stage_id from crm.journey_instance ji where ji.subject_type = 'lead' and ji.subject_id = r.id and ji.deleted_at is null order by ji.started_at desc limit 1) j on true left join crm.stage st on st.id = j.stage_id), '[]'::jsonb))
  into v;
  select array_agg(distinct (e ->> 'person_id')::uuid) into v_people from jsonb_array_elements(v -> 'rows') e;
  perform crm_private.log_list('enquiries', v_people, p_centre);
  return v;
end $$;

-- One enquiry in one call: who, about what, from where, the call that waits, what was said before, and what may be done.
create or replace function crm_private.lead_page(p_lead uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare l crm.lead; pe crm.person; st crm.stage; v_work boolean; v_assign boolean;
begin
  select * into l from crm.lead where id = p_lead and deleted_at is null;
  if l.id is null or not crm_private.can('lead.view', l.centre_id) then return null; end if;
  select * into pe from crm.person where id = l.person_id;
  select s.* into st from crm.journey_instance ji join crm.stage s on s.id = ji.stage_id where ji.subject_type = 'lead' and ji.subject_id = l.id and ji.deleted_at is null order by ji.started_at desc limit 1;
  v_work := l.closed_at is null and crm_private.can('lead.work', l.centre_id); v_assign := l.closed_at is null and crm_private.can('lead.assign', l.centre_id);
  perform crm_private.log_list('enquiry', array[l.person_id], l.centre_id);
  return jsonb_build_object(
    'lead', jsonb_build_object('id', l.id, 'centre_id', l.centre_id, 'centre', (select c.name from crm.centre c where c.id = l.centre_id), 'person_id', pe.id, 'name', pe.full_name, 'h1', pe.health1_id, 'age', crm_private.age_of(pe.date_of_birth), 'sex', pe.gender, 'language', coalesce(l.preferred_language, pe.preferred_language),
      'mobile', case when crm_private.can('contact.view', l.centre_id) then crm_private.mobiles_of(pe.id) ->> 0 end, 'practice', l.is_training, 'since', l.created_at, 'source', (select s.name from crm.source s where s.id = l.source_id), 'campaign', (select c.name from crm.campaign c where c.id = l.campaign_id), 'speciality', (select s.name from crm.speciality s where s.id = l.speciality_id),
      'speciality_id', l.speciality_id, 'need', l.concern_type, 'concern', l.concern_text, 'payer', l.payer_type, 'city', coalesce(l.city, pe.city), 'owner_id', l.owner_staff_id, 'owner', (select s.full_name from crm.staff s where s.id = l.owner_staff_id), 'stage', st.name, 'stage_code', st.code, 'tried', l.attempts,
      'first_minutes', case when l.first_response_at is not null then round(extract(epoch from l.first_response_at - l.created_at) / 60) end, 'closed_at', l.closed_at, 'reason', (select r.name from crm.lost_reason r where r.id = l.lost_reason_id), 'until', l.deferred_until, 'close_note', l.close_note),
    'call', (select jsonb_build_object('id', t.id, 'code', tt.code, 'name', tt.name, 'due_at', t.due_at, 'attempts', t.attempts, 'mine', crm_private.can_work_task(t.id), 'desk', r.name, 'staff', s.full_name) from crm.task t join crm.task_type tt on tt.id = t.task_type_id join crm.role r on r.id = t.owner_role_id left join crm.staff s on s.id = t.owner_staff_id
      where t.subject_type = 'lead' and t.subject_id = l.id and t.status = 'open' and t.deleted_at is null order by t.due_at limit 1),
    'appts', coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'at', x.slot_start, 'status', x.status, 'doctor', co.full_name, 'type', ty.name) order by x.slot_start desc) from crm.appointment x left join crm.consultant co on co.id = x.consultant_id left join crm.appointment_type ty on ty.id = x.appointment_type_id where x.lead_id = l.id and x.deleted_at is null), '[]'::jsonb),
    'calls', coalesce((select jsonb_agg(jsonb_build_object('at', x.at, 'what', x.what, 'note', x.note, 'by', x.by) order by x.at desc) from (select y.started_at as at, y.disposition_code as what, y.note, s.full_name as by from crm.call y left join crm.staff s on s.id = y.staff_id where y.lead_id = l.id and y.deleted_at is null order by y.started_at desc limit 30) x), '[]'::jsonb),
    'touches', coalesce((select jsonb_agg(jsonb_build_object('at', x.occurred_at, 'source', s.name, 'campaign', coalesce(c.name, x.utm_campaign)) order by x.occurred_at desc) from crm.touch x left join crm.source s on s.id = x.source_id left join crm.campaign c on c.id = x.campaign_id where x.lead_id = l.id and x.deleted_at is null), '[]'::jsonb),
    'reasons', case when v_work then (select coalesce(jsonb_agg(jsonb_build_object('code', r.code, 'name', r.name, 'needs_date', r.needs_date) order by r.display_order), '[]'::jsonb) from crm.lost_reason r where r.applies_to = 'lead' and r.active and r.deleted_at is null) else '[]'::jsonb end,
    'staff', case when v_assign then (select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'name', s.full_name) order by s.full_name), '[]'::jsonb) from crm.staff s where s.active and s.deleted_at is null and exists (select 1 from crm.staff_role sr join crm.role_permission rp on rp.role_id = sr.role_id join crm.permission p on p.id = rp.permission_id
        where sr.staff_id = s.id and sr.active and sr.deleted_at is null and p.code = 'lead.work' and (sr.centre_id is null or sr.centre_id = l.centre_id))) else '[]'::jsonb end,
    'can', jsonb_build_object('work', v_work, 'assign', v_assign, 'book', l.closed_at is null and crm_private.can('appointment.manage', l.centre_id)));
end $$;

create or replace function crm.leads_board(p_centre uuid, p_tab text, p_speciality uuid default null, p_source uuid default null, p_from date default null, p_to date default null) returns jsonb language sql set search_path = '' as $$ select crm_private.leads_board(p_centre, p_tab, p_speciality, p_source, p_from, p_to) $$;
create or replace function crm.lead_page(p_lead uuid) returns jsonb language sql set search_path = '' as $$ select crm_private.lead_page(p_lead) $$;
revoke execute on function crm.leads_board(uuid, text, uuid, uuid, date, date), crm.lead_page(uuid), crm_private.leads_board(uuid, text, uuid, uuid, date, date), crm_private.lead_page(uuid) from public, anon;
grant execute on function crm.leads_board(uuid, text, uuid, uuid, date, date), crm.lead_page(uuid), crm_private.leads_board(uuid, text, uuid, uuid, date, date), crm_private.lead_page(uuid) to authenticated, service_role;

-- Stage names a new agent understands. Only where the name is still the first one; a name changed in Settings stays.
update crm.stage s set name = x.word from (values ('ATTEMPTED', 'Attempted', 'Called, not reached'), ('CONTACTED', 'Contacted', 'Spoke to them'), ('VISIT_DONE', 'Visit done', 'Came to OPD'), ('ADMISSION_ADVISED', 'Admission advised', 'Advised surgery or admission')) x(code, old, word), crm.journey_definition j
where j.id = s.journey_definition_id and j.subject_type = 'lead' and s.code = x.code and s.name = x.old;
