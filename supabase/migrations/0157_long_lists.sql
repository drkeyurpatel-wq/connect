-- Lists that stay right with thousands of rows. Several older lists read a few hundred rows and worked out their numbers on the screen; whatever came after
-- that stayed out of sight without a word. Now the database counts, and the screens search and page through all rows.
--   loyalty_numbers, network_numbers, feedback_numbers, grievance_numbers, insurer_numbers, inbox_numbers, gate_numbers, call_log_numbers, late_by_desk:
--     the numbers above a list. They run with the rights of the person who asks, so nobody counts what they may not read.
--   price_list: package prices, one procedure at a time with all its rooms and payers. camp_list: health camps with what came of them.
--   op_key: a helper of our own functions, not to be called from outside.
-- Rollback: the screens of before do not call these functions; revoke execute on them from authenticated.

revoke execute on function crm_private.op_key(text) from public, anon, authenticated;

-- Rules that asked the same question again for every single row (400 ms for the visitors of one day); now once for the whole list. Who may read what stays as it was.
alter policy visitor_pass_read on crm.visitor_pass using (centre_id = any ((select crm_private.centres_with('visitor.scan'))::uuid[]) or centre_id = any ((select crm_private.centres_with('bed.view'))::uuid[]) or centre_id = any ((select crm_private.centres_with('stay.service'))::uuid[])
  or centre_id = any ((select crm_private.centres_with('stay.plan'))::uuid[]) or centre_id = any ((select crm_private.centres_with('admission.manage'))::uuid[]));
alter policy visitor_scan_read on crm.visitor_scan using (centre_id = any ((select crm_private.centres_with('visitor.scan'))::uuid[]) or centre_id = any ((select crm_private.centres_with('stay.service'))::uuid[]) or centre_id = any ((select crm_private.centres_with('stay.plan'))::uuid[]) or centre_id = any ((select crm_private.centres_with('admission.manage'))::uuid[]));
alter policy home_care_request_read on crm.home_care_request using (centre_id = any ((select crm_private.centres_with('followup.view'))::uuid[]) or centre_id = any ((select crm_private.centres_with('discharge.work'))::uuid[]) or centre_id = any ((select crm_private.centres_with('stay.plan'))::uuid[]));
alter policy home_care_visit_read on crm.home_care_visit using (centre_id = any ((select crm_private.centres_with('followup.view'))::uuid[]) or centre_id = any ((select crm_private.centres_with('discharge.work'))::uuid[]) or centre_id = any ((select crm_private.centres_with('stay.plan'))::uuid[]));
alter policy campaign_click_read on crm.campaign_click using ((select crm_private.can_any('marketing.view')));
alter policy offline_spend_read on crm.offline_spend using ((select crm_private.can_any('marketing.view')));
alter policy landing_page_read on crm.landing_page using ((select crm_private.can_any('marketing.view')) or (select crm_private.can_any('marketing.manage')));

create or replace function crm.loyalty_numbers(p_centre uuid default null) returns jsonb language sql stable set search_path = '' as $$
  with d as (select crm_private.today_ist() as today),
  c as materialized (
    select k.id, t.code, k.status = 'active' and k.ends_on >= d.today as live, k.status = 'active' and k.ends_on between d.today and d.today + 30 as due, k.status = 'expired' or k.ends_on < d.today as ended
    from crm.loyalty_card k join crm.loyalty_tier t on t.id = k.tier_id cross join d
    where k.deleted_at is null and k.status <> 'cancelled' and (p_centre is null or k.centre_id = p_centre))
  select jsonb_build_object(
    'live', (select count(*) from c where c.live), 'due', (select count(*) from c where c.due), 'ended', (select count(*) from c where c.ended),
    'tiers', (select coalesce(jsonb_object_agg(x.code, x.n), '{}') from (select c.code, count(*) as n from c where c.live group by c.code) x),
    'members', (select count(*) from crm.loyalty_member m join c on c.id = m.card_id and c.live where m.removed_at is null and m.deleted_at is null),
    'saved', (select coalesce(sum(l.discount_paise + l.points_value_paise), 0) from crm.loyalty_ledger l join c on c.id = l.card_id and c.live where l.kind = 'bill' and l.deleted_at is null))
$$;

