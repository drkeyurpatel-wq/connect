-- Closes the gaps where a patient was left with nobody responsible: a missed admission date, a cancelled operation, an insurance
-- decision nobody passed on, a missed appointment or day-care session, a follow-up that could not be reached, a visit with no
-- advice recorded, a second opinion that asked for something, an enquiry with nothing next. The engine reacts to events; two
-- jobs look at the clock (every 15 minutes, and once at 9 pm). Any desk can ask another desk about a patient.
-- Touches nothing in public.
-- Rollback: unschedule crm-loops-sweep and crm-day-end, disable trigger event_loops on crm.event and task_closes_escalation on
-- crm.task, switch the new task types off (active = false), and put back crm_private.case_schedule_follow_up from 0031.

-- 1. New kinds of work ---------------------------------------------------------------------------------------------------------

alter table crm.task add column if not exists attempts int not null default 0;

insert into crm.sla_policy (code, name, target_minutes, warn_percent) values
  ('ADMIT_MISSED_2H', 'Patient did not come for admission', 120, 60),
  ('SURGERY_REDATE_4H', 'Cancelled operation: fix a new date', 240, 60),
  ('INSURANCE_TELL_2H', 'Tell the patient what the insurer decided', 120, 60),
  ('DAYCARE_MISSED_4H', 'Missed day-care session', 240, 60),
  ('FOLLOWUP_UNREACHED_24H', 'Could not be reached after going home', 1440, 75),
  ('NO_OWNER_4H', 'Nobody has this patient', 240, 60),
  ('DESK_ASK_1H', 'Question from another desk', 60, 60),
  ('DESK_ANSWER_8H', 'Read the answer from another desk', 480, 90)
on conflict (code) do nothing;
insert into crm.sla_escalation_level (sla_policy_id, level, after_minutes, to_role_id)
select sp.id, 1, x.after, r.id from crm.sla_policy sp
join (values ('ADMIT_MISSED_2H', 120, 'unit_head'), ('SURGERY_REDATE_4H', 240, 'unit_head'), ('INSURANCE_TELL_2H', 120, 'unit_head'), ('DAYCARE_MISSED_4H', 240, 'patient_coordinator'),
             ('FOLLOWUP_UNREACHED_24H', 1440, 'unit_head'), ('NO_OWNER_4H', 240, 'unit_head'), ('DESK_ASK_1H', 60, 'patient_coordinator')) x(code, after, role_code) on x.code = sp.code
join crm.role r on r.code = x.role_code
where not exists (select 1 from crm.sla_escalation_level e where e.sla_policy_id = sp.id and e.level = 1 and e.deleted_at is null);
insert into crm.task_type (code, name, owner_role_id, sla_policy_id)
select x.code, x.name, r.id, sp.id from (values
  ('ADMIT_MISSED', 'Did not come for admission: call now', 'counsellor', 'ADMIT_MISSED_2H'),
  ('SURGERY_REDATE', 'Operation cancelled: fix a new date and tell the patient', 'counsellor', 'SURGERY_REDATE_4H'),
  ('INSURANCE_TELL', 'Insurance has decided: tell the patient', 'counsellor', 'INSURANCE_TELL_2H'),
  ('DAYCARE_MISSED', 'Missed a day-care session: call now', 'front_desk', 'DAYCARE_MISSED_4H'),
  ('FOLLOWUP_UNREACHED', 'Could not be reached after going home: find the patient', 'patient_coordinator', 'FOLLOWUP_UNREACHED_24H'),
  ('NO_OWNER', 'Nobody has this patient: take charge', 'patient_coordinator', 'NO_OWNER_4H'),
  ('DESK_ASK', 'Question from another desk', 'patient_coordinator', 'DESK_ASK_1H'),
  ('DESK_ANSWER', 'Answer from another desk', 'patient_coordinator', 'DESK_ANSWER_8H')
) x(code, name, role_code, policy) join crm.role r on r.code = x.role_code join crm.sla_policy sp on sp.code = x.policy
where not exists (select 1 from crm.task_type t where t.code = x.code);

