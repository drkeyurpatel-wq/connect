-- 0123: departments joined around one surgery patient.
--   1. Papers before the admission tick themselves when the app already knows the fact (theatre booked, bed held, insurer approved, cost agreed, patient told),
--      and come back when it is no longer so. Clinical, consent and ID papers are always ticked by a person.
--   2. The family agrees to the cost: by fixing a date, or by one tap.
--   3. The admission date and the operation date have to fit; the desk that has to move is told.
--   4. When a family is not going ahead, the theatre slot, the held bed and the insurer's request are let go at the same moment.
--   5. Follow-up calls fall in desk hours; a moved date is called again; an appointment made for today or tomorrow counts as confirmed.
-- Rollback: disable the triggers bed_papers, ot_booking_papers, insurance_request_papers, estimate_papers, admission_case_papers and event_papers, and put back the
--   earlier text of case_set_date, case_close_lost, case_schedule_follow_up, ot_book, ot_move, appointment_book, appointment_reschedule, day_before_calls, case_page
--   and surgery_board from migrations 0109 to 0122. The new columns can stay; nothing older reads them.

-- 1. A paper can follow a fact the app already knows.
alter table crm.checklist_item_template add column if not exists auto_code text
  check (auto_code in ('COST_ACCEPTED', 'PAYER_KNOWN', 'APPROVAL_ASKED', 'APPROVAL_RECEIVED', 'THEATRE_BOOKED', 'THEATRE_TEAM', 'IMPLANT_READY', 'BED_HELD', 'PATIENT_TOLD'));
comment on column crm.checklist_item_template.auto_code is 'What the app can see for itself. The paper is ticked when it is true, and comes back when it is no longer true.';
alter table crm.checklist_item add column if not exists by_app boolean not null default false;

update crm.checklist_item_template t set auto_code = x.code
from (values ('Estimate accepted by the patient', 'COST_ACCEPTED'), ('Payer confirmed', 'PAYER_KNOWN'), ('Pre-authorisation or PMJAY approval asked for', 'APPROVAL_ASKED'), ('Pre-authorisation or PMJAY approval received', 'APPROVAL_RECEIVED'),
  ('Theatre or cath lab slot booked', 'THEATRE_BOOKED'), ('Surgeon and anaesthetist confirmed', 'THEATRE_TEAM'), ('Implant and special items confirmed with stores', 'IMPLANT_READY'), ('Room type confirmed and bed held', 'BED_HELD'), ('Bed given', 'BED_HELD'),
  ('Fasting time, what to bring, arrival time and gate sent to the patient', 'PATIENT_TOLD')) x(name, code)
where t.name = x.name and t.deleted_at is null and t.auto_code is null;

insert into crm.loop_rule (code, name, days, display_order)
select 'THEATRE_GAP', 'Tell the counsellor when the operation is more than this many days after the admission', 2, 70
where not exists (select 1 from crm.loop_rule where code = 'THEATRE_GAP');

-- The patient was told everything after the date was last fixed. A new date has to be told again.
create or replace function crm_private.case_told(p_case uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from crm.task t join crm.task_type tt on tt.id = t.task_type_id where tt.code = 'PREOP_CALL' and t.subject_type = 'admission_case' and t.subject_id = p_case and t.status = 'done' and t.deleted_at is null
    and t.completed_at > coalesce((select max(e.occurred_at) from crm.event e where e.name = 'admission.date.booked' and e.subject_type = 'admission_case' and e.subject_id = p_case), '-infinity'));
$$;

