-- 0180: joining two records of one patient works again, in every case.
--   Since 0127 (25 December) it failed for everybody: the table of where each patient stands has no "deleted" column, and the joining step expected one in every
--   table that names a patient. It had also always failed when both records were registered for the same event, had a WhatsApp chat each, or were on the same
--   family card, because each of these may exist only once for a patient.
--   * Everything of the second record moves to the kept one. Where the kept one has the same thing already, the two are put together: chat messages and event
--     check-ins move over, the empty shell is put away.
--   * Refused, in plain words: both are in a bed now, or each has a loyalty card of its own.
--   * What the kept record did not know (birth date, man or woman, town, area, pin code, family) is taken from the other one.
--   * Undo brings back exactly this: rows, messages and check-ins go back, and what was filled in is emptied again. Older joins can still be undone.
--   * The patient line is brought up to date at once.
--   * A patient who came in without a name can be joined with the record on file by the desk that has to find out who it is; all other joins stay with managers.
-- Touches nothing in public.
-- Rollback: the text of 0005 (which fails, see above).

-- Also in 0179; here too, so that this file can go live first.
alter table crm.person add column if not exists unknown_since timestamptz;

create or replace function crm_private.person_merge(p_keep uuid, p_merge uuid, p_reason text) returns uuid language plpgsql security definer set search_path = '' as $$
declare v_staff uuid := crm_private.current_staff_id(); k crm.person; m crm.person; v_moved jsonb := '{}'::jsonb; v_away jsonb := '{}'::jsonb; v_back jsonb := '[]'::jsonb; v_filled text[] := '{}'; v_ids jsonb; v_log uuid; r record; x record; t text;
begin
  if not crm_private.can_any('person.merge') and not exists (select 1 from crm.person u where u.id = p_merge and u.unknown_since is not null and crm_private.can('person.edit', u.centre_id)) then
    raise exception 'You are not allowed to merge patients' using errcode = 'insufficient_privilege';
  end if;
  if p_keep = p_merge then raise exception 'Pick two different patients' using errcode = 'check_violation'; end if;
  if nullif(btrim(p_reason), '') is null then raise exception 'A reason is required' using errcode = 'check_violation'; end if;
  perform 1 from crm.person where id in (p_keep, p_merge) order by id for update;
  select * into k from crm.person where id = p_keep and deleted_at is null and merged_into_id is null;
  select * into m from crm.person where id = p_merge and deleted_at is null and merged_into_id is null;
  if k.id is null or m.id is null then raise exception 'One of the patients was not found or is already merged' using errcode = 'check_violation'; end if;
  if (select count(distinct a.person_id) from crm.admission a where a.person_id in (k.id, m.id) and a.status in ('arrived', 'admitted') and a.deleted_at is null) = 2 then
    raise exception 'Both are in the hospital right now, so they are two people. Check the names.' using errcode = 'check_violation'; end if;
  if exists (select 1 from crm.loyalty_card a join crm.loyalty_card b on b.id <> a.id and b.holder_person_id = m.id and b.status = 'active' and b.deleted_at is null where a.holder_person_id = k.id and a.status = 'active' and a.deleted_at is null) then
    raise exception 'Each has a loyalty card. End one of the two cards first.' using errcode = 'check_violation'; end if;

  -- What both have is put together first -----------------------------------------------------------------------------------
  with g as (update crm.person_contact c set deleted_at = now(), is_primary = false where c.person_id = m.id and c.deleted_at is null and exists (select 1 from crm.person_contact o where o.person_id = k.id and o.kind = c.kind and o.value = c.value) returning c.id)
    select jsonb_agg(id) into v_ids from g;
  if v_ids is not null then v_away := v_away || jsonb_build_object('person_contact', v_ids); end if;
  -- A number the kept record once had and lost comes back with the other record.
  update crm.person_contact c set deleted_at = null where c.person_id = k.id and c.deleted_at is not null and exists (select 1 from crm.person_contact o where o.id::text in (select jsonb_array_elements_text(coalesce(v_ids, '[]'::jsonb))) and o.kind = c.kind and o.value = c.value);
  update crm.person_contact set is_primary = false where person_id = m.id and is_primary and exists (select 1 from crm.person_contact o where o.person_id = k.id and o.is_primary and o.deleted_at is null);

  for x in select a.id as mine, b.id as other from crm.conversation b join crm.conversation a on a.person_id = k.id and a.channel = b.channel where b.person_id = m.id and b.deleted_at is null loop
    with g as (update crm.whatsapp_message w set conversation_id = x.mine where w.conversation_id = x.other returning w.id) select jsonb_agg(id) into v_ids from g;
    if v_ids is not null then v_back := v_back || jsonb_build_object('t', 'whatsapp_message', 'c', 'conversation_id', 'to', x.other, 'ids', v_ids); end if;
    update crm.conversation a set deleted_at = null, last_inbound_at = greatest(a.last_inbound_at, b.last_inbound_at), last_preview = case when b.last_message_at > a.last_message_at then b.last_preview else a.last_preview end, last_message_at = greatest(a.last_message_at, b.last_message_at),
      unread_count = a.unread_count + b.unread_count, status = case when b.status = 'open' then 'open' else a.status end, assigned_staff_id = coalesce(a.assigned_staff_id, b.assigned_staff_id) from crm.conversation b where a.id = x.mine and b.id = x.other;
    update crm.conversation set deleted_at = now() where id = x.other;
    v_away := v_away || jsonb_build_object('conversation', coalesce(v_away -> 'conversation', '[]'::jsonb) || to_jsonb(x.other));
  end loop;

  for x in select a.id as mine, b.id as other from crm.programme_registration b join crm.programme_registration a on a.person_id = k.id and a.programme_id = b.programme_id where b.person_id = m.id and b.deleted_at is null loop
    foreach t in array array['programme_attendance', 'programme_checkin', 'programme_print_job', 'programme_slot', 'programme_message', 'programme_certificate', 'programme_feedback', 'programme_payment'] loop
      execute format('with g as (update crm.%I c set registration_id = $1 where c.registration_id = $2 %s returning c.id) select jsonb_agg(id) from g', t, case when t = 'programme_attendance' then 'and not exists (select 1 from crm.programme_attendance o where o.registration_id = $1 and o.day_number = c.day_number)' else '' end) into v_ids using x.mine, x.other;
      if v_ids is not null then v_back := v_back || jsonb_build_object('t', t, 'c', 'registration_id', 'to', x.other, 'ids', v_ids); end if;
    end loop;
    update crm.programme_registration set deleted_at = null where id = x.mine and deleted_at is not null;
    update crm.programme_registration set deleted_at = now() where id = x.other;
    v_away := v_away || jsonb_build_object('programme_registration', coalesce(v_away -> 'programme_registration', '[]'::jsonb) || to_jsonb(x.other));
  end loop;

  with g as (update crm.loyalty_member b set deleted_at = now() where b.person_id = m.id and b.deleted_at is null and b.removed_at is null and exists (select 1 from crm.loyalty_member a where a.person_id = k.id and a.card_id = b.card_id and a.deleted_at is null and a.removed_at is null) returning b.id) select jsonb_agg(id) into v_ids from g;
  if v_ids is not null then v_away := v_away || jsonb_build_object('loyalty_member', v_ids); end if;
  with g as (update crm.loyalty_card c set holder_person_id = k.id where c.holder_person_id = m.id returning c.id) select jsonb_agg(id) into v_ids from g;
  if v_ids is not null then v_back := v_back || jsonb_build_object('t', 'loyalty_card', 'c', 'holder_person_id', 'to', m.id, 'ids', v_ids); end if;

  -- Everything else moves -------------------------------------------------------------------------------------------------
  -- The patient line is worked out again below, and the log of who read what stays as it was written.
  for r in select c.table_name from information_schema.columns c join pg_catalog.pg_class z on z.relname = c.table_name join pg_catalog.pg_namespace n on n.oid = z.relnamespace and n.nspname = 'crm'
      where c.table_schema = 'crm' and c.column_name = 'person_id' and z.relkind = 'r' and not z.relispartition and c.table_name not in ('audit_log', 'line_row')
        and exists (select 1 from information_schema.columns d where d.table_schema = 'crm' and d.table_name = c.table_name and d.column_name = 'deleted_at') loop
    execute format('with g as (update crm.%I set person_id = $1 where person_id = $2 and deleted_at is null returning id) select coalesce(jsonb_agg(id), ''[]''::jsonb) from g', r.table_name) into v_ids using k.id, m.id;
    if jsonb_array_length(v_ids) > 0 then v_moved := v_moved || jsonb_build_object(r.table_name, v_ids); end if;
  end loop;

  v_filled := array_remove(array[case when k.date_of_birth is null and m.date_of_birth is not null then 'date_of_birth' end, case when k.gender is null and m.gender is not null then 'gender' end, case when k.city is null and m.city is not null then 'city' end,
    case when k.area is null and m.area is not null then 'area' end, case when k.pincode is null and m.pincode is not null then 'pincode' end, case when k.household_id is null and m.household_id is not null then 'household_id' end, case when k.died_on is null and m.died_on is not null then 'died_on' end], null);
  update crm.person set merged_into_id = k.id, deleted_at = now() where id = m.id;
  update crm.person set date_of_birth = coalesce(date_of_birth, m.date_of_birth), dob_estimated = case when date_of_birth is null and m.date_of_birth is not null then m.dob_estimated else dob_estimated end, gender = coalesce(gender, m.gender), city = coalesce(city, m.city),
    area = coalesce(area, m.area), pincode = coalesce(pincode, m.pincode), household_id = coalesce(household_id, m.household_id), died_on = coalesce(died_on, m.died_on) where id = k.id;

  insert into crm.person_merge_log (centre_id, kept_person_id, merged_person_id, reason, moved, created_by)
  values (k.centre_id, k.id, m.id, btrim(p_reason), v_moved || jsonb_build_object('_away', v_away, '_back', v_back, '_filled', to_jsonb(v_filled)), v_staff) returning id into v_log;
  perform crm_private.write_event('person.merged', k.centre_id, 'person', k.id, jsonb_build_object('kept_person_id', k.id, 'merged_person_id', m.id, 'merge_log_id', v_log), k.id, k.health1_id);
  perform crm_private.line_refresh(array[k.id, m.id]);
  return v_log;
