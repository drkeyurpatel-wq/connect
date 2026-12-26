-- 0182: an emergency that is on its way.
--   A caller with chest pain was told to come to the emergency, and nobody in the hospital knew: no bed was looked for, no doctor was told, and when the patient never came nobody rang back.
--   1. Whoever is on the phone says what happened, how the patient comes and in how many minutes. The patient stands at the top of "Coming in" and on the bed board of that hospital.
--   2. The admission desk has the work "Emergency on the way". It ends by itself when the patient gets a bed or a token anywhere in Health1. When the desk says that nobody came, or says
--      nothing for an hour, the call centre rings the patient at once ("Did not come as an emergency").
--   3. The same answer, "Needs help now", is there on every call to a patient: an enquiry, a follow-up after going home, a missed visit.
--   4. How the patient came (own vehicle, ambulance, 108, sent by a doctor or hospital) stays with the admission.
--   5. Kinds of work that interrupt: a red line on every screen of the desk until somebody has dealt with it. Set for emergencies on the way, for those that did not come, and for critical
--      results; changed in Settings, Kinds of task.
-- Touches nothing in public.
-- Rollback: set the task types EMERGENCY_COMING and EMERGENCY_MISSED inactive and revoke execute on crm.emergency_announce(jsonb), crm.emergency_step(uuid, text, jsonb). The table can stay.

-- 1. The announcement -------------------------------------------------------------------------------------------------------
create table if not exists crm.emergency_coming (
  id uuid primary key default gen_random_uuid(), centre_id uuid not null references crm.centre (id), person_id uuid not null references crm.person (id), lead_id uuid references crm.lead (id),
  what text not null check (char_length(what) between 2 and 200), came_by text check (came_by in ('own', 'ambulance', '108', 'sent')), expected_at timestamptz not null,
  status text not null default 'coming' check (status in ('coming', 'arrived', 'seen', 'no_show', 'cancelled')), admission_id uuid references crm.admission (id), opd_visit_id uuid references crm.opd_visit (id), note text check (char_length(note) <= 500),
  closed_at timestamptz, closed_by uuid references crm.staff (id), is_training boolean not null default false,
  created_at timestamptz not null default now(), created_by uuid default crm_private.current_staff_id() references crm.staff (id), updated_at timestamptz not null default now(), deleted_at timestamptz);
comment on table crm.emergency_coming is 'Patients who were told on the phone to come to the emergency, until they are there or have been called back.';
create index if not exists emergency_coming_open_idx on crm.emergency_coming (centre_id, expected_at) where status = 'coming' and deleted_at is null;
create index if not exists emergency_coming_person_idx on crm.emergency_coming (person_id);
create index if not exists emergency_coming_lead_idx on crm.emergency_coming (lead_id) where lead_id is not null;
create index if not exists emergency_coming_admission_idx on crm.emergency_coming (admission_id) where admission_id is not null;
create index if not exists emergency_coming_visit_idx on crm.emergency_coming (opd_visit_id) where opd_visit_id is not null;
create index if not exists emergency_coming_closed_by_idx on crm.emergency_coming (closed_by) where closed_by is not null;
create index if not exists emergency_coming_created_by_idx on crm.emergency_coming (created_by);
alter table crm.emergency_coming enable row level security;
do $do$ begin
  if not exists (select 1 from pg_policies where schemaname = 'crm' and tablename = 'emergency_coming') then
    create policy emergency_coming_read on crm.emergency_coming for select to authenticated using (centre_id = any ((select crm_private.centres_with('contact.view'))::uuid[]) or centre_id = any ((select crm_private.centres_with('bed.view'))::uuid[]));
    create policy emergency_coming_own_scope on crm.emergency_coming as restrictive for select to authenticated using ((select crm_private.own_consultant_id()) is null or person_id in (select crm_private.own_patient_ids()));
  end if;
  if not exists (select 1 from pg_trigger where tgrelid = 'crm.emergency_coming'::regclass and tgname = 'emergency_coming_touch') then
    create trigger emergency_coming_touch before update on crm.emergency_coming for each row execute function crm_private.touch_updated_at();
  end if;
end $do$;
revoke all on crm.emergency_coming from anon, authenticated;
grant select on crm.emergency_coming to authenticated;
grant all on crm.emergency_coming to service_role;
select crm_private.attach_audit();

alter table crm.admission add column if not exists came_by text;
do $do$ begin
  if not exists (select 1 from pg_constraint where conrelid = 'crm.admission'::regclass and conname = 'admission_came_by_check') then
    alter table crm.admission add constraint admission_came_by_check check (came_by in ('own', 'ambulance', '108', 'sent'));
  end if;
  -- Which kinds of work interrupt is set once here, and in Settings from then on.
  if not exists (select 1 from information_schema.columns where table_schema = 'crm' and table_name = 'task_type' and column_name = 'interrupts') then
    alter table crm.task_type add column interrupts boolean not null default false;
    update crm.task_type set interrupts = true where code = 'CRITICAL_RESULT';
  end if;
end $do$;
comment on column crm.admission.came_by is 'How the patient came: own vehicle, ambulance, 108, or sent by a doctor or another hospital.';
comment on column crm.task_type.interrupts is 'Open work of this kind stands as a red line on every screen of the desk.';

