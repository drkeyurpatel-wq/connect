-- Daily huddle: actions agreed in the 9 am meeting become ordinary tasks, so they show in the owner's My work, run on the same
-- target-time and escalation engine, and count in the reports. Touches nothing in public.
-- Rollback: revoke execute on and remove crm.huddle_action_add, crm.huddle_people and their crm_private workers; set active = false
-- on task type HUDDLE_ACTION and on policy HUDDLE_ACTION_DAY and its escalation level.

insert into crm.sla_policy (code, name, target_minutes, warn_percent)
values ('HUDDLE_ACTION_DAY', 'Action from the daily huddle', 480, 75)
on conflict (code) do nothing;

insert into crm.sla_escalation_level (sla_policy_id, level, after_minutes, to_role_id)
select sp.id, 1, 60, r.id from crm.sla_policy sp, crm.role r
where sp.code = 'HUDDLE_ACTION_DAY' and r.code = 'unit_head'
  and not exists (select 1 from crm.sla_escalation_level x where x.sla_policy_id = sp.id and x.level = 1 and x.deleted_at is null);

insert into crm.task_type (code, name, owner_role_id, sla_policy_id)
select 'HUDDLE_ACTION', 'Action from the daily huddle', r.id, sp.id from crm.role r, crm.sla_policy sp
where r.code = 'unit_head' and sp.code = 'HUDDLE_ACTION_DAY'
on conflict (code) do nothing;

-- People who can own a huddle action at a centre: active staff with an active role there (or a group role).
create or replace function crm_private.huddle_people(p_centre uuid)
returns table (staff_id uuid, full_name text, role_names text)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not crm_private.can('cockpit.view', p_centre) then
    raise exception 'Your role does not run the huddle at this centre' using errcode = 'insufficient_privilege';
  end if;
  return query
    select s.id, s.full_name, string_agg(distinct r.name, ', ' order by r.name)
    from crm.staff s
    join crm.staff_role sr on sr.staff_id = s.id and sr.active and sr.deleted_at is null and (sr.centre_id = p_centre or sr.centre_id is null)
    join crm.role r on r.id = sr.role_id and r.active and r.deleted_at is null
    where s.active and s.deleted_at is null
    group by s.id, s.full_name
    order by s.full_name;
end $$;

-- Add one action: what, who, by when (today or within a week). It becomes a task owned by that person.
create or replace function crm_private.huddle_action_add(p_centre uuid, p_title text, p_owner uuid, p_due timestamptz)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_tt uuid; v_task uuid; v_title text := btrim(coalesce(p_title, '')); v_due timestamptz := p_due;
begin
  if not crm_private.can('cockpit.view', p_centre) then
    raise exception 'Your role does not run the huddle at this centre' using errcode = 'insufficient_privilege';
  end if;
  if char_length(v_title) < 3 then raise exception 'Write what needs to be done' using errcode = 'check_violation'; end if;
  if not exists (select 1 from crm_private.huddle_people(p_centre) h where h.staff_id = p_owner) then
    raise exception 'Pick who will do it' using errcode = 'check_violation';
  end if;
  if v_due is null or v_due <= now() or v_due > now() + interval '8 days' then
    raise exception 'Pick a time today or within the next week' using errcode = 'check_violation';
  end if;
  select id into v_tt from crm.task_type where code = 'HUDDLE_ACTION' and active and deleted_at is null;
  if v_tt is null then raise exception 'The huddle task type is switched off in Settings'; end if;
  v_task := crm_private.create_task(v_tt, p_centre, null, null, 'huddle', null, null, null);
  update crm.task set title = left(v_title, 200), owner_staff_id = p_owner, due_at = v_due,
    warn_at = now() + (v_due - now()) * 0.75 where id = v_task;
  perform crm_private.write_event('huddle.action.added', p_centre, 'task', v_task,
    jsonb_build_object('task_id', v_task, 'owner_staff_id', p_owner, 'due_at', v_due));
  return v_task;
end $$;

create or replace function crm.huddle_people(p_centre uuid)
returns table (staff_id uuid, full_name text, role_names text)
language sql stable set search_path = '' as $$ select * from crm_private.huddle_people(p_centre) $$;
create or replace function crm.huddle_action_add(p_centre uuid, p_title text, p_owner uuid, p_due timestamptz)
returns uuid language sql set search_path = '' as $$ select crm_private.huddle_action_add(p_centre, p_title, p_owner, p_due) $$;

revoke execute on function crm_private.huddle_people(uuid), crm_private.huddle_action_add(uuid, text, uuid, timestamptz),
  crm.huddle_people(uuid), crm.huddle_action_add(uuid, text, uuid, timestamptz) from public, anon;
grant execute on function crm_private.huddle_people(uuid), crm_private.huddle_action_add(uuid, text, uuid, timestamptz),
  crm.huddle_people(uuid), crm.huddle_action_add(uuid, text, uuid, timestamptz) to authenticated, service_role;
