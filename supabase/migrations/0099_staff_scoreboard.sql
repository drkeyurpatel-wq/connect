-- Staff scoreboard: for a period, each staff member's work done and how much was in time, work late right now, and the
-- main things they did (calls, appointments booked, confirm calls, check-ins, outcomes, estimates, insurance requests,
-- rounds, family updates, leaflets sent). Managers (cockpit.view) see everyone at the centres they can see; everyone
-- else sees only their own row. Counts come from the task list and the event log; nothing new is recorded.
-- Rollback: revoke execute on and remove crm.staff_scoreboard(date, date, uuid).

create or replace function crm.staff_scoreboard(p_from date, p_to date, p_centre uuid default null)
returns table (staff_id uuid, full_name text, roles text, tasks_done bigint, done_in_time bigint, late_now bigint, calls bigint, booked bigint,
               confirm_calls bigint, checkins bigint, outcomes bigint, estimates bigint, insurance bigint, rounds bigint, family_updates bigint, leaflets bigint)
language plpgsql stable security definer set search_path = '' as $$
declare v_me uuid := crm_private.current_staff_id(); v_all boolean; v_t0 timestamptz; v_t1 timestamptz;
begin
  if v_me is null then return; end if;
  if p_from is null or p_to is null or p_to < p_from or p_to - p_from > 92 then raise exception 'Pick a period of up to three months' using errcode = 'check_violation'; end if;
  v_t0 := p_from::timestamp at time zone 'Asia/Kolkata'; v_t1 := (p_to + 1)::timestamp at time zone 'Asia/Kolkata';
  v_all := case when p_centre is null then crm_private.can_any('cockpit.view') else crm_private.can('cockpit.view', p_centre) end;
  return query
  with people as (
    select s.id, s.full_name from crm.staff s
    where s.deleted_at is null and s.active
      and (s.id = v_me or (v_all and exists (select 1 from crm.staff_role sr where sr.staff_id = s.id and sr.active and sr.deleted_at is null
            and (p_centre is null and (sr.centre_id is null or crm_private.can('cockpit.view', sr.centre_id) or crm_private.can('cockpit.view', null)) or sr.centre_id = p_centre or sr.centre_id is null))))
  ),
  t as (select k.completed_by as sid, count(*) as done, count(*) filter (where k.in_time) as in_time from crm.task k
        where k.status = 'done' and k.completed_at >= v_t0 and k.completed_at < v_t1 and k.deleted_at is null and (p_centre is null or k.centre_id = p_centre)
          and k.completed_by in (select id from people) group by k.completed_by),
  lt as (select k.owner_staff_id as sid, count(*) as late from crm.task k
         where k.status = 'open' and k.missed_at is not null and k.deleted_at is null and (p_centre is null or k.centre_id = p_centre)
           and k.owner_staff_id in (select id from people) group by k.owner_staff_id),
  e as (select ev.actor_id as sid,
          count(*) filter (where ev.name in ('lead.contact.attempted', 'lead.contacted')) as n_calls,
          count(*) filter (where ev.name = 'appointment.booked') as n_booked,
          count(*) filter (where ev.name = 'appointment.confirm_call') as n_confirm,
          count(*) filter (where ev.name = 'opd.visit.arrived') as n_checkins,
          count(*) filter (where ev.name = 'opd.visit.outcome.recorded') as n_outcomes,
          count(*) filter (where ev.name = 'estimate.shared') as n_estimates,
          count(*) filter (where ev.name = 'insurance.request.sent') as n_insurance,
          count(*) filter (where ev.name = 'round.recorded') as n_rounds,
          count(*) filter (where ev.name = 'family.update.posted') as n_family,
          count(*) filter (where ev.name = 'education.sent') as n_leaflets
        from crm.event ev
        where ev.occurred_at >= v_t0 and ev.occurred_at < v_t1 and ev.actor_type = 'staff' and (p_centre is null or ev.centre_id = p_centre)
          and ev.actor_id in (select id from people)
          and ev.name in ('lead.contact.attempted', 'lead.contacted', 'appointment.booked', 'appointment.confirm_call', 'opd.visit.arrived', 'opd.visit.outcome.recorded',
                          'estimate.shared', 'insurance.request.sent', 'round.recorded', 'family.update.posted', 'education.sent')
        group by ev.actor_id)
  select p.id, p.full_name,
    (select string_agg(distinct r.name, ', ') from crm.staff_role sr join crm.role r on r.id = sr.role_id where sr.staff_id = p.id and sr.active and sr.deleted_at is null),
    coalesce(t.done, 0), coalesce(t.in_time, 0), coalesce(lt.late, 0), coalesce(e.n_calls, 0), coalesce(e.n_booked, 0), coalesce(e.n_confirm, 0), coalesce(e.n_checkins, 0),
    coalesce(e.n_outcomes, 0), coalesce(e.n_estimates, 0), coalesce(e.n_insurance, 0), coalesce(e.n_rounds, 0), coalesce(e.n_family, 0), coalesce(e.n_leaflets, 0)
  from people p left join t on t.sid = p.id left join lt on lt.sid = p.id left join e on e.sid = p.id
  where p.id = v_me or coalesce(t.done, 0) + coalesce(lt.late, 0) + coalesce(e.n_calls, 0) + coalesce(e.n_booked, 0) + coalesce(e.n_confirm, 0) + coalesce(e.n_checkins, 0)
        + coalesce(e.n_outcomes, 0) + coalesce(e.n_estimates, 0) + coalesce(e.n_insurance, 0) + coalesce(e.n_rounds, 0) + coalesce(e.n_family, 0) + coalesce(e.n_leaflets, 0) > 0
  order by coalesce(t.done, 0) desc, p.full_name;
end $$;
revoke execute on function crm.staff_scoreboard(date, date, uuid) from public, anon;
grant execute on function crm.staff_scoreboard(date, date, uuid) to authenticated, service_role;
