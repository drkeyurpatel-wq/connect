-- Amounts reach only the roles that hold financial.view. Every role without that right calls every function that hands data to a
-- screen, on patients who have an estimate, a discount and an insurer's approval; any amount in an answer is a failure.
--   psql -v ON_ERROR_STOP=1 -q -At -F ' | ' -f supabase/tests/money.sql
-- Runs against a copy of the database with the demo data; everything is rolled back. Two kinds of amount are not patient money and
-- are left out: the published package price list, and a family's own loyalty card, which the front desk runs.
begin;
set local client_min_messages = warning;
set local statement_timeout = 0;
create temp table call (n serial, name text, q text) on commit drop;
create temp table found (role text, name text, path text, val text) on commit drop;
create temp table tally (role text, asked int, answered int) on commit drop;
grant all on call, found, tally to authenticated;
do $$ declare r record; v uuid; begin
  for r in select id from crm.staff where mobile like '+9190000000%' and auth_user_id is null loop
    v := gen_random_uuid(); insert into auth.users (id) values (v); update crm.staff set auth_user_id = v, active = true where id = r.id;
  end loop;
end $$;
-- Every amount in a piece of json: by the name of its key, or by a rupee sign in a text.
create or replace function pg_temp.money_in(p jsonb) returns table (path text, val text) language sql as $$
  with recursive t(path, key, v) as (
    select '$'::text, null::text, p
    union all
    select t.path || case when e.key is not null then '.' || e.key else '[]' end, coalesce(e.key, t.key), e.value
    from t cross join lateral (
      select o.key, o.value from jsonb_each(case when jsonb_typeof(t.v) = 'object' then t.v else '{}'::jsonb end) o
      union all select null, a.value from jsonb_array_elements(case when jsonb_typeof(t.v) = 'array' then t.v else '[]'::jsonb end) a) e)
  select t.path, max(left(t.v #>> '{}', 60)) from t
  where t.path not in ('$.today[].value') and t.key !~ '^(feedback|estimates$)' -- counts and scores, not money
    and not (t.key in ('spend', 'budget') and t.path ~ '^\$\.(all|rows)') -- what an ad costs is not a patient's money
    and ((jsonb_typeof(t.v) = 'number' and t.key ~ '(paise|amount|price|fee|estimate|spend|budget|value|worth)' and (t.v #>> '{}')::numeric <> 0)
      or (jsonb_typeof(t.v) = 'string' and ((t.v #>> '{}') ~ '₹' or (t.key ~ 'paise' and (t.v #>> '{}') ~ '^[1-9]'))))
  group by 1
$$;

do $$
declare v_c uuid; r record; k record; v_uid uuid; v_staff uuid; j jsonb; d1 date := crm_private.today_ist() - 30; d2 date := crm_private.today_ist(); v_ok int; v_all int; v_doc boolean;
begin
  select centre_id into v_c from crm.staff where mobile = '+919000000096';
  -- Patients with money: an open case with an estimate, first those with a discount or an insurer's answer.
  create temp table pick on commit drop as
    select c.id as case_id, c.person_id, c.opd_visit_id, c.consultant_id, a.id as stay_id, o.id as ot_id, q.id as ins_id
    from crm.admission_case c
    left join lateral (select x.id from crm.admission x where x.admission_case_id = c.id and x.deleted_at is null limit 1) a on true
    left join lateral (select x.id from crm.ot_booking x where x.admission_case_id = c.id and x.deleted_at is null limit 1) o on true
    left join lateral (select x.id from crm.insurance_request x where x.admission_case_id = c.id and x.deleted_at is null and x.requested_paise > 0 order by x.approved_paise desc nulls last limit 1) q on true
    where c.centre_id = v_c and c.deleted_at is null and c.estimate_amount_paise > 0
    order by (c.consultant_id in (select id from crm.consultant where staff_id is not null)) desc, (c.closed_at is null) desc, (q.id is not null) desc, (c.discount_approved_paise > 0) desc, c.advised_at desc limit 14;
  insert into call (name, q) select 'case_page', format('crm.case_page(%L)', case_id) from pick;
  insert into call (name, q) select 'papers_page', format('crm.papers_page(%L)', case_id) from pick;
  insert into call (name, q) select 'chart', format('crm.chart(%L)', person_id) from pick;
  insert into call (name, q) select 'journey_map', format('crm.journey_map(%L)', person_id) from pick;
  insert into call (name, q) select 'booking_page', format('crm.booking_page(%L, null, %L)', person_id, v_c) from pick;
  insert into call (name, q) select 'opd_page', format('crm.opd_page(%L)', opd_visit_id) from pick where opd_visit_id is not null;
  insert into call (name, q) select 'timeline', format('(select jsonb_agg(to_jsonb(x)) from crm.timeline(%L) x)', person_id) from pick;
  insert into call (name, q) select 'timeline_milestones', format('(select jsonb_agg(to_jsonb(x)) from crm.timeline_milestones(%L) x)', person_id) from pick;
  insert into call (name, q) select 'side ' || l.kind, format('crm.side(%L, %L)', l.kind, l.subject_id) from pick p join crm.line_row l on l.person_id = p.person_id and l.open;
  insert into call (name, q) select 'call_card ' || t.code, format('crm.call_card(%L)', t.id) from (select k1.id, tt.code, row_number() over (partition by tt.code order by k1.due_at) as rn from crm.task k1 join crm.task_type tt on tt.id = k1.task_type_id where k1.centre_id = v_c and k1.status = 'open' and k1.deleted_at is null and k1.person_id is not null) t where rn <= 2;
  insert into call (name, q) select 'staff_for', format('crm.staff_for(array[%L]::uuid[], ''{}'')', k1.id) from crm.task k1 where k1.centre_id = v_c and k1.status = 'open' and k1.deleted_at is null limit 1;
  insert into call (name, q) select 'lead_page', format('crm.lead_page(%L)', l.id) from (select id from crm.lead where centre_id = v_c and deleted_at is null order by created_at desc limit 3) l;
  insert into call (name, q) select 'appointment_page', format('crm.appointment_page(%L)', l.id) from (select id from crm.appointment where centre_id = v_c and deleted_at is null and person_id in (select person_id from pick) limit 4) l;
  insert into call (name, q) select 'queue ' || s, format('crm.queue(jsonb_build_object(''stop'', %L, ''view'', %L, ''centre'', %L, ''size'', 200, ''facets'', true))', s, v, v_c)
    from unnest(array['enquiry', 'appointment', 'opd', 'tests', 'surgery', 'insurance', 'bed', 'theatre', 'home', 'followup', 'late', 'risk', 'mine', 'arrivals']) s, unnest(array['all', 'up']) v;
  insert into call (name, q) select 'slipping ' || s, format('crm.slipping(%L, %L, null)', v_c, s) from unnest(array['surgery', 'tests', 'bed', 'home']) s;
  insert into call (name, q) select 'surgery_board ' || s, format('crm.surgery_board(%L, %L)', v_c, s) from unnest(array['now', 'dated', 'talk', 'all', 'lost']) s;
  insert into call (name, q) select 'surgery_needs ' || s, format('crm.surgery_needs(%L, %L)', s, v_c) from unnest(array['theatre', 'insurance', 'bed']) s;
  insert into call (name, q) select 'leaks ' || coalesce(l, 'all'), format('crm.leaks(%L, %L, %L, %L, null)', d1, d2, v_c, l) from unnest(array[null, 'surgery', 'tests', 'visit', 'enquiry', 'follow_up']) l;
  insert into call (name, q) select 'ai_desk ' || a, format('crm.ai_desk(jsonb_build_object(''centre'', %L, ''agent'', %L, ''size'', 200))', v_c, a) from unnest(array['enquiry', 'surgery', 'admission', 'beds', 'recovery']) a;
  insert into call (name, q) select n, format(f, v_c) from (values ('ai_desk', 'crm.ai_desk(jsonb_build_object(''centre'', %L))'), ('command', 'crm.command(%L)'), ('pulse', 'crm.pulse(null, %L)'), ('bed_board', 'crm.bed_board(%L)'), ('theatre_day', 'crm.theatre_day(%L, null)'),
    ('opd_flow', 'crm.opd_flow(%L)'), ('desk_options', 'crm.desk_options(%L)'), ('dash_feed', 'crm.dash_feed(%L, 60)'), ('dash_lists', 'crm.dash_lists(%L)'), ('dash_series', 'crm.dash_series(%L, 30)'), ('dash_breakdown', 'crm.dash_breakdown(%L, 30)'),
    ('home_numbers', 'crm.home_numbers(%L)'), ('home_numbers_more', 'crm.home_numbers_more(%L)'), ('tests_board', 'crm.tests_board(%L, ''now'')'), ('leads_board', 'crm.leads_board(%L, ''new'')'), ('doctor_day', 'crm.doctor_day() || jsonb_build_object(''c'', %L::text)'),
    ('appointments_day', 'crm.appointments_day(%L, current_date)'), ('patient_find', 'crm.patient_find(''patel'', %L)')) x(n, f);
  insert into call (name, q) select f, format('(select jsonb_agg(to_jsonb(x)) from crm.%I(%L, %L, %L) x)', f, d1, d2, v_c) from unnest(array['centre_cockpit', 'report_beds', 'report_calls', 'report_calls_summary', 'report_conversion', 'report_discharge_steps', 'report_experience', 'report_followup',
    'report_lost_reasons', 'report_opd', 'report_opd_outcomes', 'report_outcomes', 'report_referrers', 'report_stays', 'report_tasks', 'report_theatre', 'report_theatre_reasons', 'staff_scoreboard']) f;
  insert into call (name, q) values ('consultant_grid', format('(select jsonb_agg(to_jsonb(x)) from crm.consultant_grid(%L, %L, %L, null, null) x)', d1, d2, v_c));
  insert into call (name, q) select 'leakage ' || coalesce(l, 'all') || ' ' || pt, format('crm.leakage(jsonb_build_object(''days'', 90, ''centre'', %L, ''link'', %L, ''part'', %L))', v_c, l, pt) from unnest(array[null, 'enquiry', 'appointment', 'tests', 'surgery', 'review', 'calls']) l, unnest(array['open', 'lost', 'done']) pt where l is not null or pt = 'open';
  insert into call (name, q) values ('cockpit', format('crm.cockpit(jsonb_build_object(''from'', %L, ''to'', %L, ''centre'', %L))', d1, d2, v_c)), ('huddle', format('crm.huddle(%L)', v_c)), ('brief', format('crm.brief(%L)', v_c));
  insert into call (name, q) select 'behind ' || o, format('crm.behind(jsonb_build_object(''of'', %L, ''from'', %L, ''to'', %L, ''centre'', %L))', o, d1, d2, v_c) from unnest(array['advised', 'converted', 'deciding', 'lost', 'open', 'old', 'admitted', 'home', 'leads', 'opd']) o;
  insert into call (name, q) select 'campaigns by ' || b, format('crm.campaigns(jsonb_build_object(''from'', %L, ''to'', %L, ''centre'', %L, ''by'', %L))', d1, d2, v_c, b) from unnest(array['campaign', 'source', 'speciality', 'hospital']) b;
  insert into call (name, q) select 'campaign patients ' || st, format('crm.campaign_patients(jsonb_build_object(''from'', %L, ''to'', %L, ''centre'', %L, ''step'', %L))', d1, d2, v_c, st) from unnest(array['leads', 'advised', 'undecided', 'admitted']) st;
  insert into call (name, q) select 'launch_scorecard', format('crm.launch_scorecard(%L)', id) from crm.consultant_launch limit 1;
  -- The tables and views themselves, straight through the database API.
  insert into call (name, q) select 'table ' || t.table_name, format('(select jsonb_agg(to_jsonb(x)) from (select * from crm.%I limit 3000) x)', t.table_name)
    from (select distinct c.table_name from information_schema.columns c where c.table_schema = 'crm' and c.column_name like '%paise%' and c.table_name !~ '^(loyalty|programme|campaign|offline_spend|package_catalogue|tariff_package|health_plan|health_check|ai_limit)') t; -- ai_limit: what the language model may cost, no amount of a patient
  insert into call (name, q) values ('table notification', '(select jsonb_agg(to_jsonb(x)) from (select * from crm.notification order by created_at desc limit 2000) x)'), ('table task', '(select jsonb_agg(to_jsonb(x)) from (select * from crm.task where status = ''open'' limit 2000) x)');

  select id into v_staff from crm.staff where mobile = '+919000000096';
  for r in select ro.id, ro.code from crm.role ro where ro.deleted_at is null and not exists (select 1 from crm.role_permission rp join crm.permission p on p.id = rp.permission_id where rp.role_id = ro.id and p.code = 'financial.view') order by ro.code loop
    reset role; v_doc := r.code = 'consultant';
    if v_doc then select auth_user_id into v_uid from crm.staff where mobile = '+919000000092';
    else
      update crm.staff_role set active = false where staff_id = v_staff;
      insert into crm.staff_role (staff_id, role_id, centre_id, active) values (v_staff, r.id, v_c, true) on conflict on constraint staff_role_staff_id_role_id_centre_id_team_id_key do update set active = true, deleted_at = null;
      select auth_user_id into v_uid from crm.staff where id = v_staff;
    end if;
    perform set_config('request.jwt.claims', json_build_object('sub', v_uid, 'role', 'authenticated')::text, true); set local role authenticated;
    v_ok := 0; v_all := 0;
    for k in select * from call order by n loop
      v_all := v_all + 1;
      begin
        execute 'select to_jsonb(' || k.q || ')' into j;
        if j is not null then v_ok := v_ok + 1; insert into found select r.code, k.name, m.path, m.val from pg_temp.money_in(j) m; end if;
      exception when others then null;
      end;
    end loop;
    insert into tally values (r.code, v_all, v_ok);
  end loop;
  reset role;
end $$;
\echo role | asked | answered
select * from tally;
\echo == amounts that came through
select name, path, count(distinct role), string_agg(distinct role, ' '), max(val) from found group by 1, 2 order by 1, 2;
do $$ begin if exists (select 1 from found) then raise exception 'FAILED: an amount reached a role without financial.view'; end if; end $$;
\echo ok: no amount reached a role without financial.view
rollback;
