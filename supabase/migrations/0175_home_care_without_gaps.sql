-- 0175: care at home, so that nothing after the operation is lost.
--   Found while the pages were rebuilt: a home visit that was missed got no new day, a visit could not be moved, a request without a task was seen by nobody,
--   the patient line did not say which care it is nor when the next visit is, and a problem told on the last call went no further than a note.
--   * A missed visit can get another day in the same step; a visit that is still to come can be moved.
--   * Every quarter of an hour: a request nobody was told about, a visit due today or before without a task, and care that is over but was never asked about get their task.
--   * The patient line names the care and the day of the next visit, and keeps the patient until the last call is made. A request without anybody counts as nobody's.
--   * "There is a problem" on the last call goes to the doctor, as after every other call.
--   * The side panel gets what it needs to do these steps in place.
-- Touches nothing in public.
-- Rollback: revoke execute on crm.home_care_visit_save(uuid, jsonb), crm.home_care_call_save(uuid, jsonb); the column again_of stays empty.

alter table crm.home_care_visit add column if not exists again_of uuid references crm.home_care_visit (id);
comment on column crm.home_care_visit.again_of is 'The missed visit this one makes up for.';
create index if not exists home_care_visit_again_idx on crm.home_care_visit (again_of) where again_of is not null;

create or replace function crm_private.home_care_words(p text[]) returns text language sql immutable set search_path = '' as $$
  select string_agg(case s.code when 'nurse' then 'Nurse visit' when 'physio' then 'Physiotherapy' when 'dressing' then 'Wound dressing' when 'injection' then 'Injection or drip' when 'sample' then 'Blood sample' when 'equipment' then 'Equipment' when 'attendant' then 'Trained attendant' else s.code end, ', ' order by s.n)
  from unnest(p) with ordinality s(code, n)
$$;
revoke execute on function crm_private.home_care_words(text[]) from public, anon;
grant execute on function crm_private.home_care_words(text[]) to authenticated, service_role;

