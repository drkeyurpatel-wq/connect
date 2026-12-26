-- 0198: work that is given in the evening stands in "To do now", not under "Later".
-- "To do now" ended at midnight, and a limit counts only the working hours of the desk. A counsellor's case with a limit of 30 minutes, given at 7:49 pm, was due at 8:19 the next morning; a call with a limit of four hours,
-- given at 5 pm, the next morning at 9. All of these stood under "Later" while the patient waited at the door. Now "Later" holds only what somebody planned for another day.
--   crm.task.running        the limit (up to eight working hours) runs since the task was given. A trigger works it out whenever a due time is written: a date that somebody picked is not a limit.
--   crm_private.now_until   until when work counts as "to do now": the end of the day, and from the afternoon on the next eight hours
-- Used by the lists (my_tasks, queue), the numbers in the menu (pulse), the desks on the command centre (command), the panel (side), the next call (next_call), "the patient is here" (wants_to_talk) and the workload of a
-- colleague (staff_for).
-- An action from the daily huddle has a last day, so it stands in the list from the first minute, too.
-- The red lines (alerts) were cut after three: a fourth emergency on its way was seen only when one of the first three was dealt with. All of them are sent now, and the screen says how many there are.
-- Touches nothing in public. Safe to run twice; run it again after any file that writes one of these functions anew. Rollback: now_until returns midnight, and task_running sets false.

create or replace function crm_private.now_until(p_now timestamptz default now())
returns timestamptz language sql stable set search_path to ''
as $$ select greatest(((p_now at time zone 'Asia/Kolkata')::date + 1)::timestamp at time zone 'Asia/Kolkata', p_now + interval '8 hours 1 second') $$;
comment on function crm_private.now_until(timestamptz) is 'Until when work counts as "to do now": the end of the day in India, and in the evening and at night the next eight hours.';
revoke execute on function crm_private.now_until(timestamptz) from public, anon, authenticated;

select crm_private.put_in('crm_private.my_tasks(uuid,uuid)', 'now_until', array[$a$k.due_at >= (crm_private.today_ist() + 1)::timestamp at time zone 'Asia/Kolkata'$a$, $b$k.due_at >= (select crm_private.now_until())$b$]);
select crm_private.put_in('crm_private.queue(jsonb)', 'now_until', array[$a$v_end timestamptz := (crm_private.today_ist() + 1)::timestamp at time zone 'Asia/Kolkata'$a$, $b$v_end timestamptz := crm_private.now_until()$b$]);
select crm_private.put_in('crm_private.command(uuid)', 'now_until', array[$a$k.due_at < (d0 + 1)::timestamp at time zone 'Asia/Kolkata'$a$, $b$k.due_at < (select crm_private.now_until())$b$]);
select crm_private.put_in('crm_private.pulse(uuid,uuid)', 'now_until', array[$a$k.due_at < (crm_private.today_ist() + 1)::timestamp at time zone 'Asia/Kolkata'$a$, $b$k.due_at < (select crm_private.now_until())$b$]);
select crm_private.put_in('crm_private.side(text,uuid)', 'now_until', array[$a$x.due_at < (crm_private.today_ist() + 1)::timestamp at time zone 'Asia/Kolkata'$a$, $b$x.due_at < (select crm_private.now_until())$b$]);
select crm_private.put_in('crm_private.next_call(uuid,uuid,text[],uuid)', 'now_until', array[$a$k.due_at < (crm_private.today_ist() + 1)::timestamp at time zone 'Asia/Kolkata'$a$, $b$k.due_at < (select crm_private.now_until())$b$]);
select crm_private.put_in('crm_private.wants_to_talk(uuid,uuid,timestamptz)', 'now_until', array[$a$k.due_at < (crm_private.today_ist() + 1)::timestamp at time zone 'Asia/Kolkata'$a$, $b$k.due_at < (select crm_private.now_until())$b$]);
select crm_private.put_in('crm_private.staff_for(uuid[],text[])', 'now_until', array[$a$t.due_at < (crm_private.today_ist() + 1)::timestamp at time zone 'Asia/Kolkata'$a$, $b$t.due_at < (select crm_private.now_until())$b$]);

