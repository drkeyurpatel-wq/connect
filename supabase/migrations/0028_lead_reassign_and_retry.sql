-- Phase 1, slice 7: a late, untouched lead moves to another agent by itself; an admin can re-run or set aside a stuck delivery.
-- Touches nothing in public.
-- Rollback: select cron.unschedule('crm-lead-reassign'); drop function crm.inbox_retry(uuid), crm.inbox_set_aside(uuid),
--   crm_private.inbox_retry(uuid), crm_private.inbox_set_aside(uuid), crm_private.lead_reassign_late(), crm_private.lead_pick_owner_except(uuid, uuid);
--   alter table crm.lead drop column reassigned_count.

alter table crm.lead add column reassigned_count int not null default 0;
comment on column crm.lead.reassigned_count is 'How many times the app moved this lead to another agent because nobody had called. It stops after 2.';

create function crm_private.lead_pick_owner_except(p_centre uuid, p_except uuid) returns uuid
language sql stable security definer set search_path = '' as $$
  select s.id
  from crm.assignment_rule ar
  join crm.staff_role sr on sr.role_id = ar.role_id and sr.active and sr.deleted_at is null
    and (sr.centre_id is null or sr.centre_id = p_centre)
  join crm.staff s on s.id = sr.staff_id and s.active and s.deleted_at is null and s.exited_at is null
  cross join lateral (
    select count(*) as open_leads, max(l.assigned_at) as last_given
    from crm.lead l where l.owner_staff_id = s.id and l.closed_at is null and l.deleted_at is null
  ) load
  where ar.active and ar.deleted_at is null and (ar.centre_id is null or ar.centre_id = p_centre)
    and load.open_leads < ar.max_open_leads and s.id is distinct from p_except
  order by (ar.centre_id is null), load.open_leads, load.last_given nulls first
  limit 1
$$;

-- A lead nobody has called, whose first-call task is past its target time, goes to the next agent. Also picks up
-- leads that had no owner because nobody was free. At most twice per lead; after that it stays and the escalation carries on.
create function crm_private.lead_reassign_late() returns int
language plpgsql security definer set search_path = '' as $$
declare r record; v_new uuid; n int := 0; v_h1 text;
begin
  for r in
    select l.id, l.centre_id, l.person_id, l.owner_staff_id
    from crm.lead l
    join crm.task t on t.subject_type = 'lead' and t.subject_id = l.id and t.status = 'open' and t.missed_at is not null
    join crm.task_type tt on tt.id = t.task_type_id and tt.code = 'LEAD_FIRST_CONTACT'
    where l.closed_at is null and l.deleted_at is null and l.first_response_at is null and l.reassigned_count < 2
      and (l.owner_staff_id is null or l.assigned_at <= now() - (t.due_at - t.started_at))
    order by t.due_at limit 100 for update of l skip locked
  loop
    v_new := crm_private.lead_pick_owner_except(r.centre_id, r.owner_staff_id);
    if v_new is null then
      continue;
    end if;
    select health1_id into v_h1 from crm.person where id = r.person_id;
    update crm.lead set owner_staff_id = v_new, assigned_at = now(), reassigned_count = reassigned_count + 1 where id = r.id;
    update crm.task set owner_staff_id = v_new where subject_type = 'lead' and subject_id = r.id and status = 'open';
    perform crm_private.write_event('lead.assigned', r.centre_id, 'lead', r.id,
      jsonb_build_object('lead_id', r.id, 'owner_staff_id', v_new, 'from_staff_id', r.owner_staff_id, 'rule', 'late_reassign'),
      r.person_id, v_h1, null, null, null, 'engine', 'engine');
    n := n + 1;
  end loop;
  return n;
end $$;

-- Re-runs a delivery that failed, gave up or was refused, after the cause has been fixed.
create function crm_private.inbox_retry(p_inbox uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v crm.webhook_inbox;
begin
  select * into v from crm.webhook_inbox where id = p_inbox and deleted_at is null for update;
  if v.id is null or not crm_private.can('masters.manage', v.centre_id) then
    raise exception 'You are not allowed to do this' using errcode = 'insufficient_privilege';
  end if;
  if v.status not in ('failed', 'review', 'rejected') then
    raise exception 'This delivery does not need another try';
  end if;
  if not v.signature_ok then
    raise exception 'This delivery failed its signature check and cannot be used';
  end if;
  if v.connector = 'whatsapp' or (v.lead_payload is null and v.connector in ('meta', 'google-ads')) then
    raise exception 'This one cannot be tried again from here: %', coalesce(v.last_error, 'the enquiry could not be read');
  end if;
  update crm.webhook_inbox set attempts = 0 where id = v.id;
  return crm_private.inbox_process_lead(v.id);
end $$;

-- Marks a stuck delivery as looked at, so it leaves the list. The stored body stays.
create function crm_private.inbox_set_aside(p_inbox uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v crm.webhook_inbox;
begin
  select * into v from crm.webhook_inbox where id = p_inbox and deleted_at is null for update;
  if v.id is null or not crm_private.can('masters.manage', v.centre_id) then
    raise exception 'You are not allowed to do this' using errcode = 'insufficient_privilege';
  end if;
  update crm.webhook_inbox set deleted_at = now(), next_attempt_at = null where id = v.id and status in ('failed', 'review', 'rejected');
  update crm.connector_status cs set items_waiting = (select count(*) from crm.webhook_inbox w
    where w.connector = cs.connector and w.status in ('received', 'failed', 'review') and w.deleted_at is null)
  where cs.connector = v.connector;
end $$;

create function crm.inbox_retry(p_inbox uuid) returns jsonb
language sql set search_path = '' as $$ select crm_private.inbox_retry(p_inbox) $$;
create function crm.inbox_set_aside(p_inbox uuid) returns void
language sql set search_path = '' as $$ select crm_private.inbox_set_aside(p_inbox) $$;

revoke execute on function crm_private.lead_pick_owner_except(uuid, uuid), crm_private.lead_reassign_late(), crm_private.inbox_retry(uuid),
  crm_private.inbox_set_aside(uuid), crm.inbox_retry(uuid), crm.inbox_set_aside(uuid) from public, anon;
grant execute on function crm_private.inbox_retry(uuid), crm_private.inbox_set_aside(uuid), crm.inbox_retry(uuid), crm.inbox_set_aside(uuid) to authenticated, service_role;
grant execute on function crm_private.lead_reassign_late() to service_role;

select cron.schedule('crm-lead-reassign', '* * * * *', 'select crm_private.lead_reassign_late()');