create or replace function crm.network_numbers(p_centre uuid default null) returns jsonb language sql stable set search_path = '' as $$
  with d as (select crm_private.today_ist() as today),
  r as materialized (select x.id, x.created_at from crm.referrer x where x.deleted_at is null and x.active and (p_centre is null or x.centre_id = p_centre)),
  v as (select distinct on (x.referrer_id) x.referrer_id, x.next_visit_on from crm.referrer_visit x where x.deleted_at is null order by x.referrer_id, x.visited_at desc),
  f as (select x.referrer_id, count(*) as total, count(*) filter (where x.referred_on > d.today - 90) as recent from crm.referral x join crm.person p on p.id = x.person_id and not p.is_training cross join d where x.deleted_at is null group by x.referrer_id)
  select jsonb_build_object(
    'all', count(*), 'due', count(*) filter (where v.next_visit_on <= (select d.today from d)), 'stopped', count(*) filter (where f.total > 0 and f.recent = 0), 'new', count(*) filter (where r.created_at > now() - interval '30 days'), 'sent', coalesce(sum(f.recent), 0),
    'accounts', (select count(*) from crm.corporate_account a where a.deleted_at is null and a.active and (p_centre is null or a.centre_id = p_centre)),
    'renew', (select count(*) from crm.corporate_live a where a.active and (a.contract_ended or a.contract_ending_soon) and (p_centre is null or a.centre_id = p_centre)))
  from r left join v on v.referrer_id = r.id left join f on f.referrer_id = r.id
$$;

-- Practice records do not count: a trainee's score is not a patient's.
create or replace function crm.feedback_numbers(p_centre uuid default null, p_consultant uuid default null, p_days integer default 30) returns jsonb language sql stable set search_path = '' as $$
  with s as materialized (
    select v.score, v.recovery_status, v.recovery_open_seconds, v.taken_at >= (crm_private.today_ist() - p_days)::timestamp at time zone 'Asia/Kolkata' as recent
    from crm.survey_live v
    where not v.is_training and (p_centre is null or v.centre_id = p_centre) and (p_consultant is null or v.consultant_id = p_consultant)
      and (v.recovery_status = 'open' or v.taken_at >= (crm_private.today_ist() - p_days)::timestamp at time zone 'Asia/Kolkata'))
  select jsonb_build_object('taken', count(*) filter (where s.recent), 'average', round(avg(s.score) filter (where s.recent), 1), 'low', count(*) filter (where s.recent and s.score <= 6), 'happy', count(*) filter (where s.recent and s.score >= 9),
    'waiting', count(*) filter (where s.recovery_status = 'open'), 'waiting_late', count(*) filter (where s.recovery_status = 'open' and s.recovery_open_seconds > 86400)) from s
$$;

create or replace function crm.grievance_numbers(p_centre uuid default null, p_month date default null) returns jsonb language sql stable set search_path = '' as $$
  with m as (select date_trunc('month', coalesce(p_month, crm_private.today_ist()))::date as d0),
  g as materialized (
    select x.status, x.category, x.severity, x.overdue, x.acknowledged_at, x.acknowledged_in_time, x.resolved_at, x.resolved_in_time, x.complainant_informed, x.complainant_satisfied,
           to_char(x.received_at at time zone 'Asia/Kolkata', 'YYYY-MM') as mm, to_char(x.received_at at time zone 'Asia/Kolkata', 'YYYY-MM') = to_char(m.d0, 'YYYY-MM') as here
    from crm.grievance_live x cross join m where p_centre is null or x.centre_id = p_centre)
  select jsonb_build_object(
    'open', count(*) filter (where g.status in ('open', 'acknowledged', 'investigating')), 'late', count(*) filter (where g.overdue), 'review', count(*) filter (where g.status = 'resolved'),
    'received', count(*) filter (where g.here), 'acked', count(*) filter (where g.here and g.acknowledged_at is not null), 'acked_in_time', count(*) filter (where g.here and g.acknowledged_in_time),
    'resolved', count(*) filter (where g.here and g.resolved_at is not null), 'resolved_in_time', count(*) filter (where g.here and g.resolved_in_time), 'told', count(*) filter (where g.here and g.resolved_at is not null and g.complainant_informed),
    'asked', count(*) filter (where g.here and g.resolved_at is not null and g.complainant_satisfied in ('yes', 'no')), 'satisfied', count(*) filter (where g.here and g.resolved_at is not null and g.complainant_satisfied = 'yes'),
    'kinds', (select coalesce(jsonb_agg(jsonb_build_object('key', k.category, 'n', k.n) order by k.n desc, k.category), '[]') from (select y.category, count(*) as n from g y where y.here group by y.category) k),
    'severity', (select coalesce(jsonb_object_agg(k.severity, k.n), '{}') from (select y.severity, count(*) as n from g y where y.here group by y.severity) k),
    'months', (select coalesce(jsonb_agg(k.mm order by k.mm desc), '[]') from (select distinct y.mm from g y order by y.mm desc limit 36) k))
  from g
$$;

