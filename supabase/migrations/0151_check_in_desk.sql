-- 0151 The check-in desk
--   The front desk had a list for booked patients and a long form for everybody else. Now one screen does both: find the patient while typing, see the doctors with their
--   queue, give the token.
--   1. check_in_desk(centre, first): the doctors with their queue of today, who is booked and not here yet, the last patients this person checked in; with first = true also the
--      reasons people come with (by speciality, from the last half year) and the answers to "why Health1".
--   2. check_in_person(person, centre): a known patient at the desk: booked today, already here, the last visit and what is still open, and which desks want to speak to the patient.
--   3. check_in(jsonb): one door for a booked, a known and a new patient. Gives the token card: how many are before, how long that usually takes.
--   4. check_in_undo(visit): wrong patient or wrong doctor. Within 30 minutes and only while the patient waits. The appointment is booked again, and the wrong doctor loses the
--      patient again: own_patient_ids and is_own_patient no longer count cancelled visits.
-- Uses opd_check_in, opd_walk_in and person_basics as they are. Touches nothing in public. Rollback: revoke execute on the five crm functions; the old form of /opd/walk-in works without them.

-- Desks that are waiting to speak to this patient: calls that are open at this hospital. Only the desk and the person, never what it is about.
-- p_since is when the patient came in: a call that was planned for another day after that is the result of a talk that has just happened.
create or replace function crm_private.wants_to_talk(p_person uuid, p_centre uuid, p_since timestamptz default now()) returns jsonb language sql stable security definer set search_path = '' as $fn$
  select coalesce(jsonb_agg(jsonb_build_object('desk', q.name, 'staff', q.staff) order by q.due_at), '[]'::jsonb) from (
    select distinct on (r.id) r.name, s.full_name as staff, k.due_at from crm.task k join crm.task_type tt on tt.id = k.task_type_id join crm.role r on r.id = k.owner_role_id left join crm.staff s on s.id = k.owner_staff_id
    where k.person_id = p_person and k.centre_id = p_centre and k.status = 'open' and k.deleted_at is null and k.due_at < now() + interval '7 days' and (k.created_at < p_since or k.due_at < (crm_private.today_ist() + 1)::timestamp at time zone 'Asia/Kolkata')
      and tt.code in ('CASE_ESTIMATE', 'CASE_FOLLOW_UP', 'INSURANCE_TELL', 'SURGERY_REDATE', 'ADMIT_MISSED', 'TEST_CALL', 'TEST_TELL', 'PREOP_CALL', 'FOLLOWUP', 'FOLLOWUP_UNREACHED', 'SO_SHARE', 'NO_OWNER', 'DAYCARE_MISSED')
      and not crm_private.has_role(k.owner_role_id, p_centre)
    order by r.id, k.due_at) q
$fn$;

create or replace function crm_private.token_card(p_visit uuid) returns jsonb language sql stable security definer set search_path = '' as $fn$
  select jsonb_build_object('visit', v.id, 'token', v.token_no, 'at', v.arrived_at, 'pid', p.id, 'name', p.full_name, 'h1', p.health1_id, 'age', crm_private.age_of(p.date_of_birth), 'sex', p.gender, 'doctor', c.full_name, 'area', sp.name, 'centre', ce.name,
    'before', (select count(*) from crm.opd_visit x where x.consultant_id = v.consultant_id and x.centre_id = v.centre_id and x.visit_date = v.visit_date and x.status in ('waiting', 'vitals_done') and x.deleted_at is null and x.id <> v.id
                and (coalesce(crm_private.loyalty_priority(x.person_id), 0), v.arrived_at, v.token_no) > (coalesce(crm_private.loyalty_priority(v.person_id), 0), x.arrived_at, x.token_no)),
    'inside', exists (select 1 from crm.opd_visit x where x.consultant_id = v.consultant_id and x.centre_id = v.centre_id and x.visit_date = v.visit_date and x.status = 'in_consult' and x.deleted_at is null),
    'each', (select round(percentile_cont(0.5) within group (order by extract(epoch from x.consult_ended_at - x.called_at) / 60)) from crm.opd_visit x where x.consultant_id = v.consultant_id and x.visit_date > v.visit_date - 60 and x.consult_ended_at > x.called_at and x.deleted_at is null),
    'calls', crm_private.wants_to_talk(p.id, v.centre_id, v.arrived_at))
  from crm.opd_visit v join crm.person p on p.id = v.person_id join crm.consultant c on c.id = v.consultant_id left join crm.speciality sp on sp.id = c.speciality_id join crm.centre ce on ce.id = v.centre_id where v.id = p_visit
