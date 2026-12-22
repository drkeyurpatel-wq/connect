-- Day-care: chairs for chemotherapy, infusions, transfusions, dialysis and short procedures, booked by time.
-- A booking can repeat (for example every 21 days, 6 cycles). Each session goes booked -> arrived -> in the chair -> done,
-- or did not come / cancelled. The day before, the desk gets a task to call and confirm. Sessions still "booked" after
-- their day are marked "did not come" by the nightly job.
-- Touches nothing in public.
-- Rollback: unschedule crm-daycare-daily; revoke execute on and remove the daycare functions; remove view
-- crm.daycare_session_live and tables crm.daycare_session, crm.daycare_chair; remove permissions daycare.view and
-- daycare.manage, task type DAYCARE_CONFIRM and target time DAYCARE_CONFIRM_6H; restore crm_private.own_patient_ids from 0080 (without the day-care line).

insert into crm.permission (code, name, permission_group, display_order) values
  ('daycare.view', 'See day-care bookings', 'general', 91),
  ('daycare.manage', 'Book and run day-care sessions', 'general', 92)
on conflict (code) do nothing;
insert into crm.role_permission (role_id, permission_id)
select r.id, p.id from crm.role r, crm.permission p
where ((p.code = 'daycare.view' and r.code in ('front_desk', 'nursing_incharge', 'patient_coordinator', 'counsellor', 'billing', 'unit_head', 'cmd', 'medical_director', 'consultant', 'app_admin', 'team_lead'))
    or (p.code = 'daycare.manage' and r.code in ('front_desk', 'nursing_incharge', 'patient_coordinator', 'unit_head', 'cmd', 'app_admin')))
  and not exists (select 1 from crm.role_permission x where x.role_id = r.id and x.permission_id = p.id);

