-- The tasks report leaves out work on practice records and on records that were removed. Touches nothing in public.
-- Rollback: re-create crm.report_tasks as in 0059.
create or replace function crm.report_tasks(p_from date, p_to date, p_centre uuid default null)
returns table (role_name text, staff_name text, closed int, in_time int, late_closed int, open_late int)
language sql stable set search_path = '' as $$
  select coalesce(r.name, 'No desk'), coalesce(st.full_name, 'Anyone at the desk'),
    (count(*) filter (where t.status = 'done'))::int,
    (count(*) filter (where t.status = 'done' and t.in_time))::int,
    (count(*) filter (where t.status = 'done' and t.in_time is false))::int,
    (count(*) filter (where t.status = 'open'))::int
  from crm.task t
  left join crm.role r on r.id = t.owner_role_id
  left join crm.staff st on st.id = coalesce(t.completed_by, t.owner_staff_id)
  where t.deleted_at is null and (p_centre is null or t.centre_id = p_centre) and crm_private.can('cockpit.view', t.centre_id)
    and ((t.status = 'done' and (t.completed_at at time zone 'Asia/Kolkata')::date between p_from and p_to) or (t.status = 'open' and t.due_at < now()))
    and not exists (select 1 from crm.person p where p.id = t.person_id and (p.is_training or p.deleted_at is not null))
  group by 1, 2 order by 1, 2
$$;
