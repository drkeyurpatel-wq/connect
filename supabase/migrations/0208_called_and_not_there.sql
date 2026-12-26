-- 0208: the patient who is called and is not there, and the one who leaves without having seen the doctor.
-- Until now a called patient who did not come blocked the doctor's room on every screen, and a walk-in who gave up and went home disappeared without a trace: the visit was cancelled, nobody called, no number counted it. A booked patient who gave up was written down as "did not come".
-- 1. New steps of a visit (crm.opd_step): called_again (the waiting-room screen shows and sounds the token once more), not_here (back to waiting, behind those who are here, and named at the bottom of the waiting-room screen), here_again (the old place in the queue), left_unseen.
--    The doctor may do the first two for the own patients.
-- 2. left_unseen writes unseen_at, opens a return visit to the same doctor, and the call centre gets the call at once with a script of its own. The visit shows on "OPD now", in the history of the patient and under "Where we lose patients".
-- 3. "Checked in by mistake" on the page of a visit now takes the check-in back in the same way as at the check-in desk (crm.check_in_undo, all day long), so a moved booking goes back to its own day and the history says it.
-- Safe to run twice. Run it again after the files that write opd_step (0027 and later), opd_flow (0145, 0207), doctor_day (0142, 0201), opd_page, opd_board, token_card and check_in_desk (0151, 0207), side_more, call_card (0195), leak_items (0158, 0200), check_in_undo (0151), chart_log (0206) and watch_now (0164).
-- Rollback: run the older files of these functions; the new column can stay.

alter table crm.opd_visit add column if not exists unseen_at timestamptz;
comment on column crm.opd_visit.unseen_at is 'The patient left without having seen the doctor. The visit itself is closed as cancelled.';
comment on column crm.opd_visit.missed_call_at is 'Called to the doctor and not there. Empty again as soon as the patient is back or has been called in.';
comment on column crm.opd_visit.recalled_at is 'Called a second time: the waiting-room screen shows the token again.';

create or replace function crm_private.opd_step(p_visit uuid, p_step text)
returns void language plpgsql security definer set search_path to ''
as $$
declare v crm.opd_visit; v_h1 text; v_more jsonb := '{}'::jsonb; v_due uuid; v_min int; k record;
begin
  select * into v from crm.opd_visit where id = p_visit and deleted_at is null for update;
  if v.id is null then
    raise exception 'Visit not found';
  end if;
  if not (crm_private.can('opd.manage', v.centre_id) or (p_step in ('called_in', 'called_again', 'not_here') and crm_private.can('opd.outcome', v.centre_id) and v.consultant_id = crm_private.own_consultant_id())) then
    raise exception 'You are not allowed to do this at this centre' using errcode = 'insufficient_privilege';
  end if;
  if v.status in ('left', 'cancelled') then
    raise exception 'This visit is already closed';
  end if;
  select health1_id into v_h1 from crm.person where id = v.person_id;
  if p_step = 'vitals_done' and v.status = 'waiting' then
    update crm.opd_visit set status = 'vitals_done', vitals_at = now() where id = v.id;
  elsif p_step = 'called_in' and v.status in ('waiting', 'vitals_done') then
    update crm.opd_visit set status = 'in_consult', called_at = now(), recalled_at = null, missed_call_at = null where id = v.id;
  elsif p_step = 'called_again' and v.status = 'in_consult' and v.outcome_id is null then
    update crm.opd_visit set recalled_at = now() where id = v.id;
  elsif p_step = 'not_here' and v.status = 'in_consult' and v.outcome_id is null then
    update crm.opd_visit set status = case when v.vitals_at is not null then 'vitals_done' else 'waiting' end, called_at = null, recalled_at = null, missed_call_at = now() where id = v.id;
  elsif p_step = 'here_again' and v.status in ('waiting', 'vitals_done') and v.missed_call_at is not null then
    update crm.opd_visit set missed_call_at = null where id = v.id;
  elsif p_step = 'left_unseen' and v.status in ('waiting', 'vitals_done') then
    -- Written down on a later day (the evening asks for it): nobody knows any more how long the patient waited.
    v_min := case when v.visit_date = crm_private.today_ist() then greatest(0, round(extract(epoch from now() - v.arrived_at) / 60))::int end;
    update crm.opd_visit set status = 'cancelled', left_at = case when v_min is null then arrived_at else now() end, unseen_at = case when v_min is null then arrived_at else now() end where id = v.id;
    -- The booking has been used: the patient did come. It must not come back as "did not come" in the evening.
    update crm.appointment set status = 'completed' where id = v.appointment_id and status = 'arrived';
    for k in select t.id, tt.code from crm.task t join crm.task_type tt on tt.id = t.task_type_id where t.subject_type = 'opd_visit' and t.subject_id = v.id and t.status = 'open' and t.deleted_at is null loop
      perform crm_private.finish_task(k.id, case when k.code = 'OPD_ADVICE_MISSING' then 'done' else 'cancelled' end, 'The patient left without seeing the doctor', 'screen', null, null);
    end loop;
    v_due := crm_private.visit_due_add('REVIEW', v.centre_id, v.person_id, v.consultant_id, v.speciality_id, crm_private.today_ist(),
      'Left without having seen the doctor' || case when v_min >= 10 then ', after waiting ' || v_min || ' minutes' else '' end || case when v.missed_call_at is not null then '. Was called and was not there' else '' end || '.', null, v.id, null, crm_private.today_ist());
    perform crm_private.new_task('VISIT_BOOK', v.centre_id, v.person_id, 'followup', v_due, 'Left without seeing the doctor: call and give a new time', null, null, 120);
    v_more := jsonb_strip_nulls(jsonb_build_object('waited_minutes', v_min, 'followup_task_id', v_due));
  elsif p_step = 'consult_ended' and v.status = 'in_consult' then
    update crm.opd_visit set status = 'consult_done', consult_ended_at = now() where id = v.id;
  elsif p_step = 'billing_done' and v.status = 'consult_done' and v.billing_done_at is null then
    update crm.opd_visit set billing_done_at = now() where id = v.id;
    return;
  elsif p_step = 'left' and v.status = 'consult_done' then
    if v.outcome_id is null then
      raise exception 'Pick what the visit ended with before the patient leaves' using errcode = 'check_violation';
    end if;
    perform crm_private.opd_close(v);
    return;
  elsif p_step = 'cancelled' and v.status in ('waiting', 'vitals_done') then
    update crm.opd_visit set status = 'cancelled', left_at = now() where id = v.id;
    if v.appointment_id is not null then
      update crm.appointment set status = 'booked' where id = v.appointment_id and status = 'arrived';
    end if;
    return;
  else
    raise exception 'That step does not come next for this patient' using errcode = 'check_violation';
  end if;
  perform crm_private.write_event('opd.visit.' || p_step, v.centre_id, 'opd_visit', v.id, jsonb_build_object('visit_id', v.id) || v_more,
    v.person_id, v_h1, null, null, null, 'screen', null, null, v.speciality_id, v.consultant_id);
