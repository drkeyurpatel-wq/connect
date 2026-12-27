-- Takes the demo data away, in one step, when the owner asks for it.
--
-- As it stands here it only TRIES: it does everything, says what would go, and takes it all back ("TRIED, NOTHING CHANGED").
-- To really do it, change v_try to false. Rows are put away (deleted_at), never erased: clearing deleted_at on them brings them back.
--
-- What goes: every row a demo login made (the record +919000000090 and the logins it made), and every row about a demo patient, whoever
-- made it, because the app itself makes tasks, messages, calls and AI cards; the open work about a demo bed, complaint or review; the
-- demo patients in the daily counts of the command centre; and the demo logins.
-- What stays: the 822 people of RoboLapCon, all settings, insurers, leaflets, articles and words, and the colleagues with their own login.
--
-- READ THE LAST LINES OF THE TRY BEFORE DOING IT: they name every patient entered by hand with a demo login, and everybody who came
-- through a form since then. Whoever used a demo login for a real patient or a real doctor loses that entry here, so ask first, and let
-- the owner's own login be ready: the demo logins end.
do $$
declare
  v_try boolean := true;
  v_seeded timestamptz := '2026-12-26 20:18+00';  -- after this moment demo logins were used by people, no longer by the build
  v_demo uuid; v_staff uuid[]; v_people uuid[]; v_gone uuid[] := '{}'; v_ids uuid[]; t record; v_said text := ''; v_hand text; v_form text; n int; v_days int;
begin
  select id into v_demo from crm.staff where mobile = '+919000000090';
  if v_demo is null then raise exception 'No demo data found'; end if;
  select array_agg(id) into v_staff from crm.staff where id = v_demo or created_by = v_demo;
  select coalesce(array_agg(id), '{}') into v_people from crm.person where created_by = any (v_staff);
  select string_agg(format('%s (%s, by %s)', p.full_name, to_char(p.created_at at time zone 'Asia/Kolkata', 'DD Mon HH24:MI'), s.full_name), '; ' order by p.created_at) into v_hand
  from crm.person p join crm.staff s on s.id = p.created_by where p.id = any (v_people) and p.deleted_at is null and p.created_at > v_seeded;

  select string_agg(format('%s (%s)', full_name, to_char(created_at at time zone 'Asia/Kolkata', 'DD Mon HH24:MI')), '; ' order by created_at) into v_form
  from crm.person where created_by is null and deleted_at is null and created_at > v_seeded;

  -- Open work first, so that it leaves the lists as cancelled, not as done.
  update crm.task set status = 'cancelled', cancel_reason = 'Demo data removed' where status = 'open' and (created_by = any (v_staff) or person_id = any (v_people));
  update crm.notification set status = 'cancelled' where status = 'queued' and (created_by = any (v_staff) or person_id = any (v_people));

  for t in
    select c.table_name, bool_or(c.column_name = 'created_by') as by_who, bool_or(c.column_name = 'person_id') as by_person
    from information_schema.columns c join information_schema.tables b on b.table_schema = c.table_schema and b.table_name = c.table_name and b.table_type = 'BASE TABLE'
    where c.table_schema = 'crm' and c.table_name not in ('staff', 'staff_role', 'event', 'audit_log')
    group by 1 having bool_or(c.column_name = 'deleted_at') and bool_or(c.column_name in ('created_by', 'person_id')) order by 1
  loop
    execute format('with u as (update crm.%I set deleted_at = now() where deleted_at is null and (%s) returning id) select coalesce(array_agg(id), ''{}'') from u', t.table_name,
      concat_ws(' or ', case when t.by_who then 'created_by = any ($1)' end, case when t.by_person then 'person_id = any ($2)' end)) into v_ids using v_staff, v_people;
    if cardinality(v_ids) > 0 then v_gone := v_gone || v_ids; v_said := v_said || format(', %s %s', t.table_name, cardinality(v_ids)); end if;
  end loop;
  -- The steps for a new doctor name neither a patient nor who made them.
  with u as (update crm.launch_step set deleted_at = now() where deleted_at is null and launch_id = any (v_gone) returning id) select v_gone || coalesce(array_agg(id), '{}') into v_gone from u;
  -- Open work that names no patient, about something that is gone now: a demo bed to clean, the complaint of a visitor, a low review, a step for a new doctor.
  update crm.task set status = case status when 'open' then 'cancelled' else status end, cancel_reason = coalesce(cancel_reason, 'Demo data removed'), deleted_at = now()
  where deleted_at is null and subject_id = any (v_gone);
  get diagnostics n = row_count; if n > 0 then v_said := v_said || format(', task without a patient %s', n); end if;

  update crm.bed set status = 'ready', reserved_case_id = null where created_by = any (v_staff);
  update crm.staff_role set active = false where staff_id = any (v_staff);
  update crm.staff set active = false where id = any (v_staff);
  perform crm_private.line_refresh(null);
  v_days := crm_private.line_day_refresh(crm_private.today_ist() - 400, crm_private.today_ist());

  v_said := format('put away%s; %s daily counts corrected. People left: %s. Open tasks left: %s. Open rows of the line left: %s. Colleagues who can sign in: %s. Entered by hand with a demo login, and gone now: %s. Came through a form of the website or a campaign, and stay: %s.', v_said, v_days,
    (select count(*) from crm.person where deleted_at is null), (select count(*) from crm.task where status = 'open' and deleted_at is null), (select count(*) from crm.line_row where open),
    coalesce((select string_agg(full_name, ', ') from crm.staff where active and deleted_at is null), 'NOBODY'), coalesce(v_hand, 'nobody'), coalesce(v_form, 'nobody'));
  if v_try then raise exception 'TRIED, NOTHING CHANGED: %', v_said; end if;
  raise notice 'Demo data removed: %', v_said;
end $$;
