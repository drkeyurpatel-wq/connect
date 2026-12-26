-- 0136: the "own patients only" rule of doctors, and "amounts only for roles that may see money", on every table that lacked them.
-- No screen showed these rows, but a signed-in person could still ask the database API for them directly:
--   * a doctor could read enquiries, estimates, call notes, plans, discharge steps, complaints and work of other doctors' patients;
--   * roles without financial.view could read estimate amounts;
--   * every staff member of a hospital could read all queued messages and all work, the gate guard included.
-- 1. Own-patients limit (same pattern as 0077): one restrictive read policy per table.
-- 2. Amounts: estimate_version and discount_request need financial.view; the three amount columns of admission_case are read through
--    crm_private.case_amount and crm_private.case_amounts, which check the same right. admission_case_live keeps its columns.
-- 3. Work and journeys that name a patient need person.view; queued messages are for the person or desk they are meant for.
-- Works with the screens that are live today: they read the same views and simply get fewer rows.
-- Rollback: alter each new policy to "using (true)"; grant select on crm.admission_case to authenticated; run the view from 0125 and the
-- three reports from 0061 again.

-- 1. Own patients ----------------------------------------------------------------------------------------------------------------------
do $$
declare t text; v_rule text;
  v_limit constant text := '(select crm_private.own_consultant_id()) is null or ';
begin
  for t, v_rule in
    -- rows that carry the patient
    select x, 'person_id in (select crm_private.own_patient_ids())' from unnest(array['complaint', 'cross_consult', 'lead', 'discharge_case', 'journey_instance', 'service_request', 'service_recovery',
      'round_entry', 'visitor_pass', 'patient_link', 'document_link', 'outcome_link', 'outcome_score', 'order_status', 'loyalty_member', 'loyalty_ledger', 'touch', 'programme_registration', 'call',
      'conversation', 'whatsapp_message', 'line_row', 'ai_action']) x
    -- rows that hang on a stay, an admission case or a discharge: as far as the person sees that
    union all select x, 'admission_id in (select a.id from crm.admission a)' from unnest(array['flag', 'daily_plan', 'bed_assignment']) x
    union all select x, 'admission_case_id in (select k.id from crm.admission_case k)' from unnest(array['case_contact', 'estimate', 'discount_request', 'checklist_instance']) x
    union all values ('estimate_version', 'estimate_id in (select e.id from crm.estimate e)'),
      ('checklist_item', 'checklist_instance_id in (select i.id from crm.checklist_instance i)'),
      ('discharge_step', 'discharge_case_id in (select d.id from crm.discharge_case d)'),
      ('task', 'person_id is null or owner_staff_id = (select crm_private.current_staff_id()) or person_id in (select crm_private.own_patient_ids())'),
      ('notification', 'person_id is null or person_id in (select crm_private.own_patient_ids())')
  loop
    if not exists (select 1 from pg_policy where polrelid = ('crm.' || quote_ident(t))::regclass and polname = t || '_own_scope') then
      execute format('create policy %I on crm.%I as restrictive for select to authenticated using (%s)', t || '_own_scope', t, v_limit || v_rule);
    else
      execute format('alter policy %I on crm.%I using (%s)', t || '_own_scope', t, v_limit || v_rule);
    end if;
  end loop;
end $$;

-- 2. Amounts ----------------------------------------------------------------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['estimate_version', 'discount_request'] loop
    if not exists (select 1 from pg_policy where polrelid = ('crm.' || t)::regclass and polname = t || '_money') then
      execute format('create policy %I on crm.%I as restrictive for select to authenticated using (crm_private.can(''financial.view'', centre_id))', t || '_money', t);
    end if;
  end loop;
end $$;

/** One amount of an admission case, for people who may see money at that hospital. Nothing for everybody else. */
create or replace function crm_private.case_amount(p_case uuid, p_what text) returns bigint language sql stable security definer set search_path = '' as $$
  select case p_what when 'estimate' then k.estimate_amount_paise when 'discount' then k.discount_approved_paise when 'elsewhere' then k.lost_quoted_paise end
  from crm.admission_case k where k.id = p_case and crm_private.can('financial.view', k.centre_id)
