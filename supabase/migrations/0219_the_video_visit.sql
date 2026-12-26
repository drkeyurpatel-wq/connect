-- 0219: a video visit is a visit, from the link to the advice.
-- A fault: the patient could join the call, but the doctor had no button to join it and no place to write the advice. No OPD visit was ever made for a video visit, so tests and operations advised by video were lost, and at nine in the evening the booking became "did not come": the call centre phoned a patient who had just spoken with the doctor.
-- Now: the doctor (or the desk, for a doctor who does not use the app) starts the call. That makes the OPD visit, without a token on the wall, and the advice is written and followed up like any other. "Not in the call" gives the booking back. Whoever was in the call and was not written down is asked about in the evening.
-- Also closed here: a call link that nobody had made (a task for the front desk, the day before); the patient's link died when the visit was moved, and shut one hour after the time although doctors run late, or as soon as the doctor had come in first; a patient who comes in person for a second opinion could not be checked in at the desk ("On video").
-- Safe to run twice. Run it again after every file that writes one of the functions below. Rollback: run those files again; the two columns may stay.

alter table crm.opd_visit add column if not exists video boolean not null default false;
comment on column crm.opd_visit.video is 'A visit by video: the patient is not in the house. The token number is not shown.';
alter table crm.teleconsult add column if not exists missed_at timestamptz;
comment on column crm.teleconsult.missed_at is 'The doctor was in the call and the patient was not.';

-- The front desk makes the link: half an hour before the visit at the latest, and on the day before for tomorrow.
insert into crm.sla_policy (code, name, target_minutes, warn_percent) select 'VIDEO_LINK_4H', 'Make the link for the video visit', 240, 75 where not exists (select 1 from crm.sla_policy where code = 'VIDEO_LINK_4H');
insert into crm.task_type (code, name, owner_role_id, sla_policy_id, active, display_order, stop_code, needs_outcome, show_at_once, with_patient, stops_at_death)
select 'VIDEO_LINK', 'Make the link for the video visit', r.id, s.id, true, 0, 'appointment', true, false, false, true from crm.role r, crm.sla_policy s
where r.code = 'front_desk' and s.code = 'VIDEO_LINK_4H' and not exists (select 1 from crm.task_type x where x.code = 'VIDEO_LINK');

-- A second opinion may be given in the house or by video: it is by video once it has a call link.
create or replace function crm_private.is_video(p_appointment uuid, p_type text)
returns boolean language sql stable security definer set search_path to '' as $function$
  select p_type = 'TELECONSULT' or (p_type = 'SECOND_OPINION' and exists (select 1 from crm.teleconsult t where t.appointment_id = p_appointment and t.deleted_at is null))
$function$;

-- What is known about the call of a booking: null without a link.
create or replace function crm_private.video_state(p_appointment uuid)
returns jsonb language sql stable security definer set search_path to '' as $function$
  select jsonb_build_object('made_at', t.created_at, 'joined_at', case when t.patient_joined_at > coalesce(t.missed_at, '-infinity') then t.patient_joined_at end, 'missed_at', t.missed_at)
  from crm.teleconsult t where t.appointment_id = p_appointment and t.deleted_at is null
$function$;

-- The visit behind a video call. `p_now`: the doctor is in the call; otherwise the patient was, and nobody has written down more.
create or replace function crm_private.video_visit_open(a crm.appointment, p_now boolean)
returns uuid language plpgsql security definer set search_path to '' as $function$
declare v_id uuid; v_joined timestamptz := (crm_private.video_state(a.id) ->> 'joined_at')::timestamptz;
begin
  v_id := crm_private.opd_new_visit(a.centre_id, a.person_id, a.id, a.lead_id, a.consultant_id, false, null);
  update crm.opd_visit set video = true, status = case when p_now then 'in_consult' else 'waiting' end, called_at = case when p_now then now() end, arrived_at = case when p_now then arrived_at else coalesce(v_joined, arrived_at) end where id = v_id;
  update crm.appointment set status = 'arrived' where id = a.id;
  update crm.notification set status = 'cancelled' where status = 'queued' and payload ->> 'appointment_id' = a.id::text;
  return v_id;
end $function$;

