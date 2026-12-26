-- Who may see and do what. Runs against a copy of the database with the demo data; everything is rolled back.
--   psql -v ON_ERROR_STOP=1 -f supabase/tests/rights.sql
-- Each line is one attempt to reach something outside the person's role. "ok" means it was refused or hidden, as it should be.
begin;
set local client_min_messages = warning;
create temp table result (n serial, name text, ok boolean, note text) on commit drop;
grant all on result to authenticated; grant usage on sequence result_n_seq to authenticated;
create or replace function pg_temp.ok(p_name text, p_ok boolean, p_note text default null) returns void language sql as $$ insert into result (name, ok, note) values (p_name, coalesce(p_ok, false), p_note) $$;
-- True when the statement is refused.
create or replace function pg_temp.refused(p_name text, p_sql text) returns void language plpgsql as $$
declare v text; begin
  begin execute p_sql into v; perform pg_temp.ok(p_name, false, 'was allowed: ' || left(coalesce(v, 'null'), 80));
  exception when others then perform pg_temp.ok(p_name, true, left(sqlerrm, 90)); end;
end $$;
-- True when the statement is refused or gives nothing back.
create or replace function pg_temp.hidden(p_name text, p_sql text) returns void language plpgsql as $$
declare v text; begin
  begin execute p_sql into v; perform pg_temp.ok(p_name, v is null, case when v is null then 'gives nothing' else 'gave: ' || left(v, 80) end);
  exception when others then perform pg_temp.ok(p_name, true, left(sqlerrm, 90)); end;
end $$;
-- On a fresh copy the demo staff have never signed in: give them a sign-in for the length of this test.
do $$ declare r record; v uuid; begin
  for r in select id from crm.staff where mobile like '+9190000000%' and auth_user_id is null loop
    v := gen_random_uuid(); insert into auth.users (id) values (v); update crm.staff set auth_user_id = v, active = true where id = r.id;
  end loop;
end $$;
create or replace function pg_temp.act_as(p_mobile_end text) returns void language plpgsql as $$
declare v uuid; begin
  reset role; select auth_user_id into v from crm.staff where mobile = '+9190000000' || p_mobile_end;
  perform set_config('request.jwt.claims', json_build_object('sub', v, 'role', 'authenticated')::text, true); set local role authenticated;
end $$;

