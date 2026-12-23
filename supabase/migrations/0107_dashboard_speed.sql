-- Faster dashboard charts. crm.dash_series and crm.dash_breakdown (0106) read with the caller's rights, so the centre and
-- role rules were checked row by row and a dashboard took over a second. They now work out once what the caller may see
-- (the centres they can see, whether they are a doctor limited to their own patients, and which areas their role covers)
-- and count with plain filters. The answers are the same: a doctor still sees only their own patients, and an area the
-- role does not cover counts as zero.
-- Rollback: re-run the two functions from 0106_dashboard_data.sql.

create or replace function crm_private.dash_scope(p_centre uuid)
returns table (centres uuid[], own_consultant uuid, leads boolean, appts boolean, opd boolean, cases boolean, beds boolean, ot boolean)
language sql stable security definer set search_path = '' as $$
  select
    array(select c.id from crm.centre c where c.deleted_at is null and (p_centre is null or c.id = p_centre) and crm_private.sees_centre(c.id)),
    crm_private.own_consultant_id(),
    crm_private.can_any('lead.view'), crm_private.can_any('appointment.view'), crm_private.can_any('opd.view'),
    crm_private.can_any('case.view'), crm_private.can_any('bed.view'), crm_private.can_any('ot.view')
$$;

create or replace function crm.dash_series(p_centre uuid default null, p_days int default 30) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare s record; v_days int := least(greatest(coalesce(p_days, 30), 7), 120); v_d0 date := (now() at time zone 'Asia/Kolkata')::date - (least(greatest(coalesce(p_days, 30), 7), 120) - 1);
  v_t0 timestamptz := ((now() at time zone 'Asia/Kolkata')::date - (least(greatest(coalesce(p_days, 30), 7), 120) - 1))::timestamp at time zone 'Asia/Kolkata'; out jsonb;
begin
  select * into s from crm_private.dash_scope(p_centre);
  with days as (select (v_d0 + i) as day from generate_series(0, v_days - 1) i)
  select coalesce(jsonb_agg(jsonb_build_object(
      'day', days.day,
      'leads', coalesce(l.n, 0), 'appointments', coalesce(ap.n, 0), 'opd', coalesce(o.n, 0), 'advised', coalesce(k.n, 0),
      'admitted', coalesce(ad.n, 0), 'discharged', coalesce(ds.n, 0), 'theatre', coalesce(ot.n, 0)) order by days.day), '[]'::jsonb) into out
  from days
  left join (select (x.created_at at time zone 'Asia/Kolkata')::date as day, count(*) as n from crm.lead x
             where s.leads and s.own_consultant is null and x.deleted_at is null and not x.is_training and x.created_at >= v_t0 and x.centre_id = any (s.centres) group by 1) l on l.day = days.day
  left join (select (x.slot_start at time zone 'Asia/Kolkata')::date as day, count(*) as n from crm.appointment x
             where s.appts and x.deleted_at is null and not x.is_training and x.status <> 'cancelled' and x.slot_start >= v_t0 and x.centre_id = any (s.centres)
               and (s.own_consultant is null or x.consultant_id = s.own_consultant) group by 1) ap on ap.day = days.day
  left join (select x.visit_date as day, count(*) as n from crm.opd_visit x
             where s.opd and x.deleted_at is null and not x.is_training and x.status <> 'cancelled' and x.visit_date >= v_d0 and x.centre_id = any (s.centres)
               and (s.own_consultant is null or x.consultant_id = s.own_consultant) group by 1) o on o.day = days.day
  left join (select (x.advised_at at time zone 'Asia/Kolkata')::date as day, count(*) as n from crm.admission_case x
             where s.cases and x.deleted_at is null and not x.is_training and x.advised_at >= v_t0 and x.centre_id = any (s.centres)
               and (s.own_consultant is null or x.consultant_id = s.own_consultant) group by 1) k on k.day = days.day
  left join (select (x.admitted_at at time zone 'Asia/Kolkata')::date as day, count(*) as n from crm.admission x
             where s.beds and x.deleted_at is null and not x.is_training and x.admitted_at >= v_t0 and x.centre_id = any (s.centres)
               and (s.own_consultant is null or x.consultant_id = s.own_consultant) group by 1) ad on ad.day = days.day
  left join (select (x.discharged_at at time zone 'Asia/Kolkata')::date as day, count(*) as n from crm.admission x
             where s.beds and x.deleted_at is null and not x.is_training and x.discharged_at >= v_t0 and x.centre_id = any (s.centres)
               and (s.own_consultant is null or x.consultant_id = s.own_consultant) group by 1) ds on ds.day = days.day
  left join (select (x.slot_start at time zone 'Asia/Kolkata')::date as day, count(*) as n from crm.ot_booking x
             where s.ot and x.deleted_at is null and not x.is_training and x.status <> 'cancelled' and x.slot_start >= v_t0 and x.centre_id = any (s.centres)
               and (s.own_consultant is null or x.consultant_id = s.own_consultant) group by 1) ot on ot.day = days.day;
  return out;
