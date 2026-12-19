-- Phase 2, slice 2 follow-up: the advice is usually recorded before the visit closes, so the lead must be able to reach
-- "Admission advised" from any earlier stage, not only from "Visit done". Touches nothing in public.
-- Rollback: delete from crm.stage_rule where on_event_name = 'admission.advised' and display_order > 20 and journey_definition_id = (select id from crm.journey_definition where code = 'LEAD');
insert into crm.stage_rule (journey_definition_id, on_event_name, from_stage_id, to_stage_id, display_order)
select jd.id, 'admission.advised', f.id, t.id, 20 + f.display_order
from crm.journey_definition jd
join crm.stage f on f.journey_definition_id = jd.id and f.code in ('NEW', 'ATTEMPTED', 'CONTACTED', 'APPOINTMENT_BOOKED')
join crm.stage t on t.journey_definition_id = jd.id and t.code = 'ADMISSION_ADVISED'
where jd.code = 'LEAD'
  and not exists (select 1 from crm.stage_rule sr where sr.journey_definition_id = jd.id and sr.on_event_name = 'admission.advised' and sr.from_stage_id = f.id);