alter table crm.task add column if not exists running boolean not null default false;
comment on column crm.task.running is 'The time limit (up to eight working hours) runs since the task was given: work for now, also when the desk closes first and it is due tomorrow morning. False when somebody planned it for another time.';

create or replace function crm_private.task_running()
returns trigger language plpgsql security definer set search_path to ''
as $$
declare v_min numeric;
begin
  if tg_op = 'UPDATE' and new.due_at is not distinct from old.due_at and new.started_at is not distinct from old.started_at then return new; end if;
  new.running := false;
  if new.due_at is not null and new.started_at <= now() + interval '1 minute' then
    select sp.target_minutes into v_min from crm.sla_policy sp where sp.active and sp.deleted_at is null and sp.id = coalesce(new.sla_policy_id, (select tt.sla_policy_id from crm.task_type tt where tt.id = new.task_type_id));
    if v_min between 1 and 480 then new.running := abs(extract(epoch from new.due_at - crm_private.work_time(new.owner_role_id, new.centre_id, new.started_at, v_min))) < 60; end if;
  end if;
  return new;
end $$;
revoke execute on function crm_private.task_running() from public, anon, authenticated;
create or replace trigger task_running before insert or update of due_at, started_at on crm.task for each row execute function crm_private.task_running();

-- A limit that is given in minutes is a limit as well, whatever the kind of task usually has.
select crm_private.put_in('crm_private.new_task(text,uuid,uuid,text,uuid,text,uuid,uuid,integer)', 'running', array[$a$  where id = v_task;
  return v_task;$a$, $b$  where id = v_task;
  if p_minutes between 1 and 480 then update crm.task set running = true where id = v_task and not running; end if;
  return v_task;$b$]);

-- What is open today.
update crm.task k set running = true from crm.task_type tt, crm.sla_policy sp
where k.status = 'open' and k.deleted_at is null and not k.running and k.due_at is not null and k.started_at <= now() and tt.id = k.task_type_id and sp.id = coalesce(k.sla_policy_id, tt.sla_policy_id) and sp.active and sp.deleted_at is null
  and sp.target_minutes between 1 and 480 and abs(extract(epoch from k.due_at - crm_private.work_time(k.owner_role_id, k.centre_id, k.started_at, sp.target_minutes))) < 60;
update crm.task_type set show_at_once = true where code = 'HUDDLE_ACTION' and not show_at_once;

select crm_private.put_in('crm_private.my_tasks(uuid,uuid)', 'k.running', array['and not tt.show_at_once then', 'and not tt.show_at_once and not k.running then']);
select crm_private.put_in('crm_private.command(uuid)', 'k.running', array['k.due_at < (select crm_private.now_until()) or tt.show_at_once', 'k.due_at < (select crm_private.now_until()) or tt.show_at_once or k.running']);
select crm_private.put_in('crm_private.pulse(uuid,uuid)', 'k.running', array['k.due_at < (select crm_private.now_until())', 'k.running or k.due_at < (select crm_private.now_until())']);
select crm_private.put_in('crm_private.wants_to_talk(uuid,uuid,timestamptz)', 'k.running', array['k.due_at < (select crm_private.now_until())', 'k.running or k.due_at < (select crm_private.now_until())']);
select crm_private.put_in('crm_private.side(text,uuid)', 'x.running', array['x.due_at < (select crm_private.now_until())', 'x.running or x.due_at < (select crm_private.now_until())']);
select crm_private.put_in('crm_private.next_call(uuid,uuid,text[],uuid)', 'k.running', array['k.due_at < (select crm_private.now_until())', '(k.running or k.due_at < (select crm_private.now_until()))']);
select crm_private.put_in('crm_private.staff_for(uuid[],text[])', 't.running', array['t.due_at < (select crm_private.now_until())', '(t.running or t.due_at < (select crm_private.now_until()))']);
select crm_private.put_in('crm_private.queue(jsonb)', 'k0.running', array['k0.due_at < v_end', 'k0.running or k0.due_at < v_end', 'src.due_at < v_end) is true as today', 'src.due_at < v_end or exists (select 1 from crm.task k1 where k1.id = src.task_id and k1.running)) is true as today']);

select crm_private.put_in('crm_private.alerts(uuid,uuid)', 'limit 20', array['order by 1 limit 3) z', 'order by 1 limit 20) z']);
