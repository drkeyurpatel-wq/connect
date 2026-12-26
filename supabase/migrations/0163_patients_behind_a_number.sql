-- The patients behind a number. Every number of the cockpit, the doctors' table and the reports opens the rows it was counted from: the same
-- conditions, the same days. `of` says which number. Managers read the hospitals they look after, a doctor only the own patients. Amounts only
-- where the reader may see money. Every page of the list and every download is written down in the audit log.
-- Rollback: revoke execute on crm.behind from authenticated; the numbers then stand without a list.
create or replace function crm_private.behind(p jsonb) returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare v_of text := coalesce(p ->> 'of', ''); v_centre uuid := nullif(p ->> 'centre', '')::uuid; v_c uuid[] := crm_private.my_centres('cockpit.view', v_centre); v_m uuid[] := crm_private.my_centres('financial.view', v_centre); d0 date := crm_private.today_ist();
  v_to date := least(coalesce(nullif(p ->> 'to', '')::date, d0), d0); v_from date; t0 timestamptz; t1 timestamptz; v_doc uuid := nullif(p ->> 'doctor', '')::uuid; v_room uuid := nullif(p ->> 'theatre', '')::uuid; v_own boolean := false;
  v_page int := greatest(0, coalesce((p ->> 'page')::int, 0)); v_export boolean := coalesce((p ->> 'export')::boolean, false); v_size int := case when coalesce((p ->> 'export')::boolean, false) then 1000 else 50 end; v_q text := nullif(lower(btrim(coalesce(p ->> 'q', ''))), ''); v jsonb; v_people uuid[];
