-- 0149 Papers rest while the patient has no valid admission date
-- A patient did not come on the planned day. The counsellor was told to call and fix a new date, but every other desk (theatre, beds, tests, insurance, the doctor) kept
-- the papers of that admission as "late" work, although nothing can be done before there is a new date. Those rows hid the work that matters.
-- Now the papers leave the lists when the day has passed, and come back by themselves with the new date, or when the patient arrives after all. What was done stays done.
--   1. crm_private.papers_wake: puts the resting papers of an admission back on the lists, with the limits counted from the date that holds now.
--   2. crm_private.loops_sweep: lets them rest; crm_private.checklist_sync (new date) and crm_private.event_loops (patient arrived) wake them.
-- Touches nothing in public. Rollback: take the added lines out of the three functions again (they are marked with "rest" or "papers_wake").

create or replace function crm_private.papers_wake(p_case uuid) returns int
language plpgsql security definer set search_path = '' as $$
declare r record; v_due timestamptz; n int := 0;
begin
  if p_case is null then return 0; end if;
  for r in select ci.id, ci.task_id, ci.due_hours_before, i.admit_on from crm.checklist_instance i join crm.checklist_item ci on ci.checklist_instance_id = i.id and ci.deleted_at is null and ci.status in ('pending', 'blocked') join crm.task k on k.id = ci.task_id and k.status = 'cancelled'
           where i.admission_case_id = p_case and i.deleted_at is null loop
    v_due := crm_private.checklist_due(r.admit_on, r.due_hours_before);
    update crm.checklist_item set due_at = v_due where id = r.id;
    update crm.task set status = 'open', completed_at = null, completed_by = null, in_time = null, cancel_reason = null, due_at = v_due, warn_at = v_due - interval '4 hours', missed_at = null, warned_at = null where id = r.task_id;
    n := n + 1;
  end loop;
  return n;
end $$;
revoke execute on function crm_private.papers_wake(uuid) from public, anon, authenticated;

do $$
declare v text; n text;
begin
  v := pg_get_functiondef('crm_private.loops_sweep()'::regprocedure);
  if position('let the papers rest' in v) = 0 then
    n := replace(v, $a$  n := n || jsonb_build_object('missed_admissions', c);$a$, $b$  n := n || jsonb_build_object('missed_admissions', c);
  -- Until there is a new date nobody can do the papers: let the papers rest. A new date or the patient at the door brings them back.
  c := 0;
  for r in select k.id from crm.admission_case k where k.closed_at is null and k.deleted_at is null and k.planned_admission_on < v_today
             and not exists (select 1 from crm.admission a where a.admission_case_id = k.id and a.deleted_at is null and a.status <> 'cancelled')
             and exists (select 1 from crm.checklist_instance i join crm.checklist_item ci on ci.checklist_instance_id = i.id and ci.deleted_at is null join crm.task t on t.id = ci.task_id and t.status = 'open' where i.admission_case_id = k.id and i.deleted_at is null) limit 500 loop
    c := c + crm_private.checklist_tasks_off(r.id, null, 'Waits for a new admission date');
  end loop;
  n := n || jsonb_build_object('papers_resting', c);$b$);
    if n = v then raise exception 'loops_sweep is not what this migration expects'; end if;
    execute n;
  end if;
  v := pg_get_functiondef('crm_private.checklist_sync(uuid)'::regprocedure);
  if position('papers_wake' in v) = 0 then
    n := replace(v, $a$      end loop;
    end if;
    return i.id;$a$, $b$      end loop;
      perform crm_private.papers_wake(c.id);
    end if;
    return i.id;$b$);
    if n = v then raise exception 'checklist_sync is not what this migration expects'; end if;
    execute n;
  end if;
  v := pg_get_functiondef('crm_private.event_loops()'::regprocedure);
  if position('papers_wake' in v) = 0 then
    n := replace(v, $a$      perform crm_private.close_tasks('PREOP_CALL', 'admission_case', v_case, 'cancelled', 'The patient came');$a$, $b$      perform crm_private.close_tasks('PREOP_CALL', 'admission_case', v_case, 'cancelled', 'The patient came');
      perform crm_private.papers_wake(v_case);$b$);
    if n = v then raise exception 'event_loops is not what this migration expects'; end if;
    execute n;
  end if;
end $$;
