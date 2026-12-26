-- 0184: one call on one page, and which call to listen to next.
--   1. call_page: the call, its recording, its scores, the scorecard in use, the patient behind it and how this person does, in one read. It reads with the rights of the signed-in person.
--   2. call_to_score: which call is worth listening to next. The person at the phone of whom the fewest calls were heard in 30 days comes first; of that person the newest call of 30 seconds or more, one with a recording before one without.
--   3. call_team: the call team in numbers for the days chosen, one row per person, the lines of the scorecard where most points are lost, and the calls with the lowest scores. Whoever may
--      only see their own calls gets only those.
--   4. Names of colleagues: the agents' cards were empty for the head of the call centre, because that desk may not read the staff list, and the reports "By agent" and "By person" left out or misnamed
--      whoever works at another hospital. The names now come from crm_private.staff_name, as in every other list (0174).
-- Touches nothing in public. Changes no table.
-- Rollback: revoke execute on crm.call_page(uuid), crm.call_team(date, date, uuid), crm_private.call_to_score(uuid, uuid), crm_private.call_agent(uuid, uuid); the three reports as they stand in 0162 and 0055.

create index if not exists call_staff_started_idx on crm.call (staff_id, started_at desc) where deleted_at is null and status = 'answered';

create or replace function crm_private.call_to_score(p_centre uuid, p_not uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_me uuid := crm_private.current_staff_id(); v_at uuid[] := crm_private.centres_with('call.score'); v_staff uuid; v_heard int; v_all int; v jsonb;
begin
  if p_centre is not null then v_at := case when p_centre = any (v_at) then array[p_centre] end; end if;
  if coalesce(cardinality(v_at), 0) = 0 then return null; end if;
  with a as materialized (select c.staff_id, count(*) as n, count(*) filter (where exists (select 1 from crm.call_score s where s.call_id = c.id and s.is_current and s.deleted_at is null)) as heard
      from crm.call c where c.centre_id = any (v_at) and c.status = 'answered' and c.deleted_at is null and c.started_at > now() - interval '30 days' and c.staff_id is not null and c.staff_id is distinct from v_me and coalesce(c.duration_seconds, 0) >= 30 group by 1)
  select a.staff_id, a.heard, a.n into v_staff, v_heard, v_all from a where a.n > a.heard order by a.heard, a.n desc, a.staff_id limit 1;
  if v_staff is null then return null; end if;
  select jsonb_build_object('id', c.id, 'staff', crm_private.staff_name(c.staff_id), 'heard', v_heard, 'calls', v_all, 'at', c.started_at, 'seconds', c.duration_seconds, 'recording', c.recording_path is not null) into v
    from crm.call c where c.staff_id = v_staff and c.centre_id = any (v_at) and c.status = 'answered' and c.deleted_at is null and c.started_at > now() - interval '30 days' and coalesce(c.duration_seconds, 0) >= 30 and c.id is distinct from p_not
      and not exists (select 1 from crm.call_score s where s.call_id = c.id and s.is_current and s.deleted_at is null) order by (c.recording_path is not null) desc, c.started_at desc limit 1;
  return v;
end $$;

-- How the person at the phone does: the last 30 days at this hospital. For whoever may see all calls, and for the person.
create or replace function crm_private.call_agent(p_staff uuid, p_centre uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if p_staff is null or not (p_staff = crm_private.current_staff_id() or crm_private.can('call.view_all', p_centre)) then return null; end if;
  return (select jsonb_build_object('calls', count(*), 'heard', count(s.id), 'average', round(avg(coalesce(s.override_total, s.total))), 'critical', count(*) filter (where s.critical_fail),
      'weak', (select w.label from (select i.label, avg((sc.criteria_scores -> i.code ->> 'points')::numeric / nullif(i.weight, 0)) as part, count(*) as n from crm.call c2 join crm.call_score sc on sc.call_id = c2.id and sc.is_current and sc.deleted_at is null
          join crm.call_scorecard_item i on i.scorecard_id = sc.scorecard_id and i.kind = 'criterion' and i.deleted_at is null where c2.staff_id = p_staff and c2.centre_id = p_centre and c2.deleted_at is null and c2.started_at > now() - interval '30 days' and sc.criteria_scores ? i.code
          group by i.label having count(*) >= 3) w where w.part < 0.75 order by w.part, w.label limit 1))
    from crm.call c left join crm.call_score s on s.call_id = c.id and s.is_current and s.deleted_at is null
    where c.staff_id = p_staff and c.centre_id = p_centre and c.status = 'answered' and c.deleted_at is null and c.started_at > now() - interval '30 days');
end $$;

create or replace function crm.call_page(p_id uuid) returns jsonb language plpgsql security invoker set search_path = '' as $$
declare c record; v_me uuid := crm_private.current_staff_id(); v_score boolean; v_card uuid; v_cards uuid[];
begin
  select l.* into c from crm.call_live l where l.id = p_id;
  if c.id is null then return null; end if;
  perform crm.log_read('call', c.id, c.person_id, c.centre_id);
  v_score := crm_private.can('call.score', c.centre_id);
  select s.id into v_card from crm.call_scorecard s where s.status = 'active' and s.deleted_at is null limit 1;
  select array_agg(distinct s.scorecard_id) into v_cards from crm.call_score s where s.call_id = c.id and s.deleted_at is null;
  return jsonb_build_object('at', now(),
    'call', jsonb_build_object('id', c.id, 'centre_id', c.centre_id, 'centre', c.centre_name, 'person_id', c.person_id, 'name', c.full_name, 'h1', c.health1_id, 'number', c.party_masked, 'lead_id', c.lead_id, 'staff_id', c.staff_id, 'staff', c.staff_name, 'agent_ref', c.agent_ref,
      'direction', c.direction, 'status', c.status, 'at', c.started_at, 'seconds', c.duration_seconds, 'waited', c.wait_seconds, 'queue', c.queue, 'note', c.note, 'recording', c.has_recording, 'by_hand', c.provider = 'manual', 'waiting', c.waiting_for_call_back, 'returned_by', c.returned_by_call_id),
    'own', c.staff_id is not null and c.staff_id = v_me, 'can_score', v_score and c.status = 'answered' and c.staff_id is distinct from v_me and v_card is not null, 'can_upload', crm_private.can('call.import', c.centre_id) and not c.has_recording,
    'card', v_card, 'items', (select coalesce(jsonb_agg(jsonb_build_object('card', i.scorecard_id, 'kind', i.kind, 'code', i.code, 'label', i.label, 'weight', i.weight) order by i.display_order), '[]'::jsonb) from crm.call_scorecard_item i where i.deleted_at is null and (i.scorecard_id = v_card or i.scorecard_id = any (v_cards))),
    'scores', (select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'card', s.scorecard_id, 'version', s.scorecard_version, 'marks', s.criteria_scores, 'critical', s.critical_fails, 'total', s.total, 'final', s.final_total, 'failed', s.critical_fail, 'note', s.note, 'by', s.scored_by_name, 'at', s.created_at, 'current', s.is_current,
      'changed_to', s.override_total, 'changed_why', s.override_note, 'changed_by', s.overridden_by_name, 'changed_at', s.overridden_at) order by s.created_at desc), '[]'::jsonb) from crm.call_score_live s where s.call_id = c.id),
    'agent', crm_private.call_agent(c.staff_id, c.centre_id), 'next', case when v_score then crm_private.call_to_score(c.centre_id, c.id) end,
    'aside', case when c.person_id is not null then crm_private.patient_aside(c.person_id, c.centre_id) end);
