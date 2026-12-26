-- 0186: the shift handover says everything the next shift needs, and keeping a bed shows the day it is for.
--   1. handover: one row for each patient in bed: day of the stay, plan, flags, operation, tests that are waiting, the insurer, other doctors who were asked, and open work with its desk. One read
--      instead of three, and no list of work that is cut at 1,000 rows.
--   2. bed_keep_page also says which beds become free before the patient comes, and how many others come that day for the same kind of room.
-- Touches nothing in public. Changes no table.
-- Rollback: revoke execute on crm.handover(uuid), crm_private.handover(uuid); bed_keep_page as it stands in 0141.

create or replace function crm_private.handover(p_centre uuid) returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare v_at uuid[] := crm_private.my_centres('bed.view', p_centre); v_own uuid := crm_private.own_consultant_id(); v_tests uuid[] := crm_private.centres_with('order.view'); v_today date := crm_private.today_ist(); v jsonb;
begin
  if cardinality(v_at) = 0 then return null; end if;
  with a as materialized (
    select a.id, a.centre_id, a.person_id, a.consultant_id, a.admission_case_id, a.admission_type, a.admitted_at, a.expected_discharge_on as goes, a.payer_type, b.code as bed, w.id as ward_id, w.name as ward, w.display_order as ward_order, c.procedure_text as what, c.expected_stay_days as days,
        v_today - (a.admitted_at at time zone 'Asia/Kolkata')::date + 1 as day, p.full_name, p.health1_id, p.date_of_birth, p.gender
      from crm.admission a join crm.person p on p.id = a.person_id left join crm.bed b on b.id = a.current_bed_id left join crm.ward w on w.id = b.ward_id left join crm.admission_case c on c.id = a.admission_case_id
      where a.status = 'admitted' and a.deleted_at is null and a.centre_id = any (v_at) and (v_own is null or a.consultant_id = v_own)),
  r as (select a.*, jsonb_build_object('id', a.id, 'person', a.person_id, 'name', a.full_name, 'h1', a.health1_id, 'age', crm_private.age_of(a.date_of_birth), 'sex', a.gender, 'bed', a.bed, 'ward_id', a.ward_id, 'ward', a.ward, 'day', a.day, 'days', a.days, 'goes', a.goes, 'what', a.what, 'emergency', a.admission_type = 'emergency',
      'doctor', (select co.full_name from crm.consultant co where co.id = a.consultant_id), 'plan', (select d.plan_text from crm.daily_plan d where d.admission_id = a.id and d.plan_date = v_today and d.deleted_at is null order by d.created_at desc limit 1),
      'flags', (select coalesce(jsonb_agg(ft.name order by ft.display_order), '[]'::jsonb) from crm.flag f join crm.flag_type ft on ft.id = f.flag_type_id where f.admission_id = a.id and f.cleared_at is null and f.deleted_at is null),
      'operation', (select jsonb_build_object('at', o.slot_start, 'theatre', t.name, 'status', o.status, 'what', o.procedure_text) from crm.ot_booking o join crm.theatre t on t.id = o.theatre_id where o.admission_id = a.id and o.deleted_at is null and (o.status not in ('out', 'cancelled') or (o.status = 'out' and (o.out_at at time zone 'Asia/Kolkata')::date >= v_today - 1)) order by o.status = 'out', o.slot_start limit 1),
      'tests', case when a.centre_id = any (v_tests) then (select coalesce(jsonb_agg(jsonb_build_object('name', q.test_name, 'status', q.status, 'critical', q.is_critical) order by q.is_critical desc nulls last, q.created_at), '[]'::jsonb) from (select x.* from crm.care_order x where x.admission_id = a.id and x.status in ('advised', 'ordered', 'taken', 'reported') and x.deleted_at is null order by x.is_critical desc nulls last, x.created_at limit 6) q) else '[]'::jsonb end,
      'asked', (select coalesce(jsonb_agg(sp.name order by sp.name), '[]'::jsonb) from crm.cross_consult cc join crm.speciality sp on sp.id = cc.to_speciality_id where cc.admission_id = a.id and cc.status = 'open' and cc.deleted_at is null),
      'insurer', (select jsonb_build_object('kind', i.kind, 'status', i.status) from crm.insurance_request i where i.admission_id = a.id and i.status in ('to_send', 'sent', 'query', 'refused') and i.deleted_at is null order by i.created_at desc limit 1),
      'leaving', exists (select 1 from crm.discharge_case d where d.admission_id = a.id and d.status = 'in_progress' and d.deleted_at is null),
      'work', (select coalesce(jsonb_agg(jsonb_build_object('title', k.title, 'desk', k.desk, 'late', k.late) order by k.late desc, k.due_at nulls last), '[]'::jsonb) from (
          select k.title, ro.name as desk, k.due_at, coalesce(k.due_at < now(), false) as late from crm.task k join crm.task_type tt on tt.id = k.task_type_id left join crm.role ro on ro.id = k.owner_role_id
            where k.person_id = a.person_id and k.status = 'open' and k.deleted_at is null and tt.code not in ('CHECKLIST_ITEM', 'DIAGNOSTIC_ORDER', 'CROSS_CONSULT', 'CASHLESS_SEND', 'CASHLESS_CHASE', 'CASHLESS_QUERY') order by coalesce(k.due_at < now(), false) desc, k.due_at nulls last limit 8) k)) as j from a)
  select jsonb_build_object('at', now(), 'rows', coalesce((select jsonb_agg(r.j order by r.ward_order nulls last, r.ward, r.bed) from r), '[]'::jsonb),
      'wards', coalesce((select jsonb_agg(jsonb_build_object('id', z.ward_id, 'name', z.ward, 'n', z.n) order by z.o, z.ward) from (select r.ward_id, r.ward, min(r.ward_order) as o, count(*) as n from r where r.ward_id is not null group by 1, 2) z), '[]'::jsonb)) into v;
  perform crm_private.log_list('handover', (select array_agg(a.person_id) from crm.admission a where a.status = 'admitted' and a.deleted_at is null and a.centre_id = any (v_at) and (v_own is null or a.consultant_id = v_own)), p_centre);
  return v;