-- One home visit: done, missed (with or without another day), another day for a missed one, or moved.
create or replace function crm_private.home_care_visit_save(p_visit uuid, p jsonb) returns void language plpgsql security definer set search_path = '' as $$
declare v crm.home_care_visit; q crm.home_care_request; v_step text := p ->> 'step'; v_note text := left(nullif(btrim(coalesce(p ->> 'note', '')), ''), 300); v_on date; v_today date := crm_private.today_ist(); v_new uuid; v_h1 text;
begin
  if coalesce(p ->> 'on', '') <> '' then
    begin v_on := (p ->> 'on')::date; exception when others then raise exception 'Pick the day' using errcode = 'check_violation'; end;
    if v_on < v_today or v_on > v_today + 180 then raise exception 'Pick a day from today on' using errcode = 'check_violation'; end if;
  end if;
  select * into v from crm.home_care_visit where id = p_visit and deleted_at is null for update;
  if v.id is null then raise exception 'Visit not found' using errcode = 'check_violation'; end if;
  if not crm_private.can('followup.work', v.centre_id) then raise exception 'You are not allowed to record home visits here' using errcode = 'insufficient_privilege'; end if;
  select * into q from crm.home_care_request where id = v.request_id for update;
  select health1_id into v_h1 from crm.person where id = v.person_id;
  if v_step = 'done' then perform crm_private.home_care_visit_step(v.id, 'done', v_note); return; end if;
  if v_step = 'move' then
    if v.status <> 'planned' then raise exception 'This visit is already recorded' using errcode = 'check_violation'; end if;
    if v_on is null then raise exception 'Pick the new day' using errcode = 'check_violation'; end if;
    if v_on = v.visit_on then return; end if;
    update crm.home_care_visit set visit_on = v_on where id = v.id;
    perform crm_private.hcare_close('home_care_visit', v.id, 'HOMECARE_VISIT', 'cancelled', 'Moved to ' || to_char(v_on, 'FMDD Mon'));
    perform crm_private.write_event('home_care.visit.moved', v.centre_id, 'home_care_request', v.request_id, jsonb_build_object('home_care_request_id', v.request_id, 'visit_no', v.visit_no, 'from', v.visit_on, 'to', v_on, 'note', v_note), v.person_id, v_h1);
    if v_on = v_today then perform crm_private.new_task('HOMECARE_VISIT', v.centre_id, v.person_id, 'home_care_visit', v.id); end if;
    return;
  end if;
  if v_step not in ('missed', 'again') then raise exception 'Pick done or missed' using errcode = 'check_violation'; end if;
  if v_step = 'missed' and v.status <> 'planned' then raise exception 'This visit is already recorded' using errcode = 'check_violation'; end if;
  if v_step = 'again' and (v.status <> 'missed' or exists (select 1 from crm.home_care_visit x where x.again_of = v.id and x.deleted_at is null)) then raise exception 'This visit has another day already' using errcode = 'check_violation'; end if;
  if v_step = 'again' and v_on is null then raise exception 'Pick the new day' using errcode = 'check_violation'; end if;
  if q.status = 'cancelled' then raise exception 'This home care is cancelled' using errcode = 'check_violation'; end if;
  if v_step = 'missed' and v_note is null then raise exception 'Say why the visit was missed' using errcode = 'check_violation'; end if;
  if v_on is not null then
    insert into crm.home_care_visit (centre_id, request_id, person_id, visit_no, visit_on, again_of)
      values (v.centre_id, v.request_id, v.person_id, (select max(x.visit_no) + 1 from crm.home_care_visit x where x.request_id = v.request_id), v_on, v.id) returning id into v_new;
  end if;
  if v_step = 'missed' then perform crm_private.home_care_visit_step(v.id, 'missed', v_note);
  elsif q.status = 'done' then
    -- The care goes on: the call that asks how it went waits until the last visit.
    update crm.home_care_request set status = 'active', done_at = null where id = q.id;
    perform crm_private.hcare_close('home_care_request', q.id, 'HOMECARE_CALL', 'cancelled', 'Another visit is planned');
  end if;
  if v_new is not null then
    perform crm_private.write_event('home_care.visit.again', v.centre_id, 'home_care_request', v.request_id, jsonb_build_object('home_care_request_id', v.request_id, 'visit_no', v.visit_no, 'to', v_on), v.person_id, v_h1);
    if v_on = v_today then perform crm_private.new_task('HOMECARE_VISIT', v.centre_id, v.person_id, 'home_care_visit', v_new); end if;
  end if;
end $$;

-- The call after the last visit. A problem goes to the doctor.
create or replace function crm_private.home_care_call_save(p_request uuid, p jsonb) returns void language plpgsql security definer set search_path = '' as $$
declare q crm.home_care_request; v_bad boolean := coalesce(p ->> 'step', '') = 'problem'; v_note text := left(nullif(btrim(coalesce(p ->> 'note', '')), ''), 300);
begin
  if v_bad and v_note is null then raise exception 'Write what the problem is' using errcode = 'check_violation'; end if;
  perform crm_private.home_care_call_done(p_request, coalesce(v_note, 'All fine'));
  if v_bad then
    select * into q from crm.home_care_request where id = p_request;
    perform crm_private.new_task('FOLLOWUP_CONCERN', q.centre_id, q.person_id, 'home_care_request', q.id, 'Problem after care at home: ' || v_note);
  end if;
end $$;

create or replace function crm.home_care_visit_save(p_visit uuid, p jsonb) returns void language sql security invoker set search_path = '' as $$ select crm_private.home_care_visit_save(p_visit, p) $$;
create or replace function crm.home_care_call_save(p_request uuid, p jsonb) returns void language sql security invoker set search_path = '' as $$ select crm_private.home_care_call_save(p_request, p) $$;
revoke execute on function crm_private.home_care_visit_save(uuid, jsonb), crm.home_care_visit_save(uuid, jsonb), crm_private.home_care_call_save(uuid, jsonb), crm.home_care_call_save(uuid, jsonb) from public, anon;
grant execute on function crm_private.home_care_visit_save(uuid, jsonb), crm.home_care_visit_save(uuid, jsonb), crm_private.home_care_call_save(uuid, jsonb), crm.home_care_call_save(uuid, jsonb) to authenticated, service_role;

