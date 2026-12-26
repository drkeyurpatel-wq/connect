-- 0144: a new enquiry is called while the patient still holds the phone.
--   1. A new enquiry goes to somebody who is at work: a colleague who used the app in the last 30 minutes (the screen locks after that), the one with
--      the fewest open enquiries first. Until now it could go to a colleague who was at home, and wait there until the target was missed. When nobody
--      is at work it goes to the one with the fewest, as before. The same holds when a late enquiry is passed on.
--   2. In "AI order" a step that can still be done in time, but only in the next 15 minutes, stands above everything else. A new enquiry has to be
--      called within 5 minutes; it stood below older patients with a higher risk and was late before anybody saw it.
-- Touches nothing in public. Rollback: put back queue_score from 0129, lead_pick_owner from 0020 and lead_pick_owner_except from 0028 (create or replace).

create or replace function crm_private.queue_score(p_risk int, p_nobody boolean, p_late timestamptz, p_due timestamptz, p_paise bigint) returns numeric language sql stable set search_path = '' as $$
  select coalesce(p_risk, 0) + case when p_nobody then 28 when p_late < now() then least(30, 12 + extract(epoch from now() - p_late) / 6000) when p_due between now() and now() + interval '15 minutes' then 150
                                    when p_due < now() + interval '12 hours' then 6 when p_due is not null then -18 else 0 end
         + case when p_paise > 0 then least(22, 8 * ln(1 + p_paise / 5000000.0)) else 0 end
$$;

/* Used the app in the last half hour. Every list and every patient somebody opens leaves a line in the audit log. */
create or replace function crm_private.at_work(p_staff uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from crm.audit_log a where a.actor_staff_id = p_staff and a.occurred_at > now() - interval '30 minutes')
$$;

create or replace function crm_private.lead_pick_owner_except(p_centre uuid, p_except uuid) returns uuid language sql stable security definer set search_path = '' as $$
  select s.id
  from crm.assignment_rule ar
  join crm.staff_role sr on sr.role_id = ar.role_id and sr.active and sr.deleted_at is null and (sr.centre_id is null or sr.centre_id = p_centre)
  join crm.staff s on s.id = sr.staff_id and s.active and s.deleted_at is null and s.exited_at is null
  cross join lateral (select count(*) as open_leads, max(l.assigned_at) as last_given from crm.lead l where l.owner_staff_id = s.id and l.closed_at is null and l.deleted_at is null) load
  where ar.active and ar.deleted_at is null and (ar.centre_id is null or ar.centre_id = p_centre) and load.open_leads < ar.max_open_leads and s.id is distinct from p_except
  order by crm_private.at_work(s.id) desc, (ar.centre_id is null), load.open_leads, load.last_given nulls first
  limit 1
$$;

create or replace function crm_private.lead_pick_owner(p_centre uuid) returns uuid language sql stable security definer set search_path = '' as $$
  select crm_private.lead_pick_owner_except(p_centre, null)
$$;

revoke execute on function crm_private.at_work(uuid), crm_private.lead_pick_owner(uuid), crm_private.lead_pick_owner_except(uuid, uuid) from public, anon, authenticated;
