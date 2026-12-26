-- Work queues at network size. One function serves the list of every department: views with counts, the stages with what is at stake,
-- filters, search, sorting and paging, all worked out here from crm.line_row. Beside it: the side panel of one patient, and the numbers of the menu.
-- Also keeps the query plan of the one-patient refresh, so a save costs a few milliseconds instead of fifty.
-- Rollback: revoke execute on the new functions in schema crm; put back crm_private.line_refresh from 0127.

-- 1. Bringing the patients of one save up to date, with a plan that is kept.
create or replace function crm_private.line_refresh_people(p_people uuid[]) returns int language plpgsql security definer set search_path = '' set plan_cache_mode = force_generic_plan as $$
declare n int;
begin
  with c as materialized (select * from crm_private.line_calc where person_id = any (p_people)),
  gone as (update crm.line_row r set open = false, closed_at = now(), updated_at = now() where r.open and r.person_id = any (p_people) and not exists (select 1 from c where c.kind = r.kind and c.subject_id = r.subject_id) returning 1),
  up as (
    insert into crm.line_row as r (kind, subject_id, centre_id, person_id, stop, stage, stage_since, what, consultant_id, doctor, speciality_id, payer_type, payer_id, value_paise, state, state_on, plan_on, at, since, ticket, task_id, task_code, desk_id, staff_id, due_at, attempts, late_from, nobody, last_contact_at, risk, reasons, is_training, opened_at)
    select kind, subject_id, centre_id, person_id, stop, stage, coalesce(since, now()), what, consultant_id, doctor, speciality_id, payer_type, payer_id, value_paise, state, state_on, plan_on, at, since, ticket, task_id, task_code, desk_id, staff_id, due_at, attempts, late_from, nobody, last_contact_at, risk, reasons, is_training, coalesce(since, now()) from c
    on conflict (kind, subject_id) do update set centre_id = excluded.centre_id, person_id = excluded.person_id, stop = excluded.stop, stage = excluded.stage, stage_since = case when r.stage <> excluded.stage or not r.open then now() else r.stage_since end,
      what = excluded.what, consultant_id = excluded.consultant_id, doctor = excluded.doctor, speciality_id = excluded.speciality_id, payer_type = excluded.payer_type, payer_id = excluded.payer_id, value_paise = excluded.value_paise,
      state = excluded.state, state_on = excluded.state_on, plan_on = excluded.plan_on, at = excluded.at, since = excluded.since, ticket = excluded.ticket, task_id = excluded.task_id, task_code = excluded.task_code, desk_id = excluded.desk_id, staff_id = excluded.staff_id,
      due_at = excluded.due_at, attempts = excluded.attempts, late_from = excluded.late_from, nobody = excluded.nobody, last_contact_at = excluded.last_contact_at, risk = excluded.risk, reasons = excluded.reasons, is_training = excluded.is_training, open = true, closed_at = null, updated_at = now()
    where (r.centre_id, r.person_id, r.stop, r.stage, r.what, r.consultant_id, r.doctor, r.speciality_id, r.payer_type, r.payer_id, r.value_paise, r.state, r.state_on, r.plan_on, r.at, r.since, r.ticket, r.task_id, r.task_code, r.desk_id, r.staff_id, r.due_at, r.attempts, r.late_from, r.nobody, r.last_contact_at, r.risk, r.reasons, r.is_training, r.open)
      is distinct from (excluded.centre_id, excluded.person_id, excluded.stop, excluded.stage, excluded.what, excluded.consultant_id, excluded.doctor, excluded.speciality_id, excluded.payer_type, excluded.payer_id, excluded.value_paise, excluded.state, excluded.state_on, excluded.plan_on, excluded.at, excluded.since, excluded.ticket, excluded.task_id, excluded.task_code, excluded.desk_id, excluded.staff_id, excluded.due_at, excluded.attempts, excluded.late_from, excluded.nobody, excluded.last_contact_at, excluded.risk, excluded.reasons, excluded.is_training, true)
    returning 1)
  select (select count(*) from up) + (select count(*) from gone) into n;
  return n;
end $$;
create or replace function crm_private.line_flush() returns trigger language plpgsql security definer set search_path = '' as $$
declare v text := coalesce(current_setting('crm.line_people', true), '');
begin
  if v = '' then return null; end if;
  perform set_config('crm.line_people', '', true);
  begin perform crm_private.line_refresh_people(string_to_array(rtrim(v, ','), ',')::uuid[]);
  exception when others then raise warning 'line refresh skipped: %', sqlerrm;
  end;
  return null;
end $$;
create index if not exists line_row_stop_open_idx on crm.line_row (stop, centre_id) where open;
create index if not exists line_row_task_idx on crm.line_row (task_id) where open;

