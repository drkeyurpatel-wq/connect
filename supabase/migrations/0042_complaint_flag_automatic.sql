-- Phase 3, slice 4: the "Complaint open" flag is now set and cleared by complaints, so staff cannot raise or clear it by hand.
-- Rollback: update crm.flag_type set is_automatic = false where code = 'COMPLAINT_OPEN';
update crm.flag_type set is_automatic = true where code = 'COMPLAINT_OPEN';
