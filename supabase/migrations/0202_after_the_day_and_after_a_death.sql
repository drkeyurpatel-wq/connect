-- 0202: two loose ends.
-- 1. The call of the day before a day-care session ends with that day. The nightly job marks a session nobody came to as "did not come" and gives the desk the call to find a new day; the call "confirm tomorrow's day-care" of the day before stayed open beside it, so two pieces of work stood there for one session, one of them senseless. Health checks and appointments closed theirs already.
-- 2. After a death the family is not asked how likely they are to recommend the hospital, nor how the knee is. The page for the feedback and the one for the questions 90, 180 and 365 days later stayed open, and a low mark reached nobody, because no call is made for a patient who has died. Both links stop with the death; whoever wants to write down a mark is told to write down a grievance, which has an owner and a limit.
-- Safe to run twice; run it again after the files of daycare_daily (0092), person_died (0155, 0157), survey_record (0066), patient_link_issue (0066) and stay_links_page (0143). Rollback: run those files again.
select crm_private.put_in('crm_private.daycare_daily()', 'Did not come', array[
  $a$    missed := missed + 1;$a$,
  $b$    perform crm_private.finish_task(t.id, 'cancelled', 'Did not come', 'daycare', null, null) from crm.task t where t.task_type_id = (select tt.id from crm.task_type tt where tt.code = 'DAYCARE_CONFIRM') and t.subject_type = 'daycare_session' and t.subject_id = r.id and t.status = 'open' and t.deleted_at is null;
    missed := missed + 1;$b$]);

select crm_private.finish_task(t.id, 'cancelled', 'The day is over', 'daycare', null, null) from crm.task t join crm.task_type tt on tt.id = t.task_type_id and tt.code = 'DAYCARE_CONFIRM'
where t.status = 'open' and t.deleted_at is null and t.subject_type = 'daycare_session' and exists (select 1 from crm.daycare_session s where s.id = t.subject_id and s.status <> 'booked');

do $do$ declare r record; begin
  for r in select p.oid::regprocedure::text as sig, p.proname from pg_proc p where p.pronamespace = 'crm_private'::regnamespace and p.proname in ('person_died', 'survey_record', 'patient_link_issue', 'stay_links_page') loop
    perform crm_private.put_in(r.sig, case r.proname when 'person_died' then 'crm.outcome_link' when 'stay_links_page' then '''died''' else 'write it down as a grievance' end, case r.proname
      when 'person_died' then array[$a$  update crm.family_link set revoked_at = now() where revoked_at is null and admission_id in (select x.id from crm.admission x where x.person_id = p.id);$a$,
        $b$  update crm.family_link set revoked_at = now() where revoked_at is null and admission_id in (select x.id from crm.admission x where x.person_id = p.id);
  update crm.patient_link set revoked_at = now() where revoked_at is null and purpose = 'survey' and person_id = p.id;
  update crm.outcome_link set revoked_at = now() where revoked_at is null and person_id = p.id;$b$]
      when 'survey_record' then array[$a$  if v_moment not in ('discharge', 'day30') then raise exception 'Pick when the feedback is taken' using errcode = 'check_violation'; end if;$a$,
        $b$  if exists (select 1 from crm.person x where x.id = v_person and x.died_on is not null) then raise exception 'This patient has died. If the family is unhappy about something, write it down as a grievance.' using errcode = 'check_violation'; end if;
  if v_moment not in ('discharge', 'day30') then raise exception 'Pick when the feedback is taken' using errcode = 'check_violation'; end if;$b$]
      when 'patient_link_issue' then array[$a$    if v_moment not in ('discharge', 'day30') then raise exception 'Pick when the feedback is taken' using errcode = 'check_violation'; end if;$a$,
        $b$    if exists (select 1 from crm.person x where x.id = a.person_id and x.died_on is not null) then raise exception 'This patient has died. If the family is unhappy about something, write it down as a grievance.' using errcode = 'check_violation'; end if;
    if v_moment not in ('discharge', 'day30') then raise exception 'Pick when the feedback is taken' using errcode = 'check_violation'; end if;$b$]
      else array[$a$'mark', v_mark),$a$, $b$'mark', v_mark), 'died', (select x.died_on is not null from crm.person x where x.id = a.person_id),$b$] end);
  end loop;
end $do$;

update crm.patient_link l set revoked_at = now() from crm.person p where p.id = l.person_id and p.died_on is not null and l.purpose = 'survey' and l.revoked_at is null;
update crm.outcome_link l set revoked_at = now() from crm.person p where p.id = l.person_id and p.died_on is not null and l.revoked_at is null;