create or replace function crm_private.video_start(p_appointment uuid)
returns jsonb language plpgsql security definer set search_path to '' as $function$
declare a crm.appointment; v crm.opd_visit; v_code text; v_own uuid := crm_private.own_consultant_id(); v_id uuid;
begin
  select * into a from crm.appointment where id = p_appointment and deleted_at is null for update;
  if a.id is null then raise exception 'Appointment not found'; end if;
  if not (case when v_own is not null then a.consultant_id = v_own and crm_private.can('opd.outcome', a.centre_id) else crm_private.can('opd.manage', a.centre_id) end) then
    raise exception 'You are not allowed to do this at this centre' using errcode = 'insufficient_privilege'; end if;
  select code into v_code from crm.appointment_type where id = a.appointment_type_id;
  if not coalesce(crm_private.is_video(a.id, v_code), false) then raise exception 'This is not a video visit' using errcode = 'check_violation'; end if;
  select * into v from crm.opd_visit where appointment_id = a.id and deleted_at is null;
  if v.id is not null and v.video and v.status in ('waiting', 'vitals_done', 'in_consult') then
    v_id := v.id; -- The doctor comes back into the call.
    if v.status <> 'in_consult' then perform crm_private.opd_step(v.id, 'called_in'); end if;
  else
    if a.status <> 'booked' then raise exception 'This appointment is already checked in, cancelled or closed' using errcode = 'check_violation'; end if;
    if (a.slot_start at time zone 'Asia/Kolkata')::date <> crm_private.today_ist() then raise exception 'This appointment is not for today' using errcode = 'check_violation'; end if;
    if now() < a.slot_start - interval '15 minutes' then raise exception 'The video call opens 15 minutes before the time' using errcode = 'check_violation'; end if;
    v_id := crm_private.video_visit_open(a, true);
    perform crm_private.write_event('opd.visit.called_in', a.centre_id, 'opd_visit', v_id, jsonb_build_object('visit_id', v_id, 'appointment_id', a.id, 'video', true),
      a.person_id, (select health1_id from crm.person where id = a.person_id), null, null, null, 'screen', null, null, a.speciality_id, a.consultant_id);
  end if;
  return jsonb_build_object('visit', v_id, 'url', case when v_own = a.consultant_id then (select t.video_url from crm.teleconsult t where t.appointment_id = a.id and t.deleted_at is null) end);
end $function$;

create or replace function crm.video_start(p_appointment uuid) returns jsonb language sql set search_path to '' as $function$ select crm_private.video_start(p_appointment) $function$;

-- The booking stands again: nobody was in the call, or it was opened by mistake.
create or replace function crm_private.video_take_back(v crm.opd_visit, p_missed boolean)
returns void language plpgsql security definer set search_path to '' as $function$
declare k record;
begin
  update crm.opd_visit set status = 'cancelled', left_at = now(), appointment_id = null where id = v.id;
  update crm.appointment set status = 'booked' where id = v.appointment_id and status = 'arrived';
  if p_missed then update crm.teleconsult set missed_at = now() where appointment_id = v.appointment_id and deleted_at is null; end if;
  for k in select t.id from crm.task t where t.subject_type = 'opd_visit' and t.subject_id = v.id and t.status = 'open' and t.deleted_at is null loop perform crm_private.finish_task(k.id, 'cancelled', 'The video call did not take place', 'screen', null, null); end loop;
end $function$;

-- Asks the front desk for the link when the visit is today or tomorrow and has none; takes the question back when it is not needed any more.
create or replace function crm_private.video_link_due(p_appointment uuid)
returns boolean language plpgsql security definer set search_path to '' as $function$
declare a crm.appointment; v_code text; v_day date;
begin
  select * into a from crm.appointment where id = p_appointment;
  select code into v_code from crm.appointment_type where id = a.appointment_type_id;
  if a.id is null or v_code is distinct from 'TELECONSULT' then return false; end if;
  v_day := (a.slot_start at time zone 'Asia/Kolkata')::date;
  if a.deleted_at is null and a.status = 'booked' and not a.is_training and a.slot_start > now() and v_day <= crm_private.today_ist() + 1 and crm_private.video_state(a.id) is null then
    return crm_private.new_task('VIDEO_LINK', a.centre_id, a.person_id, 'appointment', a.id, null, null, null,
      case when v_day = crm_private.today_ist() then greatest(5, floor(extract(epoch from a.slot_start - now()) / 60)::int - 30) else 240 end) is not null;
  end if;
  perform crm_private.close_tasks('VIDEO_LINK', 'appointment', a.id, case when crm_private.video_state(a.id) is null then 'cancelled' else 'done' end, case when crm_private.video_state(a.id) is null then 'The link is not needed now' else 'The link is made' end);
  return false;
