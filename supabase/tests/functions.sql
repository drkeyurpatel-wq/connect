-- Reads every function of crm and crm_private without running it, and lists faults: names that can be read in two ways, columns or tables that are gone,
-- variables that do not fit. A step that fails inside a trigger is only a warning in the log, so nobody sees it; this finds it.
-- For the test copy only (docs/LOCAL_TEST_COPY.md); needs the extension plpgsql_check there:
--   psql -h 127.0.0.1 -p 5433 -U postgres -d h1clean -At -f supabase/tests/functions.sql
-- Expected: "ok". copy_robolapcon is left out (it ran once, and the tables it read are gone); website_pull builds its question while running.
create extension if not exists plpgsql_check;
with fn as (
  select p.oid, p.proname, 0::oid as rel from pg_proc p join pg_language l on l.oid = p.prolang where p.pronamespace in ('crm'::regnamespace, 'crm_private'::regnamespace) and l.lanname = 'plpgsql' and p.prorettype <> 'trigger'::regtype
  union all
  select distinct p.oid, p.proname, t.tgrelid from pg_proc p join pg_trigger t on t.tgfoid = p.oid join pg_class c on c.oid = t.tgrelid
  where not t.tgisinternal and p.pronamespace in ('crm'::regnamespace, 'crm_private'::regnamespace) and not c.relispartition),
found as (
  select f.proname || case when f.rel <> 0 then ' on ' || f.rel::regclass::text else '' end || ', line ' || coalesce(c.lineno::text, '?') || ': ' || c.message || coalesce(' (' || c.detail || ')', '') as fault
  from fn f, lateral plpgsql_check_function_tb(f.oid::regprocedure, f.rel, fatal_errors => false, other_warnings => false, extra_warnings => false, performance_warnings => false) c
  where c.level = 'error' and f.proname not in ('copy_robolapcon', 'website_pull'))
select 'FAULT ' || fault from found union all select 'ok: ' || count(distinct oid) || ' functions, no fault' from fn having not exists (select 1 from found);
