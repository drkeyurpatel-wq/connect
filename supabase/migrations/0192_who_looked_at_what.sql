-- 0192: the screen for the log. The plan asks for it (section 17: "every view, export, edit and message is logged", "bulk export ... is reported weekly to the unit head"); so far the log was written and nobody could read it.
--   1. crm.audit_look: who opened, changed or downloaded what, and who signed in. For those who hold the right to see the log (unit head, CMD, app admin), for their own hospital or for all. Lists that were opened in
--      the same minute count as one line with the number of patients. A changed value is shown only to those who may see it anyway: amounts with the right to amounts, written notes with the right to notes, numbers
--      with the right to numbers. Nothing that opens a door (codes, hashes) is ever shown.
--   2. Every Monday morning the unit head gets one line of work when lists were downloaded in the week before, with the way to look through them.
-- Touches nothing in public. Changes no table; adds one index.
-- Rollback: unschedule crm-downloads-weekly; set the kind of work DOWNLOADS_REVIEW to not active; revoke execute on crm.audit_look.

create index if not exists audit_log_rare_idx on crm.audit_log (centre_id, occurred_at desc) where action in ('export', 'sign_in');

-- What was changed, as far as the reader may see it.
create or replace function crm_private.audit_changes(p_diff jsonb, p_money boolean, p_notes boolean, p_numbers boolean)
returns jsonb language sql immutable set search_path to ''
as $$
  select coalesce(jsonb_agg(z.j order by z.o), '[]'::jsonb) from (
    select row_number() over (order by e.k) as o, jsonb_strip_nulls(jsonb_build_object('f', e.k,
        'from', case when s.show then left(e.v ->> 'from', 80) end, 'to', case when s.show then left(e.v ->> 'to', 80) end, 'hidden', case when not s.show then true end)) as j
    from jsonb_each(case when jsonb_typeof(p_diff) = 'object' then p_diff else '{}'::jsonb end) as e(k, v)
    cross join lateral (select concat_ws(' ', e.v ->> 'from', e.v ->> 'to') as t) x
    cross join lateral (select case
        when jsonb_typeof(e.v) <> 'object' or e.k ~ '(hash|token|secret|code_hash|short_code|pin)' or x.t ~ '[0-9a-f]{8}-[0-9a-f]{4}-' then false
        when e.k ~ '_paise$' then p_money
        when x.t ~ '\+?[0-9]{10,}' then p_numbers
        when (e.v ->> 'from') ~ '[[:alpha:]]\S*\s+\S' or (e.v ->> 'to') ~ '[[:alpha:]]\S*\s+\S' then p_notes
        else true end as show) s
    where e.k not in ('id', 'centre_id', 'person_id', 'created_at', 'created_by', 'updated_at', 'task_id')
    limit 12) z
$$;

create or replace function crm_private.audit_look(p jsonb)
returns jsonb language plpgsql stable security definer set search_path to '' set plan_cache_mode to 'force_custom_plan'
as $$
declare v_at uuid[] := crm_private.centres_with('audit.view'); v_all boolean := crm_private.can('audit.view', null); v_money uuid[] := crm_private.centres_with('financial.view'); v_see uuid[] := crm_private.centres_with('person.view');
  v_notes uuid[] := crm_private.centres_with('clinical.view'); v_numbers uuid[] := crm_private.centres_with('contact.view'); v_centre uuid := nullif(p ->> 'centre', '')::uuid; v_person uuid := nullif(p ->> 'person', '')::uuid;
  v_staff uuid := nullif(p ->> 'staff', '')::uuid; v_what text := coalesce(nullif(p ->> 'what', ''), 'all'); v_today date := crm_private.today_ist(); v_day date := least(coalesce(nullif(p ->> 'day', '')::date, crm_private.today_ist()), crm_private.today_ist());
  v_days int := least(greatest(coalesce(nullif(p ->> 'days', '')::int, 1), 1), 92); v_from timestamptz; v_to timestamptz; v_acts text[]; v jsonb; v_max constant int := 2500;
  -- Rows that the app writes by itself after somebody's step. The step itself is on the list.
  v_own constant text[] := array['task', 'notification', 'journey_instance', 'touch', 'bed_status_log', 'checklist_instance', 'loyalty_ledger', 'connector_status', 'person_contact', 'household'];