end $function$;

-- Why a video visit has to be booked again, in the words of the list. Null for every other visit.
create or replace function crm_private.video_missed_title(a crm.appointment)
returns text language sql stable security definer set search_path to '' as $function$
  select case when not coalesce(crm_private.is_video(a.id, t.code), false) then null when crm_private.video_state(a.id) is null then 'The video visit had no call link: call and give a new time' else 'Was not in the video call: call and give a new time' end
  from (select (select y.code from crm.appointment_type y where y.id = a.appointment_type_id) as code) t
$function$;

-- The patient's own link: from 15 minutes before the time, until three hours after it, and for as long as the visit goes on. It follows the booking when that is moved.
create or replace function crm_private.video_open_now(a crm.appointment)
returns boolean language sql stable security definer set search_path to '' as $function$
  select (a.status = 'booked' and now() between a.slot_start - interval '15 minutes' and a.slot_start + interval '3 hours')
      or (a.status = 'arrived' and exists (select 1 from crm.opd_visit v where v.appointment_id = a.id and v.video and v.status in ('waiting', 'vitals_done', 'in_consult') and v.deleted_at is null and v.visit_date = crm_private.today_ist()))
$function$;

create or replace function crm_private.api_teleconsult_page(p_token text)
returns jsonb language plpgsql security definer set search_path to '' as $function$
declare t crm.teleconsult; a crm.appointment;
begin
  if p_token is null or p_token !~ '^[0-9a-f]{36}$' then return null; end if;
  select * into t from crm.teleconsult where token_hash = encode(extensions.digest(p_token, 'sha256'), 'hex') and deleted_at is null and link_revoked_at is null;
  select * into a from crm.appointment where id = t.appointment_id;
  if t.id is null or a.id is null or greatest(t.link_expires_at, a.slot_end + interval '1 day') < now() then return null; end if;
  return jsonb_build_object(
    'name', (select split_part(full_name, ' ', 1) from crm.person where id = t.person_id),
    'language', coalesce((select preferred_language from crm.person where id = t.person_id), 'en'),
    'doctor', (select full_name from crm.consultant where id = a.consultant_id),
    'centre', crm_private.centre_in(a.centre_id, (select preferred_language from crm.person where id = t.person_id)),
    'slot_start', a.slot_start, 'status', a.status, 'can_join', a.deleted_at is null and crm_private.video_open_now(a),
    'too_early', a.status = 'booked' and now() < a.slot_start - interval '15 minutes');
end $function$;

create or replace function crm_private.api_teleconsult_join(p_token text)
returns text language plpgsql security definer set search_path to '' as $function$
declare t crm.teleconsult; a crm.appointment;
begin
  if p_token is null or p_token !~ '^[0-9a-f]{36}$' then return null; end if;
  select * into t from crm.teleconsult where token_hash = encode(extensions.digest(p_token, 'sha256'), 'hex') and deleted_at is null and link_revoked_at is null;
  select * into a from crm.appointment where id = t.appointment_id and deleted_at is null;
  if t.id is null or a.id is null or greatest(t.link_expires_at, a.slot_end + interval '1 day') < now() or not crm_private.video_open_now(a) then return null; end if;
  -- The first time, and again after the doctor has found nobody there.
  if t.patient_joined_at is null or t.patient_joined_at <= t.missed_at then
    update crm.teleconsult set patient_joined_at = now() where id = t.id;
    perform crm_private.write_event('teleconsult.patient_joined', t.centre_id, 'appointment', a.id, jsonb_build_object('appointment_id', a.id),
      t.person_id, (select health1_id from crm.person where id = t.person_id), null, null, null, 'patient-link', 'patient');
  end if;
  return t.video_url;
end $function$;

-- A link that does not work can be changed while the visit goes on. Without a new call link the patient gets a new link to the same call: the one from before is shown only once and cannot be sent again.
select crm_private.put_in('crm_private.teleconsult_set(uuid,text)', 'video_open_now', array[
  $a$  if v_url !~ $a$, $b$  if v_url = '' then v_url := coalesce((select t.video_url from crm.teleconsult t where t.appointment_id = a.id and t.deleted_at is null), ''); end if;
  if v_url !~ $b$,
  $a$  if a.status <> 'booked' then raise exception$a$, $b$  if a.status <> 'booked' and not (a.status = 'arrived' and crm_private.video_open_now(a)) then raise exception$b$,
  $a$  return v_token;$a$, $b$  perform crm_private.video_link_due(a.id);
  return v_token;$b$]);