-- 2. What the signed-in person may see: each stop of the line with its hospitals. One look instead of one per stop and hospital.
create or replace function crm_private.my_stops(p_centre uuid default null) returns table (stop text, centres uuid[]) language sql stable security definer set search_path = '' as $$
  with mine as materialized (
    select distinct p.code, sr.centre_id from crm.staff_role sr join crm.role r on r.id = sr.role_id and r.active and r.deleted_at is null join crm.role_permission rp on rp.role_id = r.id and rp.deleted_at is null join crm.permission p on p.id = rp.permission_id and p.deleted_at is null
    where sr.staff_id = crm_private.current_staff_id() and sr.active and sr.deleted_at is null and p.code in ('line.view', 'lead.view', 'appointment.view', 'opd.view', 'order.view', 'case.view', 'cashless.view', 'bed.view', 'ot.view', 'followup.view', 'financial.view', 'contact.view'))
  select s.stop, array_agg(distinct c.id) from (values ('enquiry', 'lead.view'), ('appointment', 'appointment.view'), ('opd', 'opd.view'), ('tests', 'order.view'), ('tests', 'opd.view'), ('surgery', 'case.view'), ('insurance', 'cashless.view'), ('bed', 'bed.view'), ('theatre', 'ot.view'), ('home', 'bed.view'), ('followup', 'followup.view'),
      ('money', 'financial.view'), ('contact', 'contact.view'), ('enquiry', 'line.view'), ('appointment', 'line.view'), ('opd', 'line.view'), ('tests', 'line.view'), ('surgery', 'line.view'), ('insurance', 'line.view'), ('bed', 'line.view'), ('theatre', 'line.view'), ('home', 'line.view'), ('followup', 'line.view')) s(stop, perm)
  join mine m on m.code = s.perm join crm.centre c on c.deleted_at is null and c.active and (m.centre_id is null or m.centre_id = c.id) and (p_centre is null or c.id = p_centre) group by 1
$$;

-- 3. The open work of a desk: its own, what was sent up to it, and what no other desk can do.
create or replace function crm_private.my_tasks(p_role uuid, p_centre uuid) returns table (id uuid, tab text, up_from text, own boolean) language sql stable security definer set search_path = '' as $$
  with me as (select crm_private.current_staff_id() as id), ro as (select r.id, r.code, r.code in ('patient_coordinator', 'unit_head') as net from crm.role r where r.id = p_role and r.deleted_at is null),
  -- A manager may open the list of any desk of the hospital: there everything counts, not only what the manager has.
  cs as (select array_agg(c.id) as ids, not bool_or(c.mine) as looks from (select x.id, crm_private.has_role(p_role, x.id) as mine from crm.centre x where x.deleted_at is null and (p_centre is null or x.id = p_centre)) c where c.mine or crm_private.can('journey.manage', c.id))
  select k.id, case when e.id is not null and k.owner_role_id <> p_role and k.owner_staff_id is distinct from me.id then 'up' when k.due_at >= (crm_private.today_ist() + 1)::timestamp at time zone 'Asia/Kolkata' then 'later' else 'now' end,
    case when k.owner_role_id <> p_role and k.owner_staff_id is distinct from me.id then o.name end, cs.looks or k.owner_role_id <> p_role or k.owner_staff_id is null or k.owner_staff_id = me.id
  from me, ro, cs, crm.task k join crm.role o on o.id = k.owner_role_id join crm.task_type tt on tt.id = k.task_type_id
  left join lateral (select x.id from crm.escalation x where x.task_id = k.id and x.to_role_id = p_role and x.closed_at is null limit 1) e on true
  where k.status = 'open' and k.deleted_at is null and k.centre_id = any (cs.ids)
    and (k.owner_role_id = p_role or (k.owner_staff_id = me.id and not crm_private.has_role(k.owner_role_id, k.centre_id)) or e.id is not null
      or (ro.net and k.owner_staff_id is null and tt.code = 'NO_OWNER')
      or (ro.net and k.owner_staff_id is null and k.owner_role_id <> p_role and not exists (select 1 from crm.staff_role sr join crm.staff s on s.id = sr.staff_id and s.active and s.deleted_at is null and s.exited_at is null where sr.role_id = k.owner_role_id and sr.active and sr.deleted_at is null and (sr.centre_id is null or sr.centre_id = k.centre_id))))
    -- A doctor's list holds the doctor's own patients, never those of a colleague.
    and ((select crm_private.own_consultant_id()) is null or k.person_id is null or k.owner_staff_id = me.id or k.person_id in (select crm_private.own_patient_ids()))
$$;

-- 4. How urgent a row is for the person who has to choose whom to call first: risk of losing the patient, how late the step is, and what is at stake.
-- Every download is written down, also the second one within a quarter of an hour (looking at a list again is not).
create or replace function crm_private.log_download(p_screen text, p_people uuid[], p_centre uuid) returns void language sql security definer set search_path = '' as $$
  insert into crm.audit_log (centre_id, actor_staff_id, actor_auth_uid, action, table_name, row_id, person_id)
  select coalesce(p_centre, (select s.centre_id from crm.staff s where s.id = crm_private.current_staff_id())), crm_private.current_staff_id(), (select auth.uid()), 'export', p_screen, x.id, x.id from (select distinct unnest(p_people) as id) x where x.id is not null
$$;
revoke execute on function crm_private.log_download(text, uuid[], uuid) from public, anon;

create or replace function crm_private.queue_score(p_risk int, p_nobody boolean, p_late timestamptz, p_due timestamptz, p_paise bigint) returns numeric language sql stable set search_path = '' as $$
  select coalesce(p_risk, 0) + case when p_nobody then 28 when p_late < now() then least(30, 12 + extract(epoch from now() - p_late) / 6000) when p_due < now() + interval '12 hours' then 6 when p_due is not null then -18 else 0 end + case when p_paise > 0 then least(22, 8 * ln(1 + p_paise / 5000000.0)) else 0 end
