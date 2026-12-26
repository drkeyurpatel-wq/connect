-- The cockpit: how each hospital did in the days chosen, against the same number of days just before, and day by day. One call. A waiting time also
-- counts who still waits. "Said yes" looks at the surgery patients who decided in these days, so a young case that is still thinking counts for
-- nobody. Beds in use are bed-days, not a picture of this moment. Amounts only where the reader may see money. With a doctor it is that doctor's
-- own numbers: for managers of the hospitals they look after, and for the doctor everywhere.
-- Rollback: the screen of before calls crm.centre_cockpit; revoke execute on crm.cockpit from authenticated.
create index if not exists lead_centre_day_idx on crm.lead (centre_id, created_at desc);
create index if not exists admission_centre_day_idx on crm.admission (centre_id, admitted_at desc);
create index if not exists discharge_case_left_idx on crm.discharge_case (centre_id, left_at desc);
create index if not exists ot_booking_started_idx on crm.ot_booking (centre_id, started_at desc);
create index if not exists admission_case_day_idx on crm.admission_case (centre_id, advised_at desc);
create index if not exists task_done_idx on crm.task (centre_id, completed_at desc) where status = 'done';

create or replace function crm_private.cockpit(p jsonb) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_c uuid[] := crm_private.my_centres('cockpit.view', nullif(p ->> 'centre', '')::uuid); v_m uuid[] := crm_private.my_centres('financial.view', nullif(p ->> 'centre', '')::uuid); d0 date := crm_private.today_ist();
  v_to date := least(coalesce(nullif(p ->> 'to', '')::date, d0), d0); v_from date; v_n int; v_doc uuid := nullif(p ->> 'doctor', '')::uuid; v_own boolean := false; t0 timestamptz; t1 timestamptz; b0 timestamptz; v jsonb;