$fn$;

create or replace function crm_private.check_in_desk(p_centre uuid, p_first boolean default false) returns jsonb language plpgsql security definer set search_path = '' as $fn$
declare v_day date := crm_private.today_ist(); t0 timestamptz := crm_private.today_ist()::timestamp at time zone 'Asia/Kolkata'; v_me uuid := crm_private.current_staff_id(); j jsonb; v_people uuid[];
begin
  if p_centre is null or not crm_private.can('opd.manage', p_centre) then raise exception 'You are not allowed to check in patients at this centre' using errcode = 'insufficient_privilege'; end if;
  with s as (select x.consultant_id, jsonb_agg(jsonb_build_object('from', to_char(x.start_time, 'HH24:MI'), 'to', to_char(x.end_time, 'HH24:MI')) order by x.start_time) filter (where x.weekday = extract(dow from v_day) and (x.valid_from is null or x.valid_from <= v_day) and (x.valid_to is null or x.valid_to >= v_day)) as hours
      from crm.consultant_session x where x.centre_id = p_centre and x.active and x.deleted_at is null group by 1),
    v as (select x.consultant_id, count(*) filter (where x.status in ('waiting', 'vitals_done')) as waiting, count(*) filter (where x.status = 'in_consult') as inside, min(x.arrived_at) filter (where x.status in ('waiting', 'vitals_done')) as longest
      from crm.opd_visit x where x.centre_id = p_centre and x.visit_date = v_day and x.deleted_at is null and x.status <> 'cancelled' group by 1),
    a as (select x.consultant_id, count(*) as n, min(x.slot_start) filter (where x.slot_start >= now()) as next from crm.appointment x where x.centre_id = p_centre and x.status = 'booked' and x.deleted_at is null and x.slot_start >= t0 and x.slot_start < t0 + interval '1 day' group by 1),
    e as (select x.consultant_id, round(percentile_cont(0.5) within group (order by extract(epoch from x.consult_ended_at - x.called_at) / 60)) as each from crm.opd_visit x where x.centre_id = p_centre and x.visit_date > v_day - 60 and x.consult_ended_at > x.called_at and x.deleted_at is null group by 1)
  select jsonb_build_object('at', now(),
    'doctors', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'name', c.full_name, 'area', sp.name, 'sid', c.speciality_id, 'hours', coalesce(s.hours, '[]'::jsonb), 'waiting', coalesce(v.waiting, 0), 'inside', coalesce(v.inside, 0), 'longest', v.longest, 'to_come', coalesce(a.n, 0), 'next', a.next, 'each', e.each) order by sp.name, c.full_name)
      from crm.consultant c left join s on s.consultant_id = c.id left join v on v.consultant_id = c.id left join a on a.consultant_id = c.id left join e on e.consultant_id = c.id left join crm.speciality sp on sp.id = c.speciality_id
      where c.active and c.deleted_at is null and (s.consultant_id is not null or v.consultant_id is not null or a.consultant_id is not null)), '[]'::jsonb),
    'booked', coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'pid', p.id, 'name', p.full_name, 'h1', p.health1_id, 'age', crm_private.age_of(p.date_of_birth), 'sex', p.gender, 'at', x.slot_start, 'doctor_id', x.consultant_id, 'doctor', c.full_name, 'type', ty.name, 'video', coalesce(ty.code, '') in ('TELECONSULT', 'SECOND_OPINION'), 'mobile', p.mobile_masked, 'area', coalesce(p.area, p.city)) order by x.slot_start, p.full_name)
      from crm.appointment x join crm.person p on p.id = x.person_id and p.deleted_at is null left join crm.consultant c on c.id = x.consultant_id left join crm.appointment_type ty on ty.id = x.appointment_type_id
      where x.centre_id = p_centre and x.status = 'booked' and x.deleted_at is null and x.slot_start >= t0 and x.slot_start < t0 + interval '1 day'), '[]'::jsonb),
    'done', coalesce((select jsonb_agg(jsonb_build_object('id', z.id, 'pid', z.person_id, 'token', z.token_no, 'name', z.full_name, 'doctor', z.doctor, 'at', z.arrived_at, 'undo', z.status in ('waiting', 'vitals_done') and z.arrived_at > now() - interval '30 minutes') order by z.arrived_at desc)
      from (select x.id, x.person_id, x.token_no, p.full_name, c.full_name as doctor, x.arrived_at, x.status from crm.opd_visit x join crm.person p on p.id = x.person_id left join crm.consultant c on c.id = x.consultant_id
            where x.centre_id = p_centre and x.visit_date = v_day and x.created_by = v_me and x.deleted_at is null and x.status <> 'cancelled' order by x.arrived_at desc limit 6) z), '[]'::jsonb)) into j;
  if p_first then
    j := j || jsonb_build_object(
      'words', coalesce((select jsonb_object_agg(q.speciality_id, q.words) from (select w.speciality_id, jsonb_agg(w.reason order by w.rn) as words from (
          select x.speciality_id, min(btrim(x.reason)) as reason, row_number() over (partition by x.speciality_id order by count(*) desc, min(btrim(x.reason))) as rn from crm.opd_visit x
          where x.centre_id = p_centre and x.speciality_id is not null and nullif(btrim(x.reason), '') is not null and length(btrim(x.reason)) <= 40 and x.visit_date > v_day - 180 and x.deleted_at is null group by x.speciality_id, lower(btrim(x.reason)) having count(*) >= 3) w where w.rn <= 6 group by 1) q), '{}'::jsonb),
      'why', coalesce((select jsonb_agg(jsonb_build_object('code', r.code, 'name', r.name) order by r.display_order) from crm.choice_reason r where r.active and r.deleted_at is null), '[]'::jsonb));
  end if;
  select array_agg(distinct (b ->> 'pid')::uuid) into v_people from jsonb_array_elements((j -> 'booked') || (j -> 'done')) b;
  perform crm_private.log_list('check_in_desk', v_people, p_centre);
  return j;