$$;

create or replace function crm_private.queue(p jsonb) returns jsonb language plpgsql security definer set search_path = '' as $fn$
declare
  v_stop text := coalesce(p ->> 'stop', 'late'); v_view text := coalesce(nullif(p ->> 'view', ''), case when p ->> 'stop' = 'mine' then 'now' else 'all' end); v_stage text := nullif(p ->> 'stage', ''); v_centre uuid := nullif(p ->> 'centre', '')::uuid; v_role uuid := nullif(p ->> 'role', '')::uuid;
  v_doctor uuid := nullif(p ->> 'doctor', '')::uuid; v_payer text := nullif(p ->> 'payer', ''); v_staff uuid := nullif(p ->> 'staff', '')::uuid; v_spec uuid := nullif(p ->> 'speciality', '')::uuid; v_q text := left(nullif(btrim(p ->> 'q'), ''), 80); v_quiet int := nullif(p ->> 'quiet', '')::int; v_day text := nullif(p ->> 'day', ''); v_d0 date := crm_private.today_ist();
  v_sort text := coalesce(nullif(p ->> 'sort', ''), 'ai'); v_up boolean := coalesce((p ->> 'up')::boolean, false); v_size int := least(greatest(coalesce((p ->> 'size')::int, 50), 1), 200); v_page int := greatest(coalesce((p ->> 'page')::int, 0), 0);
  v_me uuid := crm_private.current_staff_id(); v_own uuid := crm_private.own_consultant_id(); v_end timestamptz := (crm_private.today_ist() + 1)::timestamp at time zone 'Asia/Kolkata'; v jsonb; v_people uuid[]; v_ids uuid[]; v_export boolean := coalesce((p ->> 'export')::boolean, false); v_only uuid[]; v_money uuid[]; v_num text;
