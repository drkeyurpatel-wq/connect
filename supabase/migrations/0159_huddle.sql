-- The morning meeting for one hospital or for the whole network in one call: yesterday against the day before, today so far, the position now, what needs a decision,
-- and the actions agreed. No patient is named, so it may stand on the screen of a meeting room. An action can answer a warning of the command
-- centre: from then on the warning says who has it and until when, on both screens, until the action is done.
-- Rollback: the screens of before call neither function and do not read the new column; revoke execute on crm.huddle and crm.action_give from authenticated.
alter table crm.task add column if not exists about text;
comment on column crm.task.about is 'The warning of the command centre (crm.watch_rule.code) that this action answers. Empty for every other task.';
create index if not exists task_about_idx on crm.task (centre_id, about) where about is not null and status = 'open';

create or replace function crm_private.action_give(p_centre uuid, p_title text, p_owner uuid, p_due timestamptz, p_about text) returns uuid language plpgsql security definer set search_path = '' as $$
declare v_tt uuid; v_task uuid; v_title text := btrim(coalesce(p_title, '')); v_about text := nullif(btrim(coalesce(p_about, '')), '');
begin
  if not crm_private.can('cockpit.view', p_centre) then raise exception 'Your role does not run the huddle at this centre' using errcode = 'insufficient_privilege'; end if;
  if char_length(v_title) < 3 then raise exception 'Write what needs to be done' using errcode = 'check_violation'; end if;
  if not exists (select 1 from crm_private.huddle_people(p_centre) h where h.staff_id = p_owner) then raise exception 'Pick who will do it' using errcode = 'check_violation'; end if;
  if p_due is null or p_due <= now() or p_due > now() + interval '8 days' then raise exception 'Pick a time today or within the next week' using errcode = 'check_violation'; end if;
  if v_about is not null and not exists (select 1 from crm.watch_rule w where w.code = v_about and w.deleted_at is null) then v_about := null; end if;
  select id into v_tt from crm.task_type where code = 'HUDDLE_ACTION' and active and deleted_at is null;
  if v_tt is null then raise exception 'The huddle task type is switched off in Settings'; end if;
  v_task := crm_private.create_task(v_tt, p_centre, null, null, 'huddle', null, null, null);
  update crm.task set title = left(v_title, 200), owner_staff_id = p_owner, due_at = p_due, warn_at = now() + (p_due - now()) * 0.75, about = v_about where id = v_task;
  perform crm_private.write_event('huddle.action.added', p_centre, 'task', v_task, jsonb_strip_nulls(jsonb_build_object('task_id', v_task, 'owner_staff_id', p_owner, 'due_at', p_due, 'about', v_about)));
  return v_task;
end $$;
create or replace function crm.action_give(p_centre uuid, p_title text, p_owner uuid, p_due timestamptz, p_about text default null) returns uuid language sql set search_path = '' as $$ select crm_private.action_give(p_centre, p_title, p_owner, p_due, p_about) $$;
-- The screen of before keeps its own name for the same thing.
create or replace function crm_private.huddle_action_add(p_centre uuid, p_title text, p_owner uuid, p_due timestamptz) returns uuid language sql security definer set search_path = '' as $$ select crm_private.action_give(p_centre, p_title, p_owner, p_due, null) $$;
revoke execute on function crm_private.action_give(uuid, text, uuid, timestamptz, text), crm.action_give(uuid, text, uuid, timestamptz, text) from public, anon;
grant execute on function crm_private.action_give(uuid, text, uuid, timestamptz, text), crm.action_give(uuid, text, uuid, timestamptz, text) to authenticated, service_role;

-- The command centre says who has a warning.
select crm_private.put_in('crm_private.command(uuid)', '''given''', array[
$a$'name', wr.name, 'serious', wr.serious)$a$,
$b$'name', wr.name, 'serious', wr.serious, 'given', (select jsonb_build_object('who', gs.full_name, 'due', g.due_at) from crm.task g left join crm.staff gs on gs.id = g.owner_staff_id where g.centre_id = wn.centre_id and g.about = wn.code and g.status = 'open' and g.deleted_at is null order by g.due_at limit 1))$b$]);

-- The panel says who gave an action and which warning it answers.
select crm_private.put_in('crm_private.side(text,uuid)', '''about''', array[
$a$'note', k.note, 'centre_id', k.centre_id) end,$a$,
$b$'note', k.note, 'centre_id', k.centre_id, 'about', k.about, 'by', case when k.person_id is null then (select full_name from crm.staff where id = k.created_by) end) end,$b$]);

