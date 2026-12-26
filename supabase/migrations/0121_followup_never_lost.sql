-- 0121: a follow-up is never lost.
-- A follow-up whose piece of work was closed without an answer (or never had one) comes back on the desk's list, and a follow-up visit is
-- called about before its day (loop rule VISIT_CALL_BEFORE) instead of on the day itself.
-- Rollback: run the version of crm_private.followup_release from 0109 again.

create or replace function crm_private.followup_release()
returns integer language plpgsql security definer set search_path = '' as $$
declare f record; v_tt uuid; v_task uuid; v_n int := 0; v_h1 text; v_today date := crm_private.today_ist(); v_before int := crm_private.rule_days('VISIT_CALL_BEFORE', 2);
begin
  select id into v_tt from crm.task_type where code = 'FOLLOWUP' and active and deleted_at is null;
  if v_tt is null then return 0; end if;
  -- "No open task" and not "never had a task": work that was ticked off without an answer comes back instead of getting lost.
  for f in select w.* from crm.followup_task w where w.status = 'due' and w.deleted_at is null and w.step_code not in ('REVIEW', 'REFERRAL') and w.appointment_id is null
             and w.due_on - case when w.kind = 'visit' then v_before else 0 end <= v_today and coalesce(w.call_on, v_today) <= v_today
             and not exists (select 1 from crm.task k where k.subject_type = 'followup' and k.subject_id = w.id and k.status = 'open' and k.deleted_at is null)
           order by w.due_on limit 500 for update of w skip locked loop
    v_task := crm_private.create_task(v_tt, f.centre_id, f.person_id, null, 'followup', f.id, null, null);
    update crm.task set title = f.title, owner_role_id = f.owner_role_id where id = v_task;
    update crm.followup_task set task_id = v_task where id = f.id;
    select health1_id into v_h1 from crm.person where id = f.person_id;
    perform crm_private.write_event('followup.due', f.centre_id, 'followup', f.id, jsonb_build_object('followup_task_id', f.id, 'step_code', f.step_code, 'due_at', f.due_on), f.person_id, v_h1, null, null, null, 'engine', 'engine');
    v_n := v_n + 1;
  end loop;
  return v_n;
end $$;