create table crm.daycare_chair (
  id uuid primary key default gen_random_uuid(),
  centre_id uuid not null references crm.centre (id),
  code text not null,
  name text not null,
  kind text not null default 'infusion' check (kind in ('chemo', 'infusion', 'transfusion', 'dialysis', 'procedure', 'other')),
  active boolean not null default true,
  display_order int not null default 0,
  created_at timestamptz not null default now(),
  created_by uuid references crm.staff (id),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
comment on table crm.daycare_chair is 'A day-care chair or couch that patients are booked onto by time.';
create unique index daycare_chair_code_uq on crm.daycare_chair (centre_id, code) where deleted_at is null;
create trigger daycare_chair_touch before update on crm.daycare_chair for each row execute function crm_private.touch_updated_at();
alter table crm.daycare_chair enable row level security;
create policy daycare_chair_read on crm.daycare_chair for select to authenticated using ((select crm_private.current_staff_id()) is not null);
create policy daycare_chair_add on crm.daycare_chair for insert to authenticated with check (crm_private.can('masters.manage', centre_id));
create policy daycare_chair_change on crm.daycare_chair for update to authenticated using (crm_private.can('masters.manage', centre_id)) with check (crm_private.can('masters.manage', centre_id));
grant select, insert, update on crm.daycare_chair to authenticated;

create table crm.daycare_session (
  id uuid primary key default gen_random_uuid(),
  centre_id uuid not null references crm.centre (id),
  chair_id uuid not null references crm.daycare_chair (id),
  person_id uuid not null references crm.person (id),
  consultant_id uuid references crm.consultant (id),
  series_id uuid not null,
  cycle_no int not null default 1,
  cycles_total int not null default 1,
  purpose text not null,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  status text not null default 'booked' check (status in ('booked', 'arrived', 'in_chair', 'done', 'no_show', 'cancelled')),
  arrived_at timestamptz,
  started_at timestamptz,
  ended_at timestamptz,
  note text,
  created_at timestamptz not null default now(),
  created_by uuid references crm.staff (id),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  check (ends_at > starts_at)
);
comment on table crm.daycare_session is 'One booked day-care session on a chair; sessions of one course share series_id.';
create index daycare_session_day_idx on crm.daycare_session (centre_id, starts_at);
create index daycare_session_chair_idx on crm.daycare_session (chair_id, starts_at);
create index daycare_session_person_idx on crm.daycare_session (person_id);
create index daycare_session_series_idx on crm.daycare_session (series_id);
create trigger daycare_session_touch before update on crm.daycare_session for each row execute function crm_private.touch_updated_at();
alter table crm.daycare_session enable row level security;
create policy daycare_session_read on crm.daycare_session for select to authenticated using (crm_private.can('daycare.view', centre_id));
create policy daycare_session_own_scope on crm.daycare_session as restrictive for select to authenticated
  using ((select crm_private.own_consultant_id()) is null or consultant_id = (select crm_private.own_consultant_id()) or person_id in (select crm_private.own_patient_ids()));
revoke insert, update, delete on crm.daycare_session from authenticated;
grant select on crm.daycare_session to authenticated;
select crm_private.attach_audit();

create or replace view crm.daycare_session_live with (security_invoker = true) as
  select s.id, s.centre_id, s.chair_id, c.code as chair_code, c.name as chair_name, c.kind as chair_kind, s.person_id, p.full_name, p.health1_id,
    s.consultant_id, k.full_name as consultant_name, s.series_id, s.cycle_no, s.cycles_total, s.purpose, s.starts_at, s.ends_at, s.status,
    s.arrived_at, s.started_at, s.ended_at, s.note,
    (s.status = 'booked' and now() > s.starts_at + interval '15 minutes') as is_late
  from crm.daycare_session s
  join crm.daycare_chair c on c.id = s.chair_id
  join crm.person p on p.id = s.person_id
  left join crm.consultant k on k.id = s.consultant_id
  where s.deleted_at is null;
grant select on crm.daycare_session_live to authenticated;

insert into crm.sla_policy (code, name, target_minutes, warn_percent) values ('DAYCARE_CONFIRM_6H', 'Day-care: confirm tomorrow''s session', 360, 75)
on conflict (code) do nothing;
insert into crm.task_type (code, name, owner_role_id, sla_policy_id)
select 'DAYCARE_CONFIRM', 'Call to confirm tomorrow''s day-care', r.id, sp.id from crm.role r, crm.sla_policy sp
where r.code = 'front_desk' and sp.code = 'DAYCARE_CONFIRM_6H' and not exists (select 1 from crm.task_type where code = 'DAYCARE_CONFIRM');

-- Book one session or a course. p: person_id, chair_id, consultant_id, purpose, day (YYYY-MM-DD, India), start (HH:MM, India),
-- minutes, every_days, cycles. All sessions are checked first; if any clashes on the chair, nothing is booked.
create or replace function crm_private.daycare_book(p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare ch crm.daycare_chair; v_person uuid := nullif(p ->> 'person_id', '')::uuid; v_cons uuid := nullif(p ->> 'consultant_id', '')::uuid;
  v_purpose text := left(btrim(coalesce(p ->> 'purpose', '')), 120); v_day date := nullif(p ->> 'day', '')::date; v_start time := nullif(p ->> 'start', '')::time;
  v_minutes int := coalesce(nullif(p ->> 'minutes', '')::int, 0); v_every int := coalesce(nullif(p ->> 'every_days', '')::int, 0);
  v_cycles int := coalesce(nullif(p ->> 'cycles', '')::int, 1); v_series uuid := gen_random_uuid(); i int; v_from timestamptz; v_to timestamptz;
  v_clash text := ''; v_first uuid; v_id uuid; v_h1 text;
begin
  select * into ch from crm.daycare_chair where id = nullif(p ->> 'chair_id', '')::uuid and deleted_at is null and active;
  if ch.id is null then raise exception 'Pick a chair' using errcode = 'check_violation'; end if;
  if not crm_private.can('daycare.manage', ch.centre_id) then raise exception 'You are not allowed to book day-care here' using errcode = 'insufficient_privilege'; end if;
  select health1_id into v_h1 from crm.person where id = v_person and deleted_at is null and merged_into_id is null;
  if v_h1 is null then raise exception 'Patient not found' using errcode = 'check_violation'; end if;
  if char_length(v_purpose) < 3 then raise exception 'Write what the session is for, for example Chemo cycle 1' using errcode = 'check_violation'; end if;
  if v_day is null or v_start is null then raise exception 'Pick the day and the time' using errcode = 'check_violation'; end if;
  if v_minutes < 15 or v_minutes > 720 then raise exception 'A session lasts from 15 minutes to 12 hours' using errcode = 'check_violation'; end if;
  if v_cycles < 1 or v_cycles > 24 then raise exception 'From 1 to 24 sessions in one booking' using errcode = 'check_violation'; end if;
  if v_cycles > 1 and (v_every < 1 or v_every > 90) then raise exception 'Say how many days apart the sessions are (1 to 90)' using errcode = 'check_violation'; end if;
  if v_cons is not null and not exists (select 1 from crm.consultant where id = v_cons and deleted_at is null and active) then raise exception 'Doctor not found' using errcode = 'check_violation'; end if;
  if (v_day + v_start) at time zone 'Asia/Kolkata' < now() - interval '1 hour' then raise exception 'That time has passed' using errcode = 'check_violation'; end if;
  for i in 0 .. v_cycles - 1 loop
    v_from := (v_day + i * v_every + v_start) at time zone 'Asia/Kolkata'; v_to := v_from + make_interval(mins => v_minutes);
    if exists (select 1 from crm.daycare_session s where s.chair_id = ch.id and s.deleted_at is null and s.status not in ('cancelled', 'no_show')
               and tstzrange(s.starts_at, s.ends_at) && tstzrange(v_from, v_to)) then
      v_clash := v_clash || case when v_clash = '' then '' else ', ' end || to_char(v_from at time zone 'Asia/Kolkata', 'DD Mon');
    end if;
  end loop;
  if v_clash <> '' then raise exception 'The chair is already booked at that time on %. Pick another chair or time.', v_clash using errcode = 'check_violation'; end if;
  for i in 0 .. v_cycles - 1 loop
    v_from := (v_day + i * v_every + v_start) at time zone 'Asia/Kolkata';
    insert into crm.daycare_session (centre_id, chair_id, person_id, consultant_id, series_id, cycle_no, cycles_total, purpose, starts_at, ends_at, created_by)
    values (ch.centre_id, ch.id, v_person, v_cons, v_series, i + 1, v_cycles, v_purpose, v_from, v_from + make_interval(mins => v_minutes), crm_private.current_staff_id())
    returning id into v_id;
    v_first := coalesce(v_first, v_id);
  end loop;
  perform crm_private.write_event('daycare.booked', ch.centre_id, 'daycare_session', v_first,
    jsonb_build_object('series_id', v_series, 'chair', ch.code, 'sessions', v_cycles, 'first_at', (v_day + v_start) at time zone 'Asia/Kolkata', 'purpose', v_purpose),
    v_person, v_h1);
  return jsonb_build_object('session_id', v_first, 'series_id', v_series, 'sessions', v_cycles);
end $$;

-- Move one session along: arrived, in_chair, done, no_show, cancel (cancel_rest also cancels the later sessions of the course).
create or replace function crm_private.daycare_step(p_session uuid, p_step text, p_note text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare s crm.daycare_session; v_next text; v_note text := left(nullif(btrim(coalesce(p_note, '')), ''), 300); n int := 0; tk record;
begin
  select * into s from crm.daycare_session where id = p_session and deleted_at is null for update;
  if s.id is null then raise exception 'Session not found' using errcode = 'check_violation'; end if;
  if not crm_private.can('daycare.manage', s.centre_id) then raise exception 'You are not allowed to change day-care here' using errcode = 'insufficient_privilege'; end if;
  v_next := case
    when p_step = 'arrived' and s.status = 'booked' then 'arrived'
    when p_step = 'in_chair' and s.status in ('booked', 'arrived') then 'in_chair'
    when p_step = 'done' and s.status = 'in_chair' then 'done'
    when p_step = 'no_show' and s.status = 'booked' then 'no_show'
    when p_step in ('cancel', 'cancel_rest') and s.status in ('booked', 'arrived') then 'cancelled'
    when p_step = 'undo' and s.status in ('arrived', 'no_show') then 'booked'
  end;
  if v_next is null then raise exception 'That step does not fit this session now' using errcode = 'check_violation'; end if;
  if v_next = 'cancelled' and v_note is null then raise exception 'Say why the session is cancelled' using errcode = 'check_violation'; end if;
  update crm.daycare_session set status = v_next, note = coalesce(v_note, note),
    arrived_at = case when v_next = 'arrived' then now() when v_next = 'in_chair' then coalesce(arrived_at, now()) when p_step = 'undo' then null else arrived_at end,
    started_at = case when v_next = 'in_chair' then now() else started_at end,
    ended_at = case when v_next = 'done' then now() else ended_at end
  where id = s.id;
  if p_step = 'cancel_rest' then
    update crm.daycare_session set status = 'cancelled', note = v_note
    where series_id = s.series_id and starts_at > s.starts_at and status = 'booked' and deleted_at is null;
    get diagnostics n = row_count;
  end if;
  -- Nothing left to confirm once the patient is here, has gone, or the session is off.
  for tk in select t.id from crm.task t join crm.task_type tt on tt.id = t.task_type_id
            where tt.code = 'DAYCARE_CONFIRM' and t.status = 'open' and t.deleted_at is null
              and t.subject_type = 'daycare_session' and (t.subject_id = s.id or (p_step = 'cancel_rest' and t.subject_id in (select id from crm.daycare_session where series_id = s.series_id))) loop
    if v_next <> 'booked' then perform crm_private.finish_task(tk.id, case when v_next = 'cancelled' then 'cancelled' else 'done' end, 'Session ' || v_next, 'daycare', null, null); end if;
  end loop;
  perform crm_private.write_event('daycare.' || v_next, s.centre_id, 'daycare_session', s.id,
    jsonb_build_object('session_id', s.id, 'series_id', s.series_id, 'cycle_no', s.cycle_no, 'note', v_note, 'later_cancelled', n),
    s.person_id, (select health1_id from crm.person where id = s.person_id));
end $$;

-- Every morning: a confirm task for each session tomorrow, and yesterday's sessions still "booked" become "did not come".
create or replace function crm_private.daycare_daily() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_tt uuid; r record; made int := 0; missed int := 0; v_today date := (now() at time zone 'Asia/Kolkata')::date;
begin
  select id into v_tt from crm.task_type where code = 'DAYCARE_CONFIRM' and active and deleted_at is null;
  for r in select s.* from crm.daycare_session s
           where s.deleted_at is null and s.status = 'booked'
             and s.starts_at >= (v_today + 1)::timestamp at time zone 'Asia/Kolkata' and s.starts_at < (v_today + 2)::timestamp at time zone 'Asia/Kolkata'
             and not exists (select 1 from crm.task t where t.task_type_id = v_tt and t.subject_type = 'daycare_session' and t.subject_id = s.id) loop
    perform crm_private.create_task(v_tt, r.centre_id, r.person_id, null, 'daycare_session', r.id, null, null);
    made := made + 1;
  end loop;
  for r in select s.id, s.centre_id, s.person_id, s.series_id from crm.daycare_session s
           where s.deleted_at is null and s.status = 'booked' and s.ends_at < v_today::timestamp at time zone 'Asia/Kolkata' loop
    update crm.daycare_session set status = 'no_show', note = coalesce(note, 'Marked by the system: still booked after the day') where id = r.id;
    perform crm_private.write_event('daycare.no_show', r.centre_id, 'daycare_session', r.id, jsonb_build_object('session_id', r.id, 'series_id', r.series_id, 'by_system', true),
      r.person_id, (select health1_id from crm.person where id = r.person_id), null, null, null, 'daycare', 'engine');
    missed := missed + 1;
  end loop;
  return jsonb_build_object('confirm_tasks', made, 'marked_no_show', missed);
end $$;
select cron.schedule('crm-daycare-daily', '30 3 * * *', 'select crm_private.daycare_daily()');

create or replace function crm.daycare_book(p jsonb) returns jsonb language sql set search_path = '' as $$ select crm_private.daycare_book(p) $$;
create or replace function crm.daycare_step(p_session uuid, p_step text, p_note text default null) returns void language sql set search_path = '' as $$ select crm_private.daycare_step(p_session, p_step, p_note) $$;

revoke execute on function crm_private.daycare_book(jsonb), crm_private.daycare_step(uuid, text, text), crm_private.daycare_daily(),
  crm.daycare_book(jsonb), crm.daycare_step(uuid, text, text) from public, anon;
grant execute on function crm_private.daycare_book(jsonb), crm_private.daycare_step(uuid, text, text), crm.daycare_book(jsonb), crm.daycare_step(uuid, text, text) to authenticated, service_role;
grant execute on function crm_private.daycare_daily() to service_role;

-- A patient booked onto a doctor's day-care list counts as that doctor's own patient (applied as 0092b_daycare_own_patients).
create or replace function crm_private.own_patient_ids() returns setof uuid
language sql stable security definer set search_path = '' as $$
  with me as (select crm_private.own_consultant_id() as c)
  select a.person_id from crm.appointment a, me where a.consultant_id = me.c and a.deleted_at is null
  union select v.person_id from crm.opd_visit v, me where v.consultant_id = me.c and v.deleted_at is null
  union select k.person_id from crm.admission_case k, me where k.consultant_id = me.c and k.deleted_at is null
  union select d.person_id from crm.admission d, me where d.consultant_id = me.c and d.deleted_at is null
  union select o.person_id from crm.ot_booking o, me where o.consultant_id = me.c and o.deleted_at is null
  union select x.person_id from crm.cross_consult x, me where x.to_consultant_id = me.c and x.deleted_at is null
  union select s.person_id from crm.daycare_session s, me where s.consultant_id = me.c and s.deleted_at is null
$$;
