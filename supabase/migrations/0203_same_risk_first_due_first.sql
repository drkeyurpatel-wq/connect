-- 0203: patients with the same risk stand in the order of their time.
-- The lists put the highest risk first. Five emergencies on their way have the same risk, and stood in no order: the one who arrives in 35 minutes could stand above the one who is at the door in 4. The red line at the top was right already.
-- Safe to run twice; run it again after any file that writes queue (0129, 0145, 0150, 0164, 0178, 0182, 0198). Rollback: run those files again.
select crm_private.put_in((select p.oid::regprocedure::text from pg_proc p where p.pronamespace = 'crm_private'::regnamespace and p.proname = 'queue'), 'coalesce(f.due_at, f.late_from) nulls last, f.subject_id', array[
  $a$ f.risk desc, f.subject_id
    limit v_size$a$, $b$ f.risk desc, coalesce(f.due_at, f.late_from) nulls last, f.subject_id
    limit v_size$b$]);