end $$;

create or replace function crm.call_team(p_from date, p_to date, p_centre uuid default null) returns jsonb language plpgsql stable security invoker set search_path = '' as $$
declare v_all boolean := crm_private.can_any('call.view_all'); v_me uuid := crm_private.current_staff_id(); v_from date := least(p_from, p_to); v_to date := greatest(p_from, p_to); v_before date; v jsonb;
begin
  if not (v_all or crm_private.can_any('lead.view')) then return null; end if;
  if v_to - v_from > 400 then v_from := v_to - 400; end if;
  v_before := v_from - (v_to - v_from + 1);
  with k as materialized (
    select c.id, c.staff_id, c.centre_id, c.person_id, c.started_at, c.direction, c.status, coalesce(c.duration_seconds, 0) as seconds, (c.started_at at time zone 'Asia/Kolkata')::date as day
      from crm.call c where c.deleted_at is null and c.staff_id is not null and (v_all or c.staff_id = v_me) and (p_centre is null or c.centre_id = p_centre)
        and c.started_at >= (v_before::timestamp at time zone 'Asia/Kolkata') and c.started_at < ((v_to + 1)::timestamp at time zone 'Asia/Kolkata') and not exists (select 1 from crm.lead l where l.id = c.lead_id and l.is_training)),
  n as materialized (select k.* from k where k.day >= v_from),
  sc as materialized (select n.id, n.staff_id, n.person_id, n.started_at, s.scorecard_id, s.criteria_scores as marks, coalesce(s.override_total, s.total) as total, s.critical_fail as critical from n join crm.call_score s on s.call_id = n.id and s.is_current and s.deleted_at is null),
  ln as materialized (select sc.id, sc.staff_id, i.label, i.display_order as ord, (sc.marks -> i.code ->> 'points')::numeric / i.weight as part from sc join crm.call_scorecard_item i on i.scorecard_id = sc.scorecard_id and i.kind = 'criterion' and i.weight > 0 and i.deleted_at is null where sc.marks ? i.code),
  bk as materialized (select x.created_by as staff_id, count(*) as booked from crm.appointment x where x.created_by in (select k.staff_id from k) and x.deleted_at is null and not x.is_training and (p_centre is null or x.centre_id = p_centre)
        and x.created_at >= (v_from::timestamp at time zone 'Asia/Kolkata') and x.created_at < ((v_to + 1)::timestamp at time zone 'Asia/Kolkata') group by 1),
  p as (select k.staff_id, count(*) filter (where k.day >= v_from) as calls, count(*) filter (where k.day >= v_from and k.status = 'answered') as spoke, count(*) filter (where k.day >= v_from and k.direction = 'in') as came, count(*) filter (where k.day < v_from) as before,
        count(*) filter (where k.day < v_from and k.status = 'answered') as spoke_before, sum(k.seconds) filter (where k.day >= v_from and k.status = 'answered') as seconds, array_agg(distinct k.centre_id) as places from k group by 1)
  select jsonb_build_object('all', v_all, 'can_score', crm_private.can_any('call.score'),
    'people', coalesce((select jsonb_agg(jsonb_build_object('id', p.staff_id, 'name', crm_private.staff_name(p.staff_id), 'places', (select string_agg(ce.name, ', ' order by ce.name) from crm.centre ce where ce.id = any (p.places)), 'calls', p.calls, 'spoke', p.spoke, 'came', p.came, 'before', p.before, 'spoke_before', p.spoke_before,
        'seconds', coalesce(p.seconds, 0), 'booked', coalesce(bk.booked, 0), 'scored', coalesce(x.n, 0), 'average', x.average, 'critical', coalesce(x.critical, 0), 'weak', w.label) order by p.calls desc, p.staff_id)
      from p left join bk on bk.staff_id = p.staff_id left join lateral (select count(*) as n, round(avg(sc.total)) as average, count(*) filter (where sc.critical) as critical from sc where sc.staff_id = p.staff_id) x on true
        left join lateral (select l.label from ln l where l.staff_id = p.staff_id group by l.label having count(*) >= 3 and avg(l.part) < 0.75 order by avg(l.part), l.label limit 1) w on true), '[]'::jsonb),
    'days', (select jsonb_agg(jsonb_build_array(d.day, coalesce(c.n, 0)) order by d.day) from (select g::date as day from generate_series(v_from, v_to, interval '1 day') g) d left join (select n.day, count(*) filter (where n.status = 'answered') as n from n group by 1) c on c.day = d.day),
    'lines', coalesce((select jsonb_agg(jsonb_build_object('label', z.label, 'n', z.n, 'pct', z.pct) order by z.pct, z.ord) from (select l.label, min(l.ord) as ord, count(*) as n, round(100 * avg(l.part)) as pct from ln l group by l.label) z), '[]'::jsonb),
    'lowest', coalesce((select jsonb_agg(jsonb_build_object('id', z.id, 'staff', crm_private.staff_name(z.staff_id), 'patient', z.full_name, 'at', z.started_at, 'total', z.total, 'critical', z.critical) order by z.critical desc, z.total, z.started_at desc)
      from (select sc.*, pe.full_name from sc left join crm.person pe on pe.id = sc.person_id where sc.total < 80 or sc.critical order by sc.critical desc, sc.total, sc.started_at desc limit 8) z), '[]'::jsonb),
    'next', crm_private.call_to_score(p_centre, null)) into v;
  return v;