end $fn$;

create or replace function crm_private.check_in_person(p_person uuid, p_centre uuid) returns jsonb language plpgsql security definer set search_path = '' as $fn$
declare p crm.person; v_day date := crm_private.today_ist(); t0 timestamptz := crm_private.today_ist()::timestamp at time zone 'Asia/Kolkata';
begin
  if p_centre is null or not crm_private.can('opd.manage', p_centre) then raise exception 'You are not allowed to check in patients at this centre' using errcode = 'insufficient_privilege'; end if;
  select * into p from crm.person where id = p_person and deleted_at is null and merged_into_id is null; if p.id is null then return null; end if;
  perform crm_private.log_list('check_in_person', array[p.id], p_centre);
  return jsonb_build_object('person', crm_private.person_head(p.id) || jsonb_build_object('mobile', p.mobile_masked),
    'here', coalesce((select jsonb_agg(jsonb_build_object('visit', x.id, 'token', x.token_no, 'doctor_id', x.consultant_id, 'doctor', c.full_name, 'status', x.status) order by x.arrived_at) from crm.opd_visit x left join crm.consultant c on c.id = x.consultant_id
      where x.person_id = p.id and x.centre_id = p_centre and x.visit_date = v_day and x.status not in ('left', 'cancelled') and x.deleted_at is null), '[]'::jsonb),
    'booked', coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'at', x.slot_start, 'doctor_id', x.consultant_id, 'doctor', c.full_name) order by x.slot_start) from crm.appointment x left join crm.consultant c on c.id = x.consultant_id left join crm.appointment_type ty on ty.id = x.appointment_type_id
      where x.person_id = p.id and x.centre_id = p_centre and x.status = 'booked' and x.deleted_at is null and x.slot_start >= t0 and x.slot_start < t0 + interval '30 days' and coalesce(ty.code, '') not in ('TELECONSULT', 'SECOND_OPINION')), '[]'::jsonb),
    'last_doctor', (select x.consultant_id from crm.opd_visit x where x.person_id = p.id and x.centre_id = p_centre and x.status <> 'cancelled' and x.deleted_at is null order by x.arrived_at desc limit 1),
    'brief', crm_private.visit_brief(p.id, null, null, null, now(), null), 'calls', crm_private.wants_to_talk(p.id, p_centre));