-- Work that could run late without anyone hearing about it.
insert into crm.sla_escalation_level (sla_policy_id, level, after_minutes, to_role_id)
select distinct on (sp.id) sp.id, 1, x.after, r.id
from (values ('APPT_CONFIRM', 120, 'call_centre_head'), ('PREOP_CALL', 60, 'unit_head'), ('HC_CONFIRM', 120, 'call_centre_head'), ('HC_REPORT', 720, 'patient_coordinator'),
             ('DAYCARE_CONFIRM', 120, 'patient_coordinator'), ('HOMECARE_ACCEPT', 240, 'patient_coordinator'), ('HOMECARE_VISIT', 240, 'patient_coordinator'), ('HOMECARE_CALL', 1440, 'patient_coordinator'),
             ('SO_ASSIGN', 240, 'unit_head'), ('SO_OPINION', 1440, 'medical_director'), ('SO_SHARE', 240, 'unit_head'), ('READMISSION_REVIEW', 1440, 'unit_head')) x(code, after, role_code)
join crm.task_type tt on tt.code = x.code join crm.sla_policy sp on sp.id = tt.sla_policy_id join crm.role r on r.code = x.role_code
where not exists (select 1 from crm.sla_escalation_level e where e.sla_policy_id = sp.id and e.level = 1 and e.deleted_at is null)
order by sp.id, x.after;

-- 2. Finishing the work also closes what was sent up about it -------------------------------------------------------------------

create or replace function crm_private.task_closes_escalation()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  update crm.escalation set closed_at = now(), closed_by = crm_private.current_staff_id(), closing_note = coalesce(closing_note, 'The work was finished') where task_id = new.id and closed_at is null;
  return null;
end $$;
create trigger task_closes_escalation after update of status on crm.task for each row when (old.status = 'open' and new.status <> 'open') execute function crm_private.task_closes_escalation();
update crm.escalation e set closed_at = now(), closing_note = 'The work was already finished' from crm.task t where t.id = e.task_id and t.status <> 'open' and e.closed_at is null;

-- 3. A surgery patient always has a next call until the case is closed ------------------------------------------------------------