insert into crm.sla_policy (code, name, target_minutes, warn_percent) select v.code, v.name, v.m, 50 from (values ('EMERGENCY_COMING_15', 'Emergency on the way: say whether the patient came', 15), ('EMERGENCY_MISSED_10', 'Emergency that did not come: call the patient', 10)) v(code, name, m)
where not exists (select 1 from crm.sla_policy s where s.code = v.code);
insert into crm.sla_escalation_level (sla_policy_id, level, after_minutes, to_role_id)
select s.id, v.lvl, v.after, r.id from (values ('EMERGENCY_COMING_15', 1, 15, 'unit_head'), ('EMERGENCY_MISSED_10', 1, 10, 'call_centre_head'), ('EMERGENCY_MISSED_10', 2, 30, 'unit_head')) v(code, lvl, after, role) join crm.sla_policy s on s.code = v.code join crm.role r on r.code = v.role
where not exists (select 1 from crm.sla_escalation_level e where e.sla_policy_id = s.id and e.level = v.lvl and e.deleted_at is null);
insert into crm.task_type (code, name, owner_role_id, sla_policy_id, active, display_order, stop_code, needs_outcome, show_at_once, with_patient, stops_at_death, interrupts)
select v.code, v.name, r.id, s.id, true, 0, v.stop, true, true, false, true, true from (values ('EMERGENCY_COMING', 'Emergency on the way', 'admission_desk', 'EMERGENCY_COMING_15', 'bed'), ('EMERGENCY_MISSED', 'Emergency that did not come: call', 'call_centre_agent', 'EMERGENCY_MISSED_10', 'appointment')) v(code, name, role, sla, stop)
join crm.role r on r.code = v.role join crm.sla_policy s on s.code = v.sla where not exists (select 1 from crm.task_type x where x.code = v.code);

insert into crm.kb_article (kind, desk, title, situation, body, reviewed, active, display_order, task_codes)
select v.kind, v.desk, v.title, v.situation, v.body, false, true, v.ord, v.codes from (values
  ('rule', 'any', 'An emergency is on the way', 'Somebody took a call and told the patient to come to the emergency.', E'Tell the emergency doctor and the nursing in-charge now.\nKeep one bed free. High care or ICU when the patient is not awake, has chest pain or cannot breathe well.\nAsk for a trolley or a wheelchair at the door.\nWhen the patient is here, press "Admit now". The papers follow.', 0, '{EMERGENCY_COMING}'::text[]),
  ('script', 'call_centre', 'The patient did not come to the emergency', 'We told the patient to come at once, and nobody arrived.', E'Say: "Namaste, this is <your name> from Health1 Hospital. We expected you at the emergency. How is the patient now?"\nIf the patient is not awake, cannot breathe well or is bleeding: they call 108 now. Stay on the line until they have understood.\nIf they are on the way: ask how many minutes, and press "Needs help now".\nIf the patient is better: offer a visit today or tomorrow.\nIf they went to another hospital: wish them well, and write down which one.\nNever give advice on medicines.', 0, '{EMERGENCY_MISSED}'::text[])) v(kind, desk, title, situation, body, ord, codes)
where not exists (select 1 from crm.kb_article a where a.task_codes && v.codes and a.deleted_at is null);

-- 2. The steps ----------------------------------------------------------------------------------------------------------------
create or replace function crm_private.emergency_may(p_centre uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select crm_private.can('contact.view', p_centre) or crm_private.can('admission.manage', p_centre) $$;

-- The hospitals the signed-in person may announce a patient at: with more than one, the desk asks which one is closest.
create or replace function crm_private.emergency_hospitals() returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name) order by c.display_order, c.name), '[]'::jsonb) from crm.centre c where c.active and c.deleted_at is null and crm_private.emergency_may(c.id) $$;
create or replace function crm.emergency_hospitals() returns jsonb language sql stable security invoker set search_path = '' as $$ select crm_private.emergency_hospitals() $$;

create or replace function crm_private.emergency_announce(p jsonb) returns uuid language plpgsql security definer set search_path = '' as $$
declare v_centre uuid := nullif(p ->> 'centre_id', '')::uuid; v_what text := left(nullif(btrim(coalesce(p ->> 'what', '')), ''), 200); v_min int := nullif(p ->> 'minutes', '')::int; v_by text := nullif(p ->> 'came_by', ''); v_lead uuid := nullif(p ->> 'lead_id', '')::uuid;
  o crm.person; e crm.emergency_coming; v_at timestamptz; k uuid;
