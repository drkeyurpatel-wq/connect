-- 0189: a referring doctor or a company is not put on the list twice, a doctor's links never lead to a closed page, and the beds of the next days can be read hospital by hospital.
--   1. network_like: whoever is on the list already with this number, or with a name that contains the one typed. For the hospitals whose list the reader may see. Two entries for one doctor split the
--   patients they sent, so "stopped sending" and "sent in 90 days" are wrong for both.
--   2. patient_aside says of every open thing whether its own page is open for the reader. A doctor who shares a patient with a colleague read there "Follow-up call, Dr V" with a link that said
--      "This page is not here"; now it leads to the patient's chart.
--   3. bed_week: how full each hospital will be on each of the next seven days, worked out as on the command centre (patients in bed, booked admissions, and the patients who usually come on top),
--      and the patients behind every number: who is booked for a day, who is to go home on it, who has no day for going home yet and which day would be usual for them. A doctor reads the numbers of the
--      whole hospital and the names of the own patients. The older occupancy_forecast stays for the version that is live; for a doctor it counted only the own patients.
--   4. api_key_list: whoever runs one hospital reads the keys of that hospital and those for all hospitals, not the keys of the others.
-- Touches nothing in public. Changes no table.
-- Rollback: revoke execute on crm.network_like(text, text, text, uuid), crm_private.network_like(text, text, text, uuid), crm.bed_week(jsonb), crm_private.bed_week(jsonb); patient_aside as it stands in 0174; api_key_list as it stands in 0021.
create or replace function crm_private.network_like(p_what text, p_name text, p_mobile text, p_not uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_at uuid[] := crm_private.centres_with('network.view') || crm_private.centres_with('network.manage'); v_m text := right(regexp_replace(coalesce(p_mobile, ''), '[^0-9]', '', 'g'), 10);
  v_n text := btrim(regexp_replace(regexp_replace(lower(coalesce(p_name, '')), '^\s*(dr|mr|mrs|ms|smt|shri)\.?\s+', ''), '[%_\\]', '', 'g'));
begin
  v_m := case when char_length(v_m) = 10 then v_m end; v_n := case when char_length(v_n) >= 3 then v_n end;
  if (v_m is null and v_n is null) or coalesce(cardinality(v_at), 0) = 0 then return '[]'::jsonb; end if;
  return (select coalesce(jsonb_agg(z.j order by z.same desc, z.exact desc, z.name), '[]'::jsonb) from (
    select x.name, x.same, x.exact, jsonb_build_object('id', x.id, 'name', x.name, 'where', x.place, 'centre_id', x.centre_id, 'centre', c.name, 'active', x.active, 'same_number', x.same, 'same_name', x.exact) as j
      from (select r.id, r.full_name as name, concat_ws(', ', r.clinic_name, r.area, r.city) as place, r.centre_id, r.active, coalesce(right(r.mobile, 10) = v_m, false) as same,
                coalesce(btrim(regexp_replace(lower(r.full_name), '^\s*(dr|mr|mrs|ms|smt|shri)\.?\s+', '')) = v_n, false) as exact, coalesce(lower(r.full_name) like '%' || v_n || '%', false) as near
              from crm.referrer r where p_what = 'referrer' and r.deleted_at is null and r.centre_id = any (v_at) and r.id is distinct from p_not
            union all select a.id, a.name, concat_ws(', ', a.contact_name), a.centre_id, a.active, coalesce(right(a.contact_mobile, 10) = v_m, false), coalesce(btrim(lower(a.name)) = v_n, false), coalesce(lower(a.name) like '%' || v_n || '%', false)
              from crm.corporate_account a where p_what = 'account' and a.deleted_at is null and a.centre_id = any (v_at) and a.id is distinct from p_not) x
      join crm.centre c on c.id = x.centre_id where x.same or x.exact or x.near order by x.same desc, x.exact desc, x.name limit 6) z);
end $$;
create or replace function crm.network_like(p_what text, p_name text, p_mobile text, p_not uuid default null) returns jsonb language sql stable security invoker set search_path = '' as $$ select crm_private.network_like(p_what, p_name, p_mobile, p_not) $$;
revoke execute on function crm_private.network_like(text, text, text, uuid), crm.network_like(text, text, text, uuid) from public, anon;
grant execute on function crm_private.network_like(text, text, text, uuid), crm.network_like(text, text, text, uuid) to authenticated, service_role;

-- Visits, operations, stays, second opinions and follow-ups are read only by the doctor they belong to; tests, insurance, home care and the rest by every doctor of the patient.
select crm_private.put_in('crm_private.patient_aside(uuid, uuid)', '''page'', crm_private.own_consultant_id() is null', array[
  '''may'', m.may) as j', '''may'', m.may, ''page'', crm_private.own_consultant_id() is null or l.consultant_id = crm_private.own_consultant_id() or l.kind not in (''appointment'', ''missed_visit'', ''opd'', ''opinion'', ''case'', ''redate'', ''stay'', ''theatre'', ''home'', ''followup'', ''review'', ''referral'', ''problem'', ''unreached'')) as j']);