create or replace function crm_private.coming_page(p_appointment uuid)
returns jsonb language plpgsql security definer set search_path to '' as $function$
declare a crm.appointment; v_own uuid := crm_private.own_consultant_id(); v_video boolean; v_state jsonb; v_open boolean;
begin
  select * into a from crm.appointment where id = p_appointment and deleted_at is null;
  if a.id is null or not crm_private.can('appointment.view', a.centre_id) or not crm_private.can('opd.view', a.centre_id) or (v_own is not null and a.consultant_id is distinct from v_own) then return null; end if;
  if not exists (select 1 from crm.person p where p.id = a.person_id and p.deleted_at is null) then return null; end if;
  perform crm_private.log_list('coming_visit', array[a.person_id], a.centre_id);
  v_video := coalesce(crm_private.is_video(a.id, (select t.code from crm.appointment_type t where t.id = a.appointment_type_id)), false);
  v_open := v_video and a.status = 'booked' and (a.slot_start at time zone 'Asia/Kolkata')::date = crm_private.today_ist() and now() >= a.slot_start - interval '15 minutes';
  if v_video then v_state := crm_private.video_state(a.id); end if;
  return jsonb_build_object('appointment', jsonb_build_object('id', a.id, 'at', a.slot_start, 'status', a.status, 'confirmed', a.confirmed_at is not null, 'doctor', (select c.full_name from crm.consultant c where c.id = a.consultant_id), 'video', v_video),
    'call', case when v_video then coalesce(v_state, '{}'::jsonb) || jsonb_build_object('opens_at', a.slot_start - interval '15 minutes', 'open', v_open,
      'url', case when v_open and a.consultant_id = v_own then (select t.video_url from crm.teleconsult t where t.appointment_id = a.id and t.deleted_at is null) end,
      'phone', case when (v_state is null or v_state ->> 'missed_at' is not null) and crm_private.can('contact.view', a.centre_id) then crm_private.mobiles_of(a.person_id) ->> 0 end,
      'may', case when v_own is not null then a.consultant_id = v_own and crm_private.can('opd.outcome', a.centre_id) else crm_private.can('opd.manage', a.centre_id) end) end,
    'person', crm_private.person_head(a.person_id), 'brief', crm_private.visit_brief(a.person_id, a.consultant_id, a.id, a.lead_id, now(), null));
end $function$;

-- The steps of a visit.
select crm_private.put_in('crm_private.opd_step(uuid,text)', 'video_take_back', array[
  $a$  elsif p_step = 'called_again' and v.status = 'in_consult' and v.outcome_id is null then$a$, $b$  elsif p_step = 'called_again' and v.status = 'in_consult' and v.outcome_id is null and not v.video then$b$,
  $a$  elsif p_step = 'not_here' and v.status = 'in_consult' and v.outcome_id is null then$a$, $b$  elsif p_step = 'not_here' and v.video and v.status = 'in_consult' and v.outcome_id is null then
    -- Nobody in the call: the booking stands again, so that the desk can phone and the doctor can start once more.
    perform crm_private.video_take_back(v, true); v_more := jsonb_build_object('video', true, 'appointment_id', v.appointment_id);
  elsif p_step = 'not_here' and v.status = 'in_consult' and v.outcome_id is null then$b$,
  -- The patient was in the call and the doctor was not: nobody waited in the house, and the words say so.
  $a$    v_min := case when v.visit_date = crm_private.today_ist() then$a$, $b$    v_min := case when v.visit_date = crm_private.today_ist() and not v.video then$b$,
  $a$'The patient left without seeing the doctor', 'screen'$a$, $b$case when v.video then 'The doctor was not in the video call' else 'The patient left without seeing the doctor' end, 'screen'$b$,
  $a$      'Left without having seen the doctor' || case$a$, $b$      case when v.video then 'The doctor was not in the video call' else 'Left without having seen the doctor' end || case$b$,
  $a$'Left without seeing the doctor: call and give a new time', null$a$, $b$case when v.video then 'The doctor was not in the video call: call and give a new time' else 'Left without seeing the doctor: call and give a new time' end, null$b$,
  $a$jsonb_build_object('waited_minutes', v_min, 'followup_task_id', v_due)$a$, $b$jsonb_build_object('waited_minutes', v_min, 'followup_task_id', v_due, 'video', case when v.video then true end)$b$]);
