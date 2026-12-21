-- Speed for 0079: the person rule checked each row one by one (about 1 s for a doctor on 870 patients). The doctor's patients are now
-- worked out once per query by crm_private.own_patient_ids() and matched against that list.
-- Rollback: alter the four policies back to the 0079 condition; remove crm_private.own_patient_ids().
create or replace function crm_private.own_patient_ids() returns setof uuid
language sql stable security definer set search_path = '' as $$
  with me as (select crm_private.own_consultant_id() as c)
  select a.person_id from crm.appointment a, me where a.consultant_id = me.c and a.deleted_at is null
  union select v.person_id from crm.opd_visit v, me where v.consultant_id = me.c and v.deleted_at is null
  union select k.person_id from crm.admission_case k, me where k.consultant_id = me.c and k.deleted_at is null
  union select d.person_id from crm.admission d, me where d.consultant_id = me.c and d.deleted_at is null
  union select o.person_id from crm.ot_booking o, me where o.consultant_id = me.c and o.deleted_at is null
  union select x.person_id from crm.cross_consult x, me where x.to_consultant_id = me.c and x.deleted_at is null
$$;
revoke execute on function crm_private.own_patient_ids() from public, anon;
grant execute on function crm_private.own_patient_ids() to authenticated, service_role;

alter policy person_own_scope on crm.person
  using ((select crm_private.own_consultant_id()) is null or id in (select crm_private.own_patient_ids()));
alter policy person_contact_own_scope on crm.person_contact
  using ((select crm_private.own_consultant_id()) is null or person_id in (select crm_private.own_patient_ids()));
alter policy person_identifier_own_scope on crm.person_identifier
  using ((select crm_private.own_consultant_id()) is null or person_id in (select crm_private.own_patient_ids()));
alter policy consent_own_scope on crm.consent
  using ((select crm_private.own_consultant_id()) is null or person_id in (select crm_private.own_patient_ids()));