begin
  if v_me is null then raise exception 'Sign in first' using errcode = 'insufficient_privilege'; end if;
  if v_stop <> 'mine' and not exists (select 1 from crm_private.my_stops(v_centre) s where s.stop = case when v_stop = 'arrivals' then 'bed' else v_stop end or (v_stop in ('late', 'risk') and s.stop not in ('money', 'contact'))) then raise exception 'You are not allowed to see this list' using errcode = 'insufficient_privilege'; end if;
  if v_stop = 'mine' and not exists (select 1 from crm.centre c where c.deleted_at is null and (v_centre is null or c.id = v_centre) and (crm_private.has_role(v_role, c.id) or crm_private.can('journey.manage', c.id))) then raise exception 'You do not have this role here' using errcode = 'insufficient_privilege'; end if;
  -- A download holds only the hospitals where the person may download, and amounts are sorted only where they may be seen.
  if v_export then v_only := crm_private.my_centres('export.bulk', v_centre); if cardinality(v_only) = 0 then raise exception 'You are not allowed to download lists' using errcode = 'insufficient_privilege'; end if; v_size := 5000; v_page := 0; end if;
  v_money := crm_private.my_centres('financial.view', v_centre); if v_sort = 'value' and cardinality(v_money) = 0 then v_sort := 'ai'; end if;
  if v_q is not null then
    v_num := regexp_replace(v_q, '\D', '', 'g');
    select coalesce(array_agg(x.id), '{}') into v_ids from (select pe.id from crm.person pe where pe.deleted_at is null and (pe.full_name ilike '%' || v_q || '%' or pe.health1_id ilike '%' || v_q 
      or (length(v_num) >= 4 and exists (select 1 from crm.person_contact k where k.person_id = pe.id and k.deleted_at is null and case when crm_private.can_any('contact.view') then k.value like '%' || v_num || '%' when length(v_num) = 4 then right(k.value, 4) = v_num else length(v_num) >= 10 and right(k.value, 10) = right(v_num, 10) end))) limit 2000) x;
  end if;
  with st as materialized (select * from crm_private.my_stops(v_centre)),
  src as materialized (
    select l.kind, l.subject_id, l.person_id, l.centre_id, l.stop, l.stage, l.what, l.consultant_id, l.doctor, l.speciality_id, l.payer_type, l.payer_id, l.value_paise, l.state, l.state_on, l.plan_on, l.at, l.since, l.stage_since, l.ticket, l.task_id, l.task_code, l.desk_id, l.staff_id, l.due_at, l.late_from, l.nobody, l.attempts, l.last_contact_at, l.risk, l.reasons, null::text as tab, null::text as up_from, true as own
    from crm.line_row l join st on st.stop = case when v_stop = 'arrivals' then 'bed' else l.stop end and l.centre_id = any (st.centres)
    where v_stop <> 'mine' and l.open and not l.is_training and (l.stop = v_stop
        or (v_stop = 'arrivals' and ((l.stop = 'bed' and l.stage in ('arrived', 'to_ward')) or (l.stop = 'surgery' and l.stage in ('dated', 'ready', 'missed') and l.plan_on <= v_d0 + 2))) or (v_stop = 'late' and (l.nobody or l.late_from < now())) or (v_stop = 'risk' and l.risk >= 60)) and (v_own is null or l.person_id in (select crm_private.own_patient_ids()))
    union all
    select coalesce(l.kind, 'task'), case when l.id is null then k.id else l.subject_id end, k.person_id, k.centre_id, coalesce(l.stop, tt.stop_code, 'other'), coalesce(l.stage, tt.code), coalesce(l.what, crm_private.task_detail(tt.code, k.subject_type, k.subject_id, k.person_id, k.title)), l.consultant_id, l.doctor, l.speciality_id, l.payer_type, l.payer_id, l.value_paise, l.state, l.state_on, l.plan_on, l.at, l.since, l.stage_since, l.ticket,
      k.id, tt.code, k.owner_role_id, k.owner_staff_id, k.due_at, k.due_at, false, k.attempts, l.last_contact_at, coalesce(l.risk, 0), coalesce(l.reasons, '[]'::jsonb), m.tab, m.up_from, m.own
    from crm_private.my_tasks(case when v_stop = 'mine' then v_role end, v_centre) m join crm.task k on k.id = m.id join crm.task_type tt on tt.id = k.task_type_id
    left join lateral (select r.* from crm.line_row r where r.person_id = k.person_id and r.open and (r.task_id = k.id or r.subject_id = k.subject_id or r.stop = tt.stop_code) order by (r.task_id = k.id) desc nulls last, (r.subject_id = k.subject_id) desc nulls last limit 1) l on true
    where v_stop = 'mine'),
  b as materialized (
    select src.*, (src.nobody or src.late_from < now()) is true as late, (src.nobody or src.late_from < now() or src.due_at < v_end) is true as today, crm_private.queue_score(src.risk, src.nobody, src.late_from, src.due_at, src.value_paise) as score from src
    where (v_only is null or src.centre_id = any (v_only)) and (v_doctor is null or src.consultant_id = v_doctor) and (v_payer is null or src.payer_type = v_payer) and (v_staff is null or src.staff_id = v_staff) and (v_spec is null or src.speciality_id = v_spec) and (v_ids is null or src.person_id = any (v_ids) or src.what ilike '%' || v_q || '%')
      and (v_quiet is null or coalesce(src.last_contact_at, src.since) < now() - v_quiet * interval '1 day')
      and (v_day is null or case v_day when 'today' then coalesce((src.at at time zone 'Asia/Kolkata')::date, src.plan_on) = v_d0 when 'tomorrow' then coalesce((src.at at time zone 'Asia/Kolkata')::date, src.plan_on) = v_d0 + 1 when 'week' then coalesce((src.at at time zone 'Asia/Kolkata')::date, src.plan_on) between v_d0 and v_d0 + 6 when 'past' then coalesce((src.at at time zone 'Asia/Kolkata')::date, src.plan_on) < v_d0 else true end)),
  w as materialized (
    select * from b where case v_view when 'all' then true when 'now' then case when v_stop = 'mine' then b.tab = 'now' and b.own else b.today end when 'late' then b.late and b.own when 'high' then b.risk >= 70 when 'nobody' then b.nobody or (b.staff_id is null and b.task_id is not null) when 'me' then b.staff_id = v_me when 'desk' then b.tab = 'now' when 'later' then b.tab = 'later' and b.own when 'up' then b.tab = 'up' else true end),
  f as materialized (select * from w where v_stage is null or w.stage = any (string_to_array(v_stage, ',')) or w.stop = v_stage),
  pg as materialized (
    select f.*, pe.full_name, pe.health1_id, pe.date_of_birth, pe.gender, pe.preferred_language from f left join crm.person pe on pe.id = f.person_id
    order by case when v_sort = 'flow' then case f.stage when 'arrived' then 0 when 'to_ward' then 1 when 'missed' then 3 else 2 end end, case when v_sort = 'flow' and f.stop <> 'bed' then f.plan_on end, case when v_sort = 'flow' then f.since end, case when v_sort = 'ai' then f.score end desc nulls last, case when v_sort = 'risk' and not v_up then f.risk end desc nulls last, case when v_sort = 'risk' and v_up then f.risk end, case when v_sort = 'name' and not v_up then pe.full_name end desc nulls last, case when v_sort = 'name' and v_up then pe.full_name end,
      case when v_sort = 'due' and v_up then coalesce(f.due_at, f.late_from) end nulls last, case when v_sort = 'due' and not v_up then coalesce(f.due_at, f.late_from) end desc nulls last, case when v_sort = 'value' and not v_up and f.centre_id = any (v_money) then f.value_paise end desc nulls last, case when v_sort = 'value' and v_up and f.centre_id = any (v_money) then f.value_paise end nulls last,
      case when v_sort = 'stage' and v_up then f.stage end, case when v_sort = 'stage' and not v_up then f.stage end desc, case when v_sort = 'since' and v_up then f.since end nulls last, case when v_sort = 'since' and not v_up then f.since end desc nulls last, case when v_sort = 'plan' and v_up then coalesce(f.at, f.plan_on::timestamptz) end nulls last, case when v_sort = 'plan' and not v_up then coalesce(f.at, f.plan_on::timestamptz) end desc nulls last, f.risk desc, f.subject_id
    limit v_size offset v_page * v_size)
  select jsonb_build_object('total', (select count(*) from f), 'people', (select count(distinct f.person_id) from f), 'late', (select count(*) from f where f.late), 'value', (select sum(f.value_paise) from f join st on st.stop = 'money' and f.centre_id = any (st.centres)), 'page', v_page, 'size', v_size,
    'views', (select jsonb_build_object('all', count(*), 'now', count(*) filter (where case when v_stop = 'mine' then b.tab = 'now' and b.own else b.today end), 'late', count(*) filter (where b.late and b.own), 'high', count(*) filter (where b.risk >= 70), 'nobody', count(*) filter (where b.nobody or (b.staff_id is null and b.task_id is not null)), 'me', count(*) filter (where b.staff_id = v_me),
        'desk', count(*) filter (where b.tab = 'now'), 'later', count(*) filter (where b.tab = 'later' and b.own), 'up', count(*) filter (where b.tab = 'up')) from b),
    'stages', coalesce((select jsonb_object_agg(z.k, jsonb_build_object('n', z.n, 'late', z.late, 'value', z.value, 'days', z.days)) from (select case when v_stop in ('mine', 'late', 'risk') then w.stop else w.stage end as k, count(*) as n, count(*) filter (where w.late) as late, sum(case when m.stop is not null then w.value_paise end) as value,
        round((extract(epoch from avg(now() - coalesce(w.stage_since, w.since))) / 86400)::numeric, 1) as days from w left join st m on m.stop = 'money' and w.centre_id = any (m.centres) group by 1) z), '{}'::jsonb),
    'facets', case when coalesce((p ->> 'facets')::boolean, false) then jsonb_build_object(
      'doctors', (select coalesce(jsonb_agg(jsonb_build_object('id', z.id, 'name', z.name, 'n', z.n) order by z.n desc, z.name), '[]'::jsonb) from (select src.consultant_id as id, c.full_name as name, count(*) as n from src join crm.consultant c on c.id = src.consultant_id group by 1, 2 order by 3 desc limit 80) z),
      'payers', (select coalesce(jsonb_agg(jsonb_build_object('id', z.id, 'n', z.n) order by z.n desc), '[]'::jsonb) from (select src.payer_type as id, count(*) as n from src where src.payer_type is not null group by 1) z),
      'staff', (select coalesce(jsonb_agg(jsonb_build_object('id', z.id, 'name', z.name, 'n', z.n) order by z.n desc, z.name), '[]'::jsonb) from (select src.staff_id as id, s.full_name as name, count(*) as n from src join crm.staff s on s.id = src.staff_id group by 1, 2 order by 3 desc limit 80) z),
      'specialities', (select coalesce(jsonb_agg(jsonb_build_object('id', z.id, 'name', z.name, 'n', z.n) order by z.n desc, z.name), '[]'::jsonb) from (select src.speciality_id as id, s.name, count(*) as n from src join crm.speciality s on s.id = src.speciality_id group by 1, 2 order by 3 desc limit 40) z)) end,
    'rows', coalesce((select jsonb_agg(jsonb_build_object('id', x.kind || ':' || x.subject_id, 'pid', x.person_id, 'name', x.full_name, 'h1', x.health1_id, 'age', crm_private.age_of(x.date_of_birth), 'sex', x.gender, 'lang', x.preferred_language, 'centre_id', x.centre_id, 'centre', ce.name, 'what', x.what, 'doctor', x.doctor, 'stop', x.stop, 'stage', x.stage,
        'state', x.state, 'state_on', x.state_on, 'plan_on', x.plan_on, 'at', x.at, 'since', x.since, 'ticket', x.ticket, 'task', x.task_id, 'code', x.task_code, 'title', coalesce(k.title, tt.name), 'type', tt.name, 'subject_type', k.subject_type, 'subject_id', coalesce(k.subject_id, x.subject_id), 'desk', ro.name, 'staff', sf.full_name, 'due', x.due_at, 'late', x.late, 'late_from', x.late_from, 'nobody', x.nobody, 'tries', x.attempts,
        'payer_type', x.payer_type, 'payer', py.name, 'value', case when mo.stop is not null then x.value_paise end, 'risk', x.risk, 'why', x.reasons -> 0 ->> 'text', 'last', x.last_contact_at, 'up_from', x.up_from) order by x.ord)
      from (select pg.*, row_number() over () as ord from pg) x join crm.centre ce on ce.id = x.centre_id left join crm.task k on k.id = x.task_id left join crm.task_type tt on tt.id = k.task_type_id left join crm.role ro on ro.id = x.desk_id left join crm.staff sf on sf.id = x.staff_id left join crm.payer py on py.id = x.payer_id left join st mo on mo.stop = 'money' and x.centre_id = any (mo.centres)), '[]'::jsonb),
    'at', now()) into v;
  select array_agg(distinct (r ->> 'pid')::uuid) into v_people from jsonb_array_elements(v -> 'rows') r where r ->> 'pid' is not null;
  if v_export then perform crm_private.log_download('queue_download_' || v_stop, v_people, v_centre); else perform crm_private.log_list('queue_' || v_stop, v_people, v_centre); end if;
  return v;
