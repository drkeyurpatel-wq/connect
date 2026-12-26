-- Campaigns from the first click to the admission. One row for each enquiry with when the patient got how far; the table by campaign, source,
-- speciality or hospital and every list behind a number are counted from the same rows, so they can never differ.
--   "Spoken to" means reached, not only called. A patient counts for the last enquiry before the visit: who asked twice is not counted twice.
--   The days before are looked at as they stood just as long after them: an enquiry of yesterday has had less time to come than one of last month.
--   Money spent is what the marketing team wrote down; a campaign for all hospitals is shared by the enquiries each hospital got from it. The value of
--   the admissions is the estimates, only for readers who may see money. What one enquiry or one admission cost looks only at campaigns that cost money.
-- Rollback: the screen of before calls crm.marketing_return and crm.marketing_leads, which stay; revoke execute on crm.campaigns and crm.campaign_patients from authenticated.
create index if not exists lead_person_made_idx on crm.lead (person_id, created_at);

create or replace function crm_private.campaign_rows(p_centres uuid[], p_from date, p_to date, p_campaign uuid default null)
returns table (lead_id uuid, person_id uuid, centre_id uuid, campaign_id uuid, source_id uuid, speciality_id uuid, at timestamptz, owner_id uuid, what text, tries int, closed_at timestamptz, lost_id uuid, spoken_at timestamptz, booked_at timestamptz, came_at timestamptz, advised_at timestamptz, admitted_at timestamptz, coming boolean, value_paise bigint)
language sql stable security definer set search_path = '' as $$
  with l as materialized (
    select le.id, le.person_id, le.centre_id, le.campaign_id, le.source_id, le.speciality_id, le.created_at, le.owner_staff_id, le.concern_text, le.attempts, le.closed_at, le.lost_reason_id, le.contacted_at,
      coalesce((select min(n.created_at) from crm.lead n where n.person_id = le.person_id and n.deleted_at is null and n.created_at > le.created_at), 'infinity'::timestamptz) as until
    from crm.lead le join crm.person pe on pe.id = le.person_id and pe.deleted_at is null
    where le.centre_id = any (p_centres) and le.deleted_at is null and not le.is_training and le.created_at >= p_from::timestamp at time zone 'Asia/Kolkata' and le.created_at < (p_to + 1)::timestamp at time zone 'Asia/Kolkata' and (p_campaign is null or le.campaign_id = p_campaign)),
  x as (
    select l.*, (select min(v.created_at) from crm.opd_visit v where v.person_id = l.person_id and v.deleted_at is null and v.status <> 'cancelled' and v.created_at >= l.created_at and v.created_at < l.until) as came,
      (select min(a.created_at) from crm.appointment a where a.person_id = l.person_id and a.deleted_at is null and a.created_at >= l.created_at and a.created_at < l.until) as booked,
      (select min(c.advised_at) from crm.admission_case c where c.person_id = l.person_id and c.deleted_at is null and c.advised_at >= l.created_at and c.advised_at < l.until) as advised, ad.admitted_at as admitted, ad.worth
    from l left join lateral (select a.admitted_at, greatest(0, coalesce(c.estimate_amount_paise, 0) - coalesce(c.discount_approved_paise, 0)) as worth from crm.admission a left join crm.admission_case c on c.id = a.admission_case_id
      where a.person_id = l.person_id and a.deleted_at is null and a.status <> 'cancelled' and a.admitted_at >= l.created_at and a.admitted_at < l.until order by a.admitted_at limit 1) ad on true)
  -- Who came was reached, who was admitted had come: a later step counts for the earlier ones too.
  select x.id, x.person_id, x.centre_id, x.campaign_id, x.source_id, x.speciality_id, x.created_at, x.owner_staff_id, x.concern_text, x.attempts, x.closed_at, x.lost_reason_id,
    least(x.contacted_at, x.booked, x.came, x.admitted), least(x.booked, x.came, x.admitted), least(x.came, x.admitted), least(x.advised, x.admitted), x.admitted,
    x.came is null and x.admitted is null and exists (select 1 from crm.appointment a where a.person_id = x.person_id and a.deleted_at is null and a.status = 'booked' and a.slot_start > now()), x.worth from x
