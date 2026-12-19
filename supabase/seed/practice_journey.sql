-- Practice journey for training and the Phase 0 demo. Safe to run more than once.
-- Started by hand from a practice record's screen. Tasks belong to the App admin so one person can walk it alone.
-- Remove: set active = false on journey PRACTICE (Settings, Journeys).

insert into crm.sla_policy (code, name, target_minutes, warn_percent)
values ('PRACTICE_5', 'Practice: 5 minutes', 5, 60)
on conflict (code) do nothing;

insert into crm.sla_escalation_level (sla_policy_id, level, after_minutes, to_role_id)
select sp.id, x.level, x.after_minutes, r.id
from crm.sla_policy sp
join (values (1, 0, 'app_admin'), (2, 5, 'unit_head'), (3, 15, 'cmd')) as x(level, after_minutes, role_code) on true
join crm.role r on r.code = x.role_code
where sp.code = 'PRACTICE_5'
on conflict (sla_policy_id, level) do nothing;

insert into crm.task_type (code, name, owner_role_id, sla_policy_id)
select x.code, x.name, r.id, sp.id
from (values ('PRACTICE_CALL', 'Practice: call the patient'), ('PRACTICE_VISIT', 'Practice: mark the visit done')) as x(code, name)
join crm.role r on r.code = 'app_admin'
join crm.sla_policy sp on sp.code = 'PRACTICE_5'
on conflict (code) do nothing;

insert into crm.journey_definition (code, name, subject_type, start_event_name, is_training)
values ('PRACTICE', 'Practice journey', 'person', 'practice.started', true)
on conflict (code) do nothing;

insert into crm.stage (journey_definition_id, code, name, display_order, is_start, is_end)
select jd.id, x.code, x.name, x.ord, x.is_start, x.is_end
from crm.journey_definition jd
join (values ('NEW', 'New', 1, true, false), ('CALLED', 'Called', 2, false, false), ('DONE', 'Done', 3, false, true))
  as x(code, name, ord, is_start, is_end) on true
where jd.code = 'PRACTICE'
on conflict (journey_definition_id, code) do nothing;

insert into crm.stage_rule (journey_definition_id, on_event_name, from_stage_id, when_task_type_id, to_stage_id, display_order)
select jd.id, 'task.completed', f.id, tt.id, t.id, x.ord
from crm.journey_definition jd
join (values ('NEW', 'PRACTICE_CALL', 'CALLED', 1), ('CALLED', 'PRACTICE_VISIT', 'DONE', 2)) as x(from_code, task_code, to_code, ord) on true
join crm.stage f on f.journey_definition_id = jd.id and f.code = x.from_code
join crm.stage t on t.journey_definition_id = jd.id and t.code = x.to_code
join crm.task_type tt on tt.code = x.task_code
where jd.code = 'PRACTICE'
  and not exists (select 1 from crm.stage_rule sr where sr.journey_definition_id = jd.id and sr.from_stage_id = f.id and sr.to_stage_id = t.id);

insert into crm.automation_rule (journey_definition_id, on_event_name, when_stage_id, action, task_type_id, display_order)
select jd.id, x.event_name, s.id, 'create_task', tt.id, x.ord
from crm.journey_definition jd
join (values ('journey.started', 'NEW', 'PRACTICE_CALL', 1), ('journey.stage.changed', 'CALLED', 'PRACTICE_VISIT', 2)) as x(event_name, stage_code, task_code, ord) on true
join crm.stage s on s.journey_definition_id = jd.id and s.code = x.stage_code
join crm.task_type tt on tt.code = x.task_code
where jd.code = 'PRACTICE'
  and not exists (select 1 from crm.automation_rule a where a.journey_definition_id = jd.id and a.on_event_name = x.event_name and a.task_type_id = tt.id);

insert into crm.automation_rule (journey_definition_id, on_event_name, action, display_order)
select jd.id, 'journey.ended', 'cancel_tasks', 3
from crm.journey_definition jd
where jd.code = 'PRACTICE'
  and not exists (select 1 from crm.automation_rule a where a.journey_definition_id = jd.id and a.on_event_name = 'journey.ended');
