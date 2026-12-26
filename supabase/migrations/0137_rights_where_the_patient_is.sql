-- 0137: a right counts for the patient and the hospital it was given for, also in the functions that already existed.
--   1. A doctor changes only the doctor's own patients: plan, flag, going home, checklist, tests, second opinions, family updates, passes.
--   2. Work: a doctor sees and takes over only work of own patients. Work for a doctor who does not use the app goes to the desk beside the doctor.
--   3. The read log cannot be switched off with a row dated in the future, and a search is cut to 80 letters.
--   4. Lists of settings: a manager of one hospital changes the rows of that hospital; rows for all hospitals belong to a group-level role.
-- Rollback: run the functions again from the migrations named beside them; the policies are the same text with can_any instead of can.

-- 1. The right and the patient in one question. Everybody who is not limited to own patients passes the second half at once.
create or replace function crm_private.can_for(p_permission text, p_centre uuid, p_person uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select crm_private.can(p_permission, p_centre) and crm_private.is_own_patient(p_person)
$$;
revoke execute on function crm_private.can_for(text, uuid, uuid) from public, anon;
grant execute on function crm_private.can_for(text, uuid, uuid) to authenticated, service_role;

do $$
declare r record; v text; v_case text := '(select k.person_id from crm.checklist_instance n join crm.admission_case k on k.id = n.admission_case_id where n.id = ci.checklist_instance_id)';
begin
  for r in select * from (values
    -- function (first made in), what it asked, what it asks now
    ('crm_private.checklist_item_set(uuid,text,text)', 'crm_private.can(''checklist.work'', ci.centre_id)', 'crm_private.can_for(''checklist.work'', ci.centre_id, ' || v_case || ')'),
    ('crm_private.checklist_item_set_offline(uuid,text,text,timestamptz)', 'crm_private.can(''checklist.work'', ci.centre_id)', 'crm_private.can_for(''checklist.work'', ci.centre_id, ' || v_case || ')'),
    ('crm_private.cross_consult_close(uuid,text,boolean)', 'crm_private.can(''stay.plan'', c.centre_id)', 'crm_private.can_for(''stay.plan'', c.centre_id, c.person_id)'),
    ('crm_private.cross_consult_request(uuid,uuid,uuid,text)', 'crm_private.can(''stay.plan'', a.centre_id)', 'crm_private.can_for(''stay.plan'', a.centre_id, a.person_id)'),
    ('crm_private.discharge_complete(uuid)', 'crm_private.can(''discharge.work'', c.centre_id)', 'crm_private.can_for(''discharge.work'', c.centre_id, c.person_id)'),
    ('crm_private.discharge_mark_fit(uuid,text)', 'crm_private.can(''discharge.mark'', a.centre_id)', 'crm_private.can_for(''discharge.mark'', a.centre_id, a.person_id)'),
    ('crm_private.discharge_plan(uuid,date)', 'crm_private.can(''discharge.mark'', a.centre_id)', 'crm_private.can_for(''discharge.mark'', a.centre_id, a.person_id)'),
    ('crm_private.discharge_plan(uuid,date)', 'if p_on is null or p_on < (now() at time zone ''Asia/Kolkata'')::date then', 'if p_on is null or p_on < (now() at time zone ''Asia/Kolkata'')::date or p_on > (now() at time zone ''Asia/Kolkata'')::date + 365 then'),
    ('crm_private.discharge_step_set(uuid,text,text)', 'crm_private.can(''discharge.work'', s.centre_id)', 'crm_private.can_for(''discharge.work'', s.centre_id, (select x.person_id from crm.discharge_case x where x.id = s.discharge_case_id))'),
    ('crm_private.education_send(uuid,uuid[],text)', 'crm_private.can(''opd.outcome'', pe.centre_id)', 'crm_private.can_for(''opd.outcome'', pe.centre_id, pe.id)'),
    ('crm_private.health_check_step(uuid,text,text)', 'crm_private.can(''opd.outcome'', h.centre_id)', 'crm_private.can_for(''opd.outcome'', h.centre_id, h.person_id)'),
    ('crm_private.home_care_request_add(jsonb)', 'crm_private.can(''discharge.work'', v_centre)', 'crm_private.can_for(''discharge.work'', v_centre, pe.id)'),
    ('crm_private.home_care_request_add(jsonb)', 'crm_private.can(''stay.plan'', v_centre)', 'crm_private.can_for(''stay.plan'', v_centre, pe.id)'),
    ('crm_private.opd_set_outcome(uuid,text,text,date)', 'crm_private.can(''opd.outcome'', v.centre_id)', 'crm_private.can_for(''opd.outcome'', v.centre_id, v.person_id)'),
    ('crm_private.order_place(uuid,text,text,text)', 'crm_private.can(''order.place'', a.centre_id)', 'crm_private.can_for(''order.place'', a.centre_id, a.person_id)'),
    ('crm_private.order_step(uuid,text,boolean)', 'crm_private.can_plan(o.centre_id)', '(crm_private.can_plan(o.centre_id) and crm_private.is_own_patient(o.person_id))'),
    ('crm_private.stay_flag(uuid,text,boolean,text)', 'crm_private.can(''stay.flag'', a.centre_id)', 'crm_private.can_for(''stay.flag'', a.centre_id, a.person_id)'),
    ('crm_private.stay_set_plan(uuid,text,date)', 'crm_private.can(''stay.plan'', a.centre_id)', 'crm_private.can_for(''stay.plan'', a.centre_id, a.person_id)'),
    ('crm_private.stay_set_plan(uuid,text,date)', 'if p_expected_discharge_on < v_today then', 'if p_expected_discharge_on > v_today + 365 then raise exception ''Pick a day within a year'' using errcode = ''check_violation''; end if;' || chr(10) || '  if p_expected_discharge_on < v_today then'),
    ('crm_private.lead_page(uuid)', 'not crm_private.can(''lead.view'', l.centre_id)', 'not crm_private.can_for(''lead.view'', l.centre_id, l.person_id)'),
    ('crm_private.leads_board(uuid,text,uuid,uuid,date,date)', 'where x.centre_id = any (v_centres) and x.deleted_at is null and', 'where x.centre_id = any (v_centres) and x.deleted_at is null and ((select crm_private.own_consultant_id()) is null or x.person_id in (select crm_private.own_patient_ids())) and'),
    ('crm_private.family_contact_save(uuid,text,text,text,text)', 'crm_private.family_can(d.centre_id)', '(crm_private.family_can(d.centre_id) and crm_private.is_own_patient(d.person_id))'),
    ('crm_private.family_contact_stop(uuid)', 'crm_private.family_can(c.centre_id)', '(crm_private.family_can(c.centre_id) and crm_private.is_own_patient(c.person_id))'),
    ('crm_private.family_link_issue(uuid,text)', 'crm_private.family_can(d.centre_id)', '(crm_private.family_can(d.centre_id) and crm_private.is_own_patient(d.person_id))'),
    ('crm_private.family_update_post(uuid,text,text)', 'crm_private.family_can(d.centre_id)', '(crm_private.family_can(d.centre_id) and crm_private.is_own_patient(d.person_id))'),
    ('crm_private.visit_pass_issue(uuid,text,text,text,text)', 'crm_private.family_can(d.centre_id)', '(crm_private.family_can(d.centre_id) and crm_private.is_own_patient(d.person_id))'),
    ('crm_private.visit_pass_stop(uuid)', 'crm_private.family_can(v.centre_id)', '(crm_private.family_can(v.centre_id) and crm_private.is_own_patient(v.person_id))'),
    -- A name or a number is never longer than this; longer text only keeps the database busy.
    ('crm_private.patient_find(text,uuid)', 'v_t text := nullif(btrim(coalesce(p_q, '''')), '''')', 'v_t text := left(nullif(btrim(coalesce(p_q, '''')), ''''), 80)'),
    ('crm_private.patient_find(text,uuid)', 'crm_private.normalise_mobile(p_q)', 'crm_private.normalise_mobile(left(p_q, 80))'),
    ('crm_private.patient_find(text,uuid)', 'crm_private.normalise_name(p_q)', 'crm_private.normalise_name(left(p_q, 80))')
  ) x(fn, was, is_now) loop
    v := pg_get_functiondef(r.fn::regprocedure);
    if position(r.is_now in v) > 0 then continue; end if;
    if position(r.was in v) = 0 then raise exception '% has changed: "%" is not in it', r.fn, r.was; end if;
    execute replace(v, r.was, r.is_now);
  end loop;
end $$;

-- 2. Work. A doctor's right to a piece of work ends at the doctor's own patients.
create or replace function crm_private.can_work_task(p_task uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from crm.task k
    where k.id = p_task and crm_private.sees_centre(k.centre_id)
      and (k.owner_staff_id = crm_private.current_staff_id()
           or ((k.person_id is null or crm_private.is_own_patient(k.person_id))
             and (crm_private.has_role(k.owner_role_id, k.centre_id)
               or crm_private.can('journey.manage', k.centre_id)
               or exists (select 1 from crm.role r where r.code = 'patient_coordinator' and crm_private.has_role(r.id, k.centre_id))
               or exists (select 1 from crm.escalation e where e.task_id = k.id and e.closed_at is null and crm_private.has_role(e.to_role_id, k.centre_id))))))
$$;

-- Work on the doctors' desk belongs to one doctor: the one the test, the opinion, the stay or the operation is for.
-- A doctor who signs in gets it by name. For a doctor who does not use the app yet, the desk beside the doctor asks and notes the answer.
create or replace function crm_private.task_finds_doctor() returns trigger language plpgsql security definer set search_path = '' as $fn$
declare v_role uuid; v_kind boolean; v_doc uuid; v_login uuid; v_name text; v_desk text; v_staff uuid;
begin
  if new.status <> 'open' or new.subject_type not in ('order', 'cross_consult', 'second_opinion', 'discharge_step', 'checklist_item') then return new; end if;
  select r.id into v_role from crm.role r where r.code = 'consultant' and r.deleted_at is null;
  select tt.owner_role_id = v_role into v_kind from crm.task_type tt where tt.id = new.task_type_id;
  if new.owner_role_id is distinct from v_role and not coalesce(v_kind, false) then return new; end if;
  -- With somebody who can sign in: nothing to do.
  if new.owner_staff_id is not null and exists (select 1 from crm.staff s where s.id = new.owner_staff_id and s.active and s.deleted_at is null and s.exited_at is null and s.auth_user_id is not null) then return new; end if;
  if new.subject_type = 'order' then select o.consultant_id into v_doc from crm.care_order o where o.id = new.subject_id;
  elsif new.subject_type = 'cross_consult' then select x.to_consultant_id into v_doc from crm.cross_consult x where x.id = new.subject_id;
  elsif new.subject_type = 'second_opinion' then select x.consultant_id into v_doc from crm.second_opinion x where x.id = new.subject_id;
  elsif new.subject_type = 'discharge_step' then select a.consultant_id into v_doc from crm.discharge_step s join crm.discharge_case d on d.id = s.discharge_case_id join crm.admission a on a.id = d.admission_id where s.id = new.subject_id;
  else select k.consultant_id, k.counsellor_staff_id into v_doc, v_staff from crm.checklist_item i join crm.checklist_instance n on n.id = i.checklist_instance_id join crm.admission_case k on k.id = n.admission_case_id where i.id = new.subject_id;
  end if;
  v_login := crm_private.consultant_login(v_doc);
  if v_login is not null then
    if new.owner_role_id = v_role then new.owner_staff_id := v_login; end if;
    return new;
  end if;
  new.owner_staff_id := null;
  if new.owner_role_id = v_role then
    -- Papers and consents of a planned operation: the counsellor. In bed: the nurse in charge. Otherwise: the OPD desk.
    v_desk := case when new.subject_type = 'checklist_item' then 'counsellor'
      when new.subject_type in ('discharge_step', 'cross_consult') or exists (select 1 from crm.admission a where a.person_id = new.person_id and a.status = 'admitted' and a.deleted_at is null) then 'nursing_incharge' else 'front_desk' end;
    select r.id into new.owner_role_id from crm.role r where r.code = v_desk and r.deleted_at is null;
    if v_desk = 'counsellor' then new.owner_staff_id := v_staff; end if;
  end if;
  select c.full_name into v_name from crm.consultant c where c.id = v_doc;
  -- What to do first, then for whom: in a list the end of a long line is cut.
  if v_name is not null and new.title is not null and position(v_name in new.title) = 0 then new.title := left(new.title, 150) || ', for ' || v_name; end if;
  return new;
end $fn$;
revoke execute on function crm_private.task_finds_doctor() from public, anon, authenticated;
do $$ begin
  if not exists (select 1 from pg_trigger where tgrelid = 'crm.task'::regclass and tgname = 'a_task_finds_doctor') then
    -- "a_" so that it runs before the other triggers of the table.
    create trigger a_task_finds_doctor before insert or update of owner_role_id, owner_staff_id, title on crm.task for each row execute function crm_private.task_finds_doctor();
  end if;
end $$;
-- Work already open is handed over the same way (the desk is set to itself so that the rule above runs).
update crm.task k set owner_role_id = k.owner_role_id from crm.role r where r.id = k.owner_role_id and r.code = 'consultant' and k.status = 'open' and k.deleted_at is null;

-- 3. The read log. A row that a person writes for themselves carries the time of now, never of tomorrow; and only a row of the past counts as "already noted".
do $$ declare r record; begin
  for r in select p.polname, pg_get_expr(p.polwithcheck, p.polrelid) as was from pg_policy p where p.polrelid = 'crm.audit_log'::regclass and p.polcmd = 'a' loop
    if position('occurred_at' in r.was) = 0 then
      execute format('alter policy %I on crm.audit_log with check ((%s) and occurred_at between now() - interval ''5 minutes'' and now() + interval ''1 minute'')', r.polname, r.was);
    end if;
  end loop;
end $$;
create or replace function crm_private.log_list(p_screen text, p_people uuid[], p_centre uuid) returns void language sql security definer set search_path = '' as $$
  insert into crm.audit_log (centre_id, actor_staff_id, actor_auth_uid, action, table_name, row_id, person_id)
  select coalesce(p_centre, (select s.centre_id from crm.staff s where s.id = crm_private.current_staff_id())), crm_private.current_staff_id(), (select auth.uid()), 'read', p_screen, x.id, x.id
  from (select distinct unnest(p_people) as id) x
  where x.id is not null and not exists (select 1 from crm.audit_log a where a.person_id = x.id and a.actor_staff_id = crm_private.current_staff_id() and a.table_name = p_screen and a.action = 'read'
                                           and a.occurred_at > now() - interval '15 minutes' and a.occurred_at <= now())
$$;

-- 4. Lists of settings and marketing: the right counts at the hospital of the row; a row without a hospital counts everywhere and needs a group-level role.
do $$ declare r record; v_q text; v_c text; begin
  for r in select c.relname, p.polname, pg_get_expr(p.polqual, p.polrelid) as q, pg_get_expr(p.polwithcheck, p.polrelid) as c from pg_policy p join pg_class c on c.oid = p.polrelid
           where c.relnamespace = 'crm'::regnamespace and p.polcmd in ('w', 'a') and c.relname in ('ai_rule', 'campaign', 'discharge_step_template', 'discharge_target', 'flag_type', 'followup_plan_template', 'followup_step_template', 'landing_page', 'offline_spend', 'order_target', 'ot_reason',
             'outcome_question', 'outcome_questionnaire', 'recall_rule', 'review_link', 'service_request_type', 'survey_reason_tag') loop
    v_q := regexp_replace(r.q, 'crm_private\.can_any\((''(?:masters|marketing)\.manage'')::text\)', 'crm_private.can(\1::text, centre_id)', 'g');
    v_c := regexp_replace(r.c, 'crm_private\.can_any\((''(?:masters|marketing)\.manage'')::text\)', 'crm_private.can(\1::text, centre_id)', 'g');
    if v_q is distinct from r.q or v_c is distinct from r.c then
      execute format('alter policy %I on crm.%I%s%s', r.polname, r.relname, case when v_q is not null then ' using (' || v_q || ')' else '' end, case when v_c is not null then ' with check (' || v_c || ')' else '' end);
    end if;
  end loop;
end $$;

-- 5. Whether a person may change a row of a list, for the settings screens: a unit head reads the rows for all hospitals but does not change them.
create or replace function crm_private.may_at(p_permission text, p_centre uuid) returns boolean language sql stable security definer set search_path = '' as $$ select crm_private.can(p_permission, p_centre) $$;
create or replace function crm.may_at(p_permission text, p_centre uuid default null) returns boolean language sql stable set search_path = '' as $$ select crm_private.may_at(p_permission, p_centre) $$;
revoke execute on function crm_private.may_at(text, uuid), crm.may_at(text, uuid) from public, anon;
grant execute on function crm_private.may_at(text, uuid), crm.may_at(text, uuid) to authenticated, service_role;

-- 6. Earlier versions of screens that nothing calls any more, and the older patient page, which now only feeds the chart.
do $$ declare r record; begin
  for r in select p.oid::regprocedure as fn from pg_proc p where (p.pronamespace in ('crm'::regnamespace, 'crm_private'::regnamespace) and p.proname in ('hospital_now', 'my_list', 'opd_board', 'patient_page')) loop
    execute format('revoke execute on function %s from authenticated', r.fn);
  end loop;
end $$;