select crm_private.put_in('crm_private.opd_undo(uuid)', 'video_take_back', array[
  $a$  if v.status = 'in_consult' and v.called_at > now() - interval '10 minutes' then$a$, $b$  if v.video and v.status = 'in_consult' and v.outcome_id is null and v.called_at > now() - interval '10 minutes' then
    perform crm_private.video_take_back(v, false); v_to := 'booked';
  elsif v.status = 'in_consult' and v.called_at > now() - interval '10 minutes' then$b$]);

-- The evening: who was in the call has not "not come".
select crm_private.put_in('crm_private.day_end()', 'video_visit_open', array[
  $a$  for a in select x.* from crm.appointment x where x.status = 'booked'$a$, $b$  for a in select x.* from crm.appointment x join crm.teleconsult y on y.appointment_id = x.id and y.deleted_at is null and y.patient_joined_at > coalesce(y.missed_at, '-infinity')
      where x.status = 'booked' and x.deleted_at is null and x.slot_start < now() - interval '1 hour' order by x.slot_start limit 500 for update of x skip locked loop
    if exists (select 1 from crm.opd_visit z where z.person_id = a.person_id and z.consultant_id = a.consultant_id and z.visit_date = crm_private.today_ist() and z.status <> 'cancelled' and z.deleted_at is null) then
      update crm.appointment set status = 'completed' where id = a.id; -- Came to the house after all.
    else perform crm_private.video_visit_open(a, false); end if;
  end loop;
  for a in select x.* from crm.appointment x where x.status = 'booked'$b$,
  $a$    update crm.task set due_at = v_due, warn_at = v_due - interval '1 hour', missed_at = null where id = v_t;
    perform crm_private.close_tasks('APPT_CONFIRM', 'appointment', a.id, 'cancelled', 'The patient did not come');$a$, $b$    update crm.task set due_at = v_due, warn_at = v_due - interval '1 hour', missed_at = null, title = coalesce(crm_private.video_missed_title(a), title) where id = v_t;
    perform crm_private.close_tasks('APPT_CONFIRM', 'appointment', a.id, 'cancelled', 'The patient did not come');
    perform crm_private.close_tasks('VIDEO_LINK', 'appointment', a.id, 'cancelled', 'The link is not needed now');$b$,
  $a$case when v.called_at is null then 'Checked in but never marked as seen: fill in what happened'$a$, $b$case when v.called_at is null and v.video then 'The patient was in the video call: fill in what happened' when v.called_at is null then 'Checked in but never marked as seen: fill in what happened'$b$]);

-- The link is asked for as soon as the visit is booked or moved to today or tomorrow, and every hour for tomorrow.
select crm_private.put_in('crm_private.event_loops()', 'video_link_due', array[
  $a$      perform crm_private.booking_settles(new.subject_id);$a$, $b$      perform crm_private.booking_settles(new.subject_id);
      perform crm_private.video_link_due(new.subject_id);$b$,
  $a$    elsif new.name = 'appointment.cancelled' then$a$, $b$    elsif new.name = 'appointment.cancelled' then
      perform crm_private.video_link_due(new.subject_id);$b$,
  $a$    elsif new.name = 'appointment.rescheduled' then$a$, $b$    elsif new.name = 'appointment.rescheduled' then
      perform crm_private.video_link_due(new.subject_id);$b$,
  $a$      perform crm_private.close_tasks('APPT_CONFIRM', 'appointment', nullif(new.payload ->> 'appointment_id', '')::uuid, 'done', 'The patient came');$a$, $b$      perform crm_private.close_tasks('APPT_CONFIRM', 'appointment', nullif(new.payload ->> 'appointment_id', '')::uuid, 'done', 'The patient came');
      perform crm_private.close_tasks('VIDEO_LINK', 'appointment', nullif(new.payload ->> 'appointment_id', '')::uuid, 'cancelled', 'The link is not needed now');$b$]);
