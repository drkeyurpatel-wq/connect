-- The morning brief of one hospital: the names to talk about before the round, in one call. What happened since yesterday that a head should know, the
-- operations of today and who comes in, each with what is still missing, who goes home and who stays longer than planned, each with what holds the
-- patient, the complaints past their time, and the late work of each desk. For several hospitals together it gives only the numbers of each, no names.
-- Every patient named is written down in the audit log. The huddle now counts complaints from the grievance register, as every other screen does.
-- Rollback: revoke execute on crm.brief from authenticated; create or replace crm_private.huddle as in 0159.

/** What holds a patient in bed, in the order in which it can be solved: a step of going home, the insurer, a test, an opinion, an operation still to come. Nothing when nothing is open. */
create or replace function crm_private.stay_hold(p_adm uuid) returns jsonb language sql stable security definer set search_path = '' as $$
  select x.j from (
    select 1 as o, coalesce(s.started_at, d.fit_at) as t, jsonb_build_object('code', 'step', 'text', s.name, 'desk', r.name, 'since', coalesce(s.started_at, d.fit_at)) as j
      from crm.discharge_case d join crm.discharge_step s on s.discharge_case_id = d.id and s.deleted_at is null and s.status = 'pending' and s.started_at is not null left join crm.role r on r.id = s.owner_role_id
      where d.admission_id = p_adm and d.deleted_at is null and d.status = 'in_progress'
    union all select 2, coalesce(q.sent_at, q.created_at), jsonb_build_object('code', case q.status when 'query' then 'insurer_asks' when 'sent' then 'insurer' else 'insurer_send' end, 'since', case q.status when 'query' then coalesce(q.query_at, q.sent_at) when 'sent' then coalesce(q.sent_at, q.created_at) else q.created_at end)
      from crm.insurance_request q where q.admission_id = p_adm and q.deleted_at is null and q.status in ('to_send', 'sent', 'query')
    union all select 3, coalesce(o.taken_at, o.created_at), jsonb_build_object('code', case o.status when 'taken' then 'report' else 'test' end, 'text', o.test_name, 'since', coalesce(o.taken_at, o.created_at))
      from crm.care_order o where o.admission_id = p_adm and o.deleted_at is null and o.status in ('ordered', 'taken')
    union all select 4, c.created_at, jsonb_build_object('code', 'opinion', 'text', sp.name, 'since', c.created_at)
      from crm.cross_consult c left join crm.speciality sp on sp.id = c.to_speciality_id where c.admission_id = p_adm and c.deleted_at is null and c.status = 'open'
    union all select 5, b.slot_start, jsonb_build_object('code', 'operation', 'text', b.procedure_text, 'on', b.slot_start)
      from crm.ot_booking b where b.admission_id = p_adm and b.deleted_at is null and b.status = 'booked' and b.slot_start > now()) x
  order by x.o, x.t limit 1
$$;

/** The papers and steps still open for an operation or an admission: how many, how many are late, and the first two by name with their desk. */
create or replace function crm_private.case_missing(p_case uuid) returns jsonb language sql stable security definer set search_path = '' as $$
  with k as (select c.needs_theatre from crm.admission_case c where c.id = p_case),
  i as (select ci.name, r.name as desk, ci.due_at, ci.display_order, ci.status in ('pending', 'blocked') as open_, ci.status = 'blocked' as stuck
        from crm.checklist_instance n join crm.checklist_item ci on ci.checklist_instance_id = n.id and ci.deleted_at is null left join crm.checklist_item_template x on x.id = ci.item_template_id left join crm.role r on r.id = ci.owner_role_id
        where n.admission_case_id = p_case and n.deleted_at is null and ((select k.needs_theatre from k) or not coalesce(x.only_operation, false)))
  select jsonb_build_object('total', count(*), 'open', count(*) filter (where i.open_), 'late', count(*) filter (where i.open_ and (i.stuck or i.due_at < now())),
    'first', (select coalesce(jsonb_agg(jsonb_build_object('name', z.name, 'desk', z.desk, 'late', z.stuck or z.due_at < now()) order by z.due_at, z.display_order), '[]'::jsonb) from (select i2.* from i i2 where i2.open_ order by i2.due_at, i2.display_order limit 2) z))
  from i
$$;