begin
  if v_doc is not null then
    select c.staff_id = crm_private.current_staff_id() into v_own from crm.consultant c where c.id = v_doc and c.deleted_at is null;
    if v_own then v_c := array(select c.id from crm.centre c where c.active and c.deleted_at is null); v_m := '{}'; elsif not exists (select 1 from crm.consultant c where c.id = v_doc and c.centre_id = any (v_c)) then v_c := '{}'; end if;
  end if;
  if array_length(v_c, 1) is null then raise exception 'You are not allowed to see this list' using errcode = 'insufficient_privilege'; end if;
  if v_export and not crm_private.can_any('export.bulk') then raise exception 'Your role does not include downloads' using errcode = 'insufficient_privilege'; end if;
  v_from := greatest(least(coalesce(nullif(p ->> 'from', '')::date, v_to - 29), v_to), v_to - 366); t0 := v_from::timestamp at time zone 'Asia/Kolkata'; t1 := (v_to + 1)::timestamp at time zone 'Asia/Kolkata';
  with r as materialized (
    select 'lead' as kind, l.id as item, l.person_id as person, l.centre_id, null::uuid as doctor, l.created_at as at, coalesce(l.concern_text, sp.name) as what, so.name as state, null::bigint as money, null::text as said
      from crm.lead l left join crm.speciality sp on sp.id = l.speciality_id left join crm.source so on so.id = l.source_id
      where v_of = 'leads' and v_doc is null and l.centre_id = any (v_c) and l.created_at >= t0 and l.created_at < t1 and l.deleted_at is null and not l.is_training
    union all select 'opd', x.id, x.person_id, x.centre_id, x.consultant_id, coalesce(x.arrived_at, x.visit_date::timestamp at time zone 'Asia/Kolkata'), x.reason, coalesce(oc.name, case when x.visit_date = d0 and x.status <> 'left' then 'In the OPD now' else 'No outcome written' end), null, null
      from crm.opd_visit x left join crm.visit_outcome oc on oc.id = x.outcome_id
      where v_of in ('opd', 'new_patients', 'walk_ins', 'no_outcome') and x.centre_id = any (v_c) and (v_doc is null or x.consultant_id = v_doc) and x.visit_date >= v_from and x.visit_date <= v_to and x.status <> 'cancelled' and x.deleted_at is null and not x.is_training
        and (v_of <> 'walk_ins' or x.is_walk_in) and (v_of <> 'no_outcome' or (x.outcome_id is null and x.visit_date < d0))
        and (v_of <> 'new_patients' or not exists (select 1 from crm.opd_visit e where e.person_id = x.person_id and e.deleted_at is null and e.status <> 'cancelled' and e.visit_date < x.visit_date))
    union all select 'appointment', a.id, a.person_id, a.centre_id, a.consultant_id, a.slot_start, coalesce(a.note, sp.name), case when a.status = 'no_show' then 'Did not come' else 'Came' end, null, null
      from crm.appointment a left join crm.speciality sp on sp.id = a.speciality_id
      where v_of in ('appointments', 'missed') and a.centre_id = any (v_c) and (v_doc is null or a.consultant_id = v_doc) and a.slot_start >= t0 and a.slot_start < t1 and a.status in ('arrived', 'completed', 'no_show') and (v_of = 'appointments' or a.status = 'no_show') and a.deleted_at is null and not a.is_training
    union all select 'case', k.id, k.person_id, k.centre_id, k.consultant_id, k.advised_at, k.procedure_text, case when ad.at is not null then 'Admitted' when k.closed_at is not null then coalesce(lr.name, 'Lost') else 'Still deciding' end, case when k.centre_id = any (v_m) then k.estimate_amount_paise end, null
      from crm.admission_case k left join crm.lost_reason lr on lr.id = k.lost_reason_id left join lateral (select a.admitted_at as at from crm.admission a where a.admission_case_id = k.id and a.deleted_at is null and a.admitted_at is not null limit 1) ad on true
      where v_of in ('advised', 'converted', 'deciding', 'lost', 'open', 'old') and k.centre_id = any (v_c) and (v_doc is null or k.consultant_id = v_doc) and k.deleted_at is null and not k.is_training
        and (v_of in ('open', 'old') or (k.advised_at >= t0 and k.advised_at < t1)) and (v_of <> 'converted' or ad.at is not null) and (v_of <> 'lost' or (ad.at is null and k.closed_at is not null)) and (v_of not in ('deciding', 'open', 'old') or (ad.at is null and k.closed_at is null)) and (v_of <> 'old' or k.advised_at < now() - interval '7 days')
    union all select 'stay', a.id, a.person_id, a.centre_id, a.consultant_id, a.admitted_at, coalesce(k.procedure_text, sp.name), case when a.status = 'admitted' then 'In bed' || coalesce(' ' || b.code, '') else 'Has left' end, null, null
      from crm.admission a left join crm.admission_case k on k.id = a.admission_case_id left join crm.speciality sp on sp.id = a.speciality_id left join crm.bed b on b.id = a.current_bed_id
      where v_of in ('admitted', 'inside', 'long') and a.centre_id = any (v_c) and (v_doc is null or a.consultant_id = v_doc) and a.deleted_at is null and not a.is_training
        and ((v_of = 'admitted' and a.admitted_at >= t0 and a.admitted_at < t1 and a.status <> 'cancelled') or (v_of <> 'admitted' and a.status = 'admitted'))
        and (v_of <> 'long' or (a.expected_discharge_on < d0 or (a.expected_discharge_on is null and k.expected_stay_days > 0 and d0 - (a.admitted_at at time zone 'Asia/Kolkata')::date + 1 > k.expected_stay_days)))
    union all select 'theatre', o.id, o.person_id, o.centre_id, o.consultant_id, coalesce(o.started_at, o.slot_start), o.procedure_text, case when o.status = 'cancelled' then coalesce(q.name, 'Cancelled') when o.is_emergency then 'Emergency, ' || t.name else t.name end, null, null
      from crm.ot_booking o join crm.theatre t on t.id = o.theatre_id left join crm.ot_reason q on q.id = o.cancel_reason_id
      where v_of in ('operated', 'emergencies', 'cancelled') and o.centre_id = any (v_c) and (v_doc is null or o.consultant_id = v_doc) and (v_room is null or o.theatre_id = v_room) and o.deleted_at is null and not o.is_training
        and ((v_of <> 'cancelled' and o.status <> 'cancelled' and o.started_at >= t0 and o.started_at < t1) or (v_of = 'cancelled' and o.status = 'cancelled' and o.slot_start >= t0 and o.slot_start < t1)) and (v_of <> 'emergencies' or o.is_emergency)
    union all select 'home', a.id, x.person_id, x.centre_id, a.consultant_id, x.left_at, coalesce(k.procedure_text, sp.name), case when x.discharge_type = 'death' then 'Has died' else round((extract(epoch from x.left_at - a.admitted_at) / 86400)::numeric, 1) || ' days in hospital' || case when k.expected_stay_days > 0 then ', planned ' || k.expected_stay_days else '' end end, null, null
      from crm.discharge_case x join crm.admission a on a.id = x.admission_id left join crm.admission_case k on k.id = a.admission_case_id left join crm.speciality sp on sp.id = a.speciality_id
      where v_of in ('home', 'died', 'longer') and x.centre_id = any (v_c) and (v_doc is null or a.consultant_id = v_doc) and x.left_at >= t0 and x.left_at < t1 and x.deleted_at is null and not x.is_training and (v_of = 'died') = (x.discharge_type = 'death')
        and (v_of <> 'longer' or extract(epoch from x.left_at - a.admitted_at) / 86400 > k.expected_stay_days)
    union all select 'survey', s.id, s.person_id, s.centre_id, s.consultant_id, s.created_at, s.comment, s.score || ' of 10', null, null
      from crm.survey_response s where v_of in ('feedback', 'low') and s.centre_id = any (v_c) and (v_doc is null or s.consultant_id = v_doc) and s.created_at >= t0 and s.created_at < t1 and s.deleted_at is null and not s.is_training and (v_of = 'feedback' or s.score <= 6)
    union all select 'grievance', g.id, g.person_id, g.centre_id, null, g.received_at, g.detail, case g.status when 'open' then 'New' when 'acknowledged' then 'Seen' when 'investigating' then 'Being looked into' when 'resolved' then 'Solved' else 'Closed' end, null, g.complainant_name
      from crm.grievance g where v_of in ('complaints', 'complaints_open') and v_doc is null and g.centre_id = any (v_c) and g.deleted_at is null and ((v_of = 'complaints' and g.received_at >= t0 and g.received_at < t1) or (v_of = 'complaints_open' and g.status in ('open', 'acknowledged', 'investigating')))
    union all select 'followup', f.id, f.person_id, f.centre_id, f.consultant_id, f.due_on::timestamp at time zone 'Asia/Kolkata', f.title, case when f.red_flag then coalesce(f.note, 'Reported a problem') when f.status = 'missed' then 'Could not be reached' when f.status = 'done' then 'Done' else 'Not done yet' end, null, null
      from crm.followup_task f where v_of in ('unreached', 'concerns', 'day1_open') and f.centre_id = any (v_c) and (v_doc is null or f.consultant_id = v_doc) and f.due_on >= v_from and f.due_on <= v_to and f.status <> 'cancelled' and f.deleted_at is null and not f.is_training
        and (v_of <> 'unreached' or f.status = 'missed') and (v_of <> 'concerns' or f.red_flag) and (v_of <> 'day1_open' or (f.step_code = 'DAY1_CALL' and f.status <> 'done'))
    union all select 'stay', a.id, a.person_id, a.centre_id, a.consultant_id, g.raised_at, coalesce(k.procedure_text, sp.name), 'Came back within 30 days', null, null
      from crm.flag g join crm.flag_type ft on ft.id = g.flag_type_id and ft.code = 'READMISSION_30' join crm.admission a on a.id = g.admission_id left join crm.admission_case k on k.id = a.admission_case_id left join crm.speciality sp on sp.id = a.speciality_id
      where v_of = 'came_back' and g.centre_id = any (v_c) and (v_doc is null or a.consultant_id = v_doc) and g.raised_at >= t0 and g.raised_at < t1 and g.deleted_at is null and not a.is_training),
  y as materialized (
    select r.*, coalesce(pe.full_name, r.said) as name, pe.health1_id as h1, pe.date_of_birth as born, pe.gender as sex, row_number() over (order by r.at desc, r.item) as pos
    from r left join crm.person pe on pe.id = r.person
    where v_q is null or position(v_q in lower(coalesce(pe.full_name, r.said, ''))) > 0 or position(v_q in lower(coalesce(pe.health1_id, ''))) > 0 or position(v_q in lower(coalesce(r.what, ''))) > 0 or position(v_q in lower(coalesce(r.state, ''))) > 0)
  select jsonb_build_object('of', v_of, 'from', v_from, 'to', v_to, 'found', (select count(*) from y), 'page', v_page, 'size', v_size, 'money', array_length(v_m, 1) is not null and exists (select 1 from y where y.money is not null),
    'doctor', (select c.full_name from crm.consultant c where c.id = v_doc), 'place', case when array_length(v_c, 1) = 1 then (select c.name from crm.centre c where c.id = v_c[1]) end, 'theatre', (select t.name from crm.theatre t where t.id = v_room and t.centre_id = any (v_c)),
    'rows', (select coalesce(jsonb_agg(jsonb_build_object('id', y.item, 'kind', y.kind, 'pid', y.person, 'name', y.name, 'h1', y.h1, 'age', crm_private.age_of(y.born), 'sex', y.sex, 'what', y.what, 'state', y.state, 'doctor', co.full_name, 'place', ce.name, 'at', y.at, 'money', y.money) order by y.pos), '[]'::jsonb)
      from y left join crm.consultant co on co.id = y.doctor join crm.centre ce on ce.id = y.centre_id where y.pos > v_page * v_size and y.pos <= (v_page + 1) * v_size)) into v;
  select array_agg(distinct (e ->> 'pid')::uuid) into v_people from jsonb_array_elements(v -> 'rows') e;
  perform crm_private.log_list(case when v_export then 'behind_a_number_download' else 'behind_a_number' end, v_people, v_centre);
  return v;
end $$;
create or replace function crm.behind(p jsonb) returns jsonb language sql set search_path = '' as $$ select crm_private.behind(p) $$;
revoke execute on function crm_private.behind(jsonb), crm.behind(jsonb) from public, anon;
grant execute on function crm_private.behind(jsonb), crm.behind(jsonb) to authenticated, service_role;