-- What the app knows, in a few words for the desk; null when it is not so.
create or replace function crm_private.paper_fact(p_code text, p_case uuid) returns text
language plpgsql stable security definer set search_path = '' as $$
declare c crm.admission_case; o crm.ot_booking; v text;
begin
  select * into c from crm.admission_case where id = p_case;
  if p_code in ('THEATRE_BOOKED', 'THEATRE_TEAM', 'IMPLANT_READY') then
    select * into o from crm.ot_booking b where b.admission_case_id = p_case and b.status <> 'cancelled' and b.deleted_at is null order by b.slot_start desc limit 1;
    if o.id is null or (c.planned_admission_on is not null and (o.slot_start at time zone 'Asia/Kolkata')::date < c.planned_admission_on) then return null; end if;
    if p_code = 'THEATRE_BOOKED' then return (select t.name from crm.theatre t where t.id = o.theatre_id) || ', ' || to_char(o.slot_start at time zone 'Asia/Kolkata', 'FMDD Mon FMHH12:MI am'); end if;
    if p_code = 'IMPLANT_READY' then return case when o.implant_ready then 'Marked ready on the theatre list' end; end if;
    return case when o.consultant_id is not null and nullif(btrim(coalesce(o.anaesthetist, '')), '') is not null then (select d.full_name from crm.consultant d where d.id = o.consultant_id) || ', anaesthetist ' || btrim(o.anaesthetist) end;
  elsif p_code = 'BED_HELD' then
    select 'Bed ' || b.code into v from crm.bed b where b.reserved_case_id = p_case and b.deleted_at is null limit 1;
    if v is null then select 'Bed ' || b.code into v from crm.admission a join crm.bed b on b.id = a.current_bed_id where a.admission_case_id = p_case and a.status in ('arrived', 'admitted') and a.deleted_at is null limit 1; end if;
    return v;
  elsif p_code = 'COST_ACCEPTED' then
    return (select 'The family agreed' from crm.estimate e where e.admission_case_id = p_case and e.deleted_at is null and e.latest_version_no > 0 and e.accepted_version_no = e.latest_version_no);
  elsif p_code in ('PAYER_KNOWN', 'APPROVAL_ASKED', 'APPROVAL_RECEIVED') then
    select y.name into v from crm.insurance_request q join crm.payer y on y.id = q.payer_id
    where q.admission_case_id = p_case and q.deleted_at is null and q.status <> 'withdrawn' and (p_code = 'PAYER_KNOWN' or q.kind = 'preauth')
      and (p_code <> 'APPROVAL_ASKED' or q.status <> 'to_send') and (p_code <> 'APPROVAL_RECEIVED' or q.status in ('approved', 'partly_approved')) order by q.created_at desc limit 1;
    return case when v is null then null when p_code = 'PAYER_KNOWN' then v when p_code = 'APPROVAL_ASKED' then 'Sent to ' || v else 'Approved by ' || v end;
  elsif p_code = 'PATIENT_TOLD' then
    return case when crm_private.case_told(p_case) then 'Told on the call before the admission' end;
  end if;
  return null;
end $$;