select crm_private.put_in('crm_private.day_before_calls()', 'video_link_due', array[
  $a$  for r in select k.id, k.centre_id, k.person_id from crm.admission_case k$a$, $b$  for r in select x.id from crm.appointment x join crm.appointment_type y on y.id = x.appointment_type_id and y.code = 'TELECONSULT'
           where x.deleted_at is null and x.status = 'booked' and not x.is_training and x.slot_start > now() and x.slot_start < v_t2 and not exists (select 1 from crm.teleconsult t where t.appointment_id = x.id and t.deleted_at is null) loop
    perform crm_private.video_link_due(r.id);
  end loop;
  for r in select t.subject_id from crm.task t join crm.task_type y on y.id = t.task_type_id and y.code = 'VIDEO_LINK' where t.subject_type = 'appointment' and t.status = 'open' and t.deleted_at is null loop
    perform crm_private.video_link_due(r.subject_id);
  end loop;
  for r in select k.id, k.centre_id, k.person_id from crm.admission_case k$b$]);

-- What the screens are told.
select crm_private.put_in('crm_private.doctor_day()', 'crm_private.is_video', array[
  $a$'token', x.token_no, 'status', x.status, 'since'$a$, $b$'token', x.token_no, 'video', x.video, 'status', x.status, 'since'$b$,
  $a$'token', x.token_no, 'outcome', o.name, 'left_at'$a$, $b$'token', x.token_no, 'video', x.video, 'outcome', o.name, 'left_at'$b$,
  $a$'type_code', ty.code, 'confirmed', a.confirmed_at is not null$a$, $b$'type_code', ty.code, 'video', coalesce(crm_private.is_video(a.id, ty.code), false), 'call', crm_private.video_state(a.id), 'confirmed', a.confirmed_at is not null$b$]);
select crm_private.put_in('crm_private.opd_page(uuid)', 'call_url', array[
  $a$'token', v.token_no, 'status', v.status, 'day'$a$, $b$'token', v.token_no, 'video', v.video, 'appointment_id', case when v.video then v.appointment_id end, 'call_url', case when v.video and v.consultant_id = v_own and v.visit_date = crm_private.today_ist() and v.status in ('waiting', 'vitals_done', 'in_consult') then (select t.video_url from crm.teleconsult t where t.appointment_id = v.appointment_id and t.deleted_at is null) end, 'status', v.status, 'day'$b$]);
select crm_private.put_in('crm_private.opd_flow(uuid)', 'crm_private.is_video', array[
  $a$'token', v.token_no, 'name', v.full_name$a$, $b$'token', v.token_no, 'video', nullif(v.video, false), 'name', v.full_name$b$,
  $a$'video', a.type_code in ('TELECONSULT', 'SECOND_OPINION')$a$, $b$'video', coalesce(crm_private.is_video(a.id, a.type_code), false), 'call', crm_private.video_state(a.id)$b$,
  $a$'token', u.token_no, 'doctor', d.full_name, 'at', u.unseen_at$a$, $b$'token', u.token_no, 'video', nullif(u.video, false), 'doctor', d.full_name, 'at', u.unseen_at$b$]);
-- The history of the patient, the lists and the calls say "video": nobody takes it later for a visit in which the patient was examined.
select crm_private.put_in('crm_private.chart_log(uuid,integer)', 'video_visit', array[
  $a$case a.status when 'no_show' then 'missed' else 'appt_cancelled' end$a$, $b$case when a.status <> 'no_show' then 'appt_cancelled' when crm_private.is_video(a.id, (select y.code from crm.appointment_type y where y.id = a.appointment_type_id)) then 'video_missed' else 'missed' end$b$,
  $a$select v.arrived_at, 'visit', 'visits'$a$, $b$select v.arrived_at, case when v.video then 'video_visit' else 'visit' end, 'visits'$b$,
  $a$select v.unseen_at, 'unseen', 'visits'$a$, $b$select v.unseen_at, case when v.video then 'video_unseen' else 'unseen' end, 'visits'$b$]);
select crm_private.put_in('crm_private.chart(uuid)', 'not z.video', array[
  $a$z.visit_date = v_today and z.status in ('waiting', 'vitals_done', 'in_consult', 'consult_done') limit 1$a$, $b$z.visit_date = v_today and not z.video and z.status in ('waiting', 'vitals_done', 'in_consult', 'consult_done') limit 1$b$]);
select crm_private.put_in('crm_private.task_detail(text,text,uuid,uuid,text)', 'o.video', array[
  $a$select 'Token ' || o.token_no || coalesce(', ' || c.full_name, '') into v$a$, $b$select case when o.video then 'Video visit' else 'Token ' || o.token_no || coalesce(', ' || c.full_name, '') end into v$b$]);