end $$;

create or replace function crm_private.person_unmerge(p_merge_log_id uuid) returns void language plpgsql security definer set search_path = '' as $$
declare l crm.person_merge_log; v_keep crm.person; r record; e jsonb; f text;
begin
  if not crm_private.can_any('person.merge') then raise exception 'You are not allowed to undo a merge' using errcode = 'insufficient_privilege'; end if;
  select * into l from crm.person_merge_log where id = p_merge_log_id and undone_at is null for update;
  if l.id is null then raise exception 'Merge not found or already undone' using errcode = 'check_violation'; end if;
  -- Rows that were moved go back, then what was put away comes back. Joins written before this version have only the first kind and the retired numbers.
  for r in select key, value from jsonb_each(l.moved) where left(key, 1) <> '_' loop
    execute format('update crm.%I set person_id = $1 where id in (select (jsonb_array_elements_text($2))::uuid)', r.key) using l.merged_person_id, r.value;
  end loop;
  for e in select value from jsonb_array_elements(coalesce(l.moved -> '_back', '[]'::jsonb)) loop
    execute format('update crm.%I set %I = $1 where id in (select (jsonb_array_elements_text($2))::uuid)', e ->> 't', e ->> 'c') using (e ->> 'to')::uuid, e -> 'ids';
  end loop;
  for r in select key, value from jsonb_each(coalesce(l.moved -> '_away', '{}'::jsonb) || case when l.moved ? '_retired_contact' then jsonb_build_object('person_contact', l.moved -> '_retired_contact') else '{}'::jsonb end) loop
    execute format('update crm.%I set deleted_at = null where id in (select (jsonb_array_elements_text($1))::uuid)', r.key) using r.value;
  end loop;
  for f in select jsonb_array_elements_text(coalesce(l.moved -> '_filled', '[]'::jsonb)) loop
    if f in ('date_of_birth', 'gender', 'city', 'area', 'pincode', 'household_id', 'died_on') then execute format('update crm.person set %I = null where id = $1', f) using l.kept_person_id; end if;
  end loop;
  update crm.person set merged_into_id = null, deleted_at = null where id = l.merged_person_id;
  -- The record that comes back keeps a main number.
  update crm.person_contact c set is_primary = true where c.id = (select x.id from crm.person_contact x where x.person_id = l.merged_person_id and x.kind = 'mobile' and x.deleted_at is null order by x.is_primary desc, x.created_at limit 1)
    and not exists (select 1 from crm.person_contact y where y.person_id = l.merged_person_id and y.kind = 'mobile' and y.is_primary and y.deleted_at is null);
  update crm.person_merge_log set undone_at = now(), undone_by = crm_private.current_staff_id() where id = l.id;
  select * into v_keep from crm.person where id = l.kept_person_id;
  perform crm_private.write_event('person.unmerged', l.centre_id, 'person', l.kept_person_id, jsonb_build_object('merge_log_id', l.id), l.kept_person_id, v_keep.health1_id);
  perform crm_private.line_refresh(array[l.kept_person_id, l.merged_person_id]);
end $$;