end $fn$;

create or replace function crm_private.check_in(p jsonb) returns jsonb language plpgsql security definer set search_path = '' as $fn$
declare v_app uuid := nullif(p ->> 'appointment_id', '')::uuid; v_id uuid; v_person uuid; v_reason text := left(nullif(btrim(coalesce(p ->> 'reason', '')), ''), 200);
begin
  if v_app is not null then
    v_id := crm_private.opd_check_in(v_app); select v.person_id into v_person from crm.opd_visit v where v.id = v_id;
    if nullif(p ->> 'age', '') is not null or nullif(p ->> 'gender', '') is not null then perform crm_private.person_basics(v_person, nullif(p ->> 'age', '')::int, p ->> 'gender'); end if;
    if v_reason is not null then update crm.opd_visit set reason = v_reason where id = v_id; end if;
  else
    v_id := (crm_private.opd_walk_in(p) ->> 'visit_id')::uuid;
  end if;
  return crm_private.token_card(v_id);
end $fn$;

-- The slip the patient takes along: the token card and the language of the patient.
create or replace function crm_private.token_slip(p_visit uuid) returns jsonb language plpgsql security definer set search_path = '' as $fn$
declare v crm.opd_visit;
begin
  select * into v from crm.opd_visit where id = p_visit and deleted_at is null and status <> 'cancelled';
  if v.id is null or not crm_private.can('opd.manage', v.centre_id) then return null; end if;
  perform crm_private.log_list('token_slip', array[v.person_id], v.centre_id);
  return (crm_private.token_card(v.id) - 'calls') || jsonb_build_object('language', (select p.preferred_language from crm.person p where p.id = v.person_id));
end $fn$;

create or replace function crm_private.check_in_undo(p_visit uuid) returns void language plpgsql security definer set search_path = '' as $fn$
declare v crm.opd_visit; t record;
begin
  select * into v from crm.opd_visit where id = p_visit and deleted_at is null for update;
  if v.id is null then raise exception 'Visit not found'; end if;
  if not crm_private.can('opd.manage', v.centre_id) then raise exception 'You are not allowed to do this at this centre' using errcode = 'insufficient_privilege'; end if;
  if v.status not in ('waiting', 'vitals_done') then raise exception 'The doctor has already seen this patient' using errcode = 'check_violation'; end if;
  if v.arrived_at < now() - interval '30 minutes' then raise exception 'It is too late to take that back' using errcode = 'check_violation'; end if;
  -- The cancelled visit lets go of the appointment, so that the right check-in can take it. Which one it was stays in the event.
  update crm.opd_visit set status = 'cancelled', appointment_id = null where id = v.id;
  update crm.appointment set status = 'booked' where id = v.appointment_id and status = 'arrived';
  for t in select k.id from crm.task k where k.subject_type = 'opd_visit' and k.subject_id = v.id and k.status = 'open' and k.deleted_at is null loop perform crm_private.finish_task(t.id, 'cancelled', 'The check-in was taken back', 'screen', null, null); end loop;
  perform crm_private.write_event('opd.visit.check_in_undone', v.centre_id, 'opd_visit', v.id, jsonb_build_object('visit_id', v.id, 'appointment_id', v.appointment_id, 'token_no', v.token_no), v.person_id, (select health1_id from crm.person where id = v.person_id), null, null, null, 'screen');