select crm_private.put_in('crm_private.leak_items(uuid[],date,date,text)', 'u.video', array[
  $a$case when exists (select 1 from crm.opd_visit u where u.id = f.opd_visit_id and u.unseen_at is not null) then 'Left without being seen'$a$, $b$case when exists (select 1 from crm.opd_visit u where u.id = f.opd_visit_id and u.unseen_at is not null and u.video) then 'The doctor was not in the video call' when exists (select 1 from crm.opd_visit u where u.id = f.opd_visit_id and u.unseen_at is not null) then 'Left without being seen'$b$]);
select crm_private.put_in('crm_private.call_card(uuid)', ':UNSEEN_VIDEO', array[
  $a$case when exists (select 1 from crm.opd_visit u where u.id = f.opd_visit_id and u.unseen_at is not null) then v_code || ':UNSEEN' end]$a$, $b$(select v_code || case when u.video then ':UNSEEN_VIDEO' else ':UNSEEN' end from crm.opd_visit u where u.id = f.opd_visit_id and u.unseen_at is not null)]$b$,
  $a$order by ((v_code || ':UNSEEN') = any (s.task_codes)) is true desc,$a$, $b$order by (array[v_code || ':UNSEEN', v_code || ':UNSEEN_VIDEO'] && s.task_codes) is true desc,$b$]);
insert into crm.kb_article (kind, desk, situation, title, body, task_codes, display_order)
select 'script', (select a.desk from crm.kb_article a where 'VISIT_BOOK' = any (a.task_codes) and a.deleted_at is null order by a.display_order limit 1), 'A patient waited in the video call and the doctor did not come', 'The doctor was not in the video call: say sorry and give a time', E'Say: "Namaste, I am <your name> from Health1 Hospital. You waited for Dr <doctor''s name> on the video call, and the doctor could not come. I am sorry."\nListen. If the patient feels worse or has pain in the chest, trouble breathing or a bleeding: tell them to come to emergency now, and tell the doctor.\nGive a fixed time tomorrow or the next day, by video or in the hospital, whatever the patient likes.\nBy video: the front desk sends a new link. Say that the old one does not work any more.\nIf they went to another hospital, write down why.', array['VISIT_BOOK:UNSEEN_VIDEO'], 21
where not exists (select 1 from crm.kb_article a where 'VISIT_BOOK:UNSEEN_VIDEO' = any (a.task_codes) and a.deleted_at is null);
select crm_private.put_in('crm_private.side_more(crm.line_row)', 'crm_private.is_video', array[
  $a$'video', ty.code in ('TELECONSULT', 'SECOND_OPINION'), 'can', crm_private.can('opd.manage', c)$a$, $b$'video', coalesce(crm_private.is_video(a.id, ty.code), false), 'status', a.status, 'call', case when ty.code in ('TELECONSULT', 'SECOND_OPINION') then crm_private.video_state(a.id) end, 'opens_at', a.slot_start - interval '15 minutes', 'can_link', a.status = 'booked' and v_own is null and crm_private.can('appointment.manage', c),
      'phone', case when crm_private.can('contact.view', c) then crm_private.mobiles_of(a.person_id) ->> 0 end, 'language', (select p.preferred_language from crm.person p where p.id = a.person_id), 'can', crm_private.can('opd.manage', c)$b$,
  $a$'token', x.token_no, 'arrived', x.arrived_at$a$, $b$'token', x.token_no, 'video', x.video, 'arrived', x.arrived_at$b$]);
select crm_private.put_in('crm_private.check_in_desk(uuid,boolean)', 'crm_private.is_video', array[
  $a$'video', coalesce(ty.code, '') in ('TELECONSULT', 'SECOND_OPINION')$a$, $b$'video', coalesce(crm_private.is_video(x.id, ty.code), false)$b$,
  $a$and x.created_by = v_me and x.deleted_at is null and x.status <> 'cancelled' order by$a$, $b$and x.created_by = v_me and x.deleted_at is null and x.status <> 'cancelled' and not x.video order by$b$]);
-- Whoever stands at the desk has come, also with a booking by video.
select crm_private.put_in('crm_private.check_in_person(uuid,uuid)', 'crm_private.is_video', array[
  $a$'doctor_id', x.consultant_id, 'doctor', c.full_name) order by x.slot_start)$a$, $b$'doctor_id', x.consultant_id, 'doctor', c.full_name, 'video', coalesce(crm_private.is_video(x.id, ty.code), false)) order by x.slot_start)$b$,
  $a$ and coalesce(ty.code, '') not in ('TELECONSULT', 'SECOND_OPINION')$a$, $b$$b$]);
