-- 0142: steps that did nothing without anybody noticing.
--   1. A booking made from any screen closes what was waiting for it: the call after a missed appointment, and the return visit or referral
--      that was still to be booked. This step failed silently since 0110 (a name the database could read in two ways), so the patient was called
--      again although the visit was booked. Now the call after a missed appointment closes only for the same doctor or speciality: a visit to
--      another doctor does not replace the one that was missed.
--   2. A patient who rang and was not picked up gets a call whose answers can be saved, also when the enquiry is closed or there never was one.
--   3. The note on finished work about a test says what happened in words ("Report is ready") and not in codes.
--   4. The page of a referring doctor may read when a link was taken away; without that right it always said "No link working now".
-- Found by a check of all functions (docs/LOCAL_TEST_COPY.md) and by tests/work.test.ts.
-- Touches nothing in public. Rollback: put back event_loops from 0110, call_import from 0030, call_card and call_save from 0113 (create or replace);
-- order_next_task from 0109;
-- revoke select (deleted_at) on crm.referrer_link from authenticated.

-- 1. What a booking or an arrival settles ----------------------------------------------------------------------------------------------------------------

/* The call after a missed appointment is over when the patient has a new visit with the same doctor or the same speciality. */
create or replace function crm_private.no_show_settled(p_person uuid, p_consultant uuid, p_speciality uuid, p_note text) returns void
language plpgsql security definer set search_path = '' as $$
declare t record;
begin
  for t in select k.id from crm.task k join crm.task_type tt on tt.id = k.task_type_id left join crm.appointment m on k.subject_type = 'appointment' and m.id = k.subject_id
           where tt.code = 'NO_SHOW_CALLBACK' and k.person_id = p_person and k.status = 'open' and k.deleted_at is null
             and (m.id is null or m.consultant_id = p_consultant or m.speciality_id = p_speciality) loop
    perform crm_private.finish_task(t.id, 'done', p_note, 'engine', null, null);
  end loop;
end $$;