end $$;
revoke execute on function crm_private.call_to_score(uuid, uuid), crm_private.call_agent(uuid, uuid), crm.call_page(uuid), crm.call_team(date, date, uuid) from public, anon;
grant execute on function crm_private.call_to_score(uuid, uuid), crm_private.call_agent(uuid, uuid), crm.call_page(uuid), crm.call_team(date, date, uuid) to authenticated, service_role;

create or replace function crm.call_agent_cards(p_from date, p_to date, p_centre uuid default null)
returns table (staff_id uuid, staff_name text, calls_handled integer, calls_scored integer, average_score integer, appointments integer, booking_percent integer, lowest jsonb) language sql stable security invoker set search_path = '' as $$
  with k as materialized (
    select c.id, c.staff_id, c.started_at, coalesce(sc.override_total, sc.total) as final_total, sc.critical_fail
    from crm.call c left join crm.call_score sc on sc.call_id = c.id and sc.is_current and sc.deleted_at is null
    where c.deleted_at is null and c.staff_id is not null and c.status = 'answered' and (c.started_at at time zone 'Asia/Kolkata')::date between p_from and p_to and (p_centre is null or c.centre_id = p_centre)
      and not exists (select 1 from crm.lead l where l.id = c.lead_id and l.is_training)),
  g as (select k.staff_id, count(*)::int as handled, count(k.final_total)::int as scored, round(avg(k.final_total))::int as average from k group by k.staff_id),
  a as (select x.created_by as staff_id, count(*)::int as n from crm.appointment x where x.created_by in (select g.staff_id from g) and x.deleted_at is null and not x.is_training and (x.created_at at time zone 'Asia/Kolkata')::date between p_from and p_to and (p_centre is null or x.centre_id = p_centre) group by 1)
  select g.staff_id, s.name, g.handled, g.scored, g.average, coalesce(a.n, 0), case when g.handled > 0 then least(100, round(100.0 * coalesce(a.n, 0) / g.handled))::int end,
    coalesce((select jsonb_agg(jsonb_build_object('call_id', w.id, 'total', w.final_total, 'critical_fail', w.critical_fail, 'started_at', w.started_at) order by w.final_total, w.started_at)
      from (select k.id, k.final_total, k.critical_fail, k.started_at from k where k.staff_id = g.staff_id and k.final_total is not null order by k.final_total, k.started_at limit 3) w), '[]'::jsonb)
  from g left join a on a.staff_id = g.staff_id cross join lateral (select crm_private.staff_name(g.staff_id) as name) s order by g.handled desc, s.name $$;