end $fn$;

-- 5. The side panel: who this is, why they are at the top, what is open, what was said, and the call itself.
create or replace function crm_private.side(p_kind text, p_id uuid) returns jsonb language plpgsql security definer set search_path = '' as $fn$
declare l crm.line_row; k crm.task; v_code text; pe crm.person; v_centre uuid; v_case uuid; v_money boolean; v_contact boolean; v_work boolean := false; j jsonb;
begin
  if p_kind = 'task' then
    select * into k from crm.task where id = p_id and deleted_at is null;
    select r.* into l from crm.line_row r join crm.task_type tt on tt.id = k.task_type_id where r.person_id = k.person_id and r.open and (r.task_id = k.id or r.subject_id = k.subject_id or r.stop = tt.stop_code) order by (r.task_id = k.id) desc nulls last limit 1;
  else
    select * into l from crm.line_row where kind = p_kind and subject_id = p_id;
    if l.task_id is not null then select * into k from crm.task where id = l.task_id and deleted_at is null; end if;
  end if;
  v_centre := coalesce(l.centre_id, k.centre_id); v_work := k.id is not null and k.status = 'open' and crm_private.can_work_task(k.id);
  if v_centre is null then return null; end if;
  if not v_work and not exists (select 1 from crm_private.my_stops(v_centre) s where s.stop = l.stop) then return null; end if;
  if not crm_private.is_own_patient(coalesce(l.person_id, k.person_id)) then return null; end if;
  select * into pe from crm.person where id = coalesce(l.person_id, k.person_id); select code into v_code from crm.task_type where id = k.task_type_id;
  v_money := crm_private.can('financial.view', v_centre); v_contact := crm_private.can('contact.view', v_centre);
  v_case := case when l.kind = 'case' then l.subject_id when l.kind = 'insurance' then (select q.admission_case_id from crm.insurance_request q where q.id = l.subject_id) when l.kind = 'theatre' then (select o.admission_case_id from crm.ot_booking o where o.id = l.subject_id) end;
  j := jsonb_build_object(
    'person', case when pe.id is not null then jsonb_build_object('id', pe.id, 'name', pe.full_name, 'h1', pe.health1_id, 'age', crm_private.age_of(pe.date_of_birth), 'sex', pe.gender, 'lang', pe.preferred_language, 'area', pe.area, 'city', pe.city, 'phones', case when v_contact then crm_private.mobiles_of(pe.id) else '[]'::jsonb end, 'masked', pe.mobile_masked, 'ticket', crm_private.ticket_of(pe.id), 'card', crm_private.card_tier(pe.id)) end,
    'row', case when l.id is not null then jsonb_build_object('kind', l.kind, 'sid', l.subject_id, 'stop', l.stop, 'stage', l.stage, 'what', l.what, 'doctor', l.doctor, 'doctor_id', l.consultant_id, 'centre', (select name from crm.centre where id = l.centre_id), 'centre_id', l.centre_id, 'state', l.state, 'state_on', l.state_on, 'plan_on', l.plan_on, 'at', l.at, 'since', l.since, 'payer_type', l.payer_type, 'payer', (select name from crm.payer where id = l.payer_id), 'value', case when v_money then l.value_paise end, 'risk', l.risk, 'reasons', l.reasons, 'late_from', l.late_from, 'nobody', l.nobody, 'last', l.last_contact_at, 'open', l.open, 'case_id', v_case) end,
    'task', case when k.id is not null and k.status = 'open' then jsonb_build_object('id', k.id, 'code', v_code, 'title', k.title, 'type', (select name from crm.task_type where id = k.task_type_id), 'desk', (select name from crm.role where id = k.owner_role_id), 'staff', (select full_name from crm.staff where id = k.owner_staff_id), 'due', k.due_at, 'tries', k.attempts, 'mine', v_work, 'person_id', k.person_id, 'subject_type', k.subject_type, 'subject_id', k.subject_id, 'note', k.note, 'centre_id', k.centre_id) end,
    'others', coalesce((select jsonb_agg(jsonb_build_object('kind', r.kind, 'sid', r.subject_id, 'stop', r.stop, 'stage', r.stage, 'what', r.what, 'due', r.due_at, 'late', (r.nobody or r.late_from < now()) is true, 'desk', ro.name, 'plan_on', r.plan_on, 'at', r.at) order by r.late_from nulls last) from crm.line_row r left join crm.role ro on ro.id = r.desk_id where r.person_id = pe.id and r.open and r.id is distinct from l.id and exists (select 1 from crm_private.my_stops(r.centre_id) s where s.stop = r.stop)), '[]'::jsonb),
    'ticks', case when v_case is not null then crm_private.case_ticks(v_case) end,
    'log', crm_private.chart_log(pe.id, 7));
  if v_work and k.person_id is not null then j := j || jsonb_build_object('card', crm_private.call_card(k.id)); end if;
  perform crm_private.log_list('queue_side', array[pe.id], v_centre);
  return j;