-- Brings the papers of one patient in line with what is known: who pays, and every paper that follows a fact.
create or replace function crm_private.papers_auto(p_case uuid) returns int
language plpgsql security definer set search_path = '' as $$
declare c crm.admission_case; i crm.checklist_instance; it record; v_say text; n int := 0; v_tt uuid; v_item uuid; v_task uuid; v_due timestamptz; v_total int; v_left int; v_h1 text;
begin
  select * into c from crm.admission_case where id = p_case and deleted_at is null;
  if c.id is null or c.closed_at is not null or exists (select 1 from crm.admission a where a.admission_case_id = c.id and a.deleted_at is null and a.status in ('admitted', 'discharged')) then return 0; end if;
  select * into i from crm.checklist_instance where admission_case_id = c.id and deleted_at is null for update;
  if i.id is null then return 0; end if;

  if c.payer_type is not null then
    -- Another way of paying needs other papers.
    select id into v_tt from crm.task_type where code = 'CHECKLIST_ITEM' and active and deleted_at is null;
    for it in select x.* from crm.checklist_item_template x where x.checklist_template_id = i.checklist_template_id and x.active and x.deleted_at is null and c.payer_type = any (x.only_payer_types)
                and not exists (select 1 from crm.checklist_item ci where ci.checklist_instance_id = i.id and ci.item_template_id = x.id and ci.deleted_at is null) order by x.display_order loop
      v_due := crm_private.checklist_due(c.planned_admission_on, it.due_hours_before);
      insert into crm.checklist_item (centre_id, checklist_instance_id, item_template_id, group_code, name, owner_role_id, due_hours_before, due_at, display_order)
      values (c.centre_id, i.id, it.id, it.group_code, it.name, it.owner_role_id, it.due_hours_before, v_due, it.display_order) returning id into v_item;
      if v_tt is not null then
        v_task := crm_private.create_task(v_tt, c.centre_id, c.person_id, null, 'checklist_item', v_item, null, null);
        update crm.task set title = it.name, owner_role_id = it.owner_role_id, due_at = v_due, warn_at = v_due - interval '4 hours',
          owner_staff_id = case when it.owner_role_id = (select id from crm.role where code = 'counsellor') then c.counsellor_staff_id end where id = v_task;
        update crm.checklist_item set task_id = v_task where id = v_item;
      end if;
      n := n + 1;
    end loop;
    for it in select ci.id, ci.task_id from crm.checklist_item ci join crm.checklist_item_template x on x.id = ci.item_template_id
              where ci.checklist_instance_id = i.id and ci.deleted_at is null and ci.status in ('pending', 'blocked') and x.only_payer_types is not null and not c.payer_type = any (x.only_payer_types) loop
      update crm.checklist_item set status = 'waived', by_app = true, note = 'Not needed for the way this patient pays', done_at = now(), done_by = null where id = it.id;
      if it.task_id is not null then perform crm_private.finish_task(it.task_id, 'cancelled', 'Not needed for the way this patient pays', 'engine', null, null); end if;
      n := n + 1;
    end loop;
  end if;

  for it in select ci.id, ci.status, ci.by_app, ci.note, ci.task_id, ci.due_at, ci.group_code, x.auto_code, (x.only_payer_types is null or coalesce(c.payer_type = any (x.only_payer_types), false)) as applies
            from crm.checklist_item ci join crm.checklist_item_template x on x.id = ci.item_template_id where ci.checklist_instance_id = i.id and ci.deleted_at is null and (x.auto_code is not null or (ci.by_app and ci.status = 'waived')) loop
    v_say := case when it.applies and it.auto_code is not null then crm_private.paper_fact(it.auto_code, c.id) end;
    if v_say is not null and it.status in ('pending', 'blocked', 'waived') and (it.status <> 'waived' or it.by_app) then
      update crm.checklist_item set status = 'done', by_app = true, note = v_say, done_at = now(), done_by = null where id = it.id;
      if it.task_id is not null then perform crm_private.finish_task(it.task_id, 'done', v_say, 'engine', null, null); end if;
      n := n + 1;
    elsif v_say is not null and it.status = 'done' and it.by_app and it.note is distinct from v_say then
      update crm.checklist_item set note = v_say where id = it.id;
    elsif v_say is null and it.by_app and it.applies and it.status in ('done', 'waived') then
      update crm.checklist_item set status = 'pending', by_app = false, note = null, done_at = null, done_by = null where id = it.id;
      update crm.task set status = 'open', completed_at = null, completed_by = null, in_time = null, cancel_reason = null, note = null, warned_at = null, missed_at = null, due_at = greatest(it.due_at, now() + interval '2 hours'), warn_at = greatest(it.due_at, now() + interval '2 hours') - interval '1 hour'
      where id = it.task_id and status <> 'open';
      n := n + 1;
    end if;
  end loop;

  if n > 0 then
    select count(*), count(*) filter (where status in ('pending', 'blocked')) into v_total, v_left from crm.checklist_item where checklist_instance_id = i.id and deleted_at is null;
    if v_left = 0 and v_total > 0 and i.cleared_at is null then
      update crm.checklist_instance set cleared_at = now() where id = i.id;
      select health1_id into v_h1 from crm.person where id = c.person_id;
      perform crm_private.write_event('preadmission.cleared', c.centre_id, 'admission_case', c.id, jsonb_build_object('admission_case_id', c.id, 'checklist_instance_id', i.id, 'readiness_score', 100), c.person_id, v_h1, null, null, null, 'engine', 'engine');
    elsif v_left > 0 and i.cleared_at is not null then
      update crm.checklist_instance set cleared_at = null where id = i.id;
    end if;
  end if;
  return n;
end $$;