end $$;
create or replace function crm.handover(p_centre uuid default null) returns jsonb language sql volatile security invoker set search_path = '' as $$ select crm_private.handover(p_centre) $$;
revoke execute on function crm_private.handover(uuid), crm.handover(uuid) from public, anon;
grant execute on function crm_private.handover(uuid), crm.handover(uuid) to authenticated, service_role;

create or replace function crm_private.bed_keep_page(p_case uuid) returns jsonb language plpgsql security definer set search_path = '' as $$
declare k record; v jsonb;
begin
  select c.id, c.centre_id, c.person_id, c.planned_admission_on, c.room_type, c.closed_at, c.payer_type, c.expected_stay_days, p.full_name, p.health1_id, p.is_training, coalesce(pr.name, c.procedure_text) as what, co.full_name as doctor into k
    from crm.admission_case c join crm.person p on p.id = c.person_id and p.deleted_at is null left join crm.procedure pr on pr.id = c.procedure_id left join crm.consultant co on co.id = c.consultant_id where c.id = p_case and c.deleted_at is null;
  if k.id is null or not crm_private.can_for('bed.manage', k.centre_id, k.person_id) then return null; end if;
  perform crm_private.log_list('bed_keep', array[k.person_id], k.centre_id);
  select jsonb_build_object('id', k.id, 'person', k.person_id, 'name', k.full_name, 'h1', k.health1_id, 'practice', k.is_training, 'what', k.what, 'doctor', k.doctor, 'planned', k.planned_admission_on, 'room', k.room_type, 'closed', k.closed_at is not null,
      'head', crm_private.person_head(k.person_id), 'days', k.expected_stay_days, 'payer', k.payer_type, 'operation', (select jsonb_build_object('at', o.slot_start, 'theatre', t.name) from crm.ot_booking o join crm.theatre t on t.id = o.theatre_id where o.admission_case_id = k.id and o.status = 'booked' and o.deleted_at is null order by o.slot_start limit 1),
      'kept', (select jsonb_build_object('id', b.id, 'code', b.code, 'ward', w.name) from crm.bed b join crm.ward w on w.id = b.ward_id where b.reserved_case_id = k.id and b.status = 'reserved' and b.active and b.deleted_at is null limit 1),
      'beds', coalesce((select jsonb_agg(jsonb_build_object('id', b.id, 'code', b.code, 'ward', w.name, 'room', b.room_type) order by (lower(b.room_type) = lower(coalesce(k.room_type, ''))) desc, w.display_order, b.code)
                 from crm.bed b join crm.ward w on w.id = b.ward_id where b.centre_id = k.centre_id and b.status = 'ready' and b.active and b.deleted_at is null and w.active and w.deleted_at is null), '[]'::jsonb),
      -- Beds whose patient goes home before this one comes, and what else is asked for on that day.
      'soon', case when k.planned_admission_on is null then '[]'::jsonb else coalesce((select jsonb_agg(z.j order by z.wanted desc, z.goes, z.code) from (select (lower(b.room_type) = lower(coalesce(k.room_type, ''))) as wanted, a.expected_discharge_on as goes, b.code, jsonb_build_object('id', b.id, 'code', b.code, 'ward', w.name, 'room', b.room_type, 'on', a.expected_discharge_on, 'leaving', exists (select 1 from crm.discharge_case d where d.admission_id = a.id and d.status = 'in_progress' and d.deleted_at is null)) as j
                 from crm.admission a join crm.bed b on b.id = a.current_bed_id join crm.ward w on w.id = b.ward_id where a.centre_id = k.centre_id and a.status = 'admitted' and a.deleted_at is null and w.kind <> 'icu' and a.expected_discharge_on <= k.planned_admission_on order by 1 desc, 2, 3 limit 24) z), '[]'::jsonb) end,
      'same_day', case when k.planned_admission_on is null then null else (select jsonb_build_object('n', count(*), 'same', count(*) filter (where lower(coalesce(c.room_type, '')) = lower(coalesce(k.room_type, ''))), 'kept', count(*) filter (where exists (select 1 from crm.bed b where b.reserved_case_id = c.id and b.status = 'reserved' and b.deleted_at is null)))
                 from crm.admission_case c where c.centre_id = k.centre_id and c.id <> k.id and c.planned_admission_on = k.planned_admission_on and c.closed_at is null and c.deleted_at is null and not exists (select 1 from crm.admission a where a.admission_case_id = c.id and a.deleted_at is null and a.status <> 'cancelled')) end) into v;
  return v;
