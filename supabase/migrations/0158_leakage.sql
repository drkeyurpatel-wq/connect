-- Where we lose patients, for a network: every step of the way side by side for all hospitals, week by week, with the value of the operations, and down to the
-- doctor, the speciality, where the patient came from and the reason. Every number opens the patients behind it, page by page.
--   leak_items: one row for each thing that began in the period and how it ended (what leak_rows gave, with hospital, doctor, speciality, source and value).
--   leak_rows: as before, now read from leak_items, so the command centre, the old report and this one can never count differently.
--   leakage: the report. Amounts only for hospitals where the reader may see money.
-- Rollback: the screens of before use crm.leaks, which stays; revoke execute on crm.leakage from authenticated.

create or replace function crm_private.leak_items(p_centres uuid[], p_from date, p_to date, p_link text default null)
returns table (link text, part text, person_id uuid, item_id uuid, kind text, what text, doctor text, on_day date, reason text, centre_id uuid, doctor_id uuid, speciality_id uuid, side text, staff_id uuid, began date, value_paise bigint)
language sql stable security definer set search_path = '' as $$
  with b as (select p_from::timestamp at time zone 'Asia/Kolkata' as t0, (p_to + 1)::timestamp at time zone 'Asia/Kolkata' as t1)
  select 'enquiry', case when exists (select 1 from crm.appointment a where a.person_id = l.person_id and a.deleted_at is null and a.created_at >= l.created_at) or exists (select 1 from crm.opd_visit v where v.person_id = l.person_id and v.deleted_at is null and v.status <> 'cancelled' and v.created_at >= l.created_at) then 'done'
      when l.closed_at is not null then 'lost' else 'open' end, l.person_id, l.id, 'lead', coalesce(left(nullif(btrim(l.concern_text), ''), 80), sp.name), null::text, (l.created_at at time zone 'Asia/Kolkata')::date, lr.name,
    l.centre_id, null::uuid, l.speciality_id, so.name, l.owner_staff_id, (l.created_at at time zone 'Asia/Kolkata')::date, null::bigint
  from b, crm.lead l left join crm.speciality sp on sp.id = l.speciality_id left join crm.lost_reason lr on lr.id = l.lost_reason_id left join crm.source so on so.id = l.source_id
  where (p_link is null or p_link = 'enquiry') and l.centre_id = any (p_centres) and l.deleted_at is null and not l.is_training and l.created_at >= b.t0 and l.created_at < b.t1
  union all
  select 'appointment', case a.status when 'arrived' then 'done' when 'completed' then 'done' when 'booked' then 'open' else 'lost' end, a.person_id, a.id, 'appointment', ty.name, co.full_name, (a.slot_start at time zone 'Asia/Kolkata')::date,
    case a.status when 'no_show' then 'Did not come' when 'cancelled' then coalesce(lr.name, 'Cancelled') end,
    a.centre_id, a.consultant_id, coalesce(a.speciality_id, co.speciality_id), ty.name, a.created_by, (a.slot_start at time zone 'Asia/Kolkata')::date, null
  from b, crm.appointment a left join crm.consultant co on co.id = a.consultant_id left join crm.appointment_type ty on ty.id = a.appointment_type_id left join crm.lost_reason lr on lr.id = a.cancel_reason_id
  where (p_link is null or p_link = 'appointment') and a.centre_id = any (p_centres) and a.deleted_at is null and not a.is_training and a.slot_start >= b.t0 and a.slot_start < least(b.t1, now())
  union all
  select 'tests', case when o.status = 'declined' then 'lost' when o.place = 'outside' and o.status in ('reported', 'seen', 'closed') then 'elsewhere' when o.status in ('taken', 'reported', 'seen', 'closed') then 'done' else 'open' end,
    o.person_id, o.id, 'order', o.test_name, co.full_name, (o.created_at at time zone 'Asia/Kolkata')::date, dr.name,
    o.centre_id, o.consultant_id, co.speciality_id, ok.name, o.ordered_by, (o.created_at at time zone 'Asia/Kolkata')::date, null
  from b, crm.care_order o left join crm.consultant co on co.id = o.consultant_id left join crm.decline_reason dr on dr.id = o.decline_reason_id left join crm.order_kind ok on ok.code = o.order_kind and ok.deleted_at is null
  where (p_link is null or p_link = 'tests') and o.centre_id = any (p_centres) and o.deleted_at is null and not o.is_training and o.status <> 'cancelled' and o.created_at >= b.t0 and o.created_at < b.t1
  union all
  select 'surgery', case when exists (select 1 from crm.admission ad where ad.admission_case_id = c.id and ad.deleted_at is null and ad.status <> 'cancelled') then 'done' when lr.code = 'CASE_OTHER_HOSPITAL' then 'elsewhere' when c.closed_at is not null then 'lost' else 'open' end,
    c.person_id, c.id, 'case', coalesce(nullif(c.procedure_text, ''), 'Admission'), co.full_name, (c.advised_at at time zone 'Asia/Kolkata')::date, lr.name,
    c.centre_id, c.consultant_id, coalesce(c.speciality_id, co.speciality_id), case c.payer_type when 'cash' then 'Self-pay' when 'insurance' then 'Insurance' when 'corporate' then 'Company' when 'pmjay' then 'PMJAY' when 'other_scheme' then 'Government scheme' end,
    c.counsellor_staff_id, (c.advised_at at time zone 'Asia/Kolkata')::date,
    greatest(0::bigint, coalesce((select ev.total_paise from crm.estimate x join crm.estimate_version ev on ev.estimate_id = x.id and ev.deleted_at is null where x.admission_case_id = c.id and x.deleted_at is null order by (ev.shared_at is not null) desc, ev.version_no desc limit 1), c.estimate_amount_paise) - coalesce(c.discount_approved_paise, 0))
  from b, crm.admission_case c left join crm.consultant co on co.id = c.consultant_id left join crm.lost_reason lr on lr.id = c.lost_reason_id
  where (p_link is null or p_link = 'surgery') and c.centre_id = any (p_centres) and c.deleted_at is null and not c.is_training and c.advised_at >= b.t0 and c.advised_at < b.t1
  union all
  select 'visits', case f.status when 'done' then 'done' when 'cancelled' then 'lost' when 'missed' then 'lost' else 'open' end, f.person_id, f.id, case f.step_code when 'REVIEW' then 'review' else 'referral' end, null, coalesce(co.full_name, sp.name), f.due_on, dr.name,
    f.centre_id, f.consultant_id, coalesce(f.to_speciality_id, co.speciality_id), case f.step_code when 'REVIEW' then 'Come back to the doctor' else 'See another doctor' end, null, (f.created_at at time zone 'Asia/Kolkata')::date, null
  from b, crm.followup_task f left join crm.consultant co on co.id = f.consultant_id left join crm.speciality sp on sp.id = f.to_speciality_id left join crm.decline_reason dr on dr.id = f.decline_reason_id
  where (p_link is null or p_link = 'visits') and f.centre_id = any (p_centres) and f.deleted_at is null and not f.is_training and f.step_code in ('REVIEW', 'REFERRAL') and f.created_at >= b.t0 and f.created_at < b.t1
  union all
  select 'calls', case f.status when 'done' then 'done' when 'due' then 'open' else 'lost' end, f.person_id, f.id, 'followup', f.title, co.full_name, f.due_on, case when f.status = 'missed' then 'Could not be reached' when f.status = 'cancelled' then 'Not needed or refused' end,
    f.centre_id, f.consultant_id, co.speciality_id, f.title, null, f.due_on, null
  from crm.followup_task f left join crm.consultant co on co.id = f.consultant_id
  where (p_link is null or p_link = 'calls') and f.centre_id = any (p_centres) and f.deleted_at is null and not f.is_training and f.step_code not in ('REVIEW', 'REFERRAL') and f.due_on between p_from and least(p_to, crm_private.today_ist())
