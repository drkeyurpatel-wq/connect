-- A doctor's login (every role "own" in scope) now sees only their own patients everywhere, the Patients screen included. Owner's
-- decision of 21 Dec 2026 ("Own patients only"). A patient is the doctor's own when the doctor has an appointment, OPD visit,
-- admission case, stay or theatre case for them, or has been asked for an opinion on them. Everyone else is unaffected.
-- The rule is added to the person record and to its phone numbers, ID documents and consent records. Lists that show patient names
-- through the views (leads, chats, orders, discharges, follow-ups, feedback, events) follow from the person rule.
-- Rollback: restore crm_private.is_own_patient from 0075 (without the theatre and opinion lines), and in a later migration alter the four
-- policies below to using (true), which lets everything through again.
create or replace function crm_private.is_own_patient(p_person uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select case
    when (select crm_private.own_consultant_id()) is null then true
    when p_person is null then false
    else exists (select 1 from crm.appointment a where a.person_id = p_person and a.consultant_id = crm_private.own_consultant_id() and a.deleted_at is null)
      or exists (select 1 from crm.opd_visit v where v.person_id = p_person and v.consultant_id = crm_private.own_consultant_id() and v.deleted_at is null)
      or exists (select 1 from crm.admission_case c where c.person_id = p_person and c.consultant_id = crm_private.own_consultant_id() and c.deleted_at is null)
      or exists (select 1 from crm.admission ad where ad.person_id = p_person and ad.consultant_id = crm_private.own_consultant_id() and ad.deleted_at is null)
      or exists (select 1 from crm.ot_booking o where o.person_id = p_person and o.consultant_id = crm_private.own_consultant_id() and o.deleted_at is null)
      or exists (select 1 from crm.cross_consult x where x.person_id = p_person and x.to_consultant_id = crm_private.own_consultant_id() and x.deleted_at is null)
  end
$$;

create policy person_own_scope on crm.person as restrictive for select to authenticated
  using ((select crm_private.own_consultant_id()) is null or crm_private.is_own_patient(id));
create policy person_contact_own_scope on crm.person_contact as restrictive for select to authenticated
  using ((select crm_private.own_consultant_id()) is null or crm_private.is_own_patient(person_id));
create policy person_identifier_own_scope on crm.person_identifier as restrictive for select to authenticated
  using ((select crm_private.own_consultant_id()) is null or crm_private.is_own_patient(person_id));
create policy consent_own_scope on crm.consent as restrictive for select to authenticated
  using ((select crm_private.own_consultant_id()) is null or crm_private.is_own_patient(person_id));