end $$;

create or replace function crm.dash_breakdown(p_centre uuid default null, p_days int default 30) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare s record; v_t0 timestamptz := ((now() at time zone 'Asia/Kolkata')::date - (least(greatest(coalesce(p_days, 30), 7), 120) - 1))::timestamp at time zone 'Asia/Kolkata';
  v_d0 date := (now() at time zone 'Asia/Kolkata')::date - (least(greatest(coalesce(p_days, 30), 7), 120) - 1); v_leads uuid[]; out jsonb;
begin
  select * into s from crm_private.dash_scope(p_centre);
  select coalesce(array_agg(x.id), '{}') into v_leads from crm.lead x
  where s.leads and s.own_consultant is null and x.deleted_at is null and not x.is_training and x.created_at >= v_t0 and x.centre_id = any (s.centres);
  select jsonb_build_object(
    'by_source', (select coalesce(jsonb_agg(jsonb_build_object('label', q.label, 'n', q.n) order by q.n desc), '[]') from (
        select so.name as label, count(*) as n from crm.lead x join crm.source so on so.id = x.source_id where x.id = any (v_leads) group by so.name) q),
    'opd_by_doctor', (select coalesce(jsonb_agg(jsonb_build_object('label', q.label, 'n', q.n) order by q.n desc), '[]') from (
        select c.full_name as label, count(*) as n from crm.opd_visit x join crm.consultant c on c.id = x.consultant_id
        where s.opd and x.deleted_at is null and not x.is_training and x.status <> 'cancelled' and x.visit_date >= v_d0 and x.centre_id = any (s.centres)
          and (s.own_consultant is null or x.consultant_id = s.own_consultant) group by c.full_name) q),
    'adm_by_speciality', (select coalesce(jsonb_agg(jsonb_build_object('label', q.label, 'n', q.n) order by q.n desc), '[]') from (
        select coalesce(sp.name, 'Not set') as label, count(*) as n from crm.admission x left join crm.speciality sp on sp.id = x.speciality_id
        where s.beds and x.deleted_at is null and not x.is_training and x.admitted_at >= v_t0 and x.centre_id = any (s.centres)
          and (s.own_consultant is null or x.consultant_id = s.own_consultant) group by 1) q),
    'by_payer', (select coalesce(jsonb_agg(jsonb_build_object('label', q.label, 'n', q.n) order by q.n desc), '[]') from (
        select case x.payer_type when 'cash' then 'Self-pay' when 'insurance' then 'Insurance' when 'pmjay' then 'PMJAY / MA' when 'corporate' then 'Company' when 'other_scheme' then 'Other scheme' else 'Not set' end as label, count(*) as n
        from crm.admission x where s.beds and x.deleted_at is null and not x.is_training and x.admitted_at >= v_t0 and x.centre_id = any (s.centres)
          and (s.own_consultant is null or x.consultant_id = s.own_consultant) group by 1) q),
    'funnel', jsonb_build_object(
      'leads', cardinality(v_leads),
      'booked', (select count(distinct a.lead_id) from crm.appointment a where a.lead_id = any (v_leads) and a.deleted_at is null),
      'came', (select count(distinct v.lead_id) from crm.opd_visit v where v.lead_id = any (v_leads) and v.deleted_at is null and v.status <> 'cancelled'),
      'advised', (select count(distinct k.lead_id) from crm.admission_case k where k.lead_id = any (v_leads) and k.deleted_at is null),
      'admitted', (select count(distinct k.lead_id) from crm.admission_case k join crm.admission d on d.admission_case_id = k.id
                   where k.lead_id = any (v_leads) and k.deleted_at is null and d.deleted_at is null and d.admitted_at is not null))
  ) into out;
  return out;
end $$;

revoke execute on function crm_private.dash_scope(uuid) from public, anon;
grant execute on function crm_private.dash_scope(uuid) to authenticated, service_role;