$$;

/** p: from, to, centre, by (campaign, source, speciality, hospital), campaign (only this one). */
create or replace function crm_private.campaigns(p jsonb) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_centre uuid := nullif(p ->> 'centre', '')::uuid; v_one uuid := nullif(p ->> 'campaign', '')::uuid; v_c uuid[] := crm_private.my_centres('marketing.view', v_centre); v_m uuid[] := crm_private.my_centres('financial.view', v_centre); d0 date := crm_private.today_ist();
  v_by text := case when p ->> 'by' in ('source', 'speciality', 'hospital') then p ->> 'by' else 'campaign' end; v_to date := least(coalesce(nullif(p ->> 'to', '')::date, d0), d0); v_from date; v_n int; v_whole boolean; v jsonb;
begin
  if array_length(v_c, 1) is null then raise exception 'You are not allowed to see the campaigns' using errcode = 'insufficient_privilege'; end if;
  v_from := greatest(least(coalesce(nullif(p ->> 'from', '')::date, v_to - 29), v_to), v_to - 366); v_n := v_to - v_from + 1;
  v_whole := not exists (select 1 from crm.centre ce where ce.active and ce.deleted_at is null and ce.id <> all (v_c));
  with c as materialized (select k.* from crm.campaign k where k.deleted_at is null and (k.centre_id is null or k.centre_id = any (v_c)) and (v_one is null or k.id = v_one)),
  t as materialized (select s.campaign_id, s.spent_on >= v_from as now_, sum(s.amount_paise)::numeric as amount from crm.offline_spend s join c on c.id = s.campaign_id where s.deleted_at is null and s.spent_on between v_from - v_n and v_to group by 1, 2),
  w as materialized (select l.campaign_id, (l.created_at at time zone 'Asia/Kolkata')::date >= v_from as now_, l.centre_id, count(*)::numeric as n from crm.lead l join c on c.id = l.campaign_id and c.centre_id is null
    where l.deleted_at is null and not l.is_training and l.created_at >= (v_from - v_n)::timestamp at time zone 'Asia/Kolkata' and l.created_at < (v_to + 1)::timestamp at time zone 'Asia/Kolkata' group by 1, 2, 3),
  m as materialized (select t.campaign_id, t.now_, q.centre_id, t.amount * q.part as amount, c.source_id from t join c on c.id = t.campaign_id cross join lateral (
      select c.centre_id, 1::numeric as part where c.centre_id is not null
      union all select w.centre_id, w.n / sum(w.n) over () from w where c.centre_id is null and w.campaign_id = t.campaign_id and w.now_ = t.now_
      union all select ce.id, 1::numeric / count(*) over () from crm.centre ce where c.centre_id is null and ce.active and ce.deleted_at is null and not exists (select 1 from w where w.campaign_id = t.campaign_id and w.now_ = t.now_)) q where q.centre_id = any (v_c)),
  o as materialized (select g.campaign_id, c.source_id, c.centre_id, (g.clicked_at at time zone 'Asia/Kolkata')::date >= v_from as now_ from crm.campaign_click g join c on c.id = g.campaign_id
    where g.clicked_at >= (v_from - v_n)::timestamp at time zone 'Asia/Kolkata' and g.clicked_at < (v_to + 1)::timestamp at time zone 'Asia/Kolkata' and (v_whole or v_one is not null or c.centre_id is not null)),
  r0 as (select x.*, (x.at at time zone 'Asia/Kolkata')::date as day from crm_private.campaign_rows(v_c, v_from - v_n, v_to, v_one) x),
  r1 as (select r0.*, r0.day >= v_from as now_, case when r0.day >= v_from then 'infinity'::timestamptz else now() - make_interval(days => v_n) end as cut from r0),
  r as materialized (select r1.centre_id, r1.campaign_id, r1.source_id, r1.speciality_id, r1.day, r1.now_, r1.value_paise, coalesce(r1.spoken_at < r1.cut, false) as spoken, coalesce(r1.booked_at < r1.cut, false) as booked, coalesce(r1.came_at < r1.cut, false) as came, coalesce(r1.advised_at < r1.cut, false) as advised,
      coalesce(r1.admitted_at < r1.cut, false) as admitted, r1.coming, exists (select 1 from t where t.campaign_id = r1.campaign_id and t.now_ = r1.now_ and t.amount > 0) as paid from r1),
  -- What a row stands for. An enquiry without a campaign counts under its source.
  k as (select case v_by when 'campaign' then coalesce('c:' || r.campaign_id, 's:' || r.source_id) when 'source' then 's:' || r.source_id when 'speciality' then 'p:' || coalesce(r.speciality_id::text, 'none') else 'h:' || r.centre_id end as key, r.* from r),
  g as (select k.key, count(*) filter (where k.now_) as leads, count(*) filter (where k.now_ and k.spoken) as spoken, count(*) filter (where k.now_ and k.booked) as booked, count(*) filter (where k.now_ and k.came) as came, count(*) filter (where k.now_ and k.advised) as advised, count(*) filter (where k.now_ and k.admitted) as admitted,
          count(*) filter (where k.now_ and k.paid) as paid_leads, count(*) filter (where k.now_ and k.paid and k.admitted) as paid_admitted, sum(k.value_paise) filter (where k.now_ and k.admitted and k.centre_id = any (v_m)) as value, sum(k.value_paise) filter (where k.now_ and k.paid and k.admitted and k.centre_id = any (v_m)) as paid_value,
          count(*) filter (where not k.now_) as leads_before, count(*) filter (where not k.now_ and k.admitted) as admitted_before from k group by k.key),
  sp as (select case v_by when 'campaign' then 'c:' || m.campaign_id when 'source' then 's:' || m.source_id when 'hospital' then 'h:' || m.centre_id end as key, round(sum(m.amount) filter (where m.now_)) as spend from m group by 1),
  op as (select case v_by when 'campaign' then 'c:' || o.campaign_id when 'source' then 's:' || o.source_id when 'hospital' then 'h:' || o.centre_id end as key, count(*) filter (where o.now_) as opened from o group by 1),
  -- A running campaign without any enquiry has to be seen too.
  keys as (select g.key from g where g.leads > 0 or g.admitted_before > 0 union select sp.key from sp where sp.spend > 0 and sp.key is not null union select op.key from op where op.opened > 0 and op.key is not null
    union select 'c:' || c.id from c where v_by = 'campaign' and c.active and c.kind <> 'camp' and coalesce(c.starts_on, (c.created_at at time zone 'Asia/Kolkata')::date) <= v_to and (c.ends_on is null or c.ends_on >= v_from)),
  a as (select r.now_, count(*) as leads, count(*) filter (where r.spoken) as spoken, count(*) filter (where r.booked) as booked, count(*) filter (where r.came) as came, count(*) filter (where r.advised) as advised, count(*) filter (where r.admitted) as admitted, count(*) filter (where r.paid) as paid_leads, count(*) filter (where r.paid and r.admitted) as paid_admitted, count(*) filter (where r.booked and not r.came and r.coming) as coming,
          sum(r.value_paise) filter (where r.admitted and r.centre_id = any (v_m)) as value from r group by r.now_)
  select jsonb_build_object('from', v_from, 'to', v_to, 'before_from', v_from - v_n, 'before_to', v_from - 1, 'by', v_by, 'money', array_length(v_m, 1) is not null, 'whole', v_whole, 'ever', case when v_one is not null then (select sum(s.amount_paise) from crm.offline_spend s join c on c.id = s.campaign_id where s.deleted_at is null) end,
    'all', (select jsonb_build_object('now', coalesce((select to_jsonb(a) - 'now_' from a where a.now_), '{}'::jsonb) || jsonb_build_object('spend', (select round(sum(m.amount)) from m where m.now_), 'opened', (select count(*) from o where o.now_)),
                                      'before', coalesce((select to_jsonb(a) - 'now_' from a where not a.now_), '{}'::jsonb) || jsonb_build_object('spend', (select round(sum(m.amount)) from m where not m.now_), 'opened', (select count(*) from o where not o.now_)))),
    'rows', (select coalesce(jsonb_agg(jsonb_build_object('key', keys.key, 'name', coalesce(cc.name, so.name, sl.name, ce.name, case when keys.key = 'p:none' then 'Not written' end, '?'), 'sub', case when cc.id is not null then coalesce(cs.name, '') when v_by = 'campaign' then 'Without a campaign' end, 'place', case when cc.id is not null then cp.name end, 'kind', cc.kind, 'active', cc.active, 'budget', cc.budget_paise,
        'leads', coalesce(g.leads, 0), 'spoken', coalesce(g.spoken, 0), 'booked', coalesce(g.booked, 0), 'came', coalesce(g.came, 0), 'advised', coalesce(g.advised, 0), 'admitted', coalesce(g.admitted, 0), 'paid_leads', coalesce(g.paid_leads, 0), 'paid_admitted', coalesce(g.paid_admitted, 0), 'value', g.value, 'paid_value', g.paid_value,
        'leads_before', coalesce(g.leads_before, 0), 'admitted_before', coalesce(g.admitted_before, 0), 'spend', sp.spend, 'opened', op.opened) order by coalesce(g.leads, 0) desc, keys.key), '[]'::jsonb)
      from keys left join g on g.key = keys.key left join sp on sp.key = keys.key left join op on op.key = keys.key left join crm.campaign cc on keys.key = 'c:' || cc.id left join crm.source cs on cs.id = cc.source_id left join crm.centre cp on cp.id = cc.centre_id
        left join crm.source so on keys.key = 's:' || so.id left join crm.speciality sl on keys.key = 'p:' || sl.id left join crm.centre ce on keys.key = 'h:' || ce.id),
    'days', (select jsonb_agg(jsonb_build_array(d.d::date, coalesce(z.leads, 0), coalesce(z.came, 0)) order by d.d) from generate_series(v_from, v_to, interval '1 day') d(d) left join (select r.day, count(*) as leads, count(*) filter (where r.came) as came from r where r.now_ group by r.day) z on z.day = d.d::date)) into v;
  return v;
