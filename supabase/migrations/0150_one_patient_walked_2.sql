-- 0150 What the second half of one patient's walk showed: from the admission day to the follow-up call
--   1. A theatre is booked before the patient comes in. When the patient then got a bed, the operation did not know it: the theatre desk read "Not admitted yet" and had no
--      bed to send for. Now the operation is tied to the stay the moment the patient arrives (and the ones that were not are tied here once).
--   2. When a step is finished and the same person has another one for the same patient (arrived, now a bed; fit to go home, now the summary), the panel goes on to it.
--      crm_private.side gives that next step as "go_on": only steps of the person's own desks that are due today, never those a manager could also do.
--   3. When every step of a discharge was done, no desk was told. The patient waited, the bed stayed taken, and the list still said "Steps under way", because the stage
--      "Ready to leave" could no longer be reached since the rows say what the patient was treated for (0143). Now the stage is right again and the ward gets a task,
--      DISCHARGE_LEAVE ("Everything is done: the patient can leave"), 45 minutes, after an hour more the unit head hears of it. It closes by itself when the patient has left.
--      A patient who goes from the OPD straight to a bed no longer stands in the OPD list as well.
--   4. The rows of patients at home said the name of the call twice and never what the patient was treated for. The caller now reads "Total knee replacement (right)", the
--      doctor and the day the patient went home before the phone rings (line_item, call_card).
-- Touches nothing in public. Rollback: take the added lines out of event_loops, loops_sweep, call_card and side again; put the views open_item and line_calc back (0143, 0145, 0127);
-- set task type DISCHARGE_LEAVE to active = false.

insert into crm.sla_policy (code, name, target_minutes, warn_percent) values ('DISCHARGE_LEAVE_45M', 'Everything is done: the patient can leave', 45, 60) on conflict (code) do nothing;
insert into crm.sla_escalation_level (sla_policy_id, level, after_minutes, to_role_id)
select sp.id, 1, 60, r.id from crm.sla_policy sp join crm.role r on r.code = 'unit_head'
where sp.code = 'DISCHARGE_LEAVE_45M' and not exists (select 1 from crm.sla_escalation_level e where e.sla_policy_id = sp.id and e.level = 1 and e.deleted_at is null);
insert into crm.task_type (code, name, owner_role_id, sla_policy_id, stop_code, show_at_once)
select 'DISCHARGE_LEAVE', 'Everything is done: the patient can leave', r.id, sp.id, 'home', true from crm.role r join crm.sla_policy sp on sp.code = 'DISCHARGE_LEAVE_45M'
where r.code = 'nursing_incharge' and not exists (select 1 from crm.task_type t where t.code = 'DISCHARGE_LEAVE');