end $fn$;

-- A visit that was taken back (or where the patient left without being seen) does not make somebody the doctor's patient: the wrong doctor must not keep the patient's chart.
do $$ declare v text; n text; begin
  v := pg_get_functiondef('crm_private.own_patient_ids()'::regprocedure);
  if position('v.status <> ''cancelled''' in v) = 0 then
    n := replace(v, 'where v.consultant_id = me.c and v.deleted_at is null', 'where v.consultant_id = me.c and v.status <> ''cancelled'' and v.deleted_at is null');
    if n = v then raise exception 'own_patient_ids is not what this migration expects'; end if; execute n;
  end if;
  v := pg_get_functiondef('crm_private.is_own_patient(uuid)'::regprocedure);
  if position('v.status <> ''cancelled''' in v) = 0 then
    n := replace(v, 'and v.consultant_id = crm_private.own_consultant_id() and v.deleted_at is null', 'and v.consultant_id = crm_private.own_consultant_id() and v.status <> ''cancelled'' and v.deleted_at is null');
    if n = v then raise exception 'is_own_patient is not what this migration expects'; end if; execute n;
  end if;
end $$;

-- A new patient's language is asked at the desk: messages and the leaflets go out in it.
do $$ declare v text := pg_get_functiondef('crm_private.opd_walk_in(jsonb)'::regprocedure); n text; begin
  if position('''language''' in v) = 0 then
    n := replace(v, $a$'city', p ->> 'city',$a$, $b$'city', p ->> 'city', 'language', p ->> 'language',$b$);
    if n = v then raise exception 'opd_walk_in is not what this migration expects'; end if; execute n;
  end if;
end $$;

create or replace function crm.check_in_desk(p_centre uuid, p_first boolean default false) returns jsonb language sql set search_path = '' as $$ select crm_private.check_in_desk(p_centre, p_first) $$;
create or replace function crm.check_in_person(p_person uuid, p_centre uuid) returns jsonb language sql set search_path = '' as $$ select crm_private.check_in_person(p_person, p_centre) $$;
create or replace function crm.check_in(p jsonb) returns jsonb language sql set search_path = '' as $$ select crm_private.check_in(p) $$;
create or replace function crm.check_in_undo(p_visit uuid) returns void language sql set search_path = '' as $$ select crm_private.check_in_undo(p_visit) $$;
create or replace function crm.token_slip(p_visit uuid) returns jsonb language sql set search_path = '' as $$ select crm_private.token_slip(p_visit) $$;
revoke all on function crm_private.wants_to_talk(uuid, uuid, timestamptz), crm_private.token_card(uuid), crm_private.check_in_desk(uuid, boolean), crm_private.check_in_person(uuid, uuid), crm_private.check_in(jsonb), crm_private.check_in_undo(uuid), crm_private.token_slip(uuid),
  crm.check_in_desk(uuid, boolean), crm.check_in_person(uuid, uuid), crm.check_in(jsonb), crm.check_in_undo(uuid), crm.token_slip(uuid) from public, anon;
grant execute on function crm_private.check_in_desk(uuid, boolean), crm_private.check_in_person(uuid, uuid), crm_private.check_in(jsonb), crm_private.check_in_undo(uuid), crm_private.token_slip(uuid),
  crm.check_in_desk(uuid, boolean), crm.check_in_person(uuid, uuid), crm.check_in(jsonb), crm.check_in_undo(uuid), crm.token_slip(uuid) to authenticated, service_role;