end $$;
create or replace function crm.campaigns(p jsonb default '{}'::jsonb) returns jsonb language sql stable set search_path = '' as $$ select crm_private.campaigns(p) $$;

/** The patients behind a number of the campaigns. p: from, to, centre, campaign, key (c:, s:, p: or h: and the id), step
    (leads, spoken, silent, booked, unbooked, came, absent, advised, undecided, admitted), q, page, export. */
create or replace function crm_private.campaign_patients(p jsonb) returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare v_centre uuid := nullif(p ->> 'centre', '')::uuid; v_one uuid := nullif(p ->> 'campaign', '')::uuid; v_c uuid[]; d0 date := crm_private.today_ist(); v_to date := least(coalesce(nullif(p ->> 'to', '')::date, d0), d0); v_from date; v_key text := nullif(p ->> 'key', '');
  v_step text := case when p ->> 'step' in ('spoken', 'silent', 'unbooked', 'booked', 'absent', 'came', 'advised', 'undecided', 'admitted') then p ->> 'step' else 'leads' end; v_q text := nullif(lower(btrim(coalesce(p ->> 'q', ''))), ''); v_page int := greatest(0, coalesce((p ->> 'page')::int, 0));
  v_export boolean := coalesce((p ->> 'export')::boolean, false); v_size int; v jsonb; v_people uuid[]; v_own uuid := crm_private.own_consultant_id();