do $$
declare v text; n text;
begin
  v := pg_get_functiondef('crm_private.event_loops()'::regprocedure);
  if position('tied to the stay' in v) = 0 then
    n := replace(v, $a$      perform crm_private.close_tasks('PREOP_CALL', 'admission_case', v_case, 'cancelled', 'The patient came');$a$, $b$      perform crm_private.close_tasks('PREOP_CALL', 'admission_case', v_case, 'cancelled', 'The patient came');
      -- The operation booked before the patient came in is tied to the stay: the theatre knows the bed.
      update crm.ot_booking bk set admission_id = (select st.id from crm.admission st where st.admission_case_id = v_case and st.deleted_at is null and st.status in ('arrived', 'admitted') order by st.arrived_at desc limit 1)
        where bk.admission_case_id = v_case and bk.admission_id is null and bk.deleted_at is null and bk.status in ('booked', 'sent_for');$b$);
    if n = v then raise exception 'event_loops is not what this migration expects'; end if;
    execute n;
  end if;
  v := pg_get_functiondef('crm_private.event_loops()'::regprocedure);
  if position('DISCHARGE_LEAVE' in v) = 0 then
    n := replace(v, $a$    if new.name = 'ot.slot.cancelled' then$a$, $b$    if new.name = 'discharge.step.completed' then
      -- The last step is done: the ward is told that the patient can leave, so that the bed does not stay taken.
      if exists (select 1 from crm.discharge_case dc where dc.id = new.subject_id and dc.status = 'in_progress' and dc.deleted_at is null)
         and not exists (select 1 from crm.discharge_step ds where ds.discharge_case_id = new.subject_id and ds.status = 'pending' and ds.deleted_at is null) then
        perform crm_private.new_task('DISCHARGE_LEAVE', new.centre_id, new.person_id, 'discharge_case', new.subject_id);
      end if;
    elsif new.name = 'patient.left' then
      perform crm_private.close_tasks('DISCHARGE_LEAVE', 'discharge_case', new.subject_id, 'done', 'The patient has left');
    elsif new.name = 'ot.slot.cancelled' then$b$);
    if n = v then raise exception 'event_loops is not what this migration expects (2)'; end if;
    execute n;
  end if;
  v := pg_get_functiondef('crm_private.event_loops()'::regprocedure);
  if position('straight from the OPD' in v) = 0 then
    n := replace(v, $a$      -- The operation booked before the patient came in is tied to the stay: the theatre knows the bed.$a$, $b$      -- A patient who goes to a bed straight from the OPD has left the OPD. A visit with something still to plan stays open.
      for t in select ov.id from crm.opd_visit ov where ov.person_id = new.person_id and ov.centre_id = new.centre_id and ov.visit_date = crm_private.today_ist() and ov.status not in ('left', 'cancelled')
                 and ov.outcome_id is not null and ov.deleted_at is null and crm_private.opd_exit_check(ov.id) loop
        update crm.opd_visit ov set billing_done_at = coalesce(ov.billing_done_at, now()) where ov.id = t.id;
        perform crm_private.opd_close(ov) from crm.opd_visit ov where ov.id = t.id;
      end loop;
      -- The operation booked before the patient came in is tied to the stay: the theatre knows the bed.$b$);
    if n = v then raise exception 'event_loops is not what this migration expects (3)'; end if;
    execute n;
  end if;
  v := pg_get_functiondef('crm_private.loops_sweep()'::regprocedure);
  if position('DISCHARGE_LEAVE' in v) = 0 then
    n := replace(v, $a$  n := n || jsonb_build_object('papers_resting', c);$a$, $b$  n := n || jsonb_build_object('papers_resting', c);
  -- Every step done and the patient still in the bed.
  c := 0;
  for r in select d.id, d.centre_id, d.person_id from crm.discharge_case d where d.status = 'in_progress' and d.deleted_at is null and not d.is_training
             and not exists (select 1 from crm.discharge_step ds where ds.discharge_case_id = d.id and ds.status = 'pending' and ds.deleted_at is null)
             and not exists (select 1 from crm.task t join crm.task_type tt on tt.id = t.task_type_id where tt.code = 'DISCHARGE_LEAVE' and t.subject_type = 'discharge_case' and t.subject_id = d.id and t.status = 'open') limit 500 loop
    perform crm_private.new_task('DISCHARGE_LEAVE', r.centre_id, r.person_id, 'discharge_case', r.id); c := c + 1;
  end loop;
  n := n || jsonb_build_object('can_leave', c);$b$);
    if n = v then raise exception 'loops_sweep is not what this migration expects'; end if;
    execute n;
  end if;
  v := pg_get_functiondef('crm_private.call_card(uuid)'::regprocedure);
  if position('''op_on''' in v) = 0 then
    n := replace(v, $a$'from_doctor', (select full_name from crm.consultant where id = f.from_consultant_id)));$a$, $b$'from_doctor', (select full_name from crm.consultant where id = f.from_consultant_id),
        'home', (select jsonb_build_object('on', (hs.discharged_at at time zone 'Asia/Kolkata')::date, 'op_on', (select max((hb.slot_start at time zone 'Asia/Kolkata')::date) from crm.ot_booking hb where hb.admission_id = hs.id and hb.status = 'out' and hb.deleted_at is null)) from crm.admission hs where hs.id = f.admission_id and hs.discharged_at is not null)));$b$);
    if n = v then raise exception 'call_card is not what this migration expects'; end if;
    execute n;
  end if;
  v := pg_get_viewdef('crm_private.open_item'::regclass);
  if position('''discharge_case''::text' in v) = 0 then
    n := replace(v, $a$((k.person_id = d.person_id) AND (k.subject_type = 'discharge_step'::text) AND (k.status = 'open'::text)$a$, $b$((k.person_id = d.person_id) AND (k.subject_type = ANY (ARRAY['discharge_step'::text, 'discharge_case'::text])) AND (k.status = 'open'::text)$b$);
    if n = v then raise exception 'open_item is not what this migration expects'; end if;
    execute 'create or replace view crm_private.open_item as ' || n;
  end if;
  v := pg_get_viewdef('crm_private.line_calc'::regclass);
  if position('ready to leave' in v) = 0 then
    n := replace(v, $a$WHEN (i.what IS NULL) THEN 'ready'::text$a$, $b$WHEN (i.state = 'Everything done, ready to leave'::text) THEN 'ready'::text$b$);
    if n = v then raise exception 'line_calc is not what this migration expects'; end if;
    execute 'create or replace view crm_private.line_calc as ' || n;
  end if;
  v := pg_get_functiondef('crm_private.side(text,uuid)'::regprocedure);
  if position('go_on' in v) = 0 then
    n := replace(v, $a$  perform crm_private.log_list('queue_side', array[pe.id], v_centre);$a$, $b$  -- Another step of this person's own desk for the same patient, due today: the panel goes on to it after a save.
  j := j || jsonb_build_object('go_on', (select 'task:' || x.id from crm.task x join crm.task_type t3 on t3.id = x.task_type_id where x.person_id = pe.id and x.centre_id = v_centre and x.status = 'open' and x.deleted_at is null and x.id is distinct from k.id
    and (x.owner_staff_id = crm_private.current_staff_id() or (x.owner_staff_id is null and crm_private.has_role(x.owner_role_id, x.centre_id))) and (t3.show_at_once or x.due_at < (crm_private.today_ist() + 1)::timestamp at time zone 'Asia/Kolkata') order by x.due_at limit 1));
  perform crm_private.log_list('queue_side', array[pe.id], v_centre);$b$);
    if n = v then raise exception 'side is not what this migration expects'; end if;
    execute n;
  end if;
end $$;

update crm.ot_booking o set admission_id = a.id from crm.admission a
where a.admission_case_id = o.admission_case_id and a.deleted_at is null and a.status in ('arrived', 'admitted') and o.admission_id is null and o.deleted_at is null and o.status in ('booked', 'sent_for');

create or replace trigger event_loops after insert on crm.event for each row
  when (new.name in ('ot.slot.cancelled', 'ot.slot.booked', 'admission.date.booked', 'patient.arrived', 'insurance.request.decided', 'daycare.no_show', 'followup.missed', 'second_opinion.shared',
    'appointment.booked', 'appointment.cancelled', 'appointment.rescheduled', 'opd.visit.arrived', 'estimate.accepted', 'discharge.step.completed', 'patient.left')) execute function crm_private.event_loops();

create or replace view crm_private.line_item as
select i.kind, i.stop, i.id, i.centre_id, i.person_id, coalesce(i.consultant_id, h.consultant_id) as consultant_id, coalesce(i.doctor, h.doctor) as doctor, case when i.kind = 'home' then h.what when i.kind = 'stay' then coalesce(i.what, h.what) when i.kind in ('insurance', 'followup', 'problem', 'unreached', 'homecare') then coalesce(h.what, i.what) else i.what end as what,
  case when i.kind = 'home' and i.state = 'Waiting for' and i.what is not null then 'Waiting for: ' || i.what
    when i.kind = 'followup' and t.id is null and h.what is not null then i.what
    when i.kind = 'opd' and i.state = 'Plan the next steps before leaving' and t.id is null then 'Everything is planned, the patient can go'
    when i.kind = 'case' and i.plan_on is null and i.state = 'Deciding' and exists (select 1 from crm.estimate e where e.admission_case_id = i.id and e.deleted_at is null and e.accepted_version_no = e.latest_version_no) then 'Cost agreed, no admission date yet' else i.state end as state, i.state_on, i.plan_on, i.at, i.since, i.ticket, i.is_training,
  t.id as task_id, tt.code as task_code, t.due_at, t.started_at as task_since, t.attempts, r.code as desk_code, r.name as desk, t.owner_staff_id, s.full_name as staff,
  coalesce(i.plan_on > crm_private.today_ist() and (t.due_at is null or t.due_at >= ((crm_private.today_ist() + 1)::timestamp at time zone 'Asia/Kolkata')), false) as later,
  (i.waiting_late or coalesce(t.due_at < now(), false) or (t.id is null and coalesce(i.plan_on < crm_private.today_ist(), false))) as late,
  (t.id is null and i.plan_on is null and i.kind in ('lead', 'order', 'case', 'insurance', 'opinion', 'review', 'referral')) as nobody,
  greatest(0, case when t.due_at is not null then floor(extract(epoch from now() - t.due_at) / 86400) when i.plan_on is not null then crm_private.today_ist() - i.plan_on
                   when i.kind in ('lead', 'order', 'case', 'insurance', 'opinion', 'opd') then floor(extract(epoch from now() - i.since) / 86400) else 0 end)::int as days_late
from crm_private.open_item i
left join lateral (select k.* from crm.task k where k.id = coalesce(i.task_id, (select n.id from crm.task n where n.subject_type = 'open_item' and n.subject_id = i.id and n.status = 'open' and n.deleted_at is null limit 1))) t on true
left join lateral (
  select coalesce(nullif(c.procedure_text, ''), case a.admission_type when 'emergency' then 'Emergency admission' when 'direct' then 'Direct admission' else 'Admission' end || coalesce(': ' || sp.name, '')) as what, null::uuid as consultant_id, null::text as doctor
  from crm.admission a left join crm.admission_case c on c.id = a.admission_case_id left join crm.speciality sp on sp.id = a.speciality_id
  where i.kind in ('stay', 'home') and a.id = case i.kind when 'stay' then i.id else (select d.admission_id from crm.discharge_case d where d.id = i.id) end
  union all
  -- After going home: what the patient was treated for, and by whom. The caller must know it before the phone rings.
  (select coalesce(nullif(c.procedure_text, ''), case a.admission_type when 'emergency' then 'Emergency admission' when 'direct' then 'Direct admission' else 'Admission' end || coalesce(': ' || sp.name, '')), d.id, d.full_name
  from crm.admission a left join crm.admission_case c on c.id = a.admission_case_id left join crm.speciality sp on sp.id = a.speciality_id left join crm.consultant d on d.id = a.consultant_id
  where i.kind in ('followup', 'problem', 'unreached', 'homecare') and a.person_id = i.person_id and a.centre_id = i.centre_id and a.deleted_at is null and a.discharged_at is not null
  order by (a.id = case when i.kind = 'followup' then (select f.admission_id from crm.followup_task f where f.id = i.id) end) desc nulls last, a.discharged_at desc limit 1)
  union all
  select coalesce(nullif(c.procedure_text, ''), case a.admission_type when 'emergency' then 'Emergency admission' when 'direct' then 'Direct admission' else 'Admission' end || coalesce(': ' || sp.name, '')), d.id, d.full_name
  from crm.insurance_request q left join crm.admission a on a.id = q.admission_id left join crm.admission_case c on c.id = coalesce(q.admission_case_id, a.admission_case_id)
    left join crm.speciality sp on sp.id = coalesce(a.speciality_id, c.speciality_id) left join crm.consultant d on d.id = coalesce(a.consultant_id, c.consultant_id)
  where i.kind = 'insurance' and q.id = i.id) h on i.kind in ('stay', 'home', 'insurance', 'followup', 'problem', 'unreached', 'homecare')
left join crm.task_type tt on tt.id = t.task_type_id left join crm.role r on r.id = t.owner_role_id left join crm.staff s on s.id = t.owner_staff_id;