$$;

create or replace function crm_private.leak_rows(p_centres uuid[], p_from date, p_to date)
returns table (link text, part text, person_id uuid, item_id uuid, kind text, what text, doctor text, on_day date, reason text)
language sql stable security definer set search_path = '' as $$
  select i.link, i.part, i.person_id, i.item_id, i.kind, i.what, i.doctor, i.on_day, i.reason from crm_private.leak_items(p_centres, p_from, p_to) i
$$;

/** p: days (7, 30, 90), centre, link, part (done, open, lost, elsewhere), hospital, doctor, speciality, side, reason, q, page, size, export. */
create or replace function crm_private.leakage(p jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_days int := case when p ->> 'days' in ('7', '30', '90') then (p ->> 'days')::int else 30 end; v_step int; v_to date := crm_private.today_ist(); v_from date; v_centre uuid := nullif(p ->> 'centre', '')::uuid;
  v_link text := case when p ->> 'link' in ('enquiry', 'appointment', 'tests', 'surgery', 'visits', 'calls') then p ->> 'link' end; v_part text := case when p ->> 'part' in ('done', 'open', 'lost', 'elsewhere') then p ->> 'part' else 'open' end;
  v_hosp uuid := nullif(p ->> 'hospital', '')::uuid; v_doctor uuid := nullif(p ->> 'doctor', '')::uuid; v_spec uuid := nullif(p ->> 'speciality', '')::uuid; v_side text := nullif(p ->> 'side', ''); v_reason text := nullif(p ->> 'reason', '');
  v_q text := nullif(btrim(lower(p ->> 'q')), ''); v_export boolean := coalesce((p ->> 'export')::boolean, false); v_size int; v_page int := greatest(0, coalesce((p ->> 'page')::int, 0));
  v_centres uuid[] := crm_private.my_centres('leak.view', v_centre); v_money uuid[] := crm_private.centres_with('financial.view'); v_own uuid := crm_private.own_consultant_id(); v jsonb; v_people uuid[];
begin
  if array_length(v_centres, 1) is null then raise exception 'You are not allowed to see this report' using errcode = 'insufficient_privilege'; end if;
  if v_export and not crm_private.can_any('export.bulk') then raise exception 'You are not allowed to download lists' using errcode = 'insufficient_privilege'; end if;
  v_size := case when v_export then 1000 else least(100, greatest(1, coalesce((p ->> 'size')::int, 50))) end;
  v_from := v_to - v_days + 1; v_step := case v_days when 7 then 1 when 30 then 5 else 7 end;

  if v_link is null then
    with r as materialized (
      select i.link, i.part, i.centre_id, i.doctor_id, i.reason, (v_to - i.began) / v_step as b, case when i.centre_id = any (v_money) then i.value_paise end as money
      from crm_private.leak_items(v_centres, v_from, v_to) i join crm.person pe on pe.id = i.person_id and pe.deleted_at is null where v_own is null or crm_private.is_own_patient(i.person_id)),
    k as (select * from unnest(array['enquiry', 'appointment', 'tests', 'surgery', 'visits', 'calls']) with ordinality x(link, ord)),
    t as (select r.link, count(*) as total, count(*) filter (where r.part = 'done') as done, count(*) filter (where r.part = 'open') as open, count(*) filter (where r.part = 'lost') as lost, count(*) filter (where r.part = 'elsewhere') as elsewhere,
                 sum(r.money) filter (where r.part = 'open') as open_money, sum(r.money) filter (where r.part in ('lost', 'elsewhere')) as lost_money from r group by r.link),
    w as (select r.link, r.b, count(*) filter (where r.part = 'done') as done, count(*) filter (where r.part = 'open') as open, count(*) filter (where r.part in ('lost', 'elsewhere')) as lost from r where r.b >= 0 group by r.link, r.b),
    q as (select r.link, r.reason, count(*) as n, sum(r.money) as money, row_number() over (partition by r.link order by count(*) desc, r.reason) as pos from r where r.part in ('lost', 'elsewhere') and r.reason is not null group by r.link, r.reason),
    h as (select r.centre_id, r.link, count(*) as total, count(*) filter (where r.part = 'done') as done, count(*) filter (where r.part = 'open') as open, count(*) filter (where r.part in ('lost', 'elsewhere')) as lost, sum(r.money) filter (where r.part in ('lost', 'elsewhere')) as lost_money from r group by r.centre_id, r.link),
    -- Doctors who lose clearly more of their patients than the others at the same step (at least ten patients, eight points more).
    o as (select r.link, r.doctor_id, count(*) as total, count(*) filter (where r.part in ('lost', 'elsewhere')) as lost, sum(r.money) filter (where r.part in ('lost', 'elsewhere')) as lost_money from r where r.doctor_id is not null group by r.link, r.doctor_id having count(*) >= 10)
    select jsonb_build_object('from', v_from, 'to', v_to, 'step', v_step, 'money', v_centres && v_money,
      'links', (select jsonb_agg(jsonb_build_object('link', k.link, 'total', coalesce(t.total, 0), 'done', coalesce(t.done, 0), 'open', coalesce(t.open, 0), 'lost', coalesce(t.lost, 0), 'elsewhere', coalesce(t.elsewhere, 0), 'open_money', t.open_money, 'lost_money', t.lost_money,
          'reasons', coalesce((select jsonb_agg(jsonb_build_object('name', q.reason, 'n', q.n) order by q.pos) from q where q.link = k.link and q.pos <= 3), '[]'),
          'weeks', coalesce((select jsonb_agg(jsonb_build_array(w.b, w.done, w.open, w.lost) order by w.b desc) from w where w.link = k.link), '[]')) order by k.ord) from k left join t on t.link = k.link),
      'hospitals', (select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name, 'lost_money', (select sum(h.lost_money) from h where h.centre_id = c.id),
          'links', coalesce((select jsonb_object_agg(h.link, jsonb_build_array(h.total, h.done, h.open, h.lost)) from h where h.centre_id = c.id), '{}')) order by c.name), '[]') from crm.centre c where c.id = any (v_centres)),
      'doctors', (select coalesce(jsonb_agg(jsonb_build_object('id', z.doctor_id, 'name', co.full_name, 'place', ce.name, 'link', z.link, 'total', z.total, 'lost', z.lost, 'lost_money', z.lost_money) order by z.extra desc), '[]')
          from (select o.*, o.lost - o.total * (t.lost + t.elsewhere)::numeric / t.total as extra from o join t on t.link = o.link where o.lost::numeric / o.total >= (t.lost + t.elsewhere)::numeric / t.total + 0.08 order by extra desc limit 12) z join crm.consultant co on co.id = z.doctor_id left join crm.centre ce on ce.id = co.centre_id),
      'surgeons', case when array_length(v_centres, 1) > 1 then '[]'::jsonb else (select coalesce(jsonb_agg(jsonb_build_object('id', z.doctor_id, 'name', co.full_name, 'total', z.total, 'done', z.done, 'open', z.open, 'lost', z.lost, 'money', z.money) order by z.total desc, co.full_name), '[]')
          from (select r.doctor_id, count(*) as total, count(*) filter (where r.part = 'done') as done, count(*) filter (where r.part = 'open') as open, count(*) filter (where r.part in ('lost', 'elsewhere')) as lost, sum(r.money) filter (where r.part in ('lost', 'elsewhere')) as money
                from r where r.link = 'surgery' and r.doctor_id is not null group by r.doctor_id order by count(*) desc limit 15) z join crm.consultant co on co.id = z.doctor_id) end,
      'reasons', (select coalesce(jsonb_agg(jsonb_build_object('link', z.link, 'name', z.reason, 'n', z.n, 'money', z.money) order by z.n desc, z.reason), '[]') from (select q.* from q order by q.n desc, q.reason limit 10) z)) into v;
    return v;
  end if;

  with r as materialized (
    select i.*, (v_to - i.began) / v_step as b, case when i.centre_id = any (v_money) then i.value_paise end as money, v_hosp is null or i.centre_id = v_hosp as h, v_doctor is null or i.doctor_id is not distinct from v_doctor as d, v_spec is null or i.speciality_id is not distinct from v_spec as s, v_side is null or i.side = v_side as g
    from crm_private.leak_items(v_centres, v_from, v_to, v_link) i join crm.person pe on pe.id = i.person_id and pe.deleted_at is null where v_own is null or crm_private.is_own_patient(i.person_id)),
  x as materialized (select * from r where r.h and r.d and r.s and r.g),
  -- Each breakdown follows every choice but its own, so another line of it can be chosen.
  cut as (
    select 'hospital' as by, r.centre_id::text as id, r.part, r.money from r where r.d and r.s and r.g
    union all select 'doctor', r.doctor_id::text, r.part, r.money from r where r.h and r.s and r.g and r.doctor_id is not null
    union all select 'speciality', r.speciality_id::text, r.part, r.money from r where r.h and r.d and r.g and r.speciality_id is not null
    union all select 'side', r.side, r.part, r.money from r where r.h and r.d and r.s and r.side is not null),
  g as (select cut.by, cut.id, count(*) as total, count(*) filter (where cut.part = 'done') as done, count(*) filter (where cut.part = 'open') as open, count(*) filter (where cut.part in ('lost', 'elsewhere')) as lost, row_number() over (partition by cut.by order by count(*) desc, cut.id) as pos from cut group by cut.by, cut.id),
  y as materialized (
    select x.*, lr.risk, lr.stop, lr.stage, coalesce(lr.late_from < now(), false) or coalesce(lr.nobody, false) as late from x join crm.person pe on pe.id = x.person_id left join crm.line_row lr on lr.kind = case when x.kind in ('review', 'referral') then 'followup' else x.kind end and lr.subject_id = x.item_id and lr.open and x.part = 'open'
    where x.part = v_part and (v_reason is null or x.reason = v_reason) and (v_q is null or position(v_q in lower(pe.full_name)) > 0 or position(v_q in lower(pe.health1_id)) > 0 or position(v_q in lower(coalesce(x.what, ''))) > 0)),
  z as (select y.*, row_number() over (order by case when v_part = 'open' then coalesce(y.risk, 0) end desc nulls last, y.on_day desc, y.item_id) as pos from y)
  select jsonb_build_object('from', v_from, 'to', v_to, 'step', v_step, 'money', v_centres && v_money,
    'one', (select jsonb_build_object('link', v_link, 'total', count(*), 'done', count(*) filter (where x.part = 'done'), 'open', count(*) filter (where x.part = 'open'), 'lost', count(*) filter (where x.part = 'lost'), 'elsewhere', count(*) filter (where x.part = 'elsewhere'),
        'open_money', sum(x.money) filter (where x.part = 'open'), 'lost_money', sum(x.money) filter (where x.part = 'lost'), 'elsewhere_money', sum(x.money) filter (where x.part = 'elsewhere'), 'done_money', sum(x.money) filter (where x.part = 'done')) from x),
    'weeks', (select coalesce(jsonb_agg(jsonb_build_array(w.b, w.done, w.open, w.lost) order by w.b desc), '[]') from (select x.b, count(*) filter (where x.part = 'done') as done, count(*) filter (where x.part = 'open') as open, count(*) filter (where x.part in ('lost', 'elsewhere')) as lost from x where x.b >= 0 group by x.b) w),
    'reasons', (select coalesce(jsonb_agg(jsonb_build_object('name', q.reason, 'n', q.n, 'part', q.part) order by q.n desc, q.reason), '[]') from (select x.reason, min(x.part) as part, count(*) as n from x where x.part in ('lost', 'elsewhere') and x.reason is not null group by x.reason order by count(*) desc limit 15) q),
    'by', (select coalesce(jsonb_object_agg(e.by, e.rows), '{}') from (select g.by, jsonb_agg(jsonb_build_object('id', g.id, 'name', coalesce(ce.name, co.full_name, sp.name, g.id), 'total', g.total, 'done', g.done, 'open', g.open, 'lost', g.lost) order by g.pos) as rows
        from g left join crm.centre ce on g.by = 'hospital' and ce.id::text = g.id left join crm.consultant co on g.by = 'doctor' and co.id::text = g.id left join crm.speciality sp on g.by = 'speciality' and sp.id::text = g.id where g.pos <= 60 group by g.by) e),
    'found', (select count(*) from y), 'page', v_page, 'size', v_size,
    'rows', (select coalesce(jsonb_agg(jsonb_build_object('id', z.item_id, 'kind', z.kind, 'pid', pe.id, 'name', pe.full_name, 'h1', pe.health1_id, 'age', crm_private.age_of(pe.date_of_birth), 'sex', pe.gender, 'what', z.what, 'side', z.side, 'doctor', z.doctor, 'place', ce.name, 'on', z.on_day, 'reason', z.reason,
        'with', st.full_name, 'money', z.money, 'risk', z.risk, 'stop', z.stop, 'stage', z.stage, 'late', z.late) order by z.pos), '[]')
      from z join crm.person pe on pe.id = z.person_id join crm.centre ce on ce.id = z.centre_id left join crm.staff st on st.id = z.staff_id where z.pos > v_page * v_size and z.pos <= (v_page + 1) * v_size)) into v;
  select array_agg(distinct (e ->> 'pid')::uuid) into v_people from jsonb_array_elements(v -> 'rows') e;
  perform crm_private.log_list(case when v_export then 'where_we_lose_download' else 'where_we_lose' end, v_people, v_centre);
  return v;
end $$;
create or replace function crm.leakage(p jsonb) returns jsonb language sql set search_path = '' as $$ select crm_private.leakage(p) $$;

revoke execute on function crm_private.leak_items(uuid[], date, date, text), crm_private.leak_rows(uuid[], date, date) from public, anon, authenticated;
revoke execute on function crm_private.leakage(jsonb), crm.leakage(jsonb) from public, anon;
grant execute on function crm_private.leakage(jsonb), crm.leakage(jsonb) to authenticated, service_role;