end $$;

-- A wrong check-in can be put right all day long; the 30 minutes stay for the short list at the check-in desk, which works out its own button.
select crm_private.put_in('crm_private.check_in_undo(uuid)', 'v.visit_date < crm_private.today_ist()', array[$a$if v.arrived_at < now() - interval '30 minutes' then raise exception$a$, $b$if v.visit_date < crm_private.today_ist() then raise exception$b$]);

-- Who is called and not there stands behind the others and is marked.
select crm_private.put_in('crm_private.opd_flow(uuid)', $m$'away'$m$, array[
  $a$'blank', case when v.status = 'consult_done' and v.outcome_id is null then true end)) order by v.pr desc, v.arrived_at) from v where$a$,
  $b$'blank', case when v.status = 'consult_done' and v.outcome_id is null then true end, 'away', case when v.status in ('waiting', 'vitals_done') and v.missed_call_at is not null then v.missed_call_at end)) order by (v.status in ('waiting', 'vitals_done') and v.missed_call_at is not null), v.pr desc, v.arrived_at) from v where$b$,
  $a$'gone', (select count(*) from v where status = 'left'), 'to_come'$a$,
  $b$'gone', (select count(*) from v where status = 'left'), 'unseen', (select count(*) from crm.opd_visit u where u.centre_id = any (v_c) and u.visit_date = v_today and u.unseen_at is not null and u.deleted_at is null and (v_own is null or u.consultant_id = v_own)), 'to_come'$b$,
  $a$    'can', jsonb_build_object('manage', crm_private.can_any('opd.manage'), 'own', v_own is not null)) into v;$a$,
  $b$    -- Left without having seen the doctor, with what has become of the call.
    'unseen', coalesce((select jsonb_agg(jsonb_build_object('id', u.id, 'pid', u.person_id, 'name', p.full_name, 'h1', p.health1_id, 'age', crm_private.age_of(p.date_of_birth), 'sex', p.gender, 'token', u.token_no, 'doctor', d.full_name, 'at', u.unseen_at, 'waited', round(extract(epoch from u.unseen_at - u.arrived_at) / 60), 'centre', c.name, 'booked', f.visit_on, 'state', case when f.status = 'due' and f.appointment_id is not null then 'booked' when f.status = 'due' then 'call' when f.status = 'done' then 'came' else 'no' end) order by u.unseen_at desc)
      from crm.opd_visit u join crm.person p on p.id = u.person_id and p.deleted_at is null left join crm.consultant d on d.id = u.consultant_id join crm.centre c on c.id = u.centre_id left join lateral (select x.status, x.appointment_id, x.visit_on from crm.followup_task x where x.opd_visit_id = u.id and x.step_code = 'REVIEW' and x.deleted_at is null order by x.created_at desc limit 1) f on true
      where u.centre_id = any (v_c) and u.visit_date = v_today and u.unseen_at is not null and u.deleted_at is null and (v_own is null or u.consultant_id = v_own)), '[]'::jsonb),
    'can', jsonb_build_object('manage', crm_private.can_any('opd.manage'), 'own', v_own is not null)) into v;$b$]);