-- No step of home care without a task.
create or replace function crm_private.home_care_daily() returns integer language plpgsql security definer set search_path = '' as $$
declare r record; n int := 0; v_today date := crm_private.today_ist();
begin
  for r in select q.id, q.centre_id, q.person_id from crm.home_care_request q join crm.person p on p.id = q.person_id and p.deleted_at is null and p.died_on is null where q.status = 'requested' and q.deleted_at is null
             and not exists (select 1 from crm.task t join crm.task_type y on y.id = t.task_type_id and y.code = 'HOMECARE_ACCEPT' where t.subject_type = 'home_care_request' and t.subject_id = q.id and t.status = 'open' and t.deleted_at is null) limit 500 loop
    perform crm_private.new_task('HOMECARE_ACCEPT', r.centre_id, r.person_id, 'home_care_request', r.id); n := n + 1;
  end loop;
  for r in select v.id, v.centre_id, v.person_id from crm.home_care_visit v join crm.home_care_request q on q.id = v.request_id and q.status = 'active' and q.deleted_at is null join crm.person p on p.id = v.person_id and p.deleted_at is null and p.died_on is null
             where v.status = 'planned' and v.deleted_at is null and v.visit_on <= v_today
             and not exists (select 1 from crm.task t join crm.task_type y on y.id = t.task_type_id and y.code = 'HOMECARE_VISIT' where t.subject_type = 'home_care_visit' and t.subject_id = v.id and t.status = 'open' and t.deleted_at is null) limit 1000 loop
    perform crm_private.new_task('HOMECARE_VISIT', r.centre_id, r.person_id, 'home_care_visit', r.id); n := n + 1;
  end loop;
  for r in select q.id, q.centre_id, q.person_id from crm.home_care_request q join crm.person p on p.id = q.person_id and p.deleted_at is null and p.died_on is null where q.status = 'done' and q.deleted_at is null and q.done_at > now() - interval '14 days'
             and not exists (select 1 from crm.task t join crm.task_type y on y.id = t.task_type_id and y.code = 'HOMECARE_CALL' where t.subject_type = 'home_care_request' and t.subject_id = q.id and t.status in ('open', 'done') and t.deleted_at is null) limit 500 loop
    perform crm_private.new_task('HOMECARE_CALL', r.centre_id, r.person_id, 'home_care_request', r.id); n := n + 1;
  end loop;
  return n;
end $$;
select crm_private.put_in('crm_private.loops_sweep()', 'home_care_daily', array[E'    n := n || jsonb_build_object(''surgery_calls'', c);\n', E'    n := n || jsonb_build_object(''surgery_calls'', c);\n    n := n || jsonb_build_object(''home_care'', crm_private.home_care_daily());\n']);