-- How each insurer does with what we sent: how long it takes, how often it asks, refuses, and how much of what we asked for it approves (as a share, no amounts).
create or replace function crm.insurer_numbers(p_centre uuid default null, p_days integer default 30) returns jsonb language sql stable set search_path = '' as $$
  with r as materialized (
    select q.payer_id, q.payer_name, q.status, q.query_at, q.turnaround_seconds, q.requested_paise, q.approved_paise, q.decided_at is not null and q.status <> 'withdrawn' as done
    from crm.insurance_request_live q
    where not q.is_training and (p_centre is null or q.centre_id = p_centre) and (q.created_at >= now() - make_interval(days => p_days) or q.status in ('to_send', 'sent', 'query'))),
  x as (
    select r.payer_id as id, min(r.payer_name) as name, count(*) as n, count(*) filter (where r.status in ('to_send', 'sent', 'query')) as open, percentile_disc(0.5) within group (order by r.turnaround_seconds) filter (where r.done and r.turnaround_seconds is not null) as usual,
           count(*) filter (where r.query_at is not null) as asked, count(*) filter (where r.done) as done, count(*) filter (where r.done and r.status = 'refused') as refused,
           round(100.0 * coalesce(sum(r.approved_paise) filter (where r.done), 0) / nullif(sum(r.requested_paise) filter (where r.done), 0)) as approved_share
    from r group by r.payer_id)
  select coalesce(jsonb_agg(to_jsonb(x) order by x.n desc, x.name), '[]') from x
$$;

create or replace function crm.inbox_numbers(p_centre uuid default null) returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object('open', count(*), 'mine', count(*) filter (where c.assigned_staff_id = me.id), 'unassigned', count(*) filter (where c.assigned_staff_id is null), 'unread', count(*) filter (where c.unread_count > 0))
  from crm.conversation c cross join (select crm_private.current_staff_id() as id) me where c.deleted_at is null and c.status = 'open' and (p_centre is null or c.centre_id = p_centre)
$$;

create or replace function crm.gate_numbers(p_centre uuid default null) returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'inside', (select count(*) from crm.visitor_pass v where v.inside and v.stopped_at is null and v.deleted_at is null and (p_centre is null or v.centre_id = p_centre)),
    'let_in', count(*) filter (where s.result = 'ok'), 'refused', count(*) filter (where s.result <> 'ok'))
  from crm.visitor_scan s where s.direction = 'in' and s.created_at >= crm_private.today_ist()::timestamp at time zone 'Asia/Kolkata' and (p_centre is null or s.centre_id = p_centre)
$$;

create or replace function crm.call_log_numbers(p_batch uuid) returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object('waiting', count(*) filter (where c.waiting_for_call_back), 'several', count(*) filter (where c.match_status = 'several'), 'no_agent', count(*) filter (where c.staff_id is null)) from crm.call_live c where c.import_batch_id = p_batch
$$;

-- Work past its time, by the desk that has it. No patient is named, so it may stand on the screen of the morning meeting.
create or replace function crm.late_by_desk(p_centre uuid default null) returns jsonb language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', x.owner_role_id, 'desk', r.name, 'n', x.n) order by x.n desc, r.name), '[]')
  from (select t.owner_role_id, count(*) as n from crm.task t where t.status = 'open' and t.deleted_at is null and t.due_at < now() and (p_centre is null or t.centre_id = p_centre) group by t.owner_role_id) x
  left join crm.role r on r.id = x.owner_role_id
$$;

create or replace function crm.price_list(p_centre uuid default null, p_pay text default null, p_q text default null, p_page integer default 0, p_size integer default 50) returns jsonb language sql stable set search_path = '' as $$
  with f as (select nullif(btrim(lower(p_q)), '') as q, nullif(p_pay, '') as pay, greatest(p_page, 0) as page, least(greatest(p_size, 1), 200) as size),
  pr as materialized (select x.id, x.name, f.q is null or position(f.q in lower(x.name)) > 0 or position(f.q in lower(coalesce(sp.name, ''))) > 0 as fits from crm.procedure x left join crm.speciality sp on sp.id = x.speciality_id cross join f where x.active and x.deleted_at is null),
  k as materialized (
    select t.id, t.procedure_id, t.room_type, t.centre_id, pr.name from crm.tariff_package t join pr on pr.id = t.procedure_id cross join f
    where t.active and t.deleted_at is null and (p_centre is null or t.centre_id = p_centre) and (f.pay is null or t.payer_type = f.pay) and (pr.fits or position(f.q in lower(coalesce(t.name, ''))) > 0)),
  p as materialized (select k.procedure_id, min(k.name) as name from k group by k.procedure_id),
  here as (select p.procedure_id from p order by p.name, p.procedure_id limit (select f.size from f) offset (select f.page * f.size from f))
  select jsonb_build_object('total', (select count(*) from p), 'rooms', (select coalesce(jsonb_agg(y.r order by y.r), '[]') from (select distinct k.room_type as r from k) y), 'centres', (select count(distinct k.centre_id) from k),
    'rows', (select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'centre_id', c.centre_id, 'centre_name', c.centre_name, 'procedure_id', c.procedure_id, 'procedure_name', c.procedure_name, 'speciality_name', c.speciality_name, 'room_type', c.room_type, 'payer_type', c.payer_type,
                       'amount_paise', c.amount_paise, 'stay_days', c.stay_days, 'inclusions', c.inclusions, 'exclusions', c.exclusions, 'note', c.note) order by c.procedure_name, c.procedure_id, c.amount_paise), '[]')
             from k join here on here.procedure_id = k.procedure_id join crm.package_catalogue c on c.id = k.id))