create or replace function crm_private.bed_week(p jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_c uuid[] := crm_private.my_centres('bed.view', nullif(p ->> 'centre', '')::uuid); v_doc uuid := crm_private.own_consultant_id(); d0 date := crm_private.today_ist();
  v_way text := case when p ->> 'way' in ('in', 'out', 'past') then p ->> 'way' else 'none' end; v_day date := coalesce(nullif(p ->> 'day', '')::date, d0 + 1); v_at uuid := nullif(p ->> 'at', '')::uuid;
  v_page int := greatest(0, coalesce((p ->> 'page')::int, 0)); v_size int := 25; v_l uuid[]; v jsonb; v_people uuid[];
begin
  if coalesce(cardinality(v_c), 0) = 0 then raise exception 'Your role does not include beds' using errcode = 'insufficient_privilege'; end if;
  v_l := case when v_at = any (v_c) then array[v_at] else v_c end;
  with ib as materialized (
    select a.id, a.centre_id, a.person_id, a.consultant_id, a.speciality_id, a.admission_case_id, a.admitted_at, a.expected_discharge_on as d, a.current_bed_id
      from crm.admission a where a.centre_id = any (v_c) and a.status = 'admitted' and a.deleted_at is null and not a.is_training),
  du as materialized (
    select k.id, k.centre_id, k.person_id, k.consultant_id, k.speciality_id, k.planned_admission_on as d, k.procedure_text, k.room_type
      from crm.admission_case k where k.centre_id = any (v_c) and k.closed_at is null and k.deleted_at is null and not k.is_training and k.planned_admission_on between d0 and d0 + 6
        and not exists (select 1 from crm.admission a where a.admission_case_id = k.id and a.deleted_at is null and a.admitted_at is not null)),
  r as materialized (
    select 'case' as kind, u.id as item, u.centre_id, u.person_id, u.consultant_id, u.speciality_id, u.procedure_text as what, u.d, null::timestamptz as since, u.room_type as spot
      from du u where v_way = 'in' and u.d = v_day and u.centre_id = any (v_l) and (v_doc is null or u.consultant_id = v_doc)
    union all
    select 'stay', i.id, i.centre_id, i.person_id, i.consultant_id, i.speciality_id, k.procedure_text, i.d, i.admitted_at, b.code
      from ib i left join crm.admission_case k on k.id = i.admission_case_id left join crm.bed b on b.id = i.current_bed_id
      where v_way <> 'in' and i.centre_id = any (v_l) and (v_doc is null or i.consultant_id = v_doc) and case v_way when 'out' then (i.d = v_day or (v_day = d0 and i.d < d0)) when 'past' then i.d < d0 else i.d is null end),
  y as materialized (select r.*, pe.full_name, pe.health1_id, pe.date_of_birth, pe.gender, row_number() over (order by case when v_way = 'none' then r.since end, case when v_way = 'past' then r.d end, ce.display_order, r.spot, pe.full_name, r.item) as pos
      from r join crm.person pe on pe.id = r.person_id join crm.centre ce on ce.id = r.centre_id)
  select jsonb_build_object('today', d0, 'way', v_way, 'day', v_day, 'at', case when v_at = any (v_c) then v_at end, 'own', v_doc is not null, 'found', (select count(*) from y), 'page', v_page, 'size', v_size,
    'full', coalesce((select g.target from crm.measure_target g where g.code = 'BEDS_TAKEN' and g.deleted_at is null and (g.centre_id is null or (cardinality(v_c) = 1 and g.centre_id = v_c[1])) order by g.centre_id nulls last limit 1), 90),
    'none', (select count(*) from ib where ib.d is null and (v_doc is null or ib.consultant_id = v_doc)), 'past', (select count(*) from ib where ib.d < d0 and (v_doc is null or ib.consultant_id = v_doc)),
    'hospitals', (select coalesce(jsonb_agg(jsonb_build_object('id', ce.id, 'name', ce.name, 'days', (select jsonb_agg(jsonb_build_object('day', b.day, 'cap', b.cap, 'stays', b.stays, 'planned', b.planned, 'usual', b.usual,
          'in', (select count(*) from du u where u.centre_id = ce.id and u.d = b.day), 'out', (select count(*) from ib i where i.centre_id = ce.id and (i.d = b.day or (b.day = d0 and i.d < d0)))) order by b.day) from crm_private.bed_days(array[ce.id], 7) b)) order by ce.display_order, ce.name), '[]'::jsonb)
        from crm.centre ce where ce.id = any (v_c)),
    'rows', (select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object('id', y.item, 'kind', y.kind, 'pid', y.person_id, 'name', y.full_name, 'h1', y.health1_id, 'age', crm_private.age_of(y.date_of_birth), 'sex', y.gender, 'what', coalesce(y.what, sp.name), 'doctor', co.full_name, 'place', ce.name,
          'on', y.d, 'nth', case when y.since is not null then greatest(1, d0 - (y.since at time zone 'Asia/Kolkata')::date + 1) end, 'spot', y.spot, 'stage', lr.stage, 'risk', lr.risk,
          'usual', case when v_way = 'none' then (select greatest(d0 + 1, (y.since at time zone 'Asia/Kolkata')::date + us.n) from (select crm_private.usual_stay(y.what, y.speciality_id) as n) us) end)) order by y.pos), '[]'::jsonb)
        from y join crm.centre ce on ce.id = y.centre_id left join crm.consultant co on co.id = y.consultant_id left join crm.speciality sp on sp.id = y.speciality_id
          left join lateral (select l.stage, l.risk from crm.line_row l where l.open and l.kind = y.kind and l.subject_id = y.item limit 1) lr on true
        where y.pos > v_page * v_size and y.pos <= (v_page + 1) * v_size)) into v;
  select array_agg(distinct (e ->> 'pid')::uuid) into v_people from jsonb_array_elements(v -> 'rows') e;
  perform crm_private.log_list('beds_next_days', v_people, case when cardinality(v_l) = 1 then v_l[1] end);
  return v;
end $$;
create or replace function crm.bed_week(p jsonb) returns jsonb language sql security invoker set search_path = '' as $$ select crm_private.bed_week(p) $$;
revoke execute on function crm_private.bed_week(jsonb), crm.bed_week(jsonb) from public, anon;
grant execute on function crm_private.bed_week(jsonb), crm.bed_week(jsonb) to authenticated, service_role;

-- The keys of another hospital are not this reader's business; a key for all hospitals sends enquiries here too.
create or replace function crm_private.api_key_list() returns table (id uuid, name text, key_prefix text, scopes text[], centre_name text, active boolean, last_used_at timestamptz, created_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select k.id, k.name, k.key_prefix, k.scopes, c.name, k.active, k.last_used_at, k.created_at
  from crm_private.api_key k left join crm.centre c on c.id = k.centre_id
  where crm_private.can_any('masters.manage') and (k.centre_id is null or crm_private.can('masters.manage', k.centre_id))
  order by k.active desc, k.created_at desc
$$;
