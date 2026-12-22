-- Found in testing: staff could read the scrambled form of a patient link. It cannot be turned back into the link, but nobody needs it.
-- Staff now read every column of crm.patient_link except token_hash. Touches nothing in public.
-- Rollback: grant select on crm.patient_link to authenticated;
revoke select on crm.patient_link from authenticated;
grant select (id, centre_id, person_id, admission_id, purpose, moment, expires_at, revoked_at, last_used_at, uses, created_at, created_by) on crm.patient_link to authenticated;
