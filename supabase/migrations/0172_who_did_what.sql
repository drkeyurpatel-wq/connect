-- 0172: the staff scoreboard for every desk.
--   Until now it counted eleven kinds of work, nearly all of them of the call centre and the front desk; theatre, wards, tests, admission and billing had
--   empty columns. All work goes through one list, so the board now counts what each person finished there, by the place on the patient line it belonged to:
--   how much, how much of it in time, what is open and late now, and how much it was in the days before.
--   One person's own page: day by day, by kind of work with the share in time, and what else was written down.
--   * A manager sees the people of the hospitals he manages; everybody else only himself.
--   * Practice patients do not count. No patient is named.
-- crm.staff_scoreboard stays for the version of the app before this one. Touches nothing in public.
-- Rollback: revoke execute on crm.scoreboard(jsonb).

create index if not exists task_done_by_idx on crm.task (completed_by, completed_at) where status = 'done' and deleted_at is null;

create or replace function crm_private.scoreboard(p jsonb)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_me uuid := crm_private.current_staff_id(); v_from date := nullif(p ->> 'from', '')::date; v_to date := nullif(p ->> 'to', '')::date; v_centre uuid := nullif(p ->> 'centre', '')::uuid; v_who uuid := nullif(p ->> 'who', '')::uuid;
  v_c uuid[] := crm_private.my_centres('cockpit.view', nullif(p ->> 'centre', '')::uuid); v_lead boolean; v_t0 timestamptz; v_t1 timestamptz; v_b0 timestamptz; v_people uuid[]; v jsonb; w jsonb;
begin
  if v_me is null then return null; end if;
  if v_from is null or v_to is null or v_to < v_from or v_to - v_from > 370 then raise exception 'Pick a period of up to a year' using errcode = 'check_violation'; end if;
  v_lead := coalesce(array_length(v_c, 1), 0) > 0;
  if not v_lead then v_who := v_me; end if;
  v_t0 := v_from::timestamp at time zone 'Asia/Kolkata'; v_t1 := (v_to + 1)::timestamp at time zone 'Asia/Kolkata'; v_b0 := (v_from - (v_to - v_from + 1))::timestamp at time zone 'Asia/Kolkata';
  select array_agg(s.id) into v_people from crm.staff s where s.deleted_at is null and s.active and (v_who is null or s.id = v_who) and (s.id = v_me or (v_lead and exists (
    select 1 from crm.staff_role r where r.staff_id = s.id and r.active and r.deleted_at is null and (r.centre_id = any (v_c) or r.centre_id is null))));
  if v_people is null then return null; end if;
  with k as materialized (
    select t.completed_by as sid, coalesce(tt.stop_code, 'other') as stop, t.completed_at >= v_t0 as now, t.in_time from crm.task t join crm.task_type tt on tt.id = t.task_type_id left join crm.person pe on pe.id = t.person_id
     where t.status = 'done' and t.deleted_at is null and t.completed_by = any (v_people) and t.completed_at >= v_b0 and t.completed_at < v_t1 and (not v_lead or v_who = v_me or t.centre_id = any (v_c)) and not coalesce(pe.is_training, false)),
  o as materialized (
    select t.owner_staff_id as sid, count(*) as n, count(*) filter (where t.due_at < now()) as late from crm.task t left join crm.person pe on pe.id = t.person_id
     where t.status = 'open' and t.deleted_at is null and t.owner_staff_id = any (v_people) and (not v_lead or v_who = v_me or t.centre_id = any (v_c)) and not coalesce(pe.is_training, false) group by 1),
  d as (select k.sid, count(*) filter (where k.now) as n, count(*) filter (where k.now and k.in_time is not null) as timed, count(*) filter (where k.now and k.in_time) as in_time, count(*) filter (where not k.now) as before from k group by 1),
  s as (select z.sid, jsonb_object_agg(z.stop, z.n) as stops from (select k.sid, k.stop, count(*) as n from k where k.now group by 1, 2) z group by 1)
  select jsonb_build_object('lead', v_lead, 'me', v_me, 'people', coalesce(jsonb_agg(jsonb_build_object('id', st.id, 'name', st.full_name, 'desk', r.desk, 'place', r.place, 'n', coalesce(d.n, 0), 'timed', coalesce(d.timed, 0), 'in_time', coalesce(d.in_time, 0), 'before', coalesce(d.before, 0),
      'open', coalesce(o.n, 0), 'late', coalesce(o.late, 0), 'stops', coalesce(s.stops, '{}'::jsonb)) order by coalesce(d.n, 0) desc, st.full_name), '[]'::jsonb)) into v
    from crm.staff st left join d on d.sid = st.id left join o on o.sid = st.id left join s on s.sid = st.id
    left join lateral (select string_agg(distinct ro.name, ', ') as desk, string_agg(distinct c.name, ', ') as place from crm.staff_role sr join crm.role ro on ro.id = sr.role_id left join crm.centre c on c.id = sr.centre_id where sr.staff_id = st.id and sr.active and sr.deleted_at is null and (v_who is not null or sr.centre_id is null or sr.centre_id = any (v_c))) r on true
   where st.id = any (v_people) and (st.id = v_who or coalesce(d.n, 0) + coalesce(d.before, 0) + coalesce(o.n, 0) > 0);
  if v_who is not null then
    select jsonb_build_object(
      'days', (select jsonb_agg(jsonb_build_array(x::date, (select count(*) from crm.task t left join crm.person pe on pe.id = t.person_id where t.status = 'done' and t.deleted_at is null and t.completed_by = v_who and t.completed_at >= x at time zone 'Asia/Kolkata' and t.completed_at < (x + interval '1 day') at time zone 'Asia/Kolkata' and not coalesce(pe.is_training, false))) order by x) from generate_series(v_from::timestamp, v_to::timestamp, interval '1 day') x),
      'kinds', (select coalesce(jsonb_agg(jsonb_build_object('name', z.name, 'code', z.code, 'n', z.n, 'timed', z.timed, 'in_time', z.in_time) order by z.n desc, z.name), '[]'::jsonb) from (select tt.name, tt.code, count(*) as n, count(*) filter (where t.in_time is not null) as timed, count(*) filter (where t.in_time) as in_time
          from crm.task t join crm.task_type tt on tt.id = t.task_type_id left join crm.person pe on pe.id = t.person_id where t.status = 'done' and t.deleted_at is null and t.completed_by = v_who and t.completed_at >= v_t0 and t.completed_at < v_t1 and not coalesce(pe.is_training, false) group by 1, 2) z),
      'did', (select coalesce(jsonb_agg(jsonb_build_object('name', z.name, 'n', z.n) order by z.n desc, z.name), '[]'::jsonb) from (select e.name, count(*) as n from crm.event e where e.actor_type = 'staff' and e.actor_id = v_who and e.occurred_at >= v_t0 and e.occurred_at < v_t1 and e.name not like 'task.%' group by 1 order by 2 desc limit 14) z)) into w;
    v := v || w;
  end if;
  return v;
end $$;
create or replace function crm.scoreboard(p jsonb) returns jsonb language sql stable set search_path = '' as $$ select crm_private.scoreboard(p) $$;
revoke all on function crm_private.scoreboard(jsonb), crm.scoreboard(jsonb) from public, anon;
grant execute on function crm_private.scoreboard(jsonb), crm.scoreboard(jsonb) to authenticated, service_role;