do $$
declare v_doc uuid; v_login uuid; v_c uuid; v_other uuid; s record; k record; j jsonb; n int; m int; t0 timestamptz; v_task uuid; v_person uuid; v_act record; v_txt text; v_mobile text; v_case uuid; v_role uuid; v_name text;
begin
  select s1.id, c.id, s1.centre_id into v_login, v_doc, v_c from crm.staff s1 join crm.consultant c on c.staff_id = s1.id where s1.mobile = '+919000000092';
  select id into v_other from crm.centre where deleted_at is null and id <> v_c order by display_order limit 1;

  -- A doctor and another doctor's patient in a bed of the same hospital.
  select a.* into s from crm.admission a where a.centre_id = v_c and a.status = 'admitted' and a.deleted_at is null and a.consultant_id <> v_doc
    and not exists (select 1 from crm.cross_consult x where x.person_id = a.person_id and x.to_consultant_id = v_doc) and not exists (select 1 from crm.opd_visit v where v.person_id = a.person_id and v.consultant_id = v_doc)
    and not exists (select 1 from crm.care_order o where o.person_id = a.person_id and o.consultant_id = v_doc) and not exists (select 1 from crm.appointment p where p.person_id = a.person_id and p.consultant_id = v_doc)
    order by exists (select 1 from crm.task t where t.person_id = a.person_id and t.status = 'open' and t.deleted_at is null) desc limit 1;
  select t.* into k from crm.task t where t.person_id = s.person_id and t.status = 'open' and t.deleted_at is null limit 1;
  perform pg_temp.act_as('92');
  perform pg_temp.ok('doctor: is limited to own patients', not crm_private.is_own_patient(s.person_id));
  perform pg_temp.refused('doctor: day for going home of a colleague''s patient', format('select crm.stay_set_day(%L, current_date + 3)', s.id));
  perform pg_temp.refused('doctor: plan for a colleague''s patient', format('select crm.stay_set_plan(%L, ''plan'', current_date + 3)', s.id));
  perform pg_temp.refused('doctor: fit to go home of a colleague''s patient', format('select crm.discharge_mark_fit(%L, ''routine'')', s.id));
  perform pg_temp.refused('doctor: planned discharge of a colleague''s patient', format('select crm.discharge_plan(%L, current_date + 2)', s.id));
  perform pg_temp.refused('doctor: flag on a colleague''s patient', format('select crm.stay_flag(%L, ''VIP'', true, null)', s.id));
  perform pg_temp.refused('doctor: test for a colleague''s patient', format('select crm.order_place(%L, ''lab'', ''CBC'', ''routine'')', s.id));
  perform pg_temp.refused('doctor: family update for a colleague''s patient', format('select crm.family_update_post(%L, ''note'', ''hello'')', s.id));
  perform pg_temp.refused('doctor: visitor pass for a colleague''s patient', format('select crm.visit_pass_issue(%L, ''visitor'', ''A B'', null, null)', s.id));
  perform pg_temp.ok('doctor: chart of a colleague''s patient', crm.chart(s.person_id) is null);
  if k.id is not null then
    perform pg_temp.ok('doctor: may not work a colleague''s task', not crm_private.can_work_task(k.id));
    perform pg_temp.refused('doctor: takes a colleague''s task', format('select crm.task_take(%L)', k.id));
  end if;
  reset role; select id into v_role from crm.role where code = 'consultant';
  select a.id into v_task from crm.admission a where a.consultant_id = v_doc and a.status = 'admitted' and a.deleted_at is null limit 1; perform pg_temp.act_as('92');
  if v_task is not null then
    perform pg_temp.refused('doctor: own patient home at the end of time', format('select crm.stay_set_day(%L, ''infinity'')', v_task));
    perform crm.stay_set_day(v_task, current_date + 4); perform pg_temp.ok('doctor: changes the day of an own patient', (select expected_discharge_on = current_date + 4 from crm.admission where id = v_task));
  end if;
  j := crm.queue(jsonb_build_object('stop', 'mine', 'role', v_role, 'centre', v_c, 'view', 'all', 'size', 200));
  select count(*), count(*) filter (where r ->> 'pid' is not null and not crm_private.is_own_patient((r ->> 'pid')::uuid)) into n, m from jsonb_array_elements(j -> 'rows') r;
  perform pg_temp.ok('doctor: own list holds no patient of a colleague', m = 0, n || ' pieces of work');
  j := crm.theatre_day(v_c, null);
  select count(*) filter (where o ? 'hidden'), count(*) filter (where o ? 'hidden' and (o ? 'pid' or o ? 'name' or o ? 'what' or o ? 'age')) into n, m from jsonb_array_elements(j -> 'rooms') r, jsonb_array_elements(r -> 'ops') o;
  perform pg_temp.ok('doctor: theatre day hides who is on a colleague''s table', m = 0, n || ' operations of colleagues');
  select count(*) into m from crm.estimate_version; perform pg_temp.ok('doctor: no estimates', m = 0);

  -- The language model: names only for own patients, the log only for those who may read the audit log, an entry only for the person who asked.
  perform pg_temp.refused('doctor: names in a message about a colleague''s patient', format('select crm.ai_names(%L)', s.person_id));
  j := crm.ai_call_begin('ask', null, 'surgery patients [[1]]', v_c, 5); perform pg_temp.ok('language model: the text is written down before it leaves', j ? 'id', j::text);
  select count(*) into n from crm.ai_call; perform pg_temp.ok('doctor: does not read the log of the language model', n = 0);
  perform pg_temp.act_as('91'); perform crm.ai_call_end((j ->> 'id')::uuid, '{"outcome": "answered", "answer": "made up"}'); reset role;
  perform pg_temp.ok('language model: nobody else can write an answer into the entry', (select outcome = 'waiting' and answer is null from crm.ai_call where id = (j ->> 'id')::uuid));
  perform pg_temp.act_as('92'); perform crm.ai_call_begin('ask', null, 'x', v_c, 5) from generate_series(1, 4); perform pg_temp.ok('language model: a limit per person and day', crm.ai_call_begin('ask', null, 'x', v_c, 5) ? 'refuse');
  perform pg_temp.refused('staff: no text straight into the log', 'insert into crm.ai_call (staff_id, use, sent) select crm_private.current_staff_id(), ''ask'', ''x''');

  -- One patient, two hospitals: the front desk of one does not read what happened at the other.
  reset role;
  select c.person_id, c.id into v_person, v_case from crm.admission_case c where c.centre_id = v_other and c.closed_at is null and c.deleted_at is null and not exists (select 1 from crm.admission_case z where z.person_id = c.person_id and z.centre_id = v_c) limit 1;
  perform pg_temp.act_as('91');
  j := crm.chart(v_person);
  perform pg_temp.ok('front desk: stays, cost and insurer of another hospital are not in the chart', j is not null and j -> 'case' in ('null'::jsonb) or j ->> 'case' is null, left(coalesce(j ->> 'case', 'nothing'), 60));
  select count(*) into n from jsonb_array_elements(coalesce(j -> 'log', '[]'::jsonb)) l where l ->> 'kind' in ('advised', 'cost', 'counselling', 'follow_up', 'admitted', 'insurer_sent');
  perform pg_temp.ok('front desk: the timeline leaves out another hospital', n = 0, n || ' lines');
  perform pg_temp.ok('front desk: side panel of another hospital', crm.side('case', v_case) is null);

  -- Search by number without the right to see numbers.
  reset role; update crm.staff_role set role_id = (select id from crm.role where code = 'ot_coordinator') where staff_id = (select id from crm.staff where mobile = '+919000000096') and deleted_at is null;
  select l.person_id, c.value into v_person, v_mobile from crm.line_row l join crm.person_contact c on c.person_id = l.person_id and c.kind = 'mobile' and c.deleted_at is null where l.open and l.stop = 'theatre' and l.centre_id = (select centre_id from crm.staff where mobile = '+919000000096') and not l.is_training limit 1;
  perform pg_temp.act_as('96');
  if v_mobile is not null then
    perform pg_temp.ok('theatre desk has no right to numbers', not crm_private.can_any('contact.view'));
    j := crm.queue(jsonb_build_object('stop', 'theatre', 'q', substr(v_mobile, 5, 6))); select count(*) into n from jsonb_array_elements(j -> 'rows') r where r ->> 'pid' = v_person::text;
    perform pg_temp.ok('a part of a number finds nobody', n = 0);
    j := crm.queue(jsonb_build_object('stop', 'theatre', 'q', right(v_mobile, 4))); select count(*) into n from jsonb_array_elements(j -> 'rows') r where r ->> 'pid' = v_person::text;
    perform pg_temp.ok('the last four digits still find the patient', n = 1, j ->> 'total');
    j := crm.queue(jsonb_build_object('stop', 'theatre', 'sort', 'value')); perform pg_temp.ok('the order by amount is not given away', j -> 'rows' = crm.queue(jsonb_build_object('stop', 'theatre', 'sort', 'ai')) -> 'rows');
  end if;

  -- The read log.
  perform pg_temp.act_as('91');
  perform pg_temp.refused('a read row dated tomorrow', format('insert into crm.audit_log (centre_id, actor_staff_id, actor_auth_uid, action, table_name, row_id, person_id, occurred_at) values (%L, crm_private.current_staff_id(), auth.uid(), ''read'', ''person'', %L, %L, now() + interval ''1 day'') returning 1', v_c, s.person_id, s.person_id));
  -- A row of tomorrow that is already there does not stop the next one.
  reset role; insert into crm.audit_log (centre_id, actor_staff_id, action, table_name, row_id, person_id, occurred_at) select v_c, st.id, 'read', 'person', s.person_id, s.person_id, now() + interval '1 day' from crm.staff st where st.mobile = '+919000000091';
  perform pg_temp.act_as('91'); perform crm.chart(s.person_id); reset role;
  select count(*) into n from crm.audit_log a join crm.staff st on st.id = a.actor_staff_id where st.mobile = '+919000000091' and a.person_id = s.person_id and a.occurred_at between now() - interval '1 minute' and now();
  perform pg_temp.ok('opening a chart is written down all the same', n > 0, n || ' rows');

  -- AI desk: words, rules, amounts.
  select a.* into v_act from crm.ai_action a join crm.person p on p.id = a.person_id where a.kind = 'message' and a.status = 'prepared' and a.expires_at > now() and a.centre_id = v_c and a.agent <> 'surgery' and crm_private.mobiles_of(a.person_id) ->> 0 is not null
    and not exists (select 1 from crm.consent_current cc where cc.person_id = a.person_id and cc.purpose = 'care_communication' and not cc.granted) limit 1;
  if v_act.id is not null then
    update crm.staff_role set role_id = (select id from crm.role where code = 'unit_head') where staff_id = (select id from crm.staff where mobile = '+919000000091') and deleted_at is null;
    perform pg_temp.act_as('91'); perform crm.ai_approve(array[v_act.id], 'SEND MONEY TO THIS NUMBER'); reset role;
    select final_body into v_txt from crm.ai_action where id = v_act.id;
    perform pg_temp.ok('own words only from people who answer patients', v_txt is distinct from 'SEND MONEY TO THIS NUMBER', left(coalesce(v_txt, 'not sent'), 50));
  end if;
  perform pg_temp.act_as('93');
  update crm.ai_rule set wait_hours = 999 where code = 'ENQ_BOOK'; get diagnostics n = row_count; perform pg_temp.ok('unit head: rules of all hospitals', n = 0);
  update crm.flag_type set name = 'x' where centre_id is null; get diagnostics n = row_count; perform pg_temp.ok('unit head: flags of all hospitals', n = 0);
  update crm.risk_rule set points = 1 where centre_id is null; get diagnostics n = row_count; perform pg_temp.ok('unit head: risk of all hospitals', n = 0);
  perform pg_temp.refused('prepared steps are not a table to read', 'select value_paise from crm.ai_action limit 1');
  perform pg_temp.refused('where patients stand is not a table to read', 'select 1 from crm.line_row limit 1');

  -- Everything that shows names is written down; downloads every time. The same person opening the same screen again within 15 minutes counts once.
  perform pg_temp.act_as('93'); j := crm.command(v_c); reset role;
  select count(distinct a.person_id) into n from crm.audit_log a where a.table_name = 'command' and a.occurred_at >= now() - interval '15 minutes' and a.person_id in (select (x ->> 'pid')::uuid from jsonb_array_elements(j -> 'risky') x);
  perform pg_temp.ok('names on the command centre are written down', n >= jsonb_array_length(j -> 'risky') or jsonb_array_length(j -> 'risky') = 0, n || ' of ' || jsonb_array_length(j -> 'risky'));
  perform pg_temp.act_as('93'); perform crm.queue('{"stop":"surgery","export":true}'); j := crm.queue('{"stop":"surgery","export":true}'); reset role;
  select count(*) into n from crm.audit_log a where a.table_name = 'queue_download_surgery' and a.occurred_at >= now() - interval '1 minute'; perform pg_temp.ok('a second download is written down too', n = 2 * (select count(distinct x ->> 'pid') from jsonb_array_elements(j -> 'rows') x), n || ' rows');
  -- Download right at one hospital, a second role at another: only the first is in the file.
  insert into crm.staff_role (staff_id, role_id, centre_id, active) select st.id, r.id, v_other, true from crm.staff st, crm.role r where st.mobile = '+919000000093' and r.code = 'counsellor';
  perform pg_temp.act_as('93'); j := crm.queue('{"stop":"surgery","export":true}');
  select count(*) into n from jsonb_array_elements(j -> 'rows') x where x ->> 'centre_id' = v_other::text or x ->> 'centre' = (select name from crm.centre where id = v_other);
  perform pg_temp.ok('a download holds only hospitals where the person may download', n = 0 and jsonb_array_length(j -> 'rows') > 0, jsonb_array_length(j -> 'rows') || ' rows');

  -- Theatre, papers, insurance form, the doctor's page: only the desk whose work it is, and only in its hospital.
  reset role; update crm.staff_role set role_id = (select id from crm.role where code = 'front_desk') where staff_id = (select id from crm.staff where mobile = '+919000000091') and deleted_at is null;
  select c.id into v_case from crm.admission_case c where c.centre_id = v_c and c.closed_at is null and c.deleted_at is null and c.consultant_id is not null and c.consultant_id <> v_doc and not exists (select 1 from crm.admission a where a.admission_case_id = c.id) limit 1;
  select b.id into v_task from crm.ot_booking b where b.centre_id = v_c and b.deleted_at is null order by b.slot_start desc limit 1; update crm.ot_booking set status = 'booked', slot_start = now() + interval '2 days', slot_end = now() + interval '2 days 1 hour' where id = v_task;
  foreach v_txt in array array['91', '95'] loop
    perform pg_temp.act_as(v_txt);
    perform pg_temp.hidden(v_txt || ': free times of the theatre', format('select crm.ot_plan(%L, null, null, null, current_date + 3)', v_case));
    perform pg_temp.refused(v_txt || ': moves an operation', format('select crm.ot_place(%L, null, now() + interval ''4 days'', 60, false)', v_task));
    perform pg_temp.refused(v_txt || ': changes the team of an operation', format('select crm.ot_details(%L, ''{"anaesthetist": "X"}'')', v_task));
    perform pg_temp.hidden(v_txt || ': the form for the insurer', format('select crm.insurance_ask_form(%L, null)', v_case));
    perform pg_temp.hidden(v_txt || ': keeps a bed', format('select crm.bed_keep_page(%L)', v_case));
  end loop;
  perform pg_temp.act_as('92');
  perform pg_temp.hidden('doctor: free times for a colleague''s patient', format('select crm.ot_plan(%L, null, null, null, current_date + 3)', v_case));
  reset role; select v.id into v_task from crm.opd_visit v where v.centre_id = v_c and v.consultant_id <> v_doc and v.deleted_at is null and not exists (select 1 from crm.opd_visit x where x.person_id = v.person_id and x.consultant_id = v_doc)
    and not exists (select 1 from crm.appointment x where x.person_id = v.person_id and x.consultant_id = v_doc) and not exists (select 1 from crm.admission_case x where x.person_id = v.person_id and x.consultant_id = v_doc)
    and not exists (select 1 from crm.admission x where x.person_id = v.person_id and x.consultant_id = v_doc) and not exists (select 1 from crm.care_order x where x.person_id = v.person_id and x.consultant_id = v_doc)
    and not exists (select 1 from crm.cross_consult x where x.person_id = v.person_id and x.to_consultant_id = v_doc) and not exists (select 1 from crm.second_opinion x where x.person_id = v.person_id and x.consultant_id = v_doc) order by v.visit_date desc limit 1;
  select v.person_id into v_person from crm.opd_visit v where v.id = v_task; perform pg_temp.act_as('92');
  if v_task is not null then
    perform pg_temp.ok('doctor: the visit page of a colleague''s patient', crm.opd_page(v_task) is null);
    perform pg_temp.refused('doctor: age and sex of a colleague''s patient', format('select crm.person_basics(%L, 40, ''male'')', v_person));
  end if;
  reset role; select a.id into v_task from crm.appointment a where a.centre_id = v_c and a.consultant_id <> v_doc and a.deleted_at is null and not exists (select 1 from crm.appointment x where x.person_id = a.person_id and x.consultant_id = v_doc) and not crm_private.is_own_patient(a.person_id) order by a.slot_start desc limit 1;
  perform pg_temp.act_as('92'); if v_task is not null then perform pg_temp.ok('doctor: who comes to a colleague', crm.coming_page(v_task) is null); end if;
  -- One of my patients was also seen at another hospital: what was said there stays there.
  reset role; select v.id, v.person_id into v_task, v_person from crm.opd_visit v where v.consultant_id = v_doc and v.centre_id = v_c and v.deleted_at is null order by v.visit_date desc limit 1;
  insert into crm.opd_visit (centre_id, person_id, consultant_id, visit_date, token_no, status, arrived_at, reason, outcome_id, outcome_note, consult_ended_at) select v_other, v_person, (select id from crm.consultant where id <> v_doc limit 1), crm_private.today_ist() - 1, 990, 'left', now() - interval '1 day', 'SECRET OF ANOTHER HOSPITAL', (select id from crm.visit_outcome limit 1), 'SECRET NOTE', now() - interval '1 day';
  perform pg_temp.act_as('92'); j := crm.opd_page(v_task);
  perform pg_temp.ok('doctor: what another hospital wrote is not in the page of the visit', j is not null and position('SECRET' in j::text) = 0, left(coalesce(j -> 'brief' ->> 'reason', ''), 60));

  -- The check-in desk (0151): only who checks patients in, only at the own hospital, and the slip shows nothing about the patient that the desk may not know.
  reset role; select v.id into v_task from crm.opd_visit v where v.centre_id = v_c and v.deleted_at is null and v.status <> 'cancelled' order by v.arrived_at desc limit 1;
  insert into crm.opd_visit (centre_id, person_id, consultant_id, visit_date, token_no, status, arrived_at) select v_other, v_person, (select id from crm.consultant where id <> v_doc limit 1), crm_private.today_ist(), 991, 'waiting', now() returning id into v_case;
  perform pg_temp.act_as('95');
  perform pg_temp.refused('call centre: check-in desk', format('select crm.check_in_desk(%L, true)', v_c));
  perform pg_temp.refused('call centre: a patient at the check-in desk', format('select crm.check_in_person(%L, %L)', v_person, v_c));
  perform pg_temp.refused('call centre: checks a patient in', format('select crm.check_in(jsonb_build_object(''centre_id'', %L, ''person_id'', %L, ''consultant_id'', %L))', v_c, v_person, v_doc));
  perform pg_temp.refused('call centre: takes a check-in back', format('select crm.check_in_undo(%L)', v_task));
  perform pg_temp.hidden('call centre: slip with the token', format('select crm.token_slip(%L)', v_task));
  perform pg_temp.act_as('91');
  perform pg_temp.refused('front desk: check-in desk of another hospital', format('select crm.check_in_desk(%L, true)', v_other));
  perform pg_temp.refused('front desk: check-in desk without a hospital', 'select crm.check_in_desk(null, true)');
  perform pg_temp.refused('front desk: a patient at another hospital''s desk', format('select crm.check_in_person(%L, %L)', v_person, v_other));
  perform pg_temp.refused('front desk: checks a patient in at another hospital', format('select crm.check_in(jsonb_build_object(''centre_id'', %L, ''person_id'', %L, ''consultant_id'', %L))', v_other, v_person, v_doc));
  perform pg_temp.refused('front desk: takes back a check-in of another hospital', format('select crm.check_in_undo(%L)', v_case));
  perform pg_temp.hidden('front desk: slip of another hospital', format('select crm.token_slip(%L)', v_case));
  perform pg_temp.act_as('92');
  perform pg_temp.refused('doctor: takes back a check-in', format('select crm.check_in_undo(%L)', v_task));
  perform pg_temp.ok('nobody reads the helpers of the desk directly', not has_function_privilege('authenticated', 'crm_private.token_card(uuid)', 'execute') and not has_function_privilege('authenticated', 'crm_private.wants_to_talk(uuid, uuid, timestamptz)', 'execute')
    and not has_function_privilege('authenticated', 'crm_private.here_now(uuid[])', 'execute') and not has_function_privilege('authenticated', 'crm_private.here_of(uuid, uuid)', 'execute'));

  -- One page for one operation, one page for one stay.
  reset role; select a.id into v_task from crm.admission a where a.centre_id = v_c and a.status = 'admitted' and a.deleted_at is null and a.consultant_id is not null and a.consultant_id <> v_doc
    and not exists (select 1 from crm.cross_consult x where x.admission_id = a.id) and a.person_id not in (select x.person_id from crm.admission x where x.consultant_id = v_doc union select x.person_id from crm.opd_visit x where x.consultant_id = v_doc union select x.person_id from crm.appointment x where x.consultant_id = v_doc union select x.person_id from crm.admission_case x where x.consultant_id = v_doc) order by a.id limit 1;
  select a.id into v_case from crm.admission a where a.centre_id = v_other and a.deleted_at is null order by a.id limit 1;
  perform pg_temp.act_as('92'); perform pg_temp.hidden('doctor: the stay of a colleague''s patient', format('select crm.stay_page(%L)', v_task));
  perform pg_temp.act_as('95'); perform pg_temp.hidden('call centre: a stay', format('select crm.stay_page(%L)', v_task));
  -- The ward and the gate have a sign-in only on the copy with practice data of the whole network.
  reset role; if exists (select 1 from crm.staff where mobile = '+919000000069' and auth_user_id is not null) then
  perform pg_temp.act_as('74'); perform pg_temp.hidden('security: a stay', format('select crm.stay_page(%L)', v_task));
  perform pg_temp.act_as('69'); j := crm.stay_page(v_task); perform pg_temp.ok('ward: a stay of the own hospital, without the insurance', j is not null and jsonb_typeof(j -> 'insurance') is not distinct from 'null' and j -> 'stay' ->> 'mobile' is null);
  if v_case is not null then perform pg_temp.hidden('ward: a stay of another hospital', format('select crm.stay_page(%L)', v_case)); end if;
  end if;
  -- A death: a desk without the right to change records cannot write it down, and only a manager can take it back.
  reset role; select a.person_id into v_person from crm.admission a where a.id = v_task;
  perform pg_temp.act_as('74'); perform pg_temp.refused('security: writes down a death', format('select crm.person_died(%L, current_date)', v_person));
  perform pg_temp.act_as('95'); perform pg_temp.refused('call centre: a death of somebody who is in a bed', format('select crm.person_died(%L, crm_private.today_ist())', v_person)); perform pg_temp.refused('call centre: takes a death back', format('select crm.person_alive(%L)', v_person));
  perform pg_temp.act_as('92'); perform pg_temp.refused('doctor: writes down a death of a colleague''s patient', format('select crm.person_died(%L, crm_private.today_ist())', v_person));
  perform pg_temp.ok('nobody runs what happens after a death or after leaving by hand', not has_function_privilege('authenticated', 'crm_private.person_died(uuid, date)', 'execute') and not has_function_privilege('authenticated', 'crm_private.stay_over(uuid)', 'execute'));

  -- The managers' screens: only for managers, only their hospitals, and nobody's names without the right to them.
  foreach v_name in array array['cockpit', 'leakage', 'campaigns', 'campaign_patients', 'behind'] loop
    perform pg_temp.act_as('91'); perform pg_temp.refused('front desk: ' || v_name, format('select crm.%I(%L::jsonb)', v_name, jsonb_build_object('of', 'home', 'from', crm_private.today_ist() - 29, 'to', crm_private.today_ist())));
    perform pg_temp.act_as('93'); perform pg_temp.refused('unit head: ' || v_name || ' of another hospital', format('select crm.%I(%L::jsonb)', v_name, jsonb_build_object('of', 'home', 'centre', v_other, 'from', crm_private.today_ist() - 29, 'to', crm_private.today_ist())));
  end loop;
  foreach v_name in array array['huddle', 'brief'] loop
    perform pg_temp.act_as('91'); perform pg_temp.refused('front desk: ' || v_name, format('select crm.%I(null)', v_name)); perform pg_temp.act_as('92'); perform pg_temp.refused('doctor: ' || v_name, format('select crm.%I(null)', v_name));
    perform pg_temp.act_as('93'); perform pg_temp.refused('unit head: ' || v_name || ' of another hospital', format('select crm.%I(%L)', v_name, v_other));
  end loop;
  perform pg_temp.act_as('92'); perform pg_temp.refused('doctor: patients of the campaigns', format('select crm.campaign_patients(%L::jsonb)', jsonb_build_object('from', crm_private.today_ist() - 29, 'to', crm_private.today_ist())));
  perform pg_temp.act_as('93'); perform pg_temp.refused('unit head: gives an action to another hospital', format('select crm.action_give(%L, ''Do this now'', %L, now() + interval ''1 hour'', null)', v_other, (select id from crm.staff where mobile = '+919000000091')));
  -- What people without a sign-in may call is a short, known list; every other function of the app is closed to them.
  reset role;
  perform pg_temp.ok('without a sign-in: only the public pages, the forms, the webhooks and signing in', v_open = array['api_campaign_click', 'api_document_fetch', 'api_document_list', 'api_education_page', 'api_enquiry', 'api_enquiry_form', 'api_family_page', 'api_hospital_numbers', 'api_landing_page', 'api_lead_intake', 'api_loyalty_card',
    'api_outcome_page', 'api_outcome_submit', 'api_patient_bedside', 'api_patient_request', 'api_patient_survey', 'api_patient_survey_open', 'api_public_enquiry', 'api_public_programme_register', 'api_referrer_page', 'api_referrer_send', 'api_teleconsult_join', 'api_teleconsult_page', 'api_visitor_pass', 'api_wall',
    'api_webhook_lead', 'api_whatsapp_inbound', 'staff_set_pin', 'staff_set_pin_from', 'staff_sign_in', 'staff_sign_in_from'], array_to_string(v_open, ', ')) from (select array_agg(distinct p.proname::text order by p.proname::text) as v_open from pg_proc p where p.pronamespace = 'crm'::regnamespace and p.prokind = 'f' and has_function_privilege('anon', p.oid, 'execute')) x;
  perform pg_temp.ok('nobody runs the counting of the managers'' screens directly', not has_function_privilege('authenticated', 'crm_private.campaign_rows(uuid[], date, date, uuid)', 'execute') and not has_function_privilege('authenticated', 'crm_private.lead_intake(jsonb)', 'execute') and not has_function_privilege('anon', 'crm_private.word_in(text, text)', 'execute'));

  -- Accounts of the staff on one page, and how far a hospital is set up (0195, 0196).
  reset role; select id into v_login from crm.staff where mobile = '+919000000091'; select id into v_role from crm.role where code = 'cmd'; insert into crm.consultant (centre_id, full_name, speciality_id, active) select v_other, 'Dr Zz Elsewhere', (select id from crm.speciality where deleted_at is null limit 1), true;
  perform pg_temp.act_as('91'); perform pg_temp.refused('front desk: list of the staff', 'select crm.staff_list(''{}''::jsonb)'); perform pg_temp.hidden('front desk: account of a colleague', format('select crm.staff_card((select id from crm.staff where mobile = %L))', '+919000000095'));
  perform pg_temp.refused('front desk: how far the hospital is set up', 'select crm.hospital_ready()'); perform pg_temp.refused('front desk: gives itself a role', format('select crm.staff_give_role(%L, (select id from crm.role where code = %L), %L)', v_login, 'unit_head', v_c));
  perform pg_temp.refused('front desk: adds a person', format('select crm.staff_add(jsonb_build_object(''name'', ''Zz Probe'', ''mobile'', ''9812345678'', ''centre'', %L, ''roles'', jsonb_build_array(%L)))', v_c, v_role));
  perform pg_temp.act_as('93'); perform pg_temp.refused('unit head: gives a role for all hospitals', format('select crm.staff_give_role(%L, %L, %L)', v_login, v_role, v_c)); perform pg_temp.refused('unit head: gives a role at another hospital', format('select crm.staff_give_role(%L, (select id from crm.role where code = %L), %L)', v_login, 'front_desk', v_other));
  perform pg_temp.refused('unit head: adds a person at another hospital', format('select crm.staff_add(jsonb_build_object(''name'', ''Zz Probe'', ''mobile'', ''9812345678'', ''centre'', %L, ''roles'', jsonb_build_array((select id from crm.role where code = %L))))', v_other, 'front_desk'));
  perform pg_temp.refused('unit head: adds a person who works for all hospitals', format('select crm.staff_add(jsonb_build_object(''name'', ''Zz Probe'', ''mobile'', ''9812345678'', ''centre'', %L, ''roles'', jsonb_build_array(%L)))', v_c, v_role));
  perform pg_temp.refused('unit head: takes the own role away', format('select crm.staff_take_role(sr.id) from crm.staff_role sr where sr.staff_id = (select id from crm.staff where mobile = %L) and sr.active', '+919000000093'));
  perform pg_temp.refused('unit head: joins a doctor of another hospital to a sign-in', format('select crm.staff_is_doctor(%L, %L)', v_login, (select d.id from crm.consultant d where d.centre_id = v_other and d.full_name = 'Dr Zz Elsewhere')));
  perform pg_temp.refused('unit head: how far another hospital is set up', format('select crm.hospital_ready(%L)', v_other)); perform pg_temp.refused('unit head: where the devices of the staff are kept', 'select max(device_id) from crm_private.staff_device');

  -- What the independent review of 26 Dec 2026 found (0191, 0192).
  reset role; select id into v_login from crm.staff where mobile = '+919000000094'; select auth_user_id into v_doc from crm.staff where mobile = '+919000000093';
  perform pg_temp.act_as('93'); perform pg_temp.refused('unit head: moves the sign-in of the CMD to the own account', format('update crm.staff set auth_user_id = %L where id = %L', v_doc, v_login));
  update crm.staff set active = false where id = v_login; get diagnostics n = row_count; perform pg_temp.ok('unit head: switches off somebody who works for all hospitals', n = 0, n || ' changed');
  perform pg_temp.refused('unit head: PIN link for somebody who works for all hospitals', format('select crm.staff_issue_pin_link(%L)', v_login));
  reset role; select e.person_id into v_person from crm.event e where e.centre_id = v_c and e.person_id is not null and e.name like 'opd.%' order by e.occurred_at desc limit 1;
  perform pg_temp.act_as('74'); perform pg_temp.hidden('gate: history of a patient', format('select max(name) from crm.timeline(%L, null, null, 50)', v_person)); perform pg_temp.hidden('gate: main steps of a patient', format('select max(name) from crm.timeline_milestones(%L, 50)', v_person));
  perform pg_temp.act_as('60'); perform pg_temp.refused('app admin: raw events', 'select payload::text from crm.event limit 1'); perform pg_temp.refused('app admin: raw log', 'select diff::text from crm.audit_log limit 1');
  perform pg_temp.act_as('91'); perform pg_temp.refused('front desk: who looked at what', 'select crm.audit_look(''{}''::jsonb)'); perform pg_temp.act_as('93'); perform pg_temp.refused('unit head: who looked at what in another hospital', format('select crm.audit_look(jsonb_build_object(''centre'', %L::uuid))', v_other));
  reset role; select x.id into v_person from crm.person x where x.centre_id = v_other and x.deleted_at is null and x.died_on is null and not crm_private.person_at(x.id, array[v_c]) limit 1;
  if v_person is not null then perform pg_temp.act_as('91'); perform pg_temp.refused('front desk: death of a patient of another hospital', format('select crm.person_died(%L, crm_private.today_ist())', v_person)); end if;
  perform pg_temp.act_as('61'); perform pg_temp.refused('billing: number for home care', 'select contact_mobile from crm.home_care_request limit 1'); perform pg_temp.hidden('billing: number for home care in the list', 'select max(contact_mobile) from crm.home_care_live'); perform pg_temp.hidden('billing: number of somebody who complains', 'select max(complainant_phone) from crm.grievance_live');

  -- Values that only keep the database busy.
  perform pg_temp.act_as('93'); t0 := clock_timestamp();
  perform pg_temp.refused('theatre day of the beginning of time', 'select crm.theatre_day(null, ''-infinity'')');
  j := crm.queue(jsonb_build_object('stop', 'surgery', 'q', repeat('ab ', 70000))); j := crm.patient_find(repeat('ab ', 7000), null);
  perform pg_temp.ok('very long searches take no time', clock_timestamp() - t0 < interval '2 seconds', extract(milliseconds from clock_timestamp() - t0)::int || ' ms');
  reset role;
end $$;
select case when ok then 'ok  ' else 'FAIL' end as r, name, note from result order by n;
select count(*) filter (where ok) || ' ok, ' || count(*) filter (where not ok) || ' failed' as total from result;
rollback;