select crm_private.put_in('crm_private.doctor_day()', $m$'away'$m$, array[
  $a$'last_on', h.last_on, 'ready', h.ready, 'pr', h.pr, 'type'$a$, $b$'last_on', h.last_on, 'ready', h.ready, 'pr', h.pr, 'away', case when x.status in ('waiting', 'vitals_done') then x.missed_call_at end, 'type'$b$,
  $a$when x.status in ('waiting', 'vitals_done') then 2 else 3 end, h.pr desc, x.arrived_at)$a$, $b$when x.status in ('waiting', 'vitals_done') then 2 else 3 end, (x.status in ('waiting', 'vitals_done') and x.missed_call_at is not null), h.pr desc, x.arrived_at)$b$]);
select crm_private.put_in('crm_private.opd_page(uuid)', $m$'unseen_at'$m$, array[
  $a$'left_at', v.left_at, 'appointment_id', v.appointment_id,$a$, $b$'left_at', v.left_at, 'unseen_at', v.unseen_at, 'missed_call_at', v.missed_call_at, 'recalled_at', v.recalled_at, 'appointment_id', v.appointment_id,$b$,
  $a$and x.id <> v.id order by coalesce(crm_private.loyalty_priority(x.person_id), 0) desc, x.arrived_at limit 1), 'can_advise'$a$, $b$and x.id <> v.id order by (x.missed_call_at is not null), coalesce(crm_private.loyalty_priority(x.person_id), 0) desc, x.arrived_at limit 1), 'can_advise'$b$]);