end $fn$;

-- 6. The numbers of the menu, asked for once a minute.
create or replace function crm_private.pulse(p_role uuid, p_centre uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $fn$
declare v jsonb; v_own uuid := crm_private.own_consultant_id();
begin
  if crm_private.current_staff_id() is null then return null; end if;
  with st as materialized (select * from crm_private.my_stops(p_centre)),
  l as materialized (select r.stop, r.person_id, (r.nobody or r.late_from < now()) is true as late from crm.line_row r join st on st.stop = r.stop and r.centre_id = any (st.centres) where r.open and not r.is_training and (v_own is null or r.person_id in (select crm_private.own_patient_ids()))),
  t as materialized (select m.tab, m.own, (k.due_at < now()) is true as late from crm_private.my_tasks(p_role, p_centre) m join crm.task k on k.id = m.id)
  select jsonb_build_object('stops', coalesce((select jsonb_object_agg(z.stop, jsonb_build_object('n', z.n, 'late', z.late)) from (select l.stop, count(*) as n, count(*) filter (where l.late) as late from l group by 1) z), '{}'::jsonb),
    'late', (select count(distinct l.person_id) from l where l.late), 'mine', (select jsonb_build_object('now', count(*) filter (where t.tab = 'now' and t.own), 'late', count(*) filter (where t.late and t.own), 'up', count(*) filter (where t.tab = 'up')) from t), 'at', now()) into v;
  return v;
end $fn$;

-- 6b. The risk of losing a patient. Points add up without a limit, but a chance never does: the curve keeps 30, 60 and 90 apart instead of
-- pinning every neglected patient to 99.
do $$
declare v text := pg_get_viewdef('crm_private.line_calc'::regclass, true); a text := 'round(COALESCE(k.risk, 1::numeric))'; b text := 'round(100 * (1 - exp(- GREATEST(COALESCE(k.risk, 1::numeric), 1::numeric) / 62.0)))';
begin
  if position(b in v) > 0 or position('exp(' in v) > 0 then return; end if;
  if position(a in v) = 0 then raise exception 'line_calc has changed: set the risk curve by hand'; end if;
  execute 'create or replace view crm_private.line_calc as ' || replace(v, a, b);
end $$;

-- 6c. A family with a fixed date does not need a call every day: silence counts for them only after five days.
do $$
declare v text := pg_get_viewdef('crm_private.line_calc'::regclass, true); a text := 'WHEN st.stage <> ALL (ARRAY[''new''::text, ''later''::text]) THEN EXTRACT(epoch FROM now() - COALESCE(lc.at, i.since)) / 86400::numeric'; b text := 'WHEN st.stage <> ALL (ARRAY[''new''::text, ''later''::text]) AND NOT (st.stage = ''dated''::text AND COALESCE(lc.at, i.since) > (now() - ''5 days''::interval)) THEN EXTRACT(epoch FROM now() - COALESCE(lc.at, i.since)) / 86400::numeric';
begin
  if position('5 days' in v) > 0 then return; end if;
  if position(a in v) = 0 then raise exception 'line_calc has changed: set the days of silence by hand'; end if;
  execute 'create or replace view crm_private.line_calc as ' || replace(v, a, b);
end $$;

-- 7. Giving work to a person: who sits at that desk and how much they have already, and handing over several patients at once.
--    A patient nobody has (given as 'kind:id') gets a next step of the right kind, with the person who takes the patient.
create or replace function crm_private.give_code(p_kind text) returns text language sql immutable set search_path = '' as $$
  select case p_kind when 'lead' then 'LEAD_CALLBACK' when 'case' then 'CASE_FOLLOW_UP' when 'order' then 'TEST_CALL' else 'NO_OWNER' end
$$;
create or replace function crm_private.rows_to_give(p_rows text[]) returns setof crm.line_row language sql stable security definer set search_path = '' as $$
  select l.* from unnest(p_rows) x(k) join crm.line_row l on l.kind = split_part(x.k, ':', 1) and l.subject_id::text = split_part(x.k, ':', 2)
  where l.open and l.nobody and l.task_id is null
    and (crm_private.can('journey.manage', l.centre_id) or (l.kind = 'lead' and crm_private.can('lead.assign', l.centre_id)) or (l.kind = 'case' and crm_private.can('case.work', l.centre_id)))
$$;
create or replace function crm_private.staff_for(p_tasks uuid[], p_rows text[] default '{}') returns jsonb language sql stable security definer set search_path = '' as $$
  with k as (
    select t.owner_role_id, t.centre_id from crm.task t where t.id = any (p_tasks) and t.status = 'open' and t.deleted_at is null and crm_private.can_work_task(t.id)
    union select tt.owner_role_id, l.centre_id from crm_private.rows_to_give(p_rows) l join crm.task_type tt on tt.code = crm_private.give_code(l.kind) and tt.deleted_at is null),
  one as (select (array_agg(k.owner_role_id))[1] as role_id, (array_agg(k.centre_id))[1] as centre_id from k having count(*) = 1)
  select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'name', x.full_name, 'n', x.n) order by x.n, x.full_name), '[]'::jsonb) from (
    select s.id, s.full_name, (select count(*) from crm.task t where t.owner_staff_id = s.id and t.status = 'open' and t.deleted_at is null and t.due_at < (crm_private.today_ist() + 1)::timestamp at time zone 'Asia/Kolkata') as n
    from one join crm.staff_role sr on sr.role_id = one.role_id and sr.active and sr.deleted_at is null and (sr.centre_id is null or sr.centre_id = one.centre_id) join crm.staff s on s.id = sr.staff_id and s.active and s.deleted_at is null and s.exited_at is null group by s.id, s.full_name) x