begin
  if v_centre is null or not crm_private.emergency_may(v_centre) then raise exception 'You are not allowed to do this for that hospital' using errcode = 'insufficient_privilege'; end if;
  select * into o from crm.person where id = nullif(p ->> 'person_id', '')::uuid and deleted_at is null and merged_into_id is null for update;
  if o.id is null or not crm_private.is_own_patient(o.id) then raise exception 'Patient not found' using errcode = 'check_violation'; end if;
  if o.died_on is not null then raise exception 'This patient is recorded as died. Ask the unit head.' using errcode = 'check_violation'; end if;
  if v_what is null or char_length(v_what) < 2 then raise exception 'Write what happened' using errcode = 'check_violation'; end if;
  if v_min is null or v_min < 0 or v_min > 720 then raise exception 'Say in how many minutes the patient will be here' using errcode = 'check_violation'; end if;
  if v_by is not null and v_by not in ('own', 'ambulance', '108', 'sent') then raise exception 'Pick how the patient comes' using errcode = 'check_violation'; end if;
  if exists (select 1 from crm.admission a where a.person_id = o.id and a.status in ('arrived', 'admitted') and a.deleted_at is null) then raise exception 'This patient is in the hospital already' using errcode = 'check_violation'; end if;
  v_at := now() + make_interval(mins => v_min); v_lead := coalesce(v_lead, (select l.id from crm.lead l where l.person_id = o.id and l.closed_at is null and l.deleted_at is null order by l.created_at desc limit 1));
  select * into e from crm.emergency_coming x where x.person_id = o.id and x.status = 'coming' and x.deleted_at is null order by x.created_at desc limit 1 for update;
  if e.id is not null and e.centre_id = v_centre then
    -- Rang again: the new time and the new words count.
    update crm.emergency_coming set expected_at = v_at, what = v_what, came_by = coalesce(v_by, came_by), lead_id = coalesce(v_lead, lead_id) where id = e.id returning * into e;
  else
    if e.id is not null then
      update crm.emergency_coming set status = 'cancelled', closed_at = now(), closed_by = crm_private.current_staff_id(), note = 'Comes to another Health1 hospital' where id = e.id;
      perform crm_private.close_tasks('EMERGENCY_COMING', 'emergency_coming', e.id, 'cancelled', 'Comes to another Health1 hospital');
    end if;
    insert into crm.emergency_coming (centre_id, person_id, lead_id, what, came_by, expected_at, is_training) values (v_centre, o.id, v_lead, v_what, v_by, v_at, o.is_training) returning * into e;
  end if;
  k := crm_private.new_task('EMERGENCY_COMING', v_centre, o.id, 'emergency_coming', e.id);
  update crm.task set title = left('Emergency on the way: ' || v_what, 200), due_at = v_at + interval '15 minutes', warn_at = v_at, warned_at = null, missed_at = null where id = k;
  perform crm_private.close_tasks('EMERGENCY_MISSED', 'emergency_coming', t.subject_id, 'done', 'On the way now') from (select distinct x.subject_id from crm.task x join crm.task_type tt on tt.id = x.task_type_id and tt.code = 'EMERGENCY_MISSED' where x.person_id = o.id and x.status = 'open' and x.deleted_at is null) t;
  -- Somebody has just spoken to the patient: no other call about the enquiry until this is over.
  perform crm_private.finish_task(t.id, 'done', 'Coming as an emergency', 'screen', null, null) from (select x.id from crm.task x where x.subject_type = 'lead' and x.subject_id = e.lead_id and x.status = 'open' and x.deleted_at is null) t;
  perform crm_private.write_event('emergency.announced', v_centre, 'emergency_coming', e.id, jsonb_strip_nulls(jsonb_build_object('emergency_id', e.id, 'came_by', e.came_by, 'expected_at', v_at)), o.id, o.health1_id, null, null, null, 'screen');
  return e.id;
end $$;

-- Nobody came: the call centre rings at once, whether or not the patient has an open enquiry.
create or replace function crm_private.emergency_no_show(p_id uuid, p_note text) returns void language plpgsql security definer set search_path = '' as $$
declare e crm.emergency_coming; k uuid; v_h1 text;
begin
  update crm.emergency_coming set status = 'no_show', closed_at = now(), closed_by = crm_private.current_staff_id(), note = coalesce(p_note, note) where id = p_id and status = 'coming' and deleted_at is null returning * into e;
  if e.id is null then return; end if;
  perform crm_private.close_tasks('EMERGENCY_COMING', 'emergency_coming', e.id, 'done', coalesce(p_note, 'Did not come'));
  k := crm_private.new_task('EMERGENCY_MISSED', e.centre_id, e.person_id, 'emergency_coming', e.id);
  -- Also at night: when nobody of the call centre is there, the call centre head and the unit head are told.
  update crm.task set title = left('Did not come as an emergency: ' || e.what, 200), due_at = now() + interval '10 minutes', warn_at = now() + interval '5 minutes' where id = k;
  select health1_id into v_h1 from crm.person where id = e.person_id;
  perform crm_private.write_event('emergency.closed', e.centre_id, 'emergency_coming', e.id, jsonb_build_object('emergency_id', e.id, 'how', 'no_show'), e.person_id, v_h1);
end $$;

-- The patient is in one of our hospitals: nobody has to look out or ring any more.
create or replace function crm_private.emergency_here(p_person uuid, p_admission uuid, p_visit uuid) returns void language plpgsql security definer set search_path = '' as $$
declare e crm.emergency_coming; t record; v_h1 text;
begin
  for e in select * from crm.emergency_coming x where x.person_id = p_person and x.status = 'coming' and x.deleted_at is null loop
    update crm.emergency_coming set status = 'arrived', admission_id = p_admission, opd_visit_id = p_visit, closed_at = now(), closed_by = crm_private.current_staff_id() where id = e.id;
    if p_admission is not null then update crm.admission set came_by = coalesce(came_by, e.came_by) where id = p_admission and came_by is null and e.came_by is not null; end if;
    perform crm_private.close_tasks('EMERGENCY_COMING', 'emergency_coming', e.id, 'done', 'The patient is here');
    select health1_id into v_h1 from crm.person where id = p_person;
    perform crm_private.write_event('emergency.closed', e.centre_id, 'emergency_coming', e.id, jsonb_strip_nulls(jsonb_build_object('emergency_id', e.id, 'how', 'arrived', 'admission_id', p_admission, 'opd_visit_id', p_visit)), p_person, v_h1, null, null, null, 'engine', 'engine');
  end loop;
  perform crm_private.emergency_settled(p_person, 'The patient came');