select crm_private.put_in('crm_private.appointment_page(uuid)', 'crm_private.video_state', array[
  $a$t.subject_id = a.id and t.status = 'open' and t.deleted_at is null order by t.due_at limit 1)$a$, $b$t.subject_id = a.id and t.status = 'open' and t.deleted_at is null and tt.code <> 'VIDEO_LINK' order by t.due_at limit 1)$b$,
  -- Who came to the hospital after all had no video visit.
  $a$'tele', case when v_type.code in ('TELECONSULT', 'SECOND_OPINION') then $a$, $b$'tele', case when v_type.code in ('TELECONSULT', 'SECOND_OPINION') and not exists (select 1 from crm.opd_visit v where v.appointment_id = a.id and not v.video and v.status <> 'cancelled' and v.deleted_at is null) then $b$,
  $a$coalesce((select jsonb_build_object('made_at', x.created_at, 'joined_at', x.patient_joined_at) from crm.teleconsult x where x.appointment_id = a.id and x.deleted_at is null order by x.created_at desc limit 1), '{}'::jsonb) end$a$,
  $b$coalesce(crm_private.video_state(a.id), '{}'::jsonb) || jsonb_build_object('video', crm_private.is_video(a.id, v_type.code), 'opens_at', a.slot_start - interval '15 minutes', 'mine', a.consultant_id = v_own) end$b$]);

-- A patient on the screen of the doctor is not in the house: no token on the wall, no place, no wait.
select crm_private.put_in('crm_private.wall_data(text,uuid,uuid[],uuid[])', 'not x.video', array[
  $a$and x.status in ('waiting', 'vitals_done', 'in_consult') and (p_doctors$a$, $b$and x.status in ('waiting', 'vitals_done', 'in_consult') and not x.video and (p_doctors$b$]);
select crm_private.put_in('crm_private.here_now(uuid[])', 'not v.video', array[
  $a$and v.status not in ('left', 'cancelled') and v.deleted_at is null and v.centre_id = any (p_centres)$a$, $b$and v.status not in ('left', 'cancelled') and not v.video and v.deleted_at is null and v.centre_id = any (p_centres)$b$]);
select crm_private.put_in('crm_private.ticket_of(uuid)', 'not v.video', array[
  $a$and v.status not in ('left', 'cancelled') and v.deleted_at is null order by v.arrived_at desc limit 1)$a$, $b$and v.status not in ('left', 'cancelled') and not v.video and v.deleted_at is null order by v.arrived_at desc limit 1)$b$]);
select crm_private.put_in('crm_private.patient_aside(uuid,uuid)', 'not v.video', array[
  $a$(select v.token_no from crm.opd_visit v where v.id = l.subject_id)$a$, $b$(select v.token_no from crm.opd_visit v where v.id = l.subject_id and not v.video)$b$]);
select crm_private.put_in('crm_private.watch_now(uuid[])', 'not o.video', array[
  $a$and o.status in ('waiting', 'vitals_done') and o.missed_call_at is null and o.deleted_at is null and not o.is_training and o.arrived_at <$a$, $b$and o.status in ('waiting', 'vitals_done') and not o.video and o.missed_call_at is null and o.deleted_at is null and not o.is_training and o.arrived_at <$b$]);

revoke all on function crm_private.is_video(uuid, text), crm_private.video_state(uuid), crm_private.video_visit_open(crm.appointment, boolean), crm_private.video_take_back(crm.opd_visit, boolean), crm_private.video_link_due(uuid), crm_private.video_missed_title(crm.appointment), crm_private.video_open_now(crm.appointment) from public, anon, authenticated;
revoke all on function crm_private.video_start(uuid), crm.video_start(uuid) from public, anon;
grant execute on function crm_private.video_start(uuid), crm.video_start(uuid) to authenticated, service_role;
grant execute on function crm_private.is_video(uuid, text), crm_private.video_state(uuid), crm_private.video_visit_open(crm.appointment, boolean), crm_private.video_take_back(crm.opd_visit, boolean), crm_private.video_link_due(uuid), crm_private.video_missed_title(crm.appointment), crm_private.video_open_now(crm.appointment) to service_role;
notify pgrst, 'reload schema';