create or replace function crm_private.case_schedule_follow_up(p_case uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare c crm.admission_case; v_tt uuid; v_n int; v_first timestamptz; v_last timestamptz; v_days int[] := array[1, 3, 7, 15, 30]; v_due timestamptz; v_task uuid;
begin
  select * into c from crm.admission_case where id = p_case and deleted_at is null;
  if c.id is null or c.closed_at is not null or exists (select 1 from crm.admission a where a.admission_case_id = c.id and a.deleted_at is null) then return; end if;
  -- A date ahead: the call the day before follows it.
  if c.planned_admission_on is not null and c.planned_admission_on >= crm_private.today_ist() then return; end if;
  select id into v_tt from crm.task_type where code = 'CASE_FOLLOW_UP' and active and deleted_at is null;
  if v_tt is null or exists (select 1 from crm.task k join crm.task_type tt on tt.id = k.task_type_id where k.subject_type = 'admission_case' and k.subject_id = p_case and k.status = 'open'
       and k.deleted_at is null and tt.code in ('CASE_FOLLOW_UP', 'CASE_ESTIMATE', 'ADMIT_MISSED', 'SURGERY_REDATE')) then return; end if;
  select min(ev.shared_at) into v_first from crm.estimate e join crm.estimate_version ev on ev.estimate_id = e.id where e.admission_case_id = p_case;
  select count(*), max(contacted_at) into v_n, v_last from crm.case_contact where admission_case_id = p_case and kind = 'follow_up' and deleted_at is null;
  if v_n < 5 then
    v_due := greatest(coalesce(v_first, c.advised_at) + make_interval(days => v_days[v_n + 1]), now() + interval '1 hour');
  else
    v_due := greatest(coalesce(v_last, now()) + make_interval(days => crm_private.rule_days('SURGERY_REPEAT', 30)), now() + interval '1 hour');
  end if;
  v_task := crm_private.create_task(v_tt, c.centre_id, c.person_id, null, 'admission_case', c.id, null, null);
  update crm.task set due_at = v_due, warn_at = v_due - interval '2 hours', owner_staff_id = c.counsellor_staff_id,
    title = case when v_n < 5 then 'Call about the advised surgery or admission, call ' || (v_n + 1) else 'Still open: call again about the advised surgery or admission' end
  where id = v_task;
end $$;

-- 4. The engine reacts to events ------------------------------------------------------------------------------------------------------

create or replace function crm_private.event_loops()
returns trigger language plpgsql security definer set search_path = '' as $$
declare b crm.ot_booking; q crm.insurance_request; s crm.daycare_session; f crm.followup_task; o crm.second_opinion; a crm.appointment; v_in boolean; v_bed text; v_case uuid; v_id uuid; t record; v_payer text;
begin
  begin
    if new.name = 'ot.slot.cancelled' then
      select * into b from crm.ot_booking where id = new.subject_id;
      select ad.status = 'admitted', bd.code into v_in, v_bed from crm.admission ad left join crm.bed bd on bd.id = ad.current_bed_id where ad.id = b.admission_id;
      if coalesce(v_in, false) then
        perform crm_private.new_task('SURGERY_REDATE', b.centre_id, b.person_id, 'ot_booking', b.id, 'Operation cancelled: fix a new time' || coalesce(' for bed ' || v_bed, ''), (select id from crm.role where code = 'ot_coordinator'));
      elsif exists (select 1 from crm.admission_case c where c.id = b.admission_case_id and c.closed_at is null and c.deleted_at is null) then
        perform crm_private.new_task('SURGERY_REDATE', b.centre_id, b.person_id, 'admission_case', b.admission_case_id, 'Operation cancelled: give the patient a new date', null,
          (select counsellor_staff_id from crm.admission_case where id = b.admission_case_id));
      end if;
    elsif new.name = 'ot.slot.booked' then
      select * into b from crm.ot_booking where id = new.subject_id;
      for t in select k.id from crm.task k join crm.task_type tt on tt.id = k.task_type_id where tt.code = 'SURGERY_REDATE' and k.person_id = b.person_id and k.status = 'open' and k.deleted_at is null loop
        perform crm_private.finish_task(t.id, 'done', 'New time fixed', 'engine', null, null);
      end loop;
    elsif new.name = 'admission.date.booked' then
      perform crm_private.close_tasks('ADMIT_MISSED', 'admission_case', new.subject_id, 'done', 'New date fixed');
      perform crm_private.close_tasks('SURGERY_REDATE', 'admission_case', new.subject_id, 'done', 'New date fixed');
    elsif new.name = 'patient.arrived' then
      v_case := nullif(new.payload ->> 'admission_case_id', '')::uuid;
      perform crm_private.close_tasks('ADMIT_MISSED', 'admission_case', v_case, 'done', 'The patient came');
      perform crm_private.close_tasks('CASE_FOLLOW_UP', 'admission_case', v_case, 'done', 'The patient came');
      perform crm_private.close_tasks('SURGERY_REDATE', 'admission_case', v_case, 'done', 'The patient came');
      perform crm_private.close_tasks('PREOP_CALL', 'admission_case', v_case, 'cancelled', 'The patient came');
    elsif new.name = 'insurance.request.decided' then
      select * into q from crm.insurance_request where id = new.subject_id;
      if q.kind in ('preauth', 'enhancement') then
        select name into v_payer from crm.payer where id = q.payer_id;
        perform crm_private.new_task('INSURANCE_TELL', q.centre_id, q.person_id, 'insurance_request', q.id,
          case q.status when 'approved' then v_payer || ' approved: tell the patient' || case when q.kind = 'preauth' then ' and fix the date' else '' end
                        when 'partly_approved' then v_payer || ' approved a part: explain the rest to the patient'
                        else v_payer || ' said no: call the patient and talk about paying another way' end,
          null, (select counsellor_staff_id from crm.admission_case where id = q.admission_case_id));
      end if;
    elsif new.name = 'daycare.no_show' then
      select * into s from crm.daycare_session where id = new.subject_id;
      perform crm_private.new_task('DAYCARE_MISSED', s.centre_id, s.person_id, 'daycare_session', s.id, 'Missed a day-care session: ' || s.purpose || case when s.cycles_total > 1 then ', ' || s.cycle_no || ' of ' || s.cycles_total else '' end);
    elsif new.name = 'followup.missed' then
      select * into f from crm.followup_task where id = new.subject_id;
      perform crm_private.new_task('FOLLOWUP_UNREACHED', f.centre_id, f.person_id, 'followup', f.id, 'Three calls, no answer: ' || f.title);
    elsif new.name = 'second_opinion.shared' then
      select * into o from crm.second_opinion where id = new.subject_id;
      if o.advice = 'surgery_advised' and o.consultant_id is not null then
        perform crm_private.case_open(o.centre_id, o.person_id, o.consultant_id, 'Advised in a second opinion', 'planned');
      elsif o.advice in ('visit_needed', 'more_tests') and o.consultant_id is not null then
        v_id := crm_private.visit_due_add('REVIEW', o.centre_id, o.person_id, o.consultant_id, null, crm_private.today_ist() + 3, 'Asked for in a second opinion', o.consultant_id, null, null, crm_private.today_ist());
        perform crm_private.new_task('VISIT_BOOK', o.centre_id, o.person_id, 'followup', v_id, 'Call to book the visit the second opinion asked for');
      end if;
    elsif new.name = 'appointment.booked' then
      select * into a from crm.appointment where id = new.subject_id;
      for t in select k.id from crm.task k join crm.task_type tt on tt.id = k.task_type_id where tt.code = 'NO_SHOW_CALLBACK' and k.person_id = a.person_id and k.status = 'open' and k.deleted_at is null loop
        perform crm_private.finish_task(t.id, 'done', 'Booked again', 'engine', null, null);
      end loop;
      -- A booking made from any screen is also the return visit or referral that was waiting to be booked.
      select x.* into f from crm.followup_task x left join crm.appointment old on old.id = x.appointment_id
      where x.person_id = a.person_id and x.kind = 'visit' and x.status = 'due' and x.deleted_at is null and (x.appointment_id is null or old.status in ('no_show', 'cancelled'))
        and (x.consultant_id = a.consultant_id or (x.consultant_id is null and x.to_speciality_id = a.speciality_id)) order by x.due_on limit 1;
      if f.id is not null then
        update crm.followup_task set appointment_id = a.id, visit_on = (a.slot_start at time zone 'Asia/Kolkata')::date, outcome = 'booked', call_on = null where id = f.id;
        perform crm_private.close_tasks('VISIT_BOOK', 'followup', f.id, 'done', 'Booked');
        if f.task_id is not null then perform crm_private.finish_task(f.task_id, 'done', 'Booked', 'engine', null, null); end if;
        perform crm_private.opd_exit_check(f.opd_visit_id);
      end if;
    elsif new.name = 'appointment.cancelled' then
      update crm.followup_task set appointment_id = null, outcome = null, visit_on = null, call_on = crm_private.today_ist() where appointment_id = new.subject_id and status = 'due' and deleted_at is null;
    elsif new.name = 'appointment.rescheduled' then
      update crm.followup_task x set visit_on = (ap.slot_start at time zone 'Asia/Kolkata')::date from crm.appointment ap where ap.id = new.subject_id and x.appointment_id = ap.id and x.status = 'due';
    elsif new.name = 'opd.visit.arrived' then
      for t in select k.id from crm.task k join crm.task_type tt on tt.id = k.task_type_id where tt.code in ('NO_SHOW_CALLBACK', 'APPT_CONFIRM') and k.person_id = new.person_id and k.status = 'open' and k.deleted_at is null
                 and (tt.code = 'NO_SHOW_CALLBACK' or k.subject_id::text = new.payload ->> 'appointment_id') loop
        perform crm_private.finish_task(t.id, 'done', 'The patient came', 'engine', null, null);
      end loop;
    end if;
  exception when others then
    -- The step the staff member took must never fail because of a follow-on task; the 15-minute sweep catches what is missing.
    raise warning 'event_loops skipped % (%): %', new.name, new.subject_id, sqlerrm;
  end;
  return null;
end $$;
create trigger event_loops after insert on crm.event for each row
  when (new.name in ('ot.slot.cancelled', 'ot.slot.booked', 'admission.date.booked', 'patient.arrived', 'insurance.request.decided', 'daycare.no_show', 'followup.missed', 'second_opinion.shared',
                     'appointment.booked', 'appointment.cancelled', 'appointment.rescheduled', 'opd.visit.arrived'))
  execute function crm_private.event_loops();

-- 5. Once a day at 9 pm: what did not happen today ----------------------------------------------------------------------------------

create or replace function crm_private.day_end()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare a crm.appointment; v crm.opd_visit; v_due timestamptz := ((crm_private.today_ist() + 1) + time '11:00') at time zone 'Asia/Kolkata'; v_t uuid; n_show int := 0; n_advice int := 0; n_left int := 0; v_h1 text;
begin
  for a in select x.* from crm.appointment x where x.status = 'booked' and x.deleted_at is null and x.slot_start < now() - interval '1 hour' order by x.slot_start limit 2000 for update skip locked loop
    select health1_id into v_h1 from crm.person where id = a.person_id;
    update crm.appointment set status = 'no_show' where id = a.id;
    perform crm_private.appointment_cancel_messages(a.id);
    perform crm_private.write_event('appointment.no_show', a.centre_id, 'appointment', a.id, jsonb_build_object('appointment_id', a.id, 'lead_id', a.lead_id, 'by_system', true),
      a.person_id, v_h1, null, null, null, 'schedule', 'engine', null, a.speciality_id, a.consultant_id);
    v_t := crm_private.new_task('NO_SHOW_CALLBACK', a.centre_id, a.person_id, 'appointment', a.id);
    update crm.task set due_at = v_due, warn_at = v_due - interval '1 hour', missed_at = null where id = v_t;
    perform crm_private.close_tasks('APPT_CONFIRM', 'appointment', a.id, 'cancelled', 'The patient did not come');
    n_show := n_show + 1;
  end loop;
  for v in select x.* from crm.opd_visit x where x.status not in ('left', 'cancelled') and x.deleted_at is null and x.visit_date <= crm_private.today_ist() order by x.arrived_at limit 2000 for update skip locked loop
    if v.outcome_id is null then
      v_t := crm_private.new_task('OPD_ADVICE_MISSING', v.centre_id, v.person_id, 'opd_visit', v.id,
        case when v.called_at is null then 'Checked in but never marked as seen: fill in what happened' else 'Fill in what the doctor advised' end);
      update crm.task set due_at = greatest(due_at, v_due), warn_at = v_due - interval '1 hour', missed_at = null where id = v_t and created_at > now() - interval '1 minute';
      n_advice := n_advice + 1;
    elsif crm_private.opd_exit_check(v.id) then
      update crm.opd_visit set billing_done_at = coalesce(billing_done_at, now()) where id = v.id returning * into v;
      perform crm_private.opd_close(v);
      n_left := n_left + 1;
    end if;
  end loop;
  return jsonb_build_object('no_show', n_show, 'advice_missing', n_advice, 'closed_visits', n_left);
end $$;

-- 6. Every 15 minutes: anything open that needs a call or has nothing next --------------------------------------------------------------

create or replace function crm_private.loops_sweep()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare r record; v_today date := crm_private.today_ist(); v_hour int := extract(hour from now() at time zone 'Asia/Kolkata')::int; v_day boolean; n jsonb := '{}'::jsonb; c int;
begin
  v_day := v_hour between 8 and 19;
  -- Work left on the name of someone who has gone goes back to the desk.
  update crm.task k set owner_staff_id = null from crm.staff s where s.id = k.owner_staff_id and k.status = 'open' and (not s.active or s.deleted_at is not null or s.exited_at is not null);
  get diagnostics c = row_count; n := n || jsonb_build_object('back_to_desk', c);

  if v_day then
    -- Advised tests not done on the planned day, and reports from outside not brought in: one call per patient.
    c := 0;
    for r in select distinct on (o.person_id, o.centre_id) o.id, o.centre_id, o.person_id, o.test_name, o.place,
               (select count(*) from crm.care_order x where x.person_id = o.person_id and x.centre_id = o.centre_id and x.status = 'advised' and x.deleted_at is null) as many
             from crm.care_order o
             where o.status = 'advised' and o.deleted_at is null and not o.is_training
               and (case when o.place = 'outside' then coalesce(o.planned_on, v_today) <= v_today
                         else coalesce(o.planned_on, (o.created_at at time zone 'Asia/Kolkata')::date) + crm_private.rule_days('TEST_CALL_AFTER', 1) <= v_today end)
               and not exists (select 1 from crm.task k join crm.task_type tt on tt.id = k.task_type_id where tt.code = 'TEST_CALL' and k.person_id = o.person_id and k.centre_id = o.centre_id and k.status = 'open' and k.deleted_at is null)
               and not exists (select 1 from crm.task k join crm.task_type tt on tt.id = k.task_type_id where tt.code = 'EXIT_PLAN' and k.subject_id = o.opd_visit_id and k.status = 'open' and k.created_at > now() - interval '12 hours')
             order by o.person_id, o.centre_id, o.created_at limit 500 loop
      perform crm_private.new_task('TEST_CALL', r.centre_id, r.person_id, 'order', r.id,
        case when r.place = 'outside' then 'Ask for the report of the test done outside: ' else 'Advised but not done: ' end || r.test_name || case when r.many > 1 then ' and ' || (r.many - 1) || ' more' else '' end);
      c := c + 1;
    end loop;
    n := n || jsonb_build_object('test_calls', c);

    -- Return visits and referrals that are not booked.
    update crm.followup_task f set appointment_id = null, outcome = null, visit_on = null, call_on = v_today
    from crm.appointment ap where ap.id = f.appointment_id and f.status = 'due' and f.kind = 'visit' and f.deleted_at is null and ap.status in ('no_show', 'cancelled')
      and not exists (select 1 from crm.task k join crm.task_type tt on tt.id = k.task_type_id where tt.code = 'NO_SHOW_CALLBACK' and k.subject_id = ap.id and k.status = 'open');
    c := 0;
    for r in select f.* from crm.followup_task f
             where f.kind = 'visit' and f.step_code in ('REVIEW', 'REFERRAL') and f.status = 'due' and f.appointment_id is null and f.deleted_at is null and not f.is_training
               and coalesce(f.call_on, greatest(f.due_on - crm_private.rule_days('VISIT_CALL_BEFORE', 2), (f.created_at at time zone 'Asia/Kolkata')::date + 1)) <= v_today
               and not exists (select 1 from crm.task k join crm.task_type tt on tt.id = k.task_type_id where tt.code = 'VISIT_BOOK' and k.subject_type = 'followup' and k.subject_id = f.id and k.status = 'open' and k.deleted_at is null)
             order by f.due_on limit 500 loop
      perform crm_private.new_task('VISIT_BOOK', r.centre_id, r.person_id, 'followup', r.id, 'Call to book: ' || r.title);
      c := c + 1;
    end loop;
    n := n || jsonb_build_object('visit_calls', c);

    -- Spoke to an enquiry, and nothing was booked, planned or closed.
    c := 0;
    for r in select l.id, l.centre_id, l.person_id, l.owner_staff_id from crm.lead l join crm.journey_instance ji on ji.subject_type = 'lead' and ji.subject_id = l.id and ji.ended_at is null and ji.deleted_at is null
             join crm.stage st on st.id = ji.stage_id and st.code in ('NEW', 'ATTEMPTED', 'CONTACTED')
             where l.closed_at is null and l.deleted_at is null and not l.is_training and coalesce(l.contacted_at, l.first_response_at, l.created_at) < now() - interval '20 hours'
               and not exists (select 1 from crm.task k where k.subject_type = 'lead' and k.subject_id = l.id and k.status = 'open' and k.deleted_at is null)
               and not exists (select 1 from crm.task k join crm.task_type tt on tt.id = k.task_type_id where tt.code = 'NO_SHOW_CALLBACK' and k.person_id = l.person_id and k.status = 'open' and k.deleted_at is null)
               and not exists (select 1 from crm.appointment ap where ap.person_id = l.person_id and ap.status = 'booked' and ap.deleted_at is null and ap.slot_start > now())
             limit 500 loop
      perform crm_private.new_task('LEAD_CALLBACK', r.centre_id, r.person_id, 'lead', r.id, 'Spoke before, nothing booked yet: call again', null, r.owner_staff_id, 240);
      c := c + 1;
    end loop;
    n := n || jsonb_build_object('enquiry_calls', c);

    -- Surgery patients with nothing next.
    c := 0;
    for r in select k.id from crm.admission_case k where k.closed_at is null and k.deleted_at is null and not k.is_training
               and (k.planned_admission_on is null or k.planned_admission_on < v_today)
               and not exists (select 1 from crm.admission a where a.admission_case_id = k.id and a.deleted_at is null)
               and not exists (select 1 from crm.task t where t.person_id = k.person_id and t.status = 'open' and t.deleted_at is null and t.subject_type = 'admission_case' and t.subject_id = k.id)
             limit 500 loop
      perform crm_private.case_schedule_follow_up(r.id); c := c + 1;
    end loop;
    n := n || jsonb_build_object('surgery_calls', c);
  end if;

  -- The admission day has passed (or it is evening) and the patient has not come.
  c := 0;
  for r in select k.id, k.centre_id, k.person_id, k.counsellor_staff_id, k.planned_admission_on from crm.admission_case k
           where k.closed_at is null and k.deleted_at is null and not k.is_training and (k.planned_admission_on < v_today or (k.planned_admission_on = v_today and v_hour >= 17))
             and k.planned_admission_on > v_today - 60
             and not exists (select 1 from crm.admission a where a.admission_case_id = k.id and a.deleted_at is null)
             and not exists (select 1 from crm.task t join crm.task_type tt on tt.id = t.task_type_id where tt.code in ('ADMIT_MISSED', 'SURGERY_REDATE') and t.subject_type = 'admission_case' and t.subject_id = k.id and (t.status = 'open' or t.created_at > now() - interval '20 hours'))
           limit 500 loop
    perform crm_private.new_task('ADMIT_MISSED', r.centre_id, r.person_id, 'admission_case', r.id, 'Did not come for admission on ' || to_char(r.planned_admission_on, 'FMDD Mon') || ': call now', null, r.counsellor_staff_id);
    perform crm_private.close_tasks('PREOP_CALL', 'admission_case', r.id, 'cancelled', 'The day has passed');
    c := c + 1;
  end loop;
  n := n || jsonb_build_object('missed_admissions', c);
  return n;
end $$;

-- 7. Ask another desk -----------------------------------------------------------------------------------------------------------------------

create table crm.desk_ask (
  id uuid primary key default gen_random_uuid(),
  centre_id uuid not null references crm.centre (id),
  person_id uuid not null references crm.person (id),
  from_staff_id uuid not null references crm.staff (id),
  from_role_id uuid references crm.role (id),
  to_role_id uuid not null references crm.role (id),
  to_staff_id uuid references crm.staff (id),
  question text not null check (char_length(question) between 3 and 500),
  status text not null default 'open' check (status in ('open', 'answered', 'closed')),
  answer text,
  answered_by uuid references crm.staff (id),
  answered_at timestamptz,
  seen_at timestamptz,
  created_at timestamptz not null default now(),
  created_by uuid references crm.staff (id),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
comment on table crm.desk_ask is 'One desk asks another about a patient. It is work with a clock for the desk asked, and the answer comes back to the person who asked.';
create index desk_ask_person_idx on crm.desk_ask (person_id, created_at desc);
create index desk_ask_open_idx on crm.desk_ask (centre_id, to_role_id) where status = 'open';
create trigger desk_ask_touch before update on crm.desk_ask for each row execute function crm_private.touch_updated_at();
alter table crm.desk_ask enable row level security;
create policy desk_ask_read on crm.desk_ask for select to authenticated using (crm_private.can('person.view', centre_id));
create policy desk_ask_own_scope on crm.desk_ask as restrictive for select to authenticated
  using ((select crm_private.own_consultant_id()) is null or person_id in (select crm_private.own_patient_ids()));
revoke insert, update, delete on crm.desk_ask from authenticated;
grant select on crm.desk_ask to authenticated;
select crm_private.attach_audit();

create or replace function crm_private.desk_ask_new(p_person uuid, p_centre uuid, p_to_role uuid, p_question text, p_from_role uuid default null, p_to_doctor boolean default false)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid; v_q text := left(nullif(btrim(coalesce(p_question, '')), ''), 500); v_me uuid := crm_private.current_staff_id(); r crm.role; v_from text; v_staff uuid; v_h1 text;
begin
  if v_me is null or not crm_private.can('person.view', p_centre) or not crm_private.is_own_patient(p_person) then
    raise exception 'You are not allowed to ask about this patient' using errcode = 'insufficient_privilege';
  end if;
  if v_q is null or char_length(v_q) < 3 then raise exception 'Write what you want to ask' using errcode = 'check_violation'; end if;
  if coalesce(p_to_doctor, false) then
    select id into r.id from crm.role where code = 'consultant';
    select crm_private.consultant_login(x.c) into v_staff from (
      select a.consultant_id c, a.created_at t from crm.admission a where a.person_id = p_person and a.deleted_at is null
      union all select v.consultant_id, v.created_at from crm.opd_visit v where v.person_id = p_person and v.deleted_at is null
      union all select k.consultant_id, k.created_at from crm.admission_case k where k.person_id = p_person and k.deleted_at is null) x
    where crm_private.consultant_login(x.c) is not null order by x.t desc limit 1;
    if v_staff is null then raise exception 'This patient''s doctor does not use the app yet. Ask the ward or the OPD desk.' using errcode = 'check_violation'; end if;
  else
    select * into r from crm.role where id = p_to_role and active and deleted_at is null;
    if r.id is null then raise exception 'Pick the desk to ask' using errcode = 'check_violation'; end if;
  end if;
  select health1_id into v_h1 from crm.person where id = p_person and deleted_at is null;
  if v_h1 is null then raise exception 'Patient not found' using errcode = 'check_violation'; end if;
  insert into crm.desk_ask (centre_id, person_id, from_staff_id, from_role_id, to_role_id, to_staff_id, question, created_by)
  values (p_centre, p_person, v_me, p_from_role, r.id, v_staff, v_q, v_me) returning id into v_id;
  select coalesce((select name from crm.role where id = p_from_role), (select full_name from crm.staff where id = v_me)) into v_from;
  perform crm_private.new_task('DESK_ASK', p_centre, p_person, 'desk_ask', v_id, v_from || ' asks: ' || left(v_q, 140), r.id, v_staff);
  perform crm_private.write_event('desk.asked', p_centre, 'desk_ask', v_id, jsonb_build_object('desk_ask_id', v_id, 'to_role_id', r.id), p_person, v_h1);
  return v_id;
end $$;

create or replace function crm_private.desk_ask_answer(p_ask uuid, p_answer text)
returns void language plpgsql security definer set search_path = '' as $$
declare d crm.desk_ask; v_a text := left(nullif(btrim(coalesce(p_answer, '')), ''), 500); v_from text; v_role uuid;
begin
  select * into d from crm.desk_ask where id = p_ask and deleted_at is null for update;
  if d.id is null then raise exception 'Question not found'; end if;
  if not (crm_private.has_role(d.to_role_id, d.centre_id) or d.to_staff_id = crm_private.current_staff_id() or crm_private.can('journey.manage', d.centre_id)
          or exists (select 1 from crm.task k where k.subject_type = 'desk_ask' and k.subject_id = d.id and k.status = 'open' and crm_private.can_work_task(k.id))) then
    raise exception 'This question was sent to another desk' using errcode = 'insufficient_privilege';
  end if;
  if d.status <> 'open' then raise exception 'This question is already answered' using errcode = 'check_violation'; end if;
  if v_a is null then raise exception 'Write the answer' using errcode = 'check_violation'; end if;
  update crm.desk_ask set status = 'answered', answer = v_a, answered_by = crm_private.current_staff_id(), answered_at = now() where id = d.id;
  perform crm_private.close_tasks('DESK_ASK', 'desk_ask', d.id, 'done', left(v_a, 300));
  select name into v_from from crm.role where id = d.to_role_id;
  v_role := coalesce(d.from_role_id, (select sr.role_id from crm.staff_role sr where sr.staff_id = d.from_staff_id and sr.active and sr.deleted_at is null order by sr.created_at limit 1));
  perform crm_private.new_task('DESK_ANSWER', d.centre_id, d.person_id, 'desk_ask', d.id, v_from || ' answered: ' || left(v_a, 140), v_role, d.from_staff_id);
  perform crm_private.write_event('desk.answered', d.centre_id, 'desk_ask', d.id, jsonb_build_object('desk_ask_id', d.id), d.person_id, (select health1_id from crm.person where id = d.person_id));
end $$;

create or replace function crm_private.desk_ask_seen(p_ask uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare d crm.desk_ask;
begin
  select * into d from crm.desk_ask where id = p_ask and deleted_at is null for update;
  if d.id is null or d.status = 'open' then return; end if;
  if d.from_staff_id is distinct from crm_private.current_staff_id() and not crm_private.can('journey.manage', d.centre_id) then
    raise exception 'This answer is for the person who asked' using errcode = 'insufficient_privilege';
  end if;
  update crm.desk_ask set status = 'closed', seen_at = coalesce(seen_at, now()) where id = d.id;
  perform crm_private.close_tasks('DESK_ANSWER', 'desk_ask', d.id, 'done', 'Seen');
end $$;

create or replace function crm.desk_ask_new(p_person uuid, p_centre uuid, p_to_role uuid, p_question text, p_from_role uuid default null, p_to_doctor boolean default false) returns uuid language sql set search_path = '' as $$ select crm_private.desk_ask_new(p_person, p_centre, p_to_role, p_question, p_from_role, p_to_doctor) $$;
create or replace function crm.desk_ask_answer(p_ask uuid, p_answer text) returns void language sql set search_path = '' as $$ select crm_private.desk_ask_answer(p_ask, p_answer) $$;
create or replace function crm.desk_ask_seen(p_ask uuid) returns void language sql set search_path = '' as $$ select crm_private.desk_ask_seen(p_ask) $$;

do $$ declare f record; begin
  for f in select p.oid::regprocedure as sig, p.proname, n.nspname from pg_catalog.pg_proc p join pg_catalog.pg_namespace n on n.oid = p.pronamespace
           where (n.nspname = 'crm' and p.proname in ('desk_ask_new', 'desk_ask_answer', 'desk_ask_seen'))
              or (n.nspname = 'crm_private' and p.proname in ('task_closes_escalation', 'case_schedule_follow_up', 'event_loops', 'day_end', 'loops_sweep', 'desk_ask_new', 'desk_ask_answer', 'desk_ask_seen')) loop
    execute format('revoke execute on function %s from public, anon, authenticated', f.sig);
    if f.proname in ('desk_ask_new', 'desk_ask_answer', 'desk_ask_seen') then execute format('grant execute on function %s to authenticated', f.sig); end if;
    execute format('grant execute on function %s to service_role', f.sig);
  end loop;
end $$;

select cron.schedule('crm-loops-sweep', '*/15 * * * *', $$select crm_private.loops_sweep()$$);
select cron.schedule('crm-day-end', '30 15 * * *', $$select crm_private.day_end()$$);
