-- Phase 1, slice 3 follow-up: a lead whose patient did not come goes back to "Contacted", so it is worked again.
-- Touches nothing in public.
-- Rollback: delete from crm.stage_rule where on_event_name = 'appointment.no_show';
insert into crm.stage_rule (journey_definition_id, on_event_name, from_stage_id, to_stage_id, display_order)
select jd.id, 'appointment.no_show', f.id, t.id, 9
from crm.journey_definition jd
join crm.stage f on f.journey_definition_id = jd.id and f.code = 'APPOINTMENT_BOOKED'
join crm.stage t on t.journey_definition_id = jd.id and t.code = 'CONTACTED'
where jd.code = 'LEAD'
  and not exists (select 1 from crm.stage_rule sr where sr.journey_definition_id = jd.id and sr.on_event_name = 'appointment.no_show');