begin
  if v_doc is not null then
    select c.staff_id = crm_private.current_staff_id() into v_own from crm.consultant c where c.id = v_doc and c.deleted_at is null;
    if v_own then v_c := array(select c.id from crm.centre c where c.active and c.deleted_at is null); elsif not exists (select 1 from crm.consultant c where c.id = v_doc and c.centre_id = any (v_c)) then v_c := '{}'; end if;
  end if;
  if array_length(v_c, 1) is null then raise exception 'You are not allowed to see this page' using errcode = 'insufficient_privilege'; end if;
  v_from := greatest(least(coalesce(nullif(p ->> 'from', '')::date, v_to - 29), v_to), v_to - 366); v_n := v_to - v_from + 1;
  t0 := v_from::timestamp at time zone 'Asia/Kolkata'; t1 := (v_to + 1)::timestamp at time zone 'Asia/Kolkata'; b0 := (v_from - v_n)::timestamp at time zone 'Asia/Kolkata';
  with h as materialized (select c.id, c.name, c.display_order from crm.centre c where c.id = any (v_c) and c.active),
  -- One row for everything that counts: what, where, when, a number, and whether it went well.
  e as materialized (
    select 'leads' as code, l.centre_id, l.created_at as at, case when l.first_response_at is not null or l.created_at < now() - interval '10 minutes' then extract(epoch from coalesce(l.first_response_at, l.closed_at, now()) - l.created_at) / 60 end as v, l.first_response_at is not null as ok
      from crm.lead l where v_doc is null and l.centre_id = any (v_c) and l.created_at >= b0 and l.created_at < t1 and l.deleted_at is null and not l.is_training
    union all select 'appts', a.centre_id, a.slot_start, null, case when a.status in ('arrived', 'completed') then true when a.status = 'no_show' then false end from crm.appointment a where a.centre_id = any (v_c) and (v_doc is null or a.consultant_id = v_doc) and a.slot_start >= b0 and a.slot_start < t1 and a.status <> 'cancelled' and a.deleted_at is null and not a.is_training
    union all select 'opd', x.centre_id, x.visit_date::timestamp at time zone 'Asia/Kolkata', case when x.called_at > x.arrived_at then extract(epoch from x.called_at - x.arrived_at) / 60 when x.called_at is null and x.visit_date = d0 and x.status in ('waiting', 'vitals_done') and x.arrived_at < now() - interval '10 minutes' then extract(epoch from now() - x.arrived_at) / 60 end, null
      from crm.opd_visit x where x.centre_id = any (v_c) and (v_doc is null or x.consultant_id = v_doc) and x.visit_date >= v_from - v_n and x.visit_date <= v_to and x.status <> 'cancelled' and x.deleted_at is null and not x.is_training
    union all select 'advised', c.centre_id, c.advised_at, null, null from crm.admission_case c where c.centre_id = any (v_c) and (v_doc is null or c.consultant_id = v_doc) and c.advised_at >= b0 and c.advised_at < t1 and c.deleted_at is null and not c.is_training
    union all select 'decided', c.centre_id, c.closed_at, null, false from crm.admission_case c where c.centre_id = any (v_c) and (v_doc is null or c.consultant_id = v_doc) and c.closed_at >= b0 and c.closed_at < t1 and c.lost_reason_id is not null and c.deleted_at is null and not c.is_training
    union all select k.code, a.centre_id, a.admitted_at, case when k.code = 'admitted' and a.centre_id = any (v_m) then greatest(0, coalesce(c.estimate_amount_paise, 0) - coalesce(c.discount_approved_paise, 0)) end, true
      from crm.admission a left join crm.admission_case c on c.id = a.admission_case_id cross join (values ('admitted'), ('decided')) k(code) where a.centre_id = any (v_c) and (v_doc is null or a.consultant_id = v_doc) and a.admitted_at >= b0 and a.admitted_at < t1 and a.status <> 'cancelled' and a.deleted_at is null and not a.is_training and (k.code = 'admitted' or a.admission_case_id is not null)
    union all select 'operated', o.centre_id, o.started_at, null, null from crm.ot_booking o where o.centre_id = any (v_c) and (v_doc is null or o.consultant_id = v_doc) and o.started_at >= b0 and o.started_at < t1 and o.status <> 'cancelled' and o.deleted_at is null and not o.is_training
    union all select 'slots', o.centre_id, o.slot_start, null, o.status <> 'cancelled' from crm.ot_booking o where o.centre_id = any (v_c) and (v_doc is null or o.consultant_id = v_doc) and o.slot_start >= b0 and o.slot_start < least(t1, now()) and o.deleted_at is null and not o.is_training
    union all select k.code, x.centre_id, x.left_at, case k.code when 'home' then extract(epoch from x.left_at - a.admitted_at) / 86400 when 'fit' then extract(epoch from x.left_at - x.fit_at) / 60 end, null
      from crm.discharge_case x join crm.admission a on a.id = x.admission_id cross join (values ('home'), ('fit'), ('died')) k(code) where x.centre_id = any (v_c) and (v_doc is null or a.consultant_id = v_doc) and x.left_at >= b0 and x.left_at < t1 and x.deleted_at is null and not x.is_training and (k.code = 'died') = (x.discharge_type = 'death') and (k.code <> 'fit' or x.fit_at is not null)
    union all select 'feedback', s.centre_id, s.created_at, s.score, null from crm.survey_response s where s.centre_id = any (v_c) and (v_doc is null or s.consultant_id = v_doc) and s.created_at >= b0 and s.created_at < t1 and s.deleted_at is null and not s.is_training
    union all select 'complaints', g.centre_id, g.received_at, null, null from crm.grievance g where v_doc is null and g.centre_id = any (v_c) and g.received_at >= b0 and g.received_at < t1 and g.deleted_at is null
    union all select 'rating', r.centre_id, r.reviewed_on::timestamp at time zone 'Asia/Kolkata', r.rating, null from crm.review r where r.centre_id = any (v_c) and (v_doc is null or r.consultant_id = v_doc) and r.reviewed_on >= v_from - v_n and r.reviewed_on <= v_to and r.deleted_at is null
    union all select 'work', k.centre_id, k.completed_at, null, k.in_time from crm.task k where v_doc is null and k.centre_id = any (v_c) and k.status = 'done' and k.completed_at >= b0 and k.completed_at < t1 and k.in_time is not null and k.deleted_at is null
      and not exists (select 1 from crm.person p where p.id = k.person_id and (p.is_training or p.deleted_at is not null))),
  a as materialized (select e.centre_id, e.at >= t0 as this, e.code, count(*) as n, round(100.0 * count(*) filter (where e.ok) / nullif(count(e.ok), 0)) as yes, percentile_cont(0.5) within group (order by e.v) as mid, avg(e.v) as mean, sum(e.v) as total, count(e.v) as nv from e group by grouping sets ((e.centre_id, e.at >= t0, e.code), (e.at >= t0, e.code))),
  -- Bed-days in use against the bed-days there were.
  bd as materialized (select b.centre_id, count(*) as beds from crm.bed b join crm.ward w on w.id = b.ward_id and w.kind in ('ward', 'icu') where v_doc is null and b.centre_id = any (v_c) and b.active and b.deleted_at is null and b.status not in ('blocked', 'maintenance') group by b.centre_id),
  pr as (select true as this, t0 as f, least(t1, now()) as u union all select false, b0, t0),
  oc as materialized (select z.centre_id, z.this, round(100 * sum(z.used) / nullif(sum(z.had), 0)) as pc from (
      select bd.centre_id, pr.this, bd.beds * extract(epoch from pr.u - pr.f) / 86400 as had, (select coalesce(sum(extract(epoch from least(coalesce(a.discharged_at, now()), pr.u) - greatest(a.admitted_at, pr.f)) / 86400), 0) from crm.admission a where a.centre_id = bd.centre_id and a.admitted_at < pr.u and coalesce(a.discharged_at, 'infinity') > pr.f and a.status <> 'cancelled' and a.deleted_at is null and not a.is_training) as used
      from bd cross join pr) z group by grouping sets ((z.centre_id, z.this), (z.this))),
  w as (select x.id, x.name, x.display_order, y.this from (select h.id, h.name, h.display_order from h union all select null, 'All hospitals', 0) x cross join (values (true), (false)) y(this)),
  o as (select w.id, w.name, w.display_order, w.this, jsonb_build_object(
      'leads', coalesce(max(a.n) filter (where a.code = 'leads'), 0), 'first_call', round(max(a.mid) filter (where a.code = 'leads')), 'appts', coalesce(max(a.n) filter (where a.code = 'appts'), 0), 'came', max(a.yes) filter (where a.code = 'appts'),
      'opd', coalesce(max(a.n) filter (where a.code = 'opd'), 0), 'opd_wait', round(max(a.mid) filter (where a.code = 'opd')), 'advised', coalesce(max(a.n) filter (where a.code = 'advised'), 0), 'yes', max(a.yes) filter (where a.code = 'decided'),
      'admitted', coalesce(max(a.n) filter (where a.code = 'admitted'), 0), 'value', max(a.total) filter (where a.code = 'admitted'), 'operated', coalesce(max(a.n) filter (where a.code = 'operated'), 0), 'cancelled', 100 - max(a.yes) filter (where a.code = 'slots'),
      'beds', (select oc.pc from oc where oc.this = w.this and oc.centre_id is not distinct from w.id), 'stay', round(max(a.mean) filter (where a.code = 'home')::numeric, 1), 'home', coalesce(max(a.n) filter (where a.code = 'home'), 0), 'died', coalesce(max(a.n) filter (where a.code = 'died'), 0), 'fit', round(max(a.mid) filter (where a.code = 'fit')),
      'feedback', round(max(a.mean) filter (where a.code = 'feedback')::numeric, 1), 'feedback_n', coalesce(max(a.n) filter (where a.code = 'feedback'), 0), 'complaints', coalesce(max(a.n) filter (where a.code = 'complaints'), 0), 'rating', round(max(a.mean) filter (where a.code = 'rating')::numeric, 1), 'rating_n', coalesce(max(a.n) filter (where a.code = 'rating'), 0),
      'in_time', max(a.yes) filter (where a.code = 'work')) as j
    from w left join a on a.this = w.this and a.centre_id is not distinct from w.id group by w.id, w.name, w.display_order, w.this)
  select jsonb_build_object('from', v_from, 'to', v_to, 'before_from', v_from - v_n, 'before_to', v_from - 1, 'money', array_length(v_m, 1) is not null,
    'targets', (select coalesce(jsonb_object_agg(z.code, z.target), '{}'::jsonb) from (select distinct on (m.code) m.code, m.target from crm.measure_target m where m.active and m.deleted_at is null and m.target is not null and (m.centre_id is null or m.centre_id = any (v_c)) order by m.code, m.centre_id nulls first) z),
    'all', (select jsonb_build_object('id', null, 'name', o.name, 'now', o.j, 'before', b.j) from o join o b on b.id is null and not b.this where o.id is null and o.this),
    'hospitals', (select coalesce(jsonb_agg(jsonb_build_object('id', o.id, 'name', o.name, 'now', o.j, 'before', b.j) order by o.display_order, o.name), '[]'::jsonb) from o join o b on b.id = o.id and not b.this where o.this),
    'days', (select jsonb_agg(jsonb_build_array(g.d::date, coalesce(x.leads, 0), coalesce(x.opd, 0), coalesce(x.advised, 0), coalesce(x.admitted, 0), coalesce(x.operated, 0), coalesce(x.home, 0)) order by g.d) from generate_series(v_from, v_to, interval '1 day') g(d)
      left join (select (e.at at time zone 'Asia/Kolkata')::date as d, count(*) filter (where e.code = 'leads') as leads, count(*) filter (where e.code = 'opd') as opd, count(*) filter (where e.code = 'advised') as advised, count(*) filter (where e.code = 'admitted') as admitted, count(*) filter (where e.code = 'operated') as operated, count(*) filter (where e.code = 'home') as home from e where e.at >= t0 group by 1) x on x.d = g.d::date)) into v;
  return v;
end $$;
create or replace function crm.cockpit(p jsonb default '{}'::jsonb) returns jsonb language sql stable set search_path = '' as $$ select crm_private.cockpit(p) $$;
revoke execute on function crm_private.cockpit(jsonb), crm.cockpit(jsonb) from public, anon;
grant execute on function crm_private.cockpit(jsonb), crm.cockpit(jsonb) to authenticated, service_role;
