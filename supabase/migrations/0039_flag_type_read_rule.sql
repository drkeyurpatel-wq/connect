-- Phase 3, slice 2 fix: the flag list is readable by signed-in staff only, like the other fixed lists. Touches nothing in public.
-- Rollback: alter policy flag_type_read on crm.flag_type using (true);
alter policy flag_type_read on crm.flag_type using ((select crm_private.current_staff_id()) is not null);