end $$;
create or replace function crm_private.emergency_settled(p_person uuid, p_note text) returns void language plpgsql security definer set search_path = '' as $$
declare t record;
begin
  for t in select k.id from crm.task k join crm.task_type tt on tt.id = k.task_type_id where tt.code = 'EMERGENCY_MISSED' and k.person_id = p_person and k.status = 'open' and k.deleted_at is null loop
    perform crm_private.finish_task(t.id, 'done', p_note, 'engine', null, null);
  end loop;
end $$;

create or replace function crm_private.emergency_step(p_id uuid, p_step text, p jsonb default '{}'::jsonb) returns void language plpgsql security definer set search_path = '' as $$
declare e crm.emergency_coming; v_note text := left(nullif(btrim(coalesce(p ->> 'note', '')), ''), 500); v_min int := nullif(p ->> 'minutes', '')::int; v_h1 text;
begin
  select * into e from crm.emergency_coming where id = p_id and deleted_at is null for update;
  if e.id is null or not crm_private.emergency_may(e.centre_id) or not crm_private.is_own_patient(e.person_id) then raise exception 'You are not allowed to do this for that hospital' using errcode = 'insufficient_privilege'; end if;
  if e.status <> 'coming' then raise exception 'Someone has already done this' using errcode = 'check_violation'; end if;
  if p_step = 'later' then
    if v_min is null or v_min < 0 or v_min > 720 then raise exception 'Say in how many minutes the patient will be here' using errcode = 'check_violation'; end if;
    update crm.emergency_coming set expected_at = now() + make_interval(mins => v_min) where id = e.id;
    update crm.task set due_at = now() + make_interval(mins => v_min + 15), warn_at = now() + make_interval(mins => v_min), warned_at = null, missed_at = null, note = coalesce(v_note, note) where subject_type = 'emergency_coming' and subject_id = e.id and status = 'open' and deleted_at is null;
  elsif p_step = 'no_show' then perform crm_private.emergency_no_show(e.id, v_note);
  elsif p_step = 'seen' then
    -- Came, was looked at, and needed neither a bed nor a token.
    if v_note is null then raise exception 'Write what was done for the patient' using errcode = 'check_violation'; end if;
    update crm.emergency_coming set status = 'seen', closed_at = now(), closed_by = crm_private.current_staff_id(), note = v_note where id = e.id;
    perform crm_private.close_tasks('EMERGENCY_COMING', 'emergency_coming', e.id, 'done', v_note);
    select health1_id into v_h1 from crm.person where id = e.person_id;
    perform crm_private.write_event('emergency.closed', e.centre_id, 'emergency_coming', e.id, jsonb_build_object('emergency_id', e.id, 'how', 'seen'), e.person_id, v_h1);
  else raise exception 'Pick what happened' using errcode = 'check_violation'; end if;
  perform crm_private.line_refresh(array[e.person_id]);
end $$;

create or replace function crm.emergency_announce(p jsonb) returns uuid language sql security invoker set search_path = '' as $$ select crm_private.emergency_announce(p) $$;
create or replace function crm.emergency_step(p_id uuid, p_step text, p jsonb default '{}'::jsonb) returns void language sql security invoker set search_path = '' as $$ select crm_private.emergency_step(p_id, p_step, p) $$;
revoke execute on function crm_private.emergency_hospitals(), crm.emergency_hospitals(), crm_private.emergency_may(uuid), crm_private.emergency_announce(jsonb), crm.emergency_announce(jsonb), crm_private.emergency_no_show(uuid, text), crm_private.emergency_here(uuid, uuid, uuid), crm_private.emergency_settled(uuid, text), crm_private.emergency_step(uuid, text, jsonb), crm.emergency_step(uuid, text, jsonb) from public, anon;
revoke execute on function crm_private.emergency_no_show(uuid, text), crm_private.emergency_here(uuid, uuid, uuid), crm_private.emergency_settled(uuid, text) from authenticated;
grant execute on function crm_private.emergency_hospitals(), crm.emergency_hospitals(), crm_private.emergency_may(uuid), crm_private.emergency_announce(jsonb), crm.emergency_announce(jsonb), crm_private.emergency_step(uuid, text, jsonb), crm.emergency_step(uuid, text, jsonb) to authenticated, service_role;

