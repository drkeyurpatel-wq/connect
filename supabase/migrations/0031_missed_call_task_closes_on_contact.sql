-- Call Centre Module follow-up: a missed-call task closes when the patient is spoken to, whether the call came from an
-- uploaded log or was logged by hand on the lead. Touches nothing in public.
-- Rollback: drop trigger task_join_journey on crm.task; drop function crm_private.task_join_journey();
--   delete from crm.automation_rule where on_event_name = 'lead.contacted' and task_type_id = (select id from crm.task_type where code = 'MISSED_CALLBACK');

-- A task made for a lead outside the journey rules joins the lead's running journey, so journey rules can finish it.
create function crm_private.task_join_journey() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.journey_instance_id is null and new.subject_type = 'lead' and new.subject_id is not null then
    select ji.id into new.journey_instance_id from crm.journey_instance ji
    where ji.subject_type = 'lead' and ji.subject_id = new.subject_id and ji.ended_at is null and ji.deleted_at is null
    order by ji.started_at desc limit 1;
  end if;
  return new;
end $$;
revoke execute on function crm_private.task_join_journey() from public, anon, authenticated;
create trigger task_join_journey before insert on crm.task for each row execute function crm_private.task_join_journey();

insert into crm.automation_rule (journey_definition_id, on_event_name, action, task_type_id, display_order)
select jd.id, 'lead.contacted', 'complete_task', tt.id, 4
from crm.journey_definition jd, crm.task_type tt
where jd.code = 'LEAD' and tt.code = 'MISSED_CALLBACK'
  and not exists (select 1 from crm.automation_rule a where a.journey_definition_id = jd.id and a.on_event_name = 'lead.contacted' and a.task_type_id = tt.id);