-- The patient line: which care, when next, and the patient stays until the last call is made.
do $do$
declare v text := pg_get_viewdef('crm_private.open_item'::regclass); w text := pg_get_viewdef('crm_private.line_item'::regclass); i int; n int; a text[] := array[
  E'    NULL::text AS what,\n        CASE r.status\n            WHEN ''requested''::text THEN ''Home care asked for, to be accepted''::text\n            ELSE ''Home care going on''::text\n        END AS state,\n    NULL::date AS state_on,\n    NULL::date AS plan_on,',
  E'    crm_private.home_care_words(r.services) AS what,\n        CASE r.status\n            WHEN ''requested''::text THEN ''Home care asked for, to be accepted''::text\n            WHEN ''done''::text THEN ''Home care is over, ask how it went''::text\n            ELSE ''Home care going on''::text\n        END AS state,\n    NULL::date AS state_on,\n    ( SELECT min(hv.visit_on) FROM crm.home_care_visit hv WHERE hv.request_id = r.id AND hv.status = ''planned''::text AND hv.deleted_at IS NULL AND r.status = ''active''::text) AS plan_on,',
  E'WHERE ((r.status = ANY (ARRAY[''requested''::text, ''active''::text])) AND (r.deleted_at IS NULL))',
  E'WHERE (((r.status = ANY (ARRAY[''requested''::text, ''active''::text])) OR ((r.status = ''done''::text) AND EXISTS ( SELECT 1 FROM crm.task hk2 JOIN crm.task_type ht ON ht.id = hk2.task_type_id AND ht.code = ''HOMECARE_CALL''::text WHERE hk2.subject_type = ''home_care_request''::text AND hk2.subject_id = r.id AND hk2.status = ''open''::text AND hk2.deleted_at IS NULL))) AND (r.deleted_at IS NULL))'];
  b text := '''referral''::text]))) AS nobody'; c text := E'            WHEN ''SURGERY_REDATE''::text THEN ob.procedure_text\n            ELSE NULL::text\n        END AS what,';
begin
  if position('home_care_words' in v) = 0 then
    i := 1; while i < array_length(a, 1) loop
      n := (length(v) - length(replace(v, a[i], ''))) / length(a[i]); if n <> 1 then raise exception 'crm_private.open_item is not what this migration expects (% times): %', n, left(a[i], 80); end if;
      v := replace(v, a[i], a[i + 1]); i := i + 2;
    end loop;
    execute 'create or replace view crm_private.open_item as ' || v;
  end if;
  -- A problem told on the last call: which care it was, also for a patient who never lay in the hospital.
  v := pg_get_viewdef('crm_private.open_item'::regclass);
  if position('care_of_problem' in v) = 0 then
    if (length(v) - length(replace(v, c, ''))) / length(c) <> 1 then raise exception 'crm_private.open_item is not what this migration expects (problem)'; end if;
    execute 'create or replace view crm_private.open_item as ' || replace(v, c, E'            WHEN ''SURGERY_REDATE''::text THEN ob.procedure_text\n            WHEN ''FOLLOWUP_CONCERN''::text THEN ( SELECT crm_private.home_care_words(care_of_problem.services) FROM crm.home_care_request care_of_problem WHERE k.subject_type = ''home_care_request''::text AND care_of_problem.id = k.subject_id)\n            ELSE NULL::text\n        END AS what,');
  end if;
  if position('''homecare''::text]))) AS nobody' in w) = 0 then
    if (length(w) - length(replace(w, b, ''))) / length(b) <> 1 then raise exception 'crm_private.line_item is not what this migration expects'; end if;
    execute 'create or replace view crm_private.line_item as ' || replace(w, b, '''referral''::text, ''homecare''::text]))) AS nobody');
  end if;
end $do$;

-- What the side panel needs for the next step of home care.
select crm_private.put_in('crm_private.side_more(crm.line_row)', '''care''', array[E'  elsif l.kind = ''case'' then\n',
E'  elsif l.kind = ''homecare'' then
    select jsonb_build_object(''care'', jsonb_build_object(''id'', r.id, ''status'', r.status, ''what'', crm_private.home_care_words(r.services), ''address'', r.address, ''visits'', r.visits_planned, ''every'', r.every_days, ''start'', r.start_on, ''note'', r.note,
        ''done'', (select count(*) from crm.home_care_visit x where x.request_id = r.id and x.status = ''done'' and x.deleted_at is null),
        ''visit'', (select jsonb_build_object(''id'', x.id, ''n'', x.visit_no, ''on'', x.visit_on) from crm.home_care_visit x where x.request_id = r.id and x.status = ''planned'' and x.deleted_at is null and r.status = ''active'' order by x.visit_on, x.visit_no limit 1),
        ''missed'', (select jsonb_build_object(''id'', x.id, ''n'', x.visit_no, ''on'', x.visit_on, ''why'', x.note) from crm.home_care_visit x where x.request_id = r.id and x.status = ''missed'' and x.deleted_at is null and x.visit_on > v_today - 14 and not exists (select 1 from crm.home_care_visit y where y.again_of = x.id and y.deleted_at is null) order by x.visit_on desc limit 1),
        ''call'', r.status = ''done'', ''can'', crm_private.can(''followup.work'', c)))
      into v from crm.home_care_request r where r.id = l.subject_id;
  elsif l.kind = ''case'' then\n']);