-- 3. What ends it by itself -----------------------------------------------------------------------------------------------------
select crm_private.put_in('crm_private.event_loops()', 'emergency_here', array[
E'    elsif new.name = ''patient.arrived'' then\n', E'    elsif new.name = ''patient.arrived'' then\n      perform crm_private.emergency_here(new.person_id, new.subject_id, null);\n',
E'    elsif new.name = ''opd.visit.arrived'' then\n', E'    elsif new.name = ''lead.closed'' and coalesce(new.payload ->> ''reason_code'', '''') not in (''NOT_REACHABLE'', ''QUESTION_ONLY'') then\n      -- The patient goes elsewhere or needs nothing more: the hospital does not wait. Whom we could not reach may still be on the way.\n      for t in select x.id from crm.emergency_coming x where x.person_id = new.person_id and x.status = ''coming'' and x.deleted_at is null loop\n        update crm.emergency_coming set status = ''cancelled'', closed_at = now(), note = coalesce(note, ''The enquiry was closed'') where id = t.id;\n        perform crm_private.close_tasks(''EMERGENCY_COMING'', ''emergency_coming'', t.id, ''cancelled'', ''The enquiry was closed'');\n      end loop;\n    elsif new.name = ''opd.visit.arrived'' then\n      perform crm_private.emergency_here(new.person_id, null, new.subject_id);\n',
E'      perform crm_private.booking_settles(new.subject_id);\n', E'      perform crm_private.booking_settles(new.subject_id);\n      perform crm_private.emergency_settled(new.person_id, ''Visit booked'');\n']);
do $do$
declare v text := (select pg_get_triggerdef(oid) from pg_trigger where tgrelid = 'crm.event'::regclass and tgname = 'event_loops'); a text := 'ARRAY[''ot.slot.cancelled''::text'; begin
  if position('''lead.closed''' in v) > 0 then return; end if;
  if (length(v) - length(replace(v, a, ''))) / length(a) <> 1 then raise exception 'The trigger event_loops is not what this migration expects'; end if;
  execute replace(replace(v, 'CREATE TRIGGER', 'create or replace trigger'), a, 'ARRAY[''lead.closed''::text, ''ot.slot.cancelled''::text');
end $do$;
select crm_private.put_in('crm_private.person_died(uuid, date)', 'emergency_coming', array[E'  -- A test that is not done is off;', E'  update crm.emergency_coming set status = ''cancelled'', closed_at = now(), note = coalesce(note, v_note) where person_id = p.id and status = ''coming'' and deleted_at is null;\n  -- A test that is not done is off;']);
-- Every 15 minutes: an announced patient about whom the desk has said nothing for an hour is taken as not come; one without its work gets it back.
select crm_private.put_in('crm_private.loops_sweep()', 'emergency_no_show', array[E'where tt.code = ''NO_SHOW_CALLBACK'' and k.person_id = l.person_id', E'where tt.code in (''NO_SHOW_CALLBACK'', ''EMERGENCY_COMING'', ''EMERGENCY_MISSED'') and k.person_id = l.person_id', E'  if v_day then\n', E'  c := 0;\n  for r in select e.id, e.centre_id, e.person_id, e.what, e.expected_at, e.expected_at < now() - interval ''60 minutes'' as over from crm.emergency_coming e where e.status = ''coming'' and e.deleted_at is null loop\n    if r.over then perform crm_private.emergency_no_show(r.id, ''Nobody said whether the patient came''); c := c + 1;\n    elsif not exists (select 1 from crm.task k where k.subject_type = ''emergency_coming'' and k.subject_id = r.id and k.status = ''open'' and k.deleted_at is null) then\n      update crm.task set title = left(''Emergency on the way: '' || r.what, 200), due_at = r.expected_at + interval ''15 minutes'', warn_at = r.expected_at where id = crm_private.new_task(''EMERGENCY_COMING'', r.centre_id, r.person_id, ''emergency_coming'', r.id);\n    end if;\n  end loop;\n  n := n || jsonb_build_object(''emergencies_not_here'', c);\n\n  if v_day then\n']);

-- 4. On every call: "Needs help now" ----------------------------------------------------------------------------------------------
select crm_private.put_in('crm_private.call_save(uuid, text, jsonb)', 'emergency_announce', array[
E'  if k.subject_type = ''lead'' then\n    if p_answer = ''book'' then\n',
E'  -- The patient needs help now, whatever the call was about. What the call was about stays: a follow-up tells the doctor, everything else comes back tomorrow.\n  if p_answer = ''emergency'' then\n    v_done := left(coalesce(nullif(btrim(p ->> ''what''), ''''), v_note), 200);\n    if v_done is null then raise exception ''Write what happened'' using errcode = ''check_violation''; end if;\n    if k.subject_type = ''lead'' then perform crm_private.lead_log_call(k.subject_id, ''spoke'', ''Needs help now: '' || v_done);\n    elsif v_code = ''FOLLOWUP'' and k.subject_type = ''followup'' then perform crm_private.followup_log(k.subject_id, ''concern'', ''Coming as an emergency: '' || v_done, null);\n    elsif v_code <> ''EMERGENCY_MISSED'' then perform crm_private.task_answer(k.id, ''again'', ''Coming as an emergency: '' || v_done, now() + interval ''1 day'', null); end if;\n    perform crm_private.emergency_announce(jsonb_build_object(''person_id'', k.person_id, ''lead_id'', case when k.subject_type = ''lead'' then k.subject_id end, ''centre_id'', coalesce(nullif(p ->> ''centre_id'', ''''), k.centre_id::text), ''what'', v_done, ''minutes'', p ->> ''minutes'', ''came_by'', p ->> ''came_by''));\n    return;\n  end if;\n\n  if k.subject_type = ''lead'' then\n    if p_answer = ''book'' then\n',
E'  elsif v_code = ''NO_SHOW_CALLBACK'' then\n', E'  elsif v_code = ''EMERGENCY_MISSED'' then\n    if p_answer = ''book'' then\n      select l.id into v_lead from crm.lead l where l.person_id = k.person_id and l.closed_at is null and l.deleted_at is null order by l.created_at desc limit 1;\n      perform crm_private.appointment_book(k.person_id, v_lead, v_doc, k.centre_id, v_slot, ''NEW'', v_note); v_done := ''Visit booked'';\n    elsif p_answer = ''declined'' then perform crm_private.task_answer(k.id, ''declined'', v_note, null, v_reason); return; end if;\n\n  elsif v_code = ''NO_SHOW_CALLBACK'' then\n']);
select crm_private.put_in('crm_private.task_answer(uuid, text, text, timestamptz, text)', 'EMERGENCY_MISSED', array[
E'v_code in (''NO_SHOW_CALLBACK'', ''HC_REPEAT'', ''HC_MISSED'') then', E'v_code in (''NO_SHOW_CALLBACK'', ''HC_REPEAT'', ''HC_MISSED'', ''EMERGENCY_MISSED'') then', E'    if v_code = ''NO_SHOW_CALLBACK'' then\n      select id into v_lead', E'    if v_code in (''NO_SHOW_CALLBACK'', ''EMERGENCY_MISSED'') then\n      select id into v_lead']);
select crm_private.put_in('crm_private.call_card(uuid)', 'EMERGENCY_MISSED', array[E'v_code in (''APPT_CONFIRM'', ''MISSED_CALLBACK'', ''NO_SHOW_CALLBACK'',', E'v_code in (''APPT_CONFIRM'', ''MISSED_CALLBACK'', ''NO_SHOW_CALLBACK'', ''EMERGENCY_MISSED'',',
E'  if k.subject_type = ''second_opinion'' then\n', E'  if k.subject_type = ''emergency_coming'' then\n    j := j || jsonb_build_object(''emergency'', (select jsonb_build_object(''id'', em.id, ''what'', em.what, ''came_by'', em.came_by, ''at'', em.expected_at, ''note'', em.note) from crm.emergency_coming em where em.id = k.subject_id));\n  end if;\n  if k.subject_type = ''second_opinion'' then\n']);
-- The same answer while a patient is on the phone with us. "to" is the hospital the patient comes to.
select crm_private.put_in('crm_private.enquiry_take(jsonb)', 'emergency_announce', array[
E'v_answer not in (''book'', ''again'', ''not_interested'')', E'v_answer not in (''book'', ''again'', ''not_interested'', ''emergency'')',
E'  if k is not null and crm_private.can_work_task(k) then perform', E'  if v_answer = ''emergency'' then\n    a := a || jsonb_build_object(''what'', concat_ws(''. '', coalesce(nullif(btrim(p ->> ''concern''), ''''), l.concern_text), nullif(btrim(a ->> ''note''), '''')), ''centre_id'', coalesce(nullif(p ->> ''centre_id'', ''''), l.centre_id::text));\n  end if;\n  if k is not null and crm_private.can_work_task(k) then perform',
E'if a ->> ''reason'' = ''QUESTION_ONLY'' and (k is not null or ', E'if a ->> ''reason'' = ''QUESTION_ONLY'' and (k is not null or exists (select 1 from crm.emergency_coming x where x.person_id = l.person_id and x.status = ''coming'' and x.deleted_at is null) or ',
E'  elsif v_answer = ''again'' then\n    if nullif', E'  elsif v_answer = ''emergency'' then\n    perform crm_private.lead_log_call(l.id, ''spoke'', ''Needs help now: '' || left(a ->> ''what'', 200));\n    perform crm_private.emergency_announce(a || jsonb_build_object(''person_id'', l.person_id, ''lead_id'', l.id));\n  elsif v_answer = ''again'' then\n    if nullif']);

