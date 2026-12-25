-- 0122 Every desk has working hours, and the clock of its work stands still outside them.
-- Found while walking a patient: a call raised in the evening fell due at 4 am, so it was "late" before anybody could make it.
-- New settings list crm.desk_hours (Settings > Working hours of the desks). A desk without a line works day and night: wards, theatre, tests, doctors.
-- Also: the daily word to the family no longer piles up; yesterday's reminder is closed when today's is raised.
-- Rollback: set every line of crm.desk_hours to not active (all clocks then run day and night, as before).

wrote /tmp/claude-0/s/902733983940/scratchpad/0122.sql 8568 chars
create table crm.desk_hours (
  id uuid primary key default gen_random_uuid(),
  centre_id uuid references crm.centre (id),
  role_id uuid not null references crm.role (id),
  opens_at time not null default '08:00',
  closes_at time not null default '20:00',
  active boolean not null default true,
  display_order int not null default 100,
  created_at timestamptz not null default now(),
  created_by uuid references crm.staff (id),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  check (closes_at > opens_at)
);
comment on table crm.desk_hours is 'When a desk works. The clock of its work stands still outside these hours. A desk without a line works day and night (wards, theatre, tests, doctors). A line for one centre goes before the line for all.';
create unique index desk_hours_one on crm.desk_hours (role_id, coalesce(centre_id, '00000000-0000-0000-0000-000000000000'::uuid)) where deleted_at is null;
create index desk_hours_centre_idx on crm.desk_hours (centre_id);

create trigger desk_hours_touch before update on crm.desk_hours for each row execute function crm_private.touch_updated_at();
alter table crm.desk_hours enable row level security;
create policy desk_hours_read on crm.desk_hours for select to authenticated using ((select crm_private.current_staff_id()) is not null);
create policy desk_hours_add on crm.desk_hours for insert to authenticated with check (crm_private.can('masters.manage', centre_id));
create policy desk_hours_change on crm.desk_hours for update to authenticated using (crm_private.can('masters.manage', centre_id)) with check (crm_private.can('masters.manage', centre_id));
grant select, insert, update on crm.desk_hours to authenticated;
grant all on crm.desk_hours to service_role;
select crm_private.attach_audit();

insert into crm.desk_hours (role_id, opens_at, closes_at, display_order)
select r.id, '08:00', '20:00', x.o from (values ('call_centre_agent', 1), ('call_centre_head', 2), ('front_desk', 3), ('counsellor', 4), ('cashless_desk', 5), ('patient_coordinator', 6), ('followup_desk', 7),
  ('unit_head', 8), ('team_lead', 9), ('medical_director', 10), ('marketing_head', 11), ('cmd', 12), ('app_admin', 13)) x(code, o) join crm.role r on r.code = x.code and r.deleted_at is null;

-- The moment that lies this many working minutes ahead for a desk.
create or replace function crm_private.work_time(p_role uuid, p_centre uuid, p_from timestamptz, p_minutes numeric)
returns timestamptz language plpgsql stable security definer set search_path = '' as $$
declare v_open time; v_close time; t timestamp := p_from at time zone 'Asia/Kolkata'; v_left numeric := p_minutes; v_end timestamp;
begin
  if p_minutes is null then return null; end if;
  select h.opens_at, h.closes_at into v_open, v_close from crm.desk_hours h
  where h.role_id = p_role and (h.centre_id is null or h.centre_id = p_centre) and h.active and h.deleted_at is null order by h.centre_id nulls last limit 1;
  if v_open is null then return p_from + make_interval(secs => p_minutes * 60); end if;
  if p_minutes >= 1440 then
    -- A day or more is said in days: the same time on that day, or two hours after the desk opens.
    t := t + make_interval(secs => p_minutes * 60);
    if t::time < v_open then t := t::date + v_open + interval '2 hours'; elsif t::time >= v_close then t := t::date + 1 + v_open + interval '2 hours'; end if;
    return t at time zone 'Asia/Kolkata';
  end if;
  for i in 1 .. 10 loop
    if t::time < v_open then t := t::date + v_open; elsif t::time >= v_close then t := t::date + 1 + v_open; end if;
    v_end := t::date + v_close;
    if t + make_interval(secs => v_left * 60) <= v_end then exit; end if;
    v_left := v_left - extract(epoch from v_end - t) / 60; t := t::date + 1 + v_open;
  end loop;
  return (t + make_interval(secs => v_left * 60)) at time zone 'Asia/Kolkata';
end $$;
revoke execute on function crm_private.work_time(uuid, uuid, timestamptz, numeric) from public, anon, authenticated;