end $$;

-- 3. The patient's own phone: the code beside the bed and the feedback page, whether they were opened, and what came back.
create or replace function crm_private.stay_links_page(p_admission uuid) returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare a crm.admission; v_ask boolean; v_mark boolean; v jsonb;
begin
  select * into a from crm.admission where id = p_admission and deleted_at is null;
  if a.id is null then return null; end if;
  v_ask := crm_private.can('stay.service', a.centre_id); v_mark := crm_private.can('survey.take', a.centre_id);
  if not (v_ask or v_mark or crm_private.can('bed.view', a.centre_id)) or not crm_private.is_own_patient(a.person_id) then return null; end if;
  perform crm_private.log_list('stay_links', array[a.person_id], a.centre_id);
  select jsonb_build_object('id', a.id, 'status', a.status, 'head', crm_private.person_head(a.person_id), 'practice', a.is_training, 'mobile', case when crm_private.can('contact.view', a.centre_id) then (select m.value #>> '{}' from jsonb_array_elements(to_jsonb(crm_private.mobiles_of(a.person_id))) m limit 1) end,
      'bed', (select b.code from crm.bed b where b.id = a.current_bed_id), 'ward', (select w.name from crm.bed b join crm.ward w on w.id = b.ward_id where b.id = a.current_bed_id), 'doctor', (select d.full_name from crm.consultant d where d.id = a.consultant_id), 'what', (select c.procedure_text from crm.admission_case c where c.id = a.admission_case_id),
      'came', coalesce(a.admitted_at, a.arrived_at), 'day', crm_private.today_ist() - (coalesce(a.admitted_at, a.arrived_at) at time zone 'Asia/Kolkata')::date + 1, 'goes', a.expected_discharge_on, 'left', a.discharged_at, 'may', jsonb_build_object('ask', v_ask and a.status = 'admitted', 'mark', v_mark),
      'links', case when v_ask or v_mark then coalesce((select jsonb_agg(jsonb_build_object('id', l.id, 'purpose', l.purpose, 'moment', l.moment, 'at', l.created_at, 'until', l.expires_at, 'live', l.revoked_at is null and l.expires_at > now(), 'used', l.last_used_at, 'uses', l.uses, 'by', crm_private.staff_name(l.created_by)) order by l.created_at desc)
        from (select x.* from crm.patient_link x where x.admission_id = a.id and x.purpose in ('bedside', 'survey') and x.deleted_at is null order by x.created_at desc limit 20) l), '[]'::jsonb) else '[]'::jsonb end,
      'requests', (select jsonb_build_object('n', count(*), 'open', count(*) filter (where s.status = 'open'), 'last', max(s.created_at)) from crm.service_request s where s.admission_id = a.id and s.raised_via <> 'staff' and s.deleted_at is null),
      'marks', coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'moment', s.moment, 'score', s.score, 'at', s.created_at) order by s.created_at desc) from crm.survey_response s where s.admission_id = a.id and s.deleted_at is null and crm_private.can('survey.view', a.centre_id)), '[]'::jsonb),
      'given', coalesce((select jsonb_agg(distinct s.moment) from crm.survey_response s where s.admission_id = a.id and s.deleted_at is null), '[]'::jsonb)) into v;
  return v;
end $$;
create or replace function crm.stay_links_page(p_admission uuid) returns jsonb language sql volatile security invoker set search_path = '' as $$ select crm_private.stay_links_page(p_admission) $$;
revoke execute on function crm_private.stay_links_page(uuid), crm.stay_links_page(uuid) from public, anon;
grant execute on function crm_private.stay_links_page(uuid), crm.stay_links_page(uuid) to authenticated, service_role;

-- 4. The list of papers says who the patient is, when the operation is and which bed is kept, like every other page of one patient.
select crm_private.put_in('crm_private.papers_page(uuid)', '''head'', crm_private.person_head(c.person_id)', array[
  $f$    'papers', crm_private.case_papers(c.id),$f$,
  $t$    'head', crm_private.person_head(c.person_id), 'operation', (select jsonb_build_object('at', o.slot_start, 'theatre', t.name) from crm.ot_booking o join crm.theatre t on t.id = o.theatre_id where o.admission_case_id = c.id and o.status = 'booked' and o.deleted_at is null order by o.slot_start limit 1),
    'bed', (select b.code from crm.bed b where b.reserved_case_id = c.id and b.status = 'reserved' and b.deleted_at is null limit 1),
    'papers', crm_private.case_papers(c.id),$t$]);