-- 5. On the patient's line --------------------------------------------------------------------------------------------------------
do $do$
declare v text := pg_get_viewdef('crm_private.open_item'::regclass); a text := 'WHERE ((l.closed_at IS NULL) AND (l.deleted_at IS NULL) AND '; b text := '(k.person_id = l.person_id) AND (tt.code = ''NO_SHOW_CALLBACK''::text)'; begin
  if position('on_the_way' in v) > 0 then return; end if;
  if (length(v) - length(replace(v, a, ''))) / length(a) <> 1 or (length(v) - length(replace(v, b, ''))) / length(b) <> 1 then raise exception 'crm_private.open_item is not what this migration expects (emergency)'; end if;
  v := replace(replace(v, a, a || '(NOT (EXISTS ( SELECT 1 FROM crm.emergency_coming on_the_way WHERE on_the_way.person_id = l.person_id AND on_the_way.status = ''coming'' AND on_the_way.deleted_at IS NULL))) AND '), b, '(k.person_id = l.person_id) AND (tt.code = ANY (ARRAY[''NO_SHOW_CALLBACK''::text, ''EMERGENCY_MISSED''::text]))');
  execute 'create or replace view crm_private.open_item as ' || rtrim(v, E'; \n') || $v$
UNION ALL
 SELECT 'emergency'::text AS kind, 'bed'::text AS stop, e.id, e.centre_id, e.person_id, NULL::uuid AS consultant_id, NULL::text AS doctor, e.what,
    CASE WHEN e.expected_at < now() THEN 'Emergency, was expected'::text ELSE 'Emergency on the way, expected'::text END AS state,
    (e.expected_at AT TIME ZONE 'Asia/Kolkata')::date AS state_on, (e.expected_at AT TIME ZONE 'Asia/Kolkata')::date AS plan_on, e.expected_at AS at, e.created_at AS since, NULL::text AS ticket,
    (e.expected_at < (now() - '00:15:00'::interval)) AS waiting_late,
    ( SELECT k.id FROM crm.task k WHERE k.subject_type = 'emergency_coming'::text AND k.subject_id = e.id AND k.status = 'open'::text AND k.deleted_at IS NULL ORDER BY k.due_at LIMIT 1) AS task_id, e.is_training
   FROM crm.emergency_coming e WHERE e.status = 'coming'::text AND e.deleted_at IS NULL