create or replace function crm_private.papers_follow() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v uuid;
begin
  begin
    for v in select distinct x::uuid from unnest(array[to_jsonb(new) ->> tg_argv[0], case when tg_op = 'UPDATE' then to_jsonb(old) ->> tg_argv[0] end]) x where x is not null loop
      perform crm_private.papers_auto(v);
    end loop;
  exception when others then
    -- What the staff member did must never fail because of a paper.
    raise warning 'papers_follow skipped % %: %', tg_table_name, new.id, sqlerrm;
  end;
  return null;
end $$;
create trigger bed_papers after update of reserved_case_id on crm.bed for each row when (old.reserved_case_id is distinct from new.reserved_case_id) execute function crm_private.papers_follow('reserved_case_id');
create trigger ot_booking_papers after insert or update on crm.ot_booking for each row when (new.admission_case_id is not null) execute function crm_private.papers_follow('admission_case_id');
create trigger insurance_request_papers after insert or update on crm.insurance_request for each row when (new.admission_case_id is not null) execute function crm_private.papers_follow('admission_case_id');
create trigger estimate_papers after update on crm.estimate for each row execute function crm_private.papers_follow('admission_case_id');
create trigger admission_case_papers after update of payer_type on crm.admission_case for each row when (old.payer_type is distinct from new.payer_type) execute function crm_private.papers_follow('id');