create or replace function crm.report_calls(p_from date, p_to date, p_centre uuid default null)
returns table (staff_name text, calls_out integer, calls_in integer, connected integer, talk_minutes integer, appointments integer) language sql stable security invoker set search_path = '' as $$
  with ce as materialized (select crm_private.centres_with('cockpit.view') as ids),
  k as (
    select c.staff_id, (count(*) filter (where c.direction = 'out'))::int as calls_out, (count(*) filter (where c.direction = 'in'))::int as calls_in, (count(*) filter (where c.status = 'answered'))::int as connected, (coalesce(sum(c.duration_seconds) filter (where c.status = 'answered'), 0) / 60)::int as talk
    from crm.call c, ce where c.staff_id is not null and c.deleted_at is null and (c.started_at at time zone 'Asia/Kolkata')::date between p_from and p_to and (p_centre is null or c.centre_id = p_centre) and c.centre_id = any (ce.ids)
      and not exists (select 1 from crm.lead l where l.id = c.lead_id and l.is_training) group by c.staff_id),
  a as (select x.created_by as staff_id, count(*)::int as n from crm.appointment x, ce where x.created_by is not null and x.deleted_at is null and not x.is_training and (x.created_at at time zone 'Asia/Kolkata')::date between p_from and p_to and (p_centre is null or x.centre_id = p_centre) and x.centre_id = any (ce.ids) group by x.created_by)
  select coalesce(crm_private.staff_name(coalesce(k.staff_id, a.staff_id)), 'Unknown'), coalesce(k.calls_out, 0), coalesce(k.calls_in, 0), coalesce(k.connected, 0), coalesce(k.talk, 0), coalesce(a.n, 0)
  from k full join a on a.staff_id = k.staff_id order by coalesce(k.calls_out, 0) + coalesce(k.calls_in, 0) desc, 1 $$;

create or replace function crm.report_tasks(p_from date, p_to date, p_centre uuid default null)
returns table (role_name text, staff_name text, closed integer, in_time integer, late_closed integer, open_late integer) language sql stable security invoker set search_path = '' as $$
  with t as materialized (
    select t.owner_role_id as role_id, coalesce(t.completed_by, t.owner_staff_id) as staff_id, (count(*) filter (where t.status = 'done'))::int as closed, (count(*) filter (where t.status = 'done' and t.in_time))::int as in_time,
      (count(*) filter (where t.status = 'done' and t.in_time is false))::int as late_closed, (count(*) filter (where t.status = 'open'))::int as open_late
    from crm.task t where t.deleted_at is null and (p_centre is null or t.centre_id = p_centre) and t.centre_id = any ((select crm_private.centres_with('cockpit.view'))::uuid[])
      and ((t.status = 'done' and (t.completed_at at time zone 'Asia/Kolkata')::date between p_from and p_to) or (t.status = 'open' and t.due_at < now()))
      and not exists (select 1 from crm.person p where p.id = t.person_id and (p.is_training or p.deleted_at is not null)) group by 1, 2)
  select coalesce(r.name, 'No desk'), coalesce(crm_private.staff_name(t.staff_id), 'Anyone at the desk'), t.closed, t.in_time, t.late_closed, t.open_late from t left join crm.role r on r.id = t.role_id order by 1, 2 $$;