UNION ALL
 SELECT 'missed_visit'::text AS kind, 'appointment'::text AS stop, k.id, k.centre_id, k.person_id, NULL::uuid AS consultant_id, NULL::text AS doctor, e.what, 'Did not come as an emergency on'::text AS state,
    (e.expected_at AT TIME ZONE 'Asia/Kolkata')::date AS state_on, NULL::date AS plan_on, NULL::timestamp with time zone AS at, e.closed_at AS since, NULL::text AS ticket, false AS waiting_late, k.id AS task_id, e.is_training
   FROM crm.task k JOIN crm.task_type tt ON tt.id = k.task_type_id AND tt.code = 'EMERGENCY_MISSED'::text JOIN crm.emergency_coming e ON e.id = k.subject_id WHERE k.status = 'open'::text AND k.deleted_at IS NULL$v$;
end $do$;
do $do$
declare v text := pg_get_viewdef('crm_private.line_calc'::regclass); a text := 'WHEN ''cross_consult''::text THEN ''asked''::text'; begin
  if position('''emergency''::text THEN ''coming''::text' in v) > 0 then return; end if;
  if (length(v) - length(replace(v, a, ''))) / length(a) <> 1 then raise exception 'crm_private.line_calc is not what this migration expects (emergency)'; end if;
  execute 'create or replace view crm_private.line_calc as ' || replace(v, a, 'WHEN ''emergency''::text THEN ''coming''::text ' || a);
end $do$;
-- Why the patient needs us: for an emergency the reason is the emergency. That the patient lives far away is no ground for a video visit then.
insert into crm.risk_rule (code, stops, name, reason, advice, points, start_at, max_points, active, display_order)
select v.code, v.stops, v.name, v.reason, v.advice, v.points, 0, v.points, true, v.ord from (values
  ('EMERGENCY_COMING', '{bed}'::text[], 'Emergency on the way', 'Comes to us as an emergency', 'Tell the doctor, and keep a bed free.', 60, 0), ('EMERGENCY_MISSED', '{appointment}'::text[], 'Emergency that did not come', 'Was told to come at once, and is not here', 'Call now. If nobody answers, try again in 10 minutes.', 90, 0)) v(code, stops, name, reason, advice, points, ord)
where not exists (select 1 from crm.risk_rule r where r.code = v.code);
do $do$
declare v text := pg_get_viewdef('crm_private.line_calc'::regclass); a text := 'WHEN ((i.kind <> ''homecare''::text) AND (NULLIF(btrim(p.city)'; b text := '(''CARD''::text,'; begin
  if position('EMERGENCY_MISSED' in v) > 0 then return; end if;
  if (length(v) - length(replace(v, a, ''))) / length(a) <> 1 or (length(v) - length(replace(v, b, ''))) / length(b) <> 1 then raise exception 'crm_private.line_calc is not what this migration expects (reasons)'; end if;
  execute 'create or replace view crm_private.line_calc as ' || replace(replace(v, a, 'WHEN ((i.kind <> ''homecare''::text) AND (COALESCE(i.state, ''''::text) <> ''Did not come as an emergency on''::text) AND (NULLIF(btrim(p.city)'),
    b, '(''EMERGENCY_COMING''::text, CASE WHEN (i.kind = ''emergency''::text) THEN 1 ELSE NULL::integer END,1,NULL::text), (''EMERGENCY_MISSED''::text, CASE WHEN (i.state = ''Did not come as an emergency on''::text) THEN 1 ELSE NULL::integer END,1,NULL::text), ' || b);
end $do$;
select crm_private.put_in('crm_private.queue(jsonb)', '''coming''', array['(l.stop = ''bed'' and l.stage in (''arrived'', ''to_ward''))', '(l.stop = ''bed'' and l.stage in (''coming'', ''arrived'', ''to_ward''))', 'case f.stage when ''arrived'' then 0', 'case f.stage when ''coming'' then -1 when ''arrived'' then 0']);