-- 2. The family agrees to the cost: by fixing a date, or by saying so.
create or replace function crm_private.estimate_agreed(p_case uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
declare e crm.estimate; c crm.admission_case;
begin
  update crm.estimate set accepted_version_no = latest_version_no where admission_case_id = p_case and deleted_at is null and latest_version_no > 0 and accepted_version_no is distinct from latest_version_no returning * into e;
  if e.id is null then return false; end if;
  select * into c from crm.admission_case where id = p_case;
  perform crm_private.write_event('estimate.accepted', c.centre_id, 'admission_case', c.id, jsonb_build_object('admission_case_id', c.id, 'estimate_id', e.id, 'version_no', e.latest_version_no),
    c.person_id, (select health1_id from crm.person where id = c.person_id), null, null, null, 'screen', null, null, c.speciality_id, c.consultant_id);
  return true;
end $$;
create or replace function crm_private.estimate_accept(p_case uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare c crm.admission_case := crm_private.case_for_work(p_case);
begin
  if not exists (select 1 from crm.estimate where admission_case_id = c.id and latest_version_no > 0 and deleted_at is null) then raise exception 'Write the cost first' using errcode = 'check_violation'; end if;
  perform crm_private.estimate_agreed(c.id);
end $$;
create or replace function crm.estimate_accept(p_case uuid) returns void language sql set search_path = '' as $$ select crm_private.estimate_accept(p_case) $$;

-- 3. The admission date and the operation date must fit. The desk that has to move is told.
create or replace function crm_private.dates_agree(p_case uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare c crm.admission_case; o crm.ot_booking; v_on date; v_task uuid; v_title text;
begin
  select * into c from crm.admission_case where id = p_case and closed_at is null and deleted_at is null;
  if c.id is null or c.planned_admission_on is null or exists (select 1 from crm.admission a where a.admission_case_id = c.id and a.deleted_at is null and a.status <> 'cancelled') then return; end if;
  select * into o from crm.ot_booking b where b.admission_case_id = c.id and b.status = 'booked' and b.deleted_at is null order by b.slot_start desc limit 1;
  if o.id is null then return; end if;
  v_on := (o.slot_start at time zone 'Asia/Kolkata')::date;
  if v_on < c.planned_admission_on then
    v_title := 'The patient now comes in on ' || to_char(c.planned_admission_on, 'FMDD Mon') || ': move the operation from ' || to_char(v_on, 'FMDD Mon');
    v_task := crm_private.new_task('SURGERY_REDATE', o.centre_id, o.person_id, 'ot_booking', o.id, v_title, (select id from crm.role where code = 'ot_coordinator'));
    update crm.task set title = v_title where id = v_task;
    return;
  end if;
  perform crm_private.close_tasks('SURGERY_REDATE', 'ot_booking', o.id, 'done', 'The dates agree again');
  if v_on > c.planned_admission_on + crm_private.rule_days('THEATRE_GAP', 2) then
    v_title := 'The operation is on ' || to_char(v_on, 'FMDD Mon') || ': tell the patient and change the admission date';
    v_task := crm_private.new_task('SURGERY_REDATE', c.centre_id, c.person_id, 'admission_case', c.id, v_title, null, c.counsellor_staff_id);
    update crm.task set title = v_title where id = v_task;
  else
    perform crm_private.close_tasks('SURGERY_REDATE', 'admission_case', c.id, 'done', 'The dates agree again');
  end if;
end $$;
create or replace function crm_private.event_papers() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_case uuid;
begin
  begin
    v_case := case new.subject_type when 'admission_case' then new.subject_id when 'ot_booking' then (select o.admission_case_id from crm.ot_booking o where o.id = new.subject_id) end;
    if new.name in ('ot.slot.booked', 'ot.slot.changed', 'admission.date.booked') then perform crm_private.dates_agree(v_case); end if;
    if new.name in ('admission.date.booked', 'admission_case.preop_call') then perform crm_private.papers_auto(v_case); end if;
  exception when others then
    raise warning 'event_papers skipped % (%): %', new.name, new.subject_id, sqlerrm;
  end;
  return null;
end $$;
-- The name puts it after event_loops, which first closes the old work.
create trigger event_papers after insert on crm.event for each row when (new.name = any (array['ot.slot.booked', 'ot.slot.changed', 'admission.date.booked', 'admission_case.preop_call'])) execute function crm_private.event_papers();

-- 4. A family that is not going ahead: the theatre slot, the held bed and the insurer's request are let go at the same moment.
create or replace function crm_private.case_let_go(p_case uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare c crm.admission_case; o crm.ot_booking; b crm.bed; q crm.insurance_request; v_h1 text; t record;
begin
  select * into c from crm.admission_case where id = p_case;
  select health1_id into v_h1 from crm.person where id = c.person_id;
  for o in select * from crm.ot_booking where admission_case_id = c.id and status = 'booked' and deleted_at is null for update loop
    update crm.ot_booking set status = 'cancelled', cancel_reason_id = (select id from crm.ot_reason where code = 'PATIENT_CANCELLED'), cancelled_at = now() where id = o.id;
    perform crm_private.write_event('ot.slot.cancelled', o.centre_id, 'ot_booking', o.id, jsonb_build_object('ot_booking_id', o.id, 'reason_code', 'PATIENT_CANCELLED', 'by_system', true), o.person_id, v_h1, null, null, null, 'screen');
  end loop;
  for b in select * from crm.bed where reserved_case_id = c.id for update loop
    update crm.bed set reserved_case_id = null where id = b.id;
    if b.status = 'reserved' then perform crm_private.bed_move_status(b.id, 'ready', 'The patient is not coming'); end if;
    perform crm_private.write_event('bed.released', b.centre_id, 'bed', b.id, jsonb_build_object('bed_id', b.id, 'admission_case_id', c.id), c.person_id, v_h1, null, null, null, 'screen');
  end loop;
  for q in select * from crm.insurance_request where admission_case_id = c.id and status in ('to_send', 'sent', 'query') and deleted_at is null for update loop
    update crm.insurance_request set status = 'withdrawn', decided_at = now(), note = coalesce(note, 'The patient is not going ahead') where id = q.id returning * into q;
    update crm.insurance_request set task_id = crm_private.insurance_request_next_task(q) where id = q.id;
    perform crm_private.write_event('insurance.request.withdrawn', q.centre_id, 'insurance_request', q.id, jsonb_build_object('insurance_request_id', q.id, 'kind', q.kind, 'status', q.status, 'payer_id', q.payer_id), q.person_id, v_h1);
  end loop;
  for t in select k.id from crm.task k where k.status = 'open' and k.deleted_at is null and ((k.subject_type = 'admission_case' and k.subject_id = c.id)
             or (k.subject_type = 'insurance_request' and k.subject_id in (select id from crm.insurance_request where admission_case_id = c.id)) or (k.subject_type = 'ot_booking' and k.subject_id in (select id from crm.ot_booking where admission_case_id = c.id))) loop
    perform crm_private.finish_task(t.id, 'cancelled', 'The patient is not going ahead', 'engine', null, null);
  end loop;
end $$;

-- 5. Small changes to what is there.
do $$
declare v_def text; v_new text;
begin
  -- The family fixes a date: they agree to the last cost they were told.
  v_def := pg_get_functiondef('crm_private.case_set_date'::regproc);
  v_new := replace(v_def, 'update crm.admission_case set planned_admission_on = p_on, decision = ''date_given'' where id = c.id;', 'update crm.admission_case set planned_admission_on = p_on, decision = ''date_given'' where id = c.id;' || E'\n  perform crm_private.estimate_agreed(c.id);');
  if v_new = v_def then raise exception 'case_set_date is not what this migration expects'; end if;
  execute v_new;
  v_def := pg_get_functiondef('crm_private.case_close_lost'::regproc);
  v_new := replace(v_def, 'c.person_id, v_h1, null, null, null, ''screen'', null, null, c.speciality_id, c.consultant_id);', 'c.person_id, v_h1, null, null, null, ''screen'', null, null, c.speciality_id, c.consultant_id);' || E'\n  perform crm_private.case_let_go(c.id);');
  if v_new = v_def then raise exception 'case_close_lost is not what this migration expects'; end if;
  execute v_new;
  -- Calls to a surgery patient fall in the hours the desk works.
  v_def := pg_get_functiondef('crm_private.case_schedule_follow_up'::regproc);
  v_new := replace(v_def, '  v_task := crm_private.create_task(v_tt, c.centre_id', '  v_due := crm_private.work_time((select owner_role_id from crm.task_type where id = v_tt), c.centre_id, v_due, 0);' || E'\n  v_task := crm_private.create_task(v_tt, c.centre_id');
  if v_new = v_def then raise exception 'case_schedule_follow_up is not what this migration expects'; end if;
  execute v_new;
  -- An operation cannot be before the day the patient comes in.
  v_def := pg_get_functiondef('crm_private.ot_book'::regproc);
  v_new := replace(v_def, '  if not v_emerg then' || E'\n    v_clash', '  if v_adm.id is null and not v_emerg and v_case.planned_admission_on > (v_start at time zone ''Asia/Kolkata'')::date then' || E'\n    raise exception ''The patient comes in on %. Pick that day or later, or ask the counsellor to change the date.'', to_char(v_case.planned_admission_on, ''FMDD Mon'') using errcode = ''check_violation'';\n  end if;\n  if not v_emerg then' || E'\n    v_clash');
  if v_new = v_def then raise exception 'ot_book is not what this migration expects'; end if;
  execute v_new;
  v_def := pg_get_functiondef('crm_private.ot_move'::regproc);
  v_new := replace(v_def, '  v_clash := crm_private.ot_clash(b.centre_id', '  if b.admission_id is null and exists (select 1 from crm.admission_case c where c.id = b.admission_case_id and c.planned_admission_on > (p_slot_start at time zone ''Asia/Kolkata'')::date) then' || E'\n    raise exception ''The patient comes in on %. Pick that day or later, or ask the counsellor to change the date.'', (select to_char(c.planned_admission_on, ''FMDD Mon'') from crm.admission_case c where c.id = b.admission_case_id) using errcode = ''check_violation'';\n  end if;\n  v_clash := crm_private.ot_clash(b.centre_id');
  if v_new = v_def then raise exception 'ot_move is not what this migration expects'; end if;
  execute v_new;
  -- Booked today for today or tomorrow: the patient has just agreed, so nobody calls to confirm. Moved: confirmed again for the new day.
  v_def := pg_get_functiondef('crm_private.appointment_book'::regproc);
  v_new := replace(v_def, E'  returning id into v_id;\n', E'  returning id into v_id;\n  update crm.appointment set confirmed_at = now(), confirmed_by = crm_private.current_staff_id() where id = v_id and (p_slot at time zone ''Asia/Kolkata'')::date <= crm_private.today_ist() + 1;\n');
  if v_new = v_def then raise exception 'appointment_book is not what this migration expects'; end if;
  execute v_new;
  v_def := pg_get_functiondef('crm_private.appointment_reschedule'::regproc);
  v_new := replace(v_def, 'rescheduled_count = rescheduled_count + 1 where id = a.id;', 'rescheduled_count = rescheduled_count + 1,' || E'\n    confirmed_at = case when (p_slot at time zone ''Asia/Kolkata'')::date <= crm_private.today_ist() + 1 then now() end, confirmed_by = case when (p_slot at time zone ''Asia/Kolkata'')::date <= crm_private.today_ist() + 1 then crm_private.current_staff_id() end where id = a.id;\n  perform crm_private.close_tasks(''APPT_CONFIRM'', ''appointment'', a.id, ''done'', ''Moved to another time'');');
  if v_new = v_def then raise exception 'appointment_reschedule is not what this migration expects'; end if;
  execute v_new;
  v_def := pg_get_functiondef('crm_private.day_before_calls'::regproc);
  v_new := replace(v_def, 't.subject_type = ''appointment'' and t.subject_id = x.id) loop', 't.subject_type = ''appointment'' and t.subject_id = x.id and (t.status = ''open'' or t.created_at >= (v_tom - 1)::timestamp at time zone ''Asia/Kolkata'')) loop');
  v_new := replace(v_new, 'and t.created_at > now() - interval ''3 days'') loop', 'and (t.status = ''open'' or t.created_at >= (v_tom - 1)::timestamp at time zone ''Asia/Kolkata'')) loop');
  if v_new not like '%t.status = ''open'' or t.created_at%t.status = ''open'' or t.created_at%' then raise exception 'day_before_calls is not what this migration expects'; end if;
  execute v_new;
  -- "Patient told" is said the same way everywhere.
  v_def := pg_get_functiondef('crm_private.case_page'::regproc);
  v_new := replace(v_def, 'case when exists (select 1 from crm.task t join crm.task_type tt on tt.id = t.task_type_id where tt.code = ''PREOP_CALL'' and t.subject_id = c.id and t.status = ''done'' and t.deleted_at is null) then ''done''', 'case when crm_private.case_told(c.id) then ''done''');
  if v_new = v_def then raise exception 'case_page is not what this migration expects'; end if;
  execute v_new;
  v_def := pg_get_functiondef('crm_private.surgery_board'::regproc);
  v_new := replace(v_def, 'case when exists (select 1 from crm.task t join crm.task_type tt on tt.id = t.task_type_id where tt.code = ''PREOP_CALL'' and t.subject_id = c.id and t.status = ''done'' and t.deleted_at is null) then ''done''', 'case when crm_private.case_told(c.id) then ''done''');
  if v_new = v_def then raise exception 'surgery_board is not what this migration expects'; end if;
  execute v_new;
end $$;

create or replace view crm.checklist_item_live with (security_invoker = true) as
 select ci.id, ci.centre_id, ci.checklist_instance_id, i.admission_case_id, ci.group_code, ci.name, ci.owner_role_id, r.name as owner_role_name, ci.due_at, ci.status, ci.note, ci.done_at, s.full_name as done_by_name, ci.display_order,
    ci.status = 'pending' and ci.due_at <= now() as is_late, ci.by_app
   from crm.checklist_item ci join crm.checklist_instance i on i.id = ci.checklist_instance_id join crm.role r on r.id = ci.owner_role_id left join crm.staff s on s.id = ci.done_by
  where ci.deleted_at is null;

revoke execute on function crm_private.case_told(uuid), crm_private.paper_fact(text, uuid), crm_private.papers_auto(uuid), crm_private.papers_follow(), crm_private.estimate_agreed(uuid), crm_private.dates_agree(uuid), crm_private.event_papers(), crm_private.case_let_go(uuid) from public, anon, authenticated;
revoke execute on function crm_private.estimate_accept(uuid), crm.estimate_accept(uuid) from public, anon;
grant execute on function crm_private.estimate_accept(uuid), crm.estimate_accept(uuid) to authenticated, service_role;

-- 6. Patients whose date is already fixed.
do $$ declare r record; begin
  for r in select c.id from crm.admission_case c where c.closed_at is null and c.deleted_at is null and c.planned_admission_on is not null and c.decision = 'date_given' loop perform crm_private.estimate_agreed(r.id); perform crm_private.papers_auto(r.id); perform crm_private.dates_agree(r.id); end loop;
end $$;