begin
  if cardinality(v_at) = 0 or (v_centre is not null and not v_centre = any (v_at)) then raise exception 'You are not allowed to see who looked at what' using errcode = 'insufficient_privilege'; end if;
  if v_centre is not null then v_at := array[v_centre]; v_all := false; end if;
  v_acts := case v_what when 'read' then array['read'] when 'change' then array['create', 'update'] when 'download' then array['export'] when 'sign_in' then array['sign_in'] else array['read', 'create', 'update', 'export', 'sign_in'] end;
  v_from := (v_day - (v_days - 1))::timestamp at time zone 'Asia/Kolkata'; v_to := least((v_day + 1)::timestamp at time zone 'Asia/Kolkata', coalesce(nullif(p ->> 'before', '')::timestamptz, 'infinity'::timestamptz));
  with raw as materialized (
    select l.id, l.occurred_at, l.actor_staff_id, l.action, l.table_name, l.person_id, l.centre_id, l.diff, date_trunc('minute', l.occurred_at) as minute from crm.audit_log l
    where l.occurred_at >= v_from and l.occurred_at < v_to and (l.centre_id = any (v_at) or (v_all and l.centre_id is null)) and l.action = any (v_acts)
      and (v_person is null or l.person_id = v_person) and (v_staff is null or l.actor_staff_id = v_staff) and (l.actor_staff_id is not null or l.action in ('read', 'export', 'sign_in')) and not (l.action in ('create', 'update') and l.table_name = any (v_own))
      and not (l.action = 'update' and l.diff - 'task_id' = '{}'::jsonb)
    order by l.occurred_at desc limit v_max),
  g as materialized (
    select max(r.occurred_at) as at, r.minute, r.actor_staff_id, r.action, r.table_name, r.centre_id, count(distinct r.person_id) as people, (array_agg(r.person_id) filter (where r.person_id is not null))[1] as person_id,
      case when r.action in ('update', 'sign_in') then (array_agg(r.diff))[1] end as diff, bool_or(r.action = 'read' and r.diff ->> 'opened_by' = 'patient_link') as by_link
    from raw r group by r.minute, r.actor_staff_id, r.action, r.table_name, r.centre_id, case when r.action in ('read', 'create') then null else r.id end),
  cut as (select greatest((select x.minute from g x order by x.at desc offset 59 limit 1), (select case when count(*) = v_max then min(r.minute) + interval '1 minute' end from raw r)) as minute)
  select jsonb_build_object('at', now(), 'from', v_day - (v_days - 1), 'to', v_day, 'before', (select c.minute from cut c where exists (select 1 from raw r where r.minute < c.minute)),
    'person', (select jsonb_build_object('id', o.id, 'name', o.full_name, 'h1', o.health1_id) from crm.person o where o.id = v_person and cardinality(v_see) > 0),
    'rows', coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object('at', g.at, 'who', crm_private.staff_name(g.actor_staff_id), 'who_id', g.actor_staff_id, 'by_link', case when g.by_link then true end, 'action', g.action, 'what', g.table_name, 'people', nullif(g.people, 0),
      'centre', case when v_centre is null and (v_all or cardinality(v_at) > 1) then (select replace(c.name, 'Health1 ', '') from crm.centre c where c.id = g.centre_id) end,
      'person', case when g.people = 1 and g.centre_id = any (v_see) then (select jsonb_build_object('id', o.id, 'name', o.full_name, 'h1', o.health1_id) from crm.person o where o.id = g.person_id) end,
      'changes', case when g.action = 'update' then crm_private.audit_changes(g.diff, g.centre_id = any (v_money), g.centre_id = any (v_notes), g.centre_id = any (v_numbers)) end,
      'locked', case when g.table_name = 'staff_lock' then g.diff ->> 'locked_minutes' end)) order by g.at desc), '[]'::jsonb)) into v
  from g cross join cut c where c.minute is null or g.minute >= c.minute;
  return v;
end $$;
create or replace function crm.audit_look(p jsonb)
returns jsonb language sql stable set search_path to ''
as $$ select crm_private.audit_look(p) $$;
revoke all on function crm_private.audit_changes(jsonb, boolean, boolean, boolean), crm_private.audit_look(jsonb), crm.audit_look(jsonb) from public, anon;
revoke all on function crm_private.audit_changes(jsonb, boolean, boolean, boolean) from authenticated;
grant execute on function crm_private.audit_look(jsonb), crm.audit_look(jsonb) to authenticated, service_role;

-- 2. Downloads of the week before, for the unit head
insert into crm.sla_policy (code, name, target_minutes, warn_percent) select 'DOWNLOADS_REVIEW_2D', 'Look through last week''s downloads', 2880, 75 where not exists (select 1 from crm.sla_policy where code = 'DOWNLOADS_REVIEW_2D');
insert into crm.task_type (code, name, owner_role_id, sla_policy_id, active, display_order, stop_code, needs_outcome, show_at_once, with_patient, stops_at_death)
select 'DOWNLOADS_REVIEW', 'Look through last week''s downloads', r.id, s.id, true, 0, null, false, true, false, false from crm.role r, crm.sla_policy s
where r.code = 'unit_head' and s.code = 'DOWNLOADS_REVIEW_2D' and not exists (select 1 from crm.task_type x where x.code = 'DOWNLOADS_REVIEW');

create or replace function crm_private.downloads_weekly()
returns integer language plpgsql security definer set search_path to ''
as $$
declare r record; n int := 0; v_title text; v_task uuid;
begin
  for r in select l.centre_id, count(*) as k, count(distinct l.actor_staff_id) as people from crm.audit_log l join crm.centre c on c.id = l.centre_id and c.deleted_at is null
      where l.action = 'export' and l.occurred_at >= (crm_private.today_ist() - 7)::timestamp at time zone 'Asia/Kolkata' and l.occurred_at < crm_private.today_ist()::timestamp at time zone 'Asia/Kolkata' group by l.centre_id loop
    v_title := case r.k when 1 then '1 list was downloaded in the last 7 days: look at it' else r.k || ' lists were downloaded in the last 7 days: look through them' end;
    v_task := crm_private.new_task('DOWNLOADS_REVIEW', r.centre_id, null, 'centre', r.centre_id, v_title);
    update crm.task set title = v_title, about = 'downloads' where id = v_task; n := n + 1;
  end loop;
  return n;
end $$;
revoke all on function crm_private.downloads_weekly() from public, anon, authenticated;
grant execute on function crm_private.downloads_weekly() to service_role;
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') and not exists (select 1 from cron.job where jobname = 'crm-downloads-weekly') then perform cron.schedule('crm-downloads-weekly', '20 3 * * 1', 'select crm_private.downloads_weekly()'); end if;
end $$;
notify pgrst, 'reload schema';