-- 6. The panel, the emergency page, the bed board, the timeline and the stay -------------------------------------------------------
select crm_private.put_in('crm_private.side_more(crm.line_row)', 'emergency_coming', array[E'  elsif l.kind = ''home'' then\n', E'  elsif l.kind = ''emergency'' then\n    select jsonb_build_object(''coming'', jsonb_build_object(''id'', e.id, ''what'', e.what, ''came_by'', e.came_by, ''at'', e.expected_at, ''said_by'', s.full_name, ''said_at'', e.created_at, ''now'', now(), ''can'', crm_private.emergency_may(c), ''can_admit'', crm_private.can(''admission.manage'', c)))\n      into v from crm.emergency_coming e left join crm.staff s on s.id = e.created_by where e.id = l.subject_id;\n  elsif l.kind = ''home'' then\n']);
create or replace function crm_private.emergencies_on_the_way(p_centres uuid[]) returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', e.id, 'pid', e.person_id, 'name', p.full_name, 'h1', p.health1_id, 'age', crm_private.age_of(p.date_of_birth), 'sex', p.gender, 'what', e.what, 'came_by', e.came_by, 'at', e.expected_at, 'late', e.expected_at < now() - interval '15 minutes', 'centre_id', e.centre_id, 'centre', c.name) order by e.expected_at), '[]'::jsonb)
  from crm.emergency_coming e join crm.person p on p.id = e.person_id and p.deleted_at is null join crm.centre c on c.id = e.centre_id where e.centre_id = any (p_centres) and e.status = 'coming' and e.deleted_at is null and ((select crm_private.own_consultant_id()) is null or e.person_id in (select crm_private.own_patient_ids())) $$;
revoke execute on function crm_private.emergencies_on_the_way(uuid[]) from public, anon, authenticated;
select crm_private.put_in('crm_private.direct_desk(uuid)', 'emergencies_on_the_way', array[E'''words'', crm_private.patient_words(),\n', E'''words'', crm_private.patient_words(), ''coming'', crm_private.emergencies_on_the_way(array[v_centre]),\n']);
select crm_private.put_in('crm_private.bed_board(uuid)', 'emergencies_on_the_way', array[E'    ''keep'', v_keep,', E'    ''on_the_way'', crm_private.emergencies_on_the_way(v_c), ''keep'', v_keep,']);
select crm_private.put_in('crm_private.admission_direct(jsonb)', 'came_by', array[E'speciality_id, admission_type, is_training, created_by)\n  values (v_centre, v_person, v_case, v_cons.id, v_cons.speciality_id, v_type, v_training, crm_private.current_staff_id())', E'speciality_id, admission_type, came_by, is_training, created_by)\n  values (v_centre, v_person, v_case, v_cons.id, v_cons.speciality_id, v_type, nullif(p ->> ''came_by'', ''''), v_training, crm_private.current_staff_id())']);
select crm_private.put_in('crm_private.stay_page(uuid)', '''came_by''', array['''kind'', a.admission_type,', '''kind'', a.admission_type, ''came_by'', a.came_by,']);
select crm_private.put_in('crm_private.chart_log(uuid, integer)', 'emergency_coming', array[E'    union all select a.admitted_at, ''admitted''', E'    union all select e.created_at, ''emergency'', ''stay'', e.what, null, st.full_name, null, ''bad'' from crm.emergency_coming e left join crm.staff st on st.id = e.created_by where e.centre_id = any (v_lead || v_bed) and e.person_id = p_person and e.deleted_at is null\n    union all select e.closed_at, ''emergency_missed'', ''stay'', null, e.note, null, null, ''warn'' from crm.emergency_coming e where e.centre_id = any (v_lead || v_bed) and e.person_id = p_person and e.deleted_at is null and e.status = ''no_show''\n    union all select a.admitted_at, ''admitted''']);

-- 7. The red line on every screen of the desk ----------------------------------------------------------------------------------------
create or replace function crm_private.alerts(p_role uuid, p_centre uuid) returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(z.j order by z.at), '[]'::jsonb) from (
    select coalesce(e.expected_at, k.due_at) as at, jsonb_build_object('id', k.id, 'code', tt.code, 'title', k.title, 'name', p.full_name, 'ticket', crm_private.ticket_of(p.id), 'at', coalesce(e.expected_at, k.due_at), 'late', k.due_at < now(), 'sid', e.id, 'practice', p.is_training) as j
    from crm.task k join crm.task_type tt on tt.id = k.task_type_id and tt.interrupts join crm.person p on p.id = k.person_id left join crm.emergency_coming e on e.id = k.subject_id and tt.code = 'EMERGENCY_COMING'
    where k.status = 'open' and k.deleted_at is null and (k.id in (select m.id from crm_private.my_tasks(p_role, p_centre) m where m.tab in ('now', 'up') and m.own)
      -- An emergency on the way counts for everybody who may give a bed there, not only for the admission desk.
      or (tt.code = 'EMERGENCY_COMING' and k.centre_id = any ((select crm_private.my_centres('admission.manage', p_centre))::uuid[])))
    order by 1 limit 3) z $$;
revoke execute on function crm_private.alerts(uuid, uuid) from public, anon, authenticated;
select crm_private.put_in('crm_private.pulse(uuid, uuid)', 'crm_private.alerts(', array['''at'', now()) into v;', '''alerts'', crm_private.alerts(p_role, p_centre), ''at'', now()) into v;']);