$$;
/** The amounts of all cases of the hospitals where the person may see money, for reports. */
create or replace function crm_private.case_amounts(p_centre uuid default null) returns table (id uuid, estimate_amount_paise bigint, discount_approved_paise bigint) language sql stable security definer set search_path = '' as $$
  select k.id, k.estimate_amount_paise, k.discount_approved_paise from crm.admission_case k where k.deleted_at is null and k.centre_id = any ((select crm_private.my_centres('financial.view', p_centre))::uuid[])
$$;
revoke all on function crm_private.case_amount(uuid, text), crm_private.case_amounts(uuid) from public, anon;
grant execute on function crm_private.case_amount(uuid, text), crm_private.case_amounts(uuid) to authenticated, service_role;

do $$
declare v_def text; v_new text;
begin
  -- the view keeps every column; the two amounts now come through the check
  v_def := pg_get_viewdef('crm.admission_case_live'::regclass, true);
  if v_def !~ 'case_amount' then
    v_new := replace(replace(v_def, 'c.estimate_amount_paise,', 'crm_private.case_amount(c.id, ''estimate''::text) AS estimate_amount_paise,'), 'c.discount_approved_paise,', 'crm_private.case_amount(c.id, ''discount''::text) AS discount_approved_paise,');
    if v_new = v_def then raise exception 'admission_case_live does not look as expected'; end if;
    execute 'create or replace view crm.admission_case_live with (security_invoker = true) as ' || v_new;
  end if;
  -- the reports that add amounts up
  v_def := pg_get_functiondef('crm.report_conversion(date, date, uuid)'::regprocedure);
  if v_def !~ 'case_amounts' then
    v_new := replace(replace(v_def, 'k.estimate_amount_paise', 'm.estimate_amount_paise'), 'from crm.admission_case k', 'from crm.admission_case k left join crm_private.case_amounts(p_centre) m on m.id = k.id');
    if v_new = v_def or v_new !~ 'case_amounts' then raise exception 'report_conversion does not look as expected'; end if;
    execute v_new;
  end if;
  v_def := pg_get_functiondef('crm.report_lost_reasons(date, date, uuid)'::regprocedure);
  if v_def !~ 'case_amounts' then
    v_new := replace(replace(v_def, 'k.estimate_amount_paise', 'm.estimate_amount_paise'), 'from crm.admission_case k', 'from crm.admission_case k left join crm_private.case_amounts(p_centre) m on m.id = k.id');
    if v_new = v_def or v_new !~ 'case_amounts' then raise exception 'report_lost_reasons does not look as expected'; end if;
    execute v_new;
  end if;
  v_def := pg_get_functiondef('crm.report_data_quality(uuid)'::regprocedure);
  if v_def ~ 'k\.estimate_amount_paise is null' then
    -- "no cost given yet" is a yes or no, not an amount: it is read from the estimate, which people who see cases may see
    v_new := replace(v_def, 'k.estimate_amount_paise is null', 'not exists (select 1 from crm.estimate e where e.admission_case_id = k.id and e.deleted_at is null)');
    execute v_new;
  end if;
end $$;

-- the amounts themselves are no longer handed out with the table
do $$
declare v_cols text;
begin
  select string_agg(quote_ident(a.attname), ', ' order by a.attnum) into v_cols from pg_attribute a
  where a.attrelid = 'crm.admission_case'::regclass and a.attnum > 0 and not a.attisdropped and a.attname not in ('estimate_amount_paise', 'discount_approved_paise', 'lost_quoted_paise');
  execute 'revoke select on crm.admission_case from authenticated';
  execute format('grant select (%s) on crm.admission_case to authenticated', v_cols);
end $$;

-- 3. Work, journeys and messages that name a patient ------------------------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['task', 'journey_instance'] loop
    if not exists (select 1 from pg_policy where polrelid = ('crm.' || t)::regclass and polname = t || '_patient_rows') then
      execute format('create policy %I on crm.%I as restrictive for select to authenticated using (person_id is null or (select crm_private.can_any(''person.view''))%s)', t || '_patient_rows', t,
        case when t = 'task' then ' or owner_staff_id = (select crm_private.current_staff_id())' else '' end);
    end if;
  end loop;
end $$;
alter policy notification_read on crm.notification using (
  to_staff_id = (select crm_private.current_staff_id())
  or (to_role_id is not null and crm_private.has_role(to_role_id, centre_id))
  or (person_id is not null and to_staff_id is null and to_role_id is null and crm_private.can('contact.view', centre_id)));