select crm_private.put_in('crm_private.opd_board(uuid,uuid)', $m$'away'$m$, array[
  $a$select jsonb_agg(z.j order by z.pr desc, z.arrived_at) from (select case$a$, $b$select jsonb_agg(z.j order by z.away, z.pr desc, z.arrived_at) from (select v.status in ('waiting', 'vitals_done') and v.missed_call_at is not null as away, case$b$,
  $a$'walk_in', v.is_walk_in, 'practice', v.is_training,$a$, $b$'walk_in', v.is_walk_in, 'away', case when v.status in ('waiting', 'vitals_done') then v.missed_call_at end, 'practice', v.is_training,$b$]);
select crm_private.put_in('crm_private.token_card(uuid)', 'missed_call_at', array[
  $a$and x.status in ('waiting', 'vitals_done') and x.deleted_at is null and x.id <> v.id$a$, $b$and x.status in ('waiting', 'vitals_done') and x.missed_call_at is null and x.deleted_at is null and x.id <> v.id$b$]);
select crm_private.put_in('crm_private.side_more(crm.line_row)', 'missed_call_at', array[
  $a$'called', x.called_at, 'advised', x.outcome_id is not null,$a$, $b$'called', x.called_at, 'recalled', x.recalled_at, 'away', x.missed_call_at, 'advised', x.outcome_id is not null,$b$]);

-- People who are not there do not wait: neither for the desk's count, nor for the warning that patients wait too long.
select crm_private.put_in('crm_private.check_in_desk(uuid,boolean)', 'missed_call_at', array[
  $a$count(*) filter (where x.status in ('waiting', 'vitals_done')) as waiting, count(*) filter (where x.status = 'in_consult') as inside, min(x.arrived_at) filter (where x.status in ('waiting', 'vitals_done')) as longest$a$,
  $b$count(*) filter (where x.status in ('waiting', 'vitals_done') and x.missed_call_at is null) as waiting, count(*) filter (where x.status = 'in_consult') as inside, min(x.arrived_at) filter (where x.status in ('waiting', 'vitals_done') and x.missed_call_at is null) as longest$b$]);
select crm_private.put_in('crm_private.watch_now(uuid[])', 'o.missed_call_at is null', array[
  $a$o.status in ('waiting', 'vitals_done') and o.deleted_at is null and o.arrived_at < now() - make_interval(mins => r.x::int) where r.code = 'OPD_WAITING'$a$,
  $b$o.status in ('waiting', 'vitals_done') and o.missed_call_at is null and o.deleted_at is null and o.arrived_at < now() - make_interval(mins => r.x::int) where r.code = 'OPD_WAITING'$b$]);
-- The doctor sees how many gave up today, and the history of the patient says it.
select crm_private.put_in('crm_private.doctor_day()', $m$'unseen'$m$, array[
  $a$    'deciding', (select jsonb_build_object('n', count(*),$a$,
  $b$    'unseen', (select count(*) from crm.opd_visit u where u.consultant_id = v_c and u.visit_date = crm_private.today_ist() and u.unseen_at is not null and u.deleted_at is null),
    'deciding', (select jsonb_build_object('n', count(*),$b$]);
do $do$ declare r record; begin
  for r in select p.oid::regprocedure::text as sig from pg_proc p where p.pronamespace = 'crm_private'::regnamespace and p.proname = 'chart_log' loop
    perform crm_private.put_in(r.sig, $m$'unseen'$m$, array[
      $a$    union all select t.reported_at, 'report', 'tests',$a$,
      $b$    union all select v.unseen_at, 'unseen', 'visits', d.full_name, null, null, '/opd/' || v.id, 'bad' from crm.opd_visit v left join crm.consultant d on d.id = v.consultant_id where v.centre_id = any (v_opd) and v.person_id = p_person and v.deleted_at is null and v.unseen_at is not null
    union all select t.reported_at, 'report', 'tests',$b$]);
  end loop;
end $do$;

-- The call to somebody who gave up waiting is another call than the one for a return visit: it begins with an apology.
select crm_private.put_in('crm_private.call_card(uuid)', ':UNSEEN', array[
  $a$where s.task_codes && array[v_code, v_code || ':' || f.step_code, v_code || ':' || f.kind] and s.active$a$,
  $b$where s.task_codes && array[v_code, v_code || ':' || f.step_code, v_code || ':' || f.kind, case when exists (select 1 from crm.opd_visit u where u.id = f.opd_visit_id and u.unseen_at is not null) then v_code || ':UNSEEN' end] and s.active$b$,
  $a$order by ((v_code || ':' || f.step_code) = any (s.task_codes)) is true desc,$a$, $b$order by ((v_code || ':UNSEEN') = any (s.task_codes)) is true desc, ((v_code || ':' || f.step_code) = any (s.task_codes)) is true desc,$b$]);
insert into crm.kb_article (kind, desk, situation, title, body, task_codes, display_order)
select 'script', (select a.desk from crm.kb_article a where 'VISIT_BOOK' = any (a.task_codes) and a.deleted_at is null order by a.display_order limit 1), 'A patient waited in the OPD and went home without having seen the doctor', 'Left without seeing the doctor: say sorry and give a time', E'Say: "Namaste, I am <your name> from Health1 Hospital. You were with us today and could not see Dr <doctor''s name>. I am sorry that you had to wait."\nListen. If the patient feels worse or has pain in the chest, trouble breathing or a bleeding: tell them to come to emergency now, and tell the doctor.\nGive a fixed time tomorrow or the next day, early in the doctor''s hours, and say that the front desk knows about it.\nIf the doctor also sees patients by video: offer it.\nIf they went to another hospital: thank them, wish them well, and record the reason.', array['VISIT_BOOK:UNSEEN'], 21
where not exists (select 1 from crm.kb_article a where 'VISIT_BOOK:UNSEEN' = any (a.task_codes) and a.deleted_at is null);

-- Where we lose patients: these visits have a line of their own.
select crm_private.put_in('crm_private.leak_items(uuid[],date,date,text)', 'unseen_at', array[
  $a$coalesce(f.to_speciality_id, co.speciality_id), case f.step_code when 'REVIEW' then 'Come back to the doctor' else 'See another doctor' end, null,$a$,
  $b$coalesce(f.to_speciality_id, co.speciality_id), case when exists (select 1 from crm.opd_visit u where u.id = f.opd_visit_id and u.unseen_at is not null) then 'Left without being seen' when f.step_code = 'REVIEW' then 'Come back to the doctor' else 'See another doctor' end, null,$b$]);