$$;
create or replace function crm_private.tasks_give(p_tasks uuid[], p_staff uuid, p_rows text[] default '{}') returns int language plpgsql security definer set search_path = '' as $$
declare t uuid; k crm.task; l crm.line_row; v_code text; n int := 0;
begin
  if coalesce(cardinality(p_tasks), 0) + coalesce(cardinality(p_rows), 0) not between 1 and 200 then raise exception 'Choose up to 200 patients' using errcode = 'check_violation'; end if;
  if not exists (select 1 from jsonb_array_elements(crm_private.staff_for(p_tasks, p_rows)) x where (x ->> 'id')::uuid = p_staff) then raise exception 'This person does not work at that desk' using errcode = 'check_violation'; end if;
  foreach t in array coalesce(p_tasks, '{}') loop
    select * into k from crm.task x where x.id = t and x.status = 'open' and x.deleted_at is null;
    continue when k.id is null or k.owner_staff_id is not distinct from p_staff;
    -- An enquiry or a surgery patient goes over whole, so that the next step lands with the same person.
    if k.subject_type = 'lead' and crm_private.can('lead.assign', k.centre_id) then perform crm_private.lead_assign(k.subject_id, p_staff);
    elsif k.subject_type = 'admission_case' and crm_private.can('case.work', k.centre_id) and exists (select 1 from crm.task_type tt where tt.id = k.task_type_id and tt.code in ('CASE_ESTIMATE', 'CASE_FOLLOW_UP')) then perform crm_private.case_assign(k.subject_id, p_staff);
    else perform crm_private.task_assign(t, p_staff); end if;
    n := n + 1;
  end loop;
  for l in select * from crm_private.rows_to_give(p_rows) loop
    v_code := crm_private.give_code(l.kind);
    if l.kind = 'lead' and crm_private.can('lead.assign', l.centre_id) then perform crm_private.lead_assign(l.subject_id, p_staff);
    elsif l.kind = 'case' and crm_private.can('case.work', l.centre_id) then perform crm_private.case_assign(l.subject_id, p_staff); end if;
    -- Several tests of one patient are one call.
    continue when v_code = 'TEST_CALL' and exists (select 1 from crm.task x join crm.task_type tt on tt.id = x.task_type_id and tt.code = 'TEST_CALL' where x.person_id = l.person_id and x.centre_id = l.centre_id and x.status = 'open' and x.deleted_at is null);
    if crm_private.new_task(v_code, l.centre_id, l.person_id, case l.kind when 'lead' then 'lead' when 'case' then 'admission_case' when 'order' then 'order' else 'open_item' end, l.subject_id,
      case when v_code = 'NO_OWNER' then 'Nobody has this patient: ' || coalesce(l.what, l.kind) end, null, p_staff) is not null then n := n + 1; end if;
  end loop;
  return n;