do $$
declare v_def text; v_new text;
begin
  v_def := pg_get_functiondef('crm_private.create_task'::regproc);
  v_new := replace(v_def, 'v_due := now() + make_interval(mins => v_tt.target_minutes);', 'v_due := crm_private.work_time(v_tt.owner_role_id, p_centre, now(), v_tt.target_minutes);');
  v_new := replace(v_new, 'v_warn := now() + make_interval(secs => v_tt.target_minutes * 60.0 * v_tt.warn_percent / 100);', 'v_warn := now() + (v_due - now()) * (v_tt.warn_percent / 100.0);');
  if v_new not like '%work_time%' or v_new not like '%(v_due - now())%' then raise exception 'create_task is not what this migration expects'; end if;
  execute v_new;
  v_def := pg_get_functiondef('crm_private.new_task'::regproc);
  v_new := replace(v_def, 'due_at = case when p_minutes is not null then now() + make_interval(mins => p_minutes) else due_at end,', 'due_at = case when p_minutes is not null then crm_private.work_time(coalesce(p_role, owner_role_id), p_centre, now(), p_minutes) else due_at end,');
  v_new := replace(v_new, 'warn_at = case when p_minutes is not null then now() + make_interval(mins => greatest(1, p_minutes * 3 / 4)) else warn_at end', 'warn_at = case when p_minutes is not null then now() + (crm_private.work_time(coalesce(p_role, owner_role_id), p_centre, now(), p_minutes) - now()) * 0.75 else warn_at end');
  if v_new not like '%work_time%work_time%' then raise exception 'new_task is not what this migration expects'; end if;
  execute v_new;
  v_def := pg_get_functiondef('crm_private.insurance_request_next_task'::regproc);
  v_new := replace(v_def, 'due_at = now() + make_interval(mins => v_minutes), warn_at = now() + make_interval(mins => (v_minutes * 3 / 4))',
    'due_at = crm_private.work_time(owner_role_id, centre_id, now(), v_minutes), warn_at = now() + (crm_private.work_time(owner_role_id, centre_id, now(), v_minutes) - now()) * 0.75');
  if v_new not like '%work_time%work_time%' then raise exception 'insurance_request_next_task is not what this migration expects'; end if;
  execute v_new;
end $$;

-- Work that is open now and falls due in the night moves to two hours after the desk opens. A call back at a time the patient chose stays where it is.
update crm.task k set due_at = x.at, warn_at = least(k.warn_at, x.at - interval '30 minutes')
from (select k2.id, ((case when (k2.due_at at time zone 'Asia/Kolkata')::time < h.opens_at then (k2.due_at at time zone 'Asia/Kolkata')::date else (k2.due_at at time zone 'Asia/Kolkata')::date + 1 end) + h.opens_at + interval '2 hours') at time zone 'Asia/Kolkata' as at
      from crm.task k2 join crm.desk_hours h on h.role_id = k2.owner_role_id and h.centre_id is null and h.deleted_at is null
      where k2.status = 'open' and k2.deleted_at is null and k2.due_at > now() and ((k2.due_at at time zone 'Asia/Kolkata')::time < h.opens_at or (k2.due_at at time zone 'Asia/Kolkata')::time >= h.closes_at)) x
where x.id = k.id and k.task_type_id not in (select id from crm.task_type where code = 'LEAD_CALLBACK');

-- The daily word to the family: yesterday's reminder makes way for today's.
create or replace function crm_private.family_daily() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_tt uuid; r record; n int := 0; v_t0 timestamptz := ((now() at time zone 'Asia/Kolkata')::date)::timestamp at time zone 'Asia/Kolkata';
begin
  select id into v_tt from crm.task_type where code = 'FAMILY_DAILY' and active and deleted_at is null;
  for r in select k.id from crm.task k where k.task_type_id = v_tt and k.status = 'open' and k.deleted_at is null and k.created_at < v_t0 loop
    perform crm_private.finish_task(r.id, 'cancelled', 'No word was sent that day', 'engine', null, null);
  end loop;
  for r in select d.id, d.centre_id, d.person_id from crm.admission d
           where d.deleted_at is null and d.discharged_at is null and d.admitted_at is not null and not d.is_training
             and exists (select 1 from crm.family_contact c where c.admission_id = d.id and c.active and c.deleted_at is null)
             and not exists (select 1 from crm.family_update u where u.admission_id = d.id and u.source = 'staff' and u.created_at >= v_t0 and u.deleted_at is null)
             and not exists (select 1 from crm.task t where t.task_type_id = v_tt and t.subject_type = 'family_update_due' and t.subject_id = d.id and t.created_at >= v_t0) loop
    perform crm_private.create_task(v_tt, r.centre_id, r.person_id, null, 'family_update_due', r.id, null, null); n := n + 1;
  end loop;
  return jsonb_build_object('reminders', n);
end $$;
