-- The patient's timeline showed every piece of bookkeeping (tasks created and done, target warnings, step starts, queued messages), so the
-- 100 rows on the patient screen filled up with them and cut off the enquiry, appointment and visit. crm.timeline_milestones() returns the same
-- checked rows as crm.timeline() (0075) without that bookkeeping, so the limit applies to what a person wants to read.
-- Rollback: revoke execute on and remove crm.timeline_milestones and crm_private.timeline_milestone_rows.
create or replace function crm_private.timeline_milestone_rows(p_person uuid, p_limit int)
returns table (id uuid, name text, occurred_at timestamptz, payload jsonb, is_override boolean, override_reason text)
language plpgsql stable security definer set search_path = '' as $$
begin
  if crm_private.current_staff_id() is null then
    raise exception 'Sign in first' using errcode = 'insufficient_privilege';
  end if;
  return query
    select e.id, e.name, e.occurred_at, crm_private.event_payload_for_viewer(e.payload, e.centre_id), e.is_override, e.override_reason
    from crm.event e
    where e.person_id = p_person
      and e.name not like 'task.%' and e.name not like 'target.%' and e.name not like 'notification.%' and e.name not like 'escalation.%'
      and e.name not in ('discharge.step.started', 'journey.started', 'journey.ended', 'lead.scored', 'touch.recorded', 'checklist.started')
      and crm_private.sees_centre(e.centre_id)
      and crm_private.is_own_patient(e.person_id)
    order by e.occurred_at desc
    limit least(greatest(coalesce(p_limit, 100), 1), 200);
end $$;
revoke execute on function crm_private.timeline_milestone_rows(uuid, int) from public, anon;
grant execute on function crm_private.timeline_milestone_rows(uuid, int) to authenticated, service_role;

create or replace function crm.timeline_milestones(p_person uuid, p_limit int default 100)
returns table (id uuid, name text, occurred_at timestamptz, payload jsonb, is_override boolean, override_reason text)
language sql stable set search_path = '' as $$
  select * from crm_private.timeline_milestone_rows(p_person, p_limit)
$$;
comment on function crm.timeline_milestones(uuid, int) is 'A person''s timeline without task and target bookkeeping, with the same checks as crm.timeline.';
revoke execute on function crm.timeline_milestones(uuid, int) from public, anon;
grant execute on function crm.timeline_milestones(uuid, int) to authenticated, service_role;