end $$;
create or replace function crm.staff_for(p_tasks uuid[], p_rows text[] default '{}') returns jsonb language sql stable set search_path = '' as $$ select crm_private.staff_for(p_tasks, p_rows) $$;
create or replace function crm.tasks_give(p_tasks uuid[], p_staff uuid, p_rows text[] default '{}') returns int language sql set search_path = '' as $$ select crm_private.tasks_give(p_tasks, p_staff, p_rows) $$;
revoke execute on function crm_private.give_code(text), crm_private.rows_to_give(text[]), crm_private.staff_for(uuid[], text[]), crm_private.tasks_give(uuid[], uuid, text[]), crm.staff_for(uuid[], text[]), crm.tasks_give(uuid[], uuid, text[]) from public, anon;
grant execute on function crm_private.staff_for(uuid[], text[]), crm_private.tasks_give(uuid[], uuid, text[]), crm.staff_for(uuid[], text[]), crm.tasks_give(uuid[], uuid, text[]) to authenticated, service_role;

create or replace function crm.queue(p jsonb) returns jsonb language sql set search_path = '' as $$ select crm_private.queue(p) $$;
create or replace function crm.side(p_kind text, p_id uuid) returns jsonb language sql set search_path = '' as $$ select crm_private.side(p_kind, p_id) $$;
create or replace function crm.pulse(p_role uuid default null, p_centre uuid default null) returns jsonb language sql stable set search_path = '' as $$ select crm_private.pulse(p_role, p_centre) $$;
revoke execute on function crm_private.line_refresh_people(uuid[]), crm_private.my_stops(uuid), crm_private.my_tasks(uuid, uuid), crm_private.queue_score(int, boolean, timestamptz, timestamptz, bigint), crm_private.queue(jsonb), crm_private.side(text, uuid), crm_private.pulse(uuid, uuid), crm.queue(jsonb), crm.side(text, uuid), crm.pulse(uuid, uuid) from public, anon;
revoke execute on function crm_private.line_refresh_people(uuid[]), crm_private.my_tasks(uuid, uuid) from authenticated;
grant execute on function crm_private.my_stops(uuid), crm_private.queue(jsonb), crm_private.side(text, uuid), crm_private.pulse(uuid, uuid), crm.queue(jsonb), crm.side(text, uuid), crm.pulse(uuid, uuid) to authenticated, service_role;