$$;

create or replace function crm.camp_list(p_centre uuid default null, p_page integer default 0, p_size integer default 50) returns jsonb language sql stable set search_path = '' as $$
  with c as materialized (
    select k.id, k.name, k.starts_on, k.ends_on, k.active, ce.name as centre_name from crm.campaign k left join crm.centre ce on ce.id = k.centre_id
    where k.kind = 'camp' and k.deleted_at is null and (p_centre is null or k.centre_id = p_centre) order by k.starts_on desc nulls last, k.name, k.id
    limit least(greatest(p_size, 1), 200) offset greatest(p_page, 0) * least(greatest(p_size, 1), 200)),
  s as (select x.campaign_id, count(*) as screened, count(*) filter (where x.needs_doctor) as needs_doctor, count(*) filter (where x.came_to_opd) as came, count(*) filter (where x.admitted) as admitted from crm.camp_screening_live x where x.campaign_id in (select c.id from c) group by x.campaign_id)
  select jsonb_build_object('total', (select count(*) from crm.campaign k where k.kind = 'camp' and k.deleted_at is null and (p_centre is null or k.centre_id = p_centre)),
    'rows', (select coalesce(jsonb_agg(to_jsonb(c) || jsonb_build_object('screened', coalesce(s.screened, 0), 'needs_doctor', coalesce(s.needs_doctor, 0), 'came', coalesce(s.came, 0), 'admitted', coalesce(s.admitted, 0)) order by c.starts_on desc nulls last, c.name, c.id), '[]') from c left join s on s.campaign_id = c.id))
$$;

-- Who may look after a referring doctor or a company: staff with the network right, not every member of staff of six hospitals.
create or replace function crm_private.network_owners() returns table (id uuid, full_name text, place text) language sql stable security definer set search_path = '' as $$
  select s.id, s.full_name, coalesce(string_agg(distinct ce.name, ', ' order by ce.name), 'All hospitals')
  from crm.staff s join crm.staff_role sr on sr.staff_id = s.id and sr.active and sr.deleted_at is null join crm.role_permission rp on rp.role_id = sr.role_id and rp.deleted_at is null
  join crm.permission p on p.id = rp.permission_id and p.code in ('network.view', 'network.manage') left join crm.centre ce on ce.id = sr.centre_id
  where s.active and s.deleted_at is null and crm_private.can_any('network.manage')
    and (sr.centre_id is null or sr.centre_id = any ((select crm_private.centres_with('network.manage'))::uuid[]))
  group by s.id, s.full_name order by s.full_name
$$;
create or replace function crm.network_owners() returns table (id uuid, full_name text, place text) language sql stable set search_path = '' as $$ select * from crm_private.network_owners() $$;

revoke execute on function crm.loyalty_numbers(uuid), crm.network_numbers(uuid), crm.feedback_numbers(uuid, uuid, integer), crm.grievance_numbers(uuid, date), crm.insurer_numbers(uuid, integer), crm.inbox_numbers(uuid), crm.gate_numbers(uuid),
  crm.call_log_numbers(uuid), crm.late_by_desk(uuid), crm.price_list(uuid, text, text, integer, integer), crm.camp_list(uuid, integer, integer), crm.network_owners(), crm_private.network_owners() from public, anon;
grant execute on function crm.loyalty_numbers(uuid), crm.network_numbers(uuid), crm.feedback_numbers(uuid, uuid, integer), crm.grievance_numbers(uuid, date), crm.insurer_numbers(uuid, integer), crm.inbox_numbers(uuid), crm.gate_numbers(uuid),
  crm.call_log_numbers(uuid), crm.late_by_desk(uuid), crm.price_list(uuid, text, text, integer, integer), crm.camp_list(uuid, integer, integer), crm.network_owners(), crm_private.network_owners() to authenticated, service_role;
