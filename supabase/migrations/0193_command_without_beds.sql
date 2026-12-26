-- 0193: the command centre did not load for a hospital without beds, or on a day without a single operation. For such a hospital the part about beds, or about the theatre, was missing from the answer and the screen
-- failed: the first screen of the unit head and the CMD. Both parts are now always there, with zeros.
-- After a later change of crm_private.command (0164, 0178) run this file again. Touches nothing in public. Changes no table.
-- Rollback: put back crm_private.command from 0178.
select crm_private.put_in('crm_private.command(uuid)', '"cleaning": 0', array[
  $a$'beds', (select to_jsonb(bd) - 'centre_id' from bd where bd.centre_id = h.id), 'theatre', (select to_jsonb(ot) - 'centre_id' from ot where ot.centre_id = h.id),$a$,
  $a$'beds', coalesce((select to_jsonb(bd) - 'centre_id' from bd where bd.centre_id = h.id), '{"total": 0, "taken": 0, "cleaning": 0}'::jsonb), 'theatre', coalesce((select to_jsonb(ot) - 'centre_id' from ot where ot.centre_id = h.id), '{"total": 0, "done": 0, "running": 0, "late": 0}'::jsonb),$a$]);