create or replace function crm_private.brief(p_centre uuid default null) returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare v_c uuid[] := crm_private.my_centres('cockpit.view', p_centre); v_one boolean; d date := crm_private.today_ist(); t0 timestamptz; t1 timestamptz; y0 timestamptz; v jsonb; v_people uuid[];
begin
  if array_length(v_c, 1) is null then raise exception 'You are not allowed to see this page' using errcode = 'insufficient_privilege'; end if;
  v_one := array_length(v_c, 1) = 1; t0 := d::timestamp at time zone 'Asia/Kolkata'; t1 := (d + 1)::timestamp at time zone 'Asia/Kolkata'; y0 := (d - 1)::timestamp at time zone 'Asia/Kolkata';
  with
  -- What a head should know first, the most serious on top.
  ev as materialized (
    select case x.discharge_type when 'death' then 1 else 5 end as rank, case x.discharge_type when 'death' then 'died' when 'against_advice' then 'against' else 'referred' end as code, x.centre_id, x.person_id, 'stay' as kind, x.admission_id as item, a.consultant_id, x.left_at as at, null::text as extra
      from crm.discharge_case x join crm.admission a on a.id = x.admission_id where x.centre_id = any (v_c) and x.left_at >= y0 and x.discharge_type <> 'routine' and x.deleted_at is null and not x.is_training
    union all select 2, 'critical', o.centre_id, o.person_id, 'order', o.id, o.consultant_id, o.reported_at, o.test_name from crm.care_order o where o.centre_id = any (v_c) and o.status = 'reported' and o.is_critical and o.deleted_at is null and not o.is_training
    union all select 3, 'icu', s.centre_id, a.person_id, 'stay', a.id, a.consultant_id, s.from_at, w.name from crm.bed_assignment s join crm.bed b on b.id = s.bed_id join crm.ward w on w.id = b.ward_id and w.kind = 'icu' join crm.admission a on a.id = s.admission_id and a.deleted_at is null and not a.is_training
      where s.centre_id = any (v_c) and s.kind = 'transfer' and s.from_at >= y0 and s.deleted_at is null
        and (select w2.kind from crm.bed_assignment q join crm.bed b2 on b2.id = q.bed_id join crm.ward w2 on w2.id = b2.ward_id where q.admission_id = s.admission_id and q.deleted_at is null and q.id <> s.id and q.from_at < s.from_at order by q.from_at desc limit 1) is distinct from 'icu'
    union all select 4, 'came_back', g.centre_id, a.person_id, 'stay', a.id, a.consultant_id, g.raised_at, null from crm.flag g join crm.flag_type ft on ft.id = g.flag_type_id and ft.code = 'READMISSION_30' join crm.admission a on a.id = g.admission_id and a.deleted_at is null and not a.is_training where g.centre_id = any (v_c) and g.raised_at >= y0 and g.deleted_at is null
    union all select 6, 'off', o.centre_id, o.person_id, 'theatre', o.id, o.consultant_id, o.slot_start, q.name from crm.ot_booking o left join crm.ot_reason q on q.id = o.cancel_reason_id where o.centre_id = any (v_c) and o.status = 'cancelled' and o.slot_start >= y0 and o.slot_start < t1 and coalesce(o.cancelled_at, o.updated_at) >= o.slot_start - interval '1 day' and o.deleted_at is null and not o.is_training
    union all select 7, 'emergency', a.centre_id, a.person_id, 'stay', a.id, a.consultant_id, a.admitted_at, b.code from crm.admission a left join crm.bed b on b.id = a.current_bed_id where a.centre_id = any (v_c) and a.admission_type = 'emergency' and a.admitted_at >= y0 and a.status = 'admitted' and a.deleted_at is null and not a.is_training),
  ot as materialized (select o.id, o.centre_id, o.person_id, o.admission_case_id, o.consultant_id, o.theatre_id, o.slot_start, o.status, o.procedure_text, o.is_emergency, o.started_at, o.out_at from crm.ot_booking o where o.centre_id = any (v_c) and o.slot_start >= t0 and o.slot_start < t1 and o.status <> 'cancelled' and o.deleted_at is null and not o.is_training),
  co as materialized (
    select k.id, k.centre_id, k.person_id, k.consultant_id, k.speciality_id, k.procedure_text, k.payer_type, k.planned_admission_on as on_day, k.room_type, crm_private.case_missing(k.id) as miss,
      (select b.code from crm.bed b where b.reserved_case_id = k.id and b.deleted_at is null limit 1) as bed, exists (select 1 from crm.admission a where a.admission_case_id = k.id and a.status = 'arrived' and a.deleted_at is null) as here
    from crm.admission_case k where k.centre_id = any (v_c) and k.planned_admission_on between d and d + 1 and k.closed_at is null and k.deleted_at is null and not k.is_training
      and not exists (select 1 from crm.admission a where a.admission_case_id = k.id and a.deleted_at is null and a.status in ('admitted', 'discharged'))),
  st as materialized (
    select i.*, dc.fit_at, dc.status = 'in_progress' as leaving, coalesce(dc.status = 'in_progress' or i.expected_discharge_on = d, false) as home,
      (select jsonb_build_object('done', count(*) filter (where s.status <> 'pending'), 'total', count(*)) from crm.discharge_step s where s.discharge_case_id = dc.id and s.deleted_at is null) as steps
    from crm.inpatient_live i left join crm.discharge_case dc on dc.admission_id = i.id and dc.deleted_at is null and dc.status <> 'left' where i.centre_id = any (v_c) and not i.is_training and (i.long_stay or i.expected_discharge_on = d or dc.status = 'in_progress')),
  gr as materialized (select g.id, g.centre_id, g.person_id, g.ref_no, g.complainant_name, g.severity, g.category, g.detail, g.received_at, g.target_at, g.owner_staff_id from crm.grievance g where g.centre_id = any (v_c) and g.status in ('open', 'acknowledged', 'investigating') and g.deleted_at is null),
  tk as materialized (select k.centre_id, k.owner_role_id, count(*) as n, min(k.due_at) as oldest from crm.task k where k.centre_id = any (v_c) and k.status = 'open' and k.deleted_at is null and k.due_at < now() group by k.centre_id, k.owner_role_id)
  select jsonb_build_object('day', d, 'one', v_one,
    'hospitals', (select jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name,
        'events', (select count(*) from ev where ev.centre_id = c.id and ev.code <> 'emergency'), 'emergencies', (select count(*) from ev where ev.centre_id = c.id and ev.code = 'emergency'),
        'theatre', (select count(*) from ot where ot.centre_id = c.id), 'coming', (select count(*) from co where co.centre_id = c.id), 'not_ready', (select count(*) from co where co.centre_id = c.id and (co.miss ->> 'late')::int > 0),
        'going', (select count(*) from st where st.centre_id = c.id and st.home), 'long', (select count(*) from st where st.centre_id = c.id and st.long_stay and not st.home),
        'complaints', (select count(*) from gr where gr.centre_id = c.id), 'complaints_late', (select count(*) from gr where gr.centre_id = c.id and gr.target_at < now()), 'work', (select coalesce(sum(tk.n), 0) from tk where tk.centre_id = c.id)) order by c.display_order, c.name) from crm.centre c where c.id = any (v_c) and c.active),
    'events', case when v_one then (select coalesce(jsonb_agg(jsonb_build_object('id', ev.item, 'kind', ev.kind, 'code', ev.code, 'at', ev.at, 'extra', ev.extra, 'pid', p.id, 'name', p.full_name, 'h1', p.health1_id, 'age', crm_private.age_of(p.date_of_birth), 'sex', p.gender, 'doctor', dr.full_name,
        'what', case when ev.kind = 'stay' then (select coalesce(nullif(k.procedure_text, ''), sp.name) from crm.admission a left join crm.admission_case k on k.id = a.admission_case_id left join crm.speciality sp on sp.id = a.speciality_id where a.id = ev.item) when ev.kind = 'theatre' then (select o.procedure_text from crm.ot_booking o where o.id = ev.item) end) order by ev.rank, ev.at desc), '[]'::jsonb)
      from ev join crm.person p on p.id = ev.person_id left join crm.consultant dr on dr.id = ev.consultant_id) end,
    'theatre', case when v_one then (select coalesce(jsonb_agg(jsonb_build_object('id', ot.id, 'at', ot.slot_start, 'room', t.name, 'status', ot.status, 'emergency', ot.is_emergency, 'pid', p.id, 'name', p.full_name, 'h1', p.health1_id, 'age', crm_private.age_of(p.date_of_birth), 'sex', p.gender, 'what', ot.procedure_text, 'doctor', dr.full_name,
        'miss', case when ot.admission_case_id is not null and ot.status in ('booked', 'sent_for') then crm_private.case_missing(ot.admission_case_id) end) order by ot.slot_start, t.name), '[]'::jsonb) from ot join crm.person p on p.id = ot.person_id join crm.theatre t on t.id = ot.theatre_id left join crm.consultant dr on dr.id = ot.consultant_id) end,
    'coming', case when v_one then (select coalesce(jsonb_agg(jsonb_build_object('id', co.id, 'on', co.on_day, 'pid', p.id, 'name', p.full_name, 'h1', p.health1_id, 'age', crm_private.age_of(p.date_of_birth), 'sex', p.gender, 'what', coalesce(nullif(co.procedure_text, ''), sp.name), 'doctor', dr.full_name, 'payer', co.payer_type, 'bed', co.bed, 'room', co.room_type, 'here', co.here, 'miss', co.miss) order by co.on_day, (co.miss ->> 'late')::int desc, p.full_name), '[]'::jsonb)
      from co join crm.person p on p.id = co.person_id left join crm.consultant dr on dr.id = co.consultant_id left join crm.speciality sp on sp.id = co.speciality_id) end,
    'stays', case when v_one then (select coalesce(jsonb_agg(jsonb_build_object('id', st.id, 'home', st.home, 'bed', st.bed_code, 'ward', st.ward_name, 'pid', st.person_id, 'name', st.full_name, 'h1', st.health1_id, 'age', crm_private.age_of(st.date_of_birth), 'sex', st.gender, 'what', coalesce(nullif(st.procedure_text, ''), st.speciality_name), 'doctor', st.consultant_name,
        'day', st.day_of_stay, 'planned', st.expected_stay_days, 'expected', st.expected_discharge_on, 'leaving', coalesce(st.leaving, false), 'fit', st.fit_at, 'steps', st.steps, 'hold', crm_private.stay_hold(st.id), 'plan', case when st.plan_date >= d - 1 then st.plan_text end) order by st.leaving desc nulls last, st.fit_at, coalesce(st.expected_discharge_on, d - 1), st.day_of_stay desc), '[]'::jsonb) from st) end,
    'complaints', case when v_one then (select coalesce(jsonb_agg(jsonb_build_object('id', z.id, 'ref', z.ref_no, 'pid', z.person_id, 'name', coalesce(p.full_name, z.complainant_name), 'h1', p.health1_id, 'severity', z.severity, 'category', z.category, 'detail', z.detail, 'at', z.received_at, 'due', z.target_at, 'with', s.full_name) order by z.pos), '[]'::jsonb)
      from (select gr.*, row_number() over (order by gr.target_at < now() desc nulls last, array_position(array['critical', 'major', 'minor'], gr.severity), gr.received_at) as pos from gr) z left join crm.person p on p.id = z.person_id left join crm.staff s on s.id = z.owner_staff_id where z.pos <= 12) end,
    'work', (select coalesce(jsonb_agg(jsonb_build_object('id', z.owner_role_id, 'desk', r.name, 'n', z.n, 'oldest', z.oldest) order by z.n desc, r.name), '[]'::jsonb) from (select tk.owner_role_id, sum(tk.n) as n, min(tk.oldest) as oldest from tk group by tk.owner_role_id) z left join crm.role r on r.id = z.owner_role_id)) into v;
  if v_one then
    select array_agg(distinct (e ->> 'pid')::uuid) into v_people from (select jsonb_array_elements(v -> 'events') as e union all select jsonb_array_elements(v -> 'theatre') union all select jsonb_array_elements(v -> 'coming') union all select jsonb_array_elements(v -> 'stays') union all select jsonb_array_elements(v -> 'complaints')) q where e ->> 'pid' is not null;
    perform crm_private.log_list('morning_brief', v_people, v_c[1]);
  end if;
  return v;
end $$;
create or replace function crm.brief(p_centre uuid default null) returns jsonb language sql set search_path = '' as $$ select crm_private.brief(p_centre) $$;
revoke execute on function crm_private.stay_hold(uuid), crm_private.case_missing(uuid) from public, anon, authenticated;
revoke execute on function crm_private.brief(uuid), crm.brief(uuid) from public, anon;
grant execute on function crm_private.brief(uuid), crm.brief(uuid) to authenticated, service_role;

-- The huddle counts complaints from the grievance register: all that are open, and those past their time.
select crm_private.put_in('crm_private.huddle(uuid)', 'complaints_late', array[
$a$'complaints', (select count(*) from crm.complaint x where x.centre_id = h.id and x.status = 'open' and x.deleted_at is null), 'reviews'$a$,
$b$'complaints', (select count(*) from crm.grievance x where x.centre_id = h.id and x.status in ('open', 'acknowledged', 'investigating') and x.deleted_at is null), 'complaints_late', (select count(*) from crm.grievance x where x.centre_id = h.id and x.status in ('open', 'acknowledged', 'investigating') and x.target_at < now() and x.deleted_at is null), 'reviews'$b$]);