create or replace function crm_private.huddle(p_centre uuid default null) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_c uuid[] := crm_private.my_centres('cockpit.view', p_centre); d date := crm_private.today_ist(); v jsonb;
begin
  if array_length(v_c, 1) is null then raise exception 'You are not allowed to see this page' using errcode = 'insufficient_privilege'; end if;
  with h as materialized (select c.id, c.name, c.display_order from crm.centre c where c.id = any (v_c) and c.active),
  dd as (select x.k, x.day, x.day::timestamp at time zone 'Asia/Kolkata' as t0, (x.day + 1)::timestamp at time zone 'Asia/Kolkata' as t1 from (values ('today', d), ('yesterday', d - 1), ('before', d - 2)) x(k, day)),
  n as (
    select h.id, jsonb_object_agg(dd.k, jsonb_build_object(
      'leads', (select count(*) from crm.lead l where l.centre_id = h.id and l.created_at >= dd.t0 and l.created_at < dd.t1 and l.deleted_at is null and not l.is_training),
      'opd', (select count(*) from crm.opd_visit v where v.centre_id = h.id and v.visit_date = dd.day and v.deleted_at is null and not v.is_training and v.status <> 'cancelled'),
      'booked', (select count(*) from crm.appointment a where a.centre_id = h.id and a.slot_start >= dd.t0 and a.slot_start < dd.t1 and a.deleted_at is null and not a.is_training and a.status <> 'cancelled'),
      'missed', (select count(*) from crm.appointment a where a.centre_id = h.id and a.slot_start >= dd.t0 and a.slot_start < dd.t1 and a.deleted_at is null and not a.is_training and a.status = 'no_show'),
      'advised', (select count(*) from crm.admission_case c where c.centre_id = h.id and c.advised_at >= dd.t0 and c.advised_at < dd.t1 and c.deleted_at is null and not c.is_training),
      'admitted', (select count(*) from crm.admission a where a.centre_id = h.id and a.admitted_at >= dd.t0 and a.admitted_at < dd.t1 and a.deleted_at is null and not a.is_training and a.status <> 'cancelled'),
      'operated', (select count(*) from crm.ot_booking o where o.centre_id = h.id and o.started_at >= dd.t0 and o.started_at < dd.t1 and o.deleted_at is null and not o.is_training and o.status <> 'cancelled'),
      'home', (select count(*) from crm.discharge_case x where x.centre_id = h.id and x.left_at >= dd.t0 and x.left_at < dd.t1 and x.discharge_type <> 'death' and x.deleted_at is null and not x.is_training),
      'fit_to_home', (select (percentile_cont(0.5) within group (order by extract(epoch from (x.left_at - x.fit_at)) / 60))::int from crm.discharge_case x where x.centre_id = h.id and x.left_at >= dd.t0 and x.left_at < dd.t1 and x.fit_at is not null and x.deleted_at is null and not x.is_training))) as j
    from h cross join dd group by h.id),
  b as (select b.centre_id, count(*) as beds, count(*) filter (where b.status = 'ready') as free, count(*) filter (where b.status = 'cleaning') as cleaning, count(*) filter (where w.kind = 'icu') as icu, count(*) filter (where w.kind = 'icu' and b.status = 'ready') as icu_free
        from crm.bed b join crm.ward w on w.id = b.ward_id where b.centre_id = any (v_c) and b.deleted_at is null and b.active and b.status <> 'maintenance' group by b.centre_id),
  i as (select x.centre_id, count(*) as inside, count(*) filter (where x.long_stay) as long_stay, count(*) filter (where x.expected_discharge_on = d) as going from crm.inpatient_live x where x.centre_id = any (v_c) and not x.is_training group by x.centre_id),
  t as (select k.centre_id, count(*) filter (where k.due_at < now()) as late, count(*) filter (where k.escalation_level > 0) as sent_up, count(*) filter (where ty.code = 'HUDDLE_ACTION') as actions, count(*) filter (where ty.code = 'HUDDLE_ACTION' and k.due_at < now()) as actions_late
        from crm.task k join crm.task_type ty on ty.id = k.task_type_id where k.centre_id = any (v_c) and k.status = 'open' and k.deleted_at is null group by k.centre_id),
  wn as materialized (select * from crm_private.watch_now(v_c)), wr as (select distinct on (w.code) w.* from crm.watch_rule w where w.deleted_at is null and w.active order by w.code, w.centre_id nulls first)
  select jsonb_build_object('day', d,
    'hospitals', (select jsonb_agg(jsonb_build_object('id', h.id, 'name', h.name) || n.j || jsonb_build_object(
        'now', jsonb_build_object('beds', coalesce(b.beds, 0), 'free', coalesce(b.free, 0), 'cleaning', coalesce(b.cleaning, 0), 'icu', coalesce(b.icu, 0), 'icu_free', coalesce(b.icu_free, 0), 'inside', coalesce(i.inside, 0), 'going', coalesce(i.going, 0),
          'coming', (select count(*) from crm.admission_case c where c.centre_id = h.id and c.planned_admission_on = d and c.closed_at is null and c.deleted_at is null and not c.is_training and not exists (select 1 from crm.admission a where a.admission_case_id = c.id and a.deleted_at is null and a.status in ('admitted', 'discharged'))),
          'fit', (select count(*) from crm.discharge_case x where x.centre_id = h.id and x.status = 'in_progress' and x.fit_at is not null and x.deleted_at is null and not x.is_training),
          'theatre', (select count(*) from crm.ot_booking o where o.centre_id = h.id and o.slot_start >= d::timestamp at time zone 'Asia/Kolkata' and o.slot_start < (d + 1)::timestamp at time zone 'Asia/Kolkata' and o.status <> 'cancelled' and o.deleted_at is null and not o.is_training)),
        'decide', jsonb_build_object('late', coalesce(t.late, 0), 'sent_up', coalesce(t.sent_up, 0), 'long_stay', coalesce(i.long_stay, 0),
          'complaints', (select count(*) from crm.complaint x where x.centre_id = h.id and x.status = 'open' and x.deleted_at is null), 'reviews', (select count(*) from crm.review r where r.centre_id = h.id and r.rating <= 3 and r.replied_at is null and r.deleted_at is null)),
        'actions', coalesce(t.actions, 0), 'actions_late', coalesce(t.actions_late, 0)) order by h.display_order, h.name)
      from h join n on n.id = h.id left join b on b.centre_id = h.id left join i on i.centre_id = h.id left join t on t.centre_id = h.id),
    'watch', coalesce((select jsonb_agg(jsonb_build_object('code', wn.code, 'centre_id', wn.centre_id, 'centre', h.name, 'n', wn.n, 'x', wr.limit_value, 'name', wr.name, 'serious', wr.serious,
        'given', (select jsonb_build_object('who', gs.full_name, 'due', g.due_at) from crm.task g left join crm.staff gs on gs.id = g.owner_staff_id where g.centre_id = wn.centre_id and g.about = wn.code and g.status = 'open' and g.deleted_at is null order by g.due_at limit 1), 'advice', replace(wr.advice, '{x}', trim_scale(wr.limit_value)::text),
        'text', replace(replace(case when wn.n = 1 then coalesce(wr.name_one, wr.name) when wn.n = 0 and wn.code = 'ICU_FULL' then 'No intensive-care bed free' else wr.name end, '{n}', wn.n::text), '{x}', trim_scale(wr.limit_value)::text)) order by wr.serious desc, wr.display_order, wn.n desc)
      from wn join wr on wr.code = wn.code join h on h.id = wn.centre_id), '[]'::jsonb),
    'actions', coalesce((select jsonb_agg(jsonb_build_object('id', k.id, 'title', k.title, 'done', k.status = 'done', 'due', k.due_at, 'who', s.full_name, 'centre', h.name, 'mine', k.status = 'open' and crm_private.can_work_task(k.id)) order by k.status = 'done', k.due_at)
      from crm.task k join crm.task_type ty on ty.id = k.task_type_id and ty.code = 'HUDDLE_ACTION' join h on h.id = k.centre_id left join crm.staff s on s.id = k.owner_staff_id
      where k.deleted_at is null and (k.status = 'open' or (k.status = 'done' and k.completed_at >= d::timestamp at time zone 'Asia/Kolkata'))), '[]'::jsonb)) into v;
  return v;
end $$;
create or replace function crm.huddle(p_centre uuid default null) returns jsonb language sql stable set search_path = '' as $$ select crm_private.huddle(p_centre) $$;
revoke execute on function crm_private.huddle(uuid), crm.huddle(uuid) from public, anon;
grant execute on function crm_private.huddle(uuid), crm.huddle(uuid) to authenticated, service_role;