/* A booking made from any screen is also the return visit or referral that was waiting to be booked. */
create or replace function crm_private.booking_settles(p_appointment uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare a crm.appointment; f crm.followup_task;
begin
  select * into a from crm.appointment where id = p_appointment and status = 'booked' and deleted_at is null;
  if a.id is null then return; end if;
  perform crm_private.no_show_settled(a.person_id, a.consultant_id, a.speciality_id, 'Booked again');
  select x.* into f from crm.followup_task x left join crm.appointment was on was.id = x.appointment_id
  where x.person_id = a.person_id and x.kind = 'visit' and x.status = 'due' and x.deleted_at is null and (x.appointment_id is null or was.status in ('no_show', 'cancelled'))
    and (x.consultant_id = a.consultant_id or (x.consultant_id is null and x.to_speciality_id = a.speciality_id)) order by x.due_on limit 1;
  if f.id is null then return; end if;
  update crm.followup_task set appointment_id = a.id, visit_on = (a.slot_start at time zone 'Asia/Kolkata')::date, outcome = 'booked', call_on = null where id = f.id;
  perform crm_private.close_tasks('VISIT_BOOK', 'followup', f.id, 'done', 'Booked');
  if f.task_id is not null then perform crm_private.finish_task(f.task_id, 'done', 'Booked', 'engine', null, null); end if;
  perform crm_private.opd_exit_check(f.opd_visit_id);
end $$;
revoke execute on function crm_private.no_show_settled(uuid, uuid, uuid, text), crm_private.booking_settles(uuid) from public, anon, authenticated;

do $$ declare v text := pg_get_functiondef('crm_private.event_loops()'::regprocedure); i int; j int; v_old text; begin
  i := position('    elsif new.name = ''appointment.booked'' then' in v); j := position('    elsif new.name = ''appointment.cancelled'' then' in v);
  if i = 0 or j <= i then raise exception 'event_loops has changed: update this step'; end if;
  v := left(v, i - 1) || $x$    elsif new.name = 'appointment.booked' then
      perform crm_private.booking_settles(new.subject_id);
$x$ || substr(v, j);
  i := position('    elsif new.name = ''opd.visit.arrived'' then' in v); v_old := substr(v, i); j := position('    end if;' in v_old);
  if i = 0 or j = 0 then raise exception 'event_loops has changed: update this step'; end if;
  v := left(v, i - 1) || $x$    elsif new.name = 'opd.visit.arrived' then
      perform crm_private.no_show_settled(o2.person_id, o2.consultant_id, o2.speciality_id, 'The patient came') from crm.opd_visit o2 where o2.id = new.subject_id;
      perform crm_private.close_tasks('APPT_CONFIRM', 'appointment', nullif(new.payload ->> 'appointment_id', '')::uuid, 'done', 'The patient came');
$x$ || substr(v_old, j);
  execute v;
end $$;

-- 2 and 3. A missed call can be answered; plain notes -------------------------------------------------------------------------------------------------------

do $$ declare v text; r record; begin
  for r in select * from (values
    -- An enquiry that is closed is no longer what the call is about: then it is about the patient.
    ('crm_private.call_import(uuid,jsonb)', $a$null, case when v_lead is not null then 'lead' else 'person' end,
                                        coalesce(v_lead, v_person), null, null);$a$,
      $b$null, case when exists (select 1 from crm.lead le where le.id = v_lead and le.closed_at is null) then 'lead' else 'person' end,
                                        coalesce((select le.id from crm.lead le where le.id = v_lead and le.closed_at is null), v_person), null, null);$b$),
    ('crm_private.call_card(uuid)', $a$v_code in ('APPT_CONFIRM', 'NO_SHOW_CALLBACK', 'VISIT_BOOK'$a$, $b$v_code in ('APPT_CONFIRM', 'MISSED_CALLBACK', 'NO_SHOW_CALLBACK', 'VISIT_BOOK'$b$),
    ('crm_private.call_save(uuid,text,jsonb)', $a$  elsif v_code = 'NO_SHOW_CALLBACK' then$a$, $b$  elsif v_code = 'MISSED_CALLBACK' and p_answer in ('book', 'problem') then
    if p_answer = 'book' then
      perform crm_private.appointment_book(k.person_id, null, v_doc, k.centre_id, v_slot, case when exists (select 1 from crm.opd_visit v where v.person_id = k.person_id and v.consultant_id = v_doc and v.status <> 'cancelled' and v.deleted_at is null) then 'FOLLOW_UP' else 'NEW' end, v_note);
      v_done := 'Appointment booked';
    else
      if v_note is null then raise exception 'Write what the problem is' using errcode = 'check_violation'; end if;
      perform crm_private.desk_ask_new(k.person_id, k.centre_id, (select id from crm.role where code = 'patient_coordinator'), 'Rang us with a problem: ' || v_note, k.owner_role_id, false);
      v_done := 'Has a problem: ' || v_note;
    end if;

  elsif v_code = 'NO_SHOW_CALLBACK' then$b$),
    ('crm_private.order_next_task(uuid)', $a$'Moved on: ' || o.status$a$, $b$case o.status when 'ordered' then 'Ordered' when 'taken' then 'Test done' when 'reported' then 'Report is ready' when 'seen' then 'Seen by the doctor' when 'closed' then 'Finished' when 'declined' then 'The patient does not want it' when 'cancelled' then 'Cancelled' else 'Planned' end$b$)) x(fn, was, now_is) loop
    v := pg_get_functiondef(r.fn::regprocedure);
    if position(r.now_is in v) > 0 then continue; end if;
    if position(r.was in v) = 0 then raise exception '% has changed: update this step', r.fn; end if;
    execute replace(v, r.was, r.now_is);
  end loop;
end $$;

update crm.task k set subject_type = 'person', subject_id = k.person_id
from crm.task_type tt, crm.lead l
where tt.id = k.task_type_id and tt.code = 'MISSED_CALLBACK' and k.status = 'open' and k.deleted_at is null and k.subject_type = 'lead' and l.id = k.subject_id and l.closed_at is not null and k.person_id is not null;

-- 4. The referring doctor's own link ----------------------------------------------------------------------------------------------------------------------

grant select (deleted_at) on crm.referrer_link to authenticated;

-- Once, for bookings made since 0110: close what they have settled.
do $$ declare r record; begin
  for r in select id from crm.appointment where status = 'booked' and deleted_at is null and slot_start > now() order by created_at loop perform crm_private.booking_settles(r.id); end loop;
end $$;