begin
  -- Numbers need the campaign right, names also the right to see enquiries.
  v_c := array(select unnest(crm_private.my_centres('marketing.view', v_centre)) intersect select unnest(crm_private.my_centres('lead.view', v_centre)));
  if array_length(v_c, 1) is null or v_own is not null then raise exception 'You are not allowed to see this list' using errcode = 'insufficient_privilege'; end if;
  if v_export and not crm_private.can_any('export.bulk') then raise exception 'Your role does not include downloads' using errcode = 'insufficient_privilege'; end if;
  v_size := case when v_export then 1000 else 50 end; v_from := greatest(least(coalesce(nullif(p ->> 'from', '')::date, v_to - 29), v_to), v_to - 366);
  with y as materialized (
    select r.*, pe.full_name, pe.health1_id, pe.date_of_birth, pe.gender, row_number() over (order by r.at desc, r.lead_id) as pos
    from crm_private.campaign_rows(v_c, v_from, v_to, v_one) r join crm.person pe on pe.id = r.person_id
    where (v_key is null or case left(v_key, 2) when 'c:' then r.campaign_id::text = substr(v_key, 3) when 's:' then r.source_id::text = substr(v_key, 3) and (coalesce(p ->> 'by', '') = 'source' or r.campaign_id is null) when 'p:' then coalesce(r.speciality_id::text, 'none') = substr(v_key, 3) when 'h:' then r.centre_id::text = substr(v_key, 3) else false end)
      and case v_step when 'spoken' then r.spoken_at is not null when 'silent' then r.spoken_at is null when 'unbooked' then r.spoken_at is not null and r.booked_at is null when 'booked' then r.booked_at is not null when 'absent' then r.booked_at is not null and r.came_at is null and not r.coming when 'came' then r.came_at is not null when 'advised' then r.advised_at is not null when 'undecided' then r.advised_at is not null and r.admitted_at is null when 'admitted' then r.admitted_at is not null else true end
      and (v_q is null or position(v_q in lower(pe.full_name)) > 0 or position(v_q in lower(pe.health1_id)) > 0 or position(v_q in lower(coalesce(r.what, ''))) > 0))
  select jsonb_build_object('from', v_from, 'to', v_to, 'step', v_step, 'found', (select count(*) from y), 'page', v_page, 'size', v_size, 'campaign', (select k.name from crm.campaign k where k.id = v_one),
    'name', case left(v_key, 2) when 'c:' then (select k.name from crm.campaign k where k.id::text = substr(v_key, 3)) when 's:' then (select k.name from crm.source k where k.id::text = substr(v_key, 3)) when 'p:' then coalesce((select k.name from crm.speciality k where k.id::text = substr(v_key, 3)), 'Not written') when 'h:' then (select k.name from crm.centre k where k.id::text = substr(v_key, 3)) end,
    'rows', (select coalesce(jsonb_agg(jsonb_build_object('id', y.lead_id, 'pid', y.person_id, 'name', y.full_name, 'h1', y.health1_id, 'age', crm_private.age_of(y.date_of_birth), 'sex', y.gender, 'what', coalesce(nullif(btrim(y.what), ''), sp.name), 'at', y.at, 'source', coalesce(ca.name, so.name), 'place', ce.name, 'with', st.full_name, 'tries', y.tries, 'coming', y.coming,
        'reached', case when y.admitted_at is not null then 'admitted' when y.advised_at is not null then 'advised' when y.came_at is not null then 'came' when y.booked_at is not null then 'booked' when y.spoken_at is not null then 'spoken' else 'silent' end,
        'reached_at', coalesce(y.admitted_at, y.advised_at, y.came_at, y.booked_at, y.spoken_at), 'lost', case when y.closed_at is not null and y.came_at is null then coalesce(lr.name, 'Closed') end) order by y.pos), '[]'::jsonb)
      from y left join crm.campaign ca on ca.id = y.campaign_id left join crm.source so on so.id = y.source_id left join crm.speciality sp on sp.id = y.speciality_id join crm.centre ce on ce.id = y.centre_id left join crm.staff st on st.id = y.owner_id left join crm.lost_reason lr on lr.id = y.lost_id where y.pos > v_page * v_size and y.pos <= (v_page + 1) * v_size)) into v;
  select array_agg(distinct (e ->> 'pid')::uuid) into v_people from jsonb_array_elements(v -> 'rows') e;
  perform crm_private.log_list(case when v_export then 'campaign_patients_download' else 'campaign_patients' end, v_people, v_centre);
  return v;
end $$;
create or replace function crm.campaign_patients(p jsonb) returns jsonb language sql set search_path = '' as $$ select crm_private.campaign_patients(p) $$;

revoke execute on function crm_private.campaign_rows(uuid[], date, date, uuid) from public, anon, authenticated;
revoke execute on function crm_private.campaigns(jsonb), crm.campaigns(jsonb), crm_private.campaign_patients(jsonb), crm.campaign_patients(jsonb) from public, anon;
grant execute on function crm_private.campaigns(jsonb), crm.campaigns(jsonb), crm_private.campaign_patients(jsonb), crm.campaign_patients(jsonb) to authenticated, service_role;
