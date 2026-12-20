-- Phase 3, slice 5: lab and radiology order status, the diagnostics queue, critical results. Touches nothing in public.
-- Rollback: drop view crm.order_live; drop function crm.order_place(uuid, text, text, text), crm.order_step(uuid, text, boolean) and their crm_private twins;
--   drop table crm.order_status, crm.order_target; delete permissions order.view, order.place, order.manage with their role rows;
--   delete task types DIAGNOSTIC_ORDER and CRITICAL_RESULT and sla policies ORDER_DEFAULT and CRITICAL_RESULT_15.

create table crm.order_target (
  id uuid primary key default gen_random_uuid(),
  centre_id uuid references crm.centre (id),
  order_kind text not null check (order_kind in ('lab', 'radiology')),
  urgency text not null check (urgency in ('routine', 'urgent', 'stat')),
  target_minutes int not null check (target_minutes between 5 and 2880),
  active boolean not null default true,
  unique (order_kind, urgency)
);
comment on table crm.order_target is 'Minutes allowed from order to report, by kind of test and urgency.';

create table crm.order_status (
  id uuid primary key default gen_random_uuid(),
  centre_id uuid not null references crm.centre (id),
  admission_id uuid not null references crm.admission (id),
  person_id uuid not null references crm.person (id),
  order_kind text not null check (order_kind in ('lab', 'radiology')),
  test_name text not null check (char_length(test_name) between 2 and 120),
  urgency text not null default 'routine' check (urgency in ('routine', 'urgent', 'stat')),
  status text not null default 'ordered' check (status in ('ordered', 'collected', 'done', 'reported', 'cancelled')),
  ordered_by uuid references crm.staff (id),
  collected_at timestamptz, done_at timestamptz, reported_at timestamptz,
  is_critical boolean not null default false,
  task_id uuid references crm.task (id),
  is_training boolean not null default false
);
comment on table crm.order_status is 'Status of one lab or radiology order for an in-patient. Results themselves stay in the lab and radiology systems.';

do $$
declare t text;
begin
  foreach t in array array['order_target', 'order_status'] loop
    execute format('alter table crm.%I add column created_at timestamptz not null default now(), add column created_by uuid references crm.staff (id), add column updated_at timestamptz not null default now(), add column deleted_at timestamptz', t);
    execute format('create trigger %I before update on crm.%I for each row execute function crm_private.touch_updated_at()', t || '_touch', t);
    execute format('alter table crm.%I enable row level security', t);
  end loop;
  revoke insert, update, delete on crm.order_status from authenticated;
end $$;
create index order_status_centre_idx on crm.order_status (centre_id, status, created_at);
create index order_status_admission_idx on crm.order_status (admission_id, created_at desc);
create index order_status_person_idx on crm.order_status (person_id);
create index order_status_task_idx on crm.order_status (task_id);

insert into crm.permission (code, name, permission_group, display_order) values
  ('order.view', 'See lab and radiology orders', 'general', 39),
  ('order.place', 'Order a lab or radiology test for an in-patient', 'general', 40),
  ('order.manage', 'Mark lab and radiology orders as taken, done and reported', 'general', 41)
on conflict (code) do nothing;
insert into crm.role_permission (role_id, permission_id)
select r.id, p.id from crm.role r, crm.permission p
where ((p.code = 'order.view' and r.code in ('cmd', 'unit_head', 'team_lead', 'medical_director', 'consultant', 'nursing_incharge', 'patient_coordinator', 'diagnostics_desk', 'room_coordinator', 'app_admin'))
    or (p.code = 'order.place' and r.code in ('consultant', 'nursing_incharge', 'patient_coordinator', 'app_admin'))
    or (p.code = 'order.manage' and r.code in ('diagnostics_desk', 'app_admin')))
  and not exists (select 1 from crm.role_permission x where x.role_id = r.id and x.permission_id = p.id);

create policy order_status_read on crm.order_status for select to authenticated using (crm_private.can('order.view', centre_id));
create policy order_target_read on crm.order_target for select to authenticated using ((select crm_private.current_staff_id()) is not null);
create policy order_target_insert on crm.order_target for insert to authenticated with check (crm_private.can_any('masters.manage'));
create policy order_target_update on crm.order_target for update to authenticated using (crm_private.can_any('masters.manage')) with check (crm_private.can_any('masters.manage'));
grant select, insert, update on crm.order_target to authenticated;
select crm_private.attach_audit();

insert into crm.order_target (order_kind, urgency, target_minutes) values
  ('lab', 'routine', 240), ('lab', 'urgent', 90), ('lab', 'stat', 45), ('radiology', 'routine', 360), ('radiology', 'urgent', 120), ('radiology', 'stat', 60)
on conflict (order_kind, urgency) do nothing;

insert into crm.sla_policy (code, name, target_minutes, warn_percent) values
  ('ORDER_DEFAULT', 'Lab or radiology order', 240, 66), ('CRITICAL_RESULT_15', 'Critical result: tell the doctor', 15, 66)
on conflict (code) do nothing;
insert into crm.sla_escalation_level (sla_policy_id, level, after_minutes, to_role_id)
select sp.id, 1, x.after, r.id
from crm.sla_policy sp join (values ('ORDER_DEFAULT', 60, 'unit_head'), ('CRITICAL_RESULT_15', 15, 'medical_director')) x(code, after, role_code) on x.code = sp.code
join crm.role r on r.code = x.role_code
on conflict (sla_policy_id, level) do nothing;
insert into crm.task_type (code, name, owner_role_id, sla_policy_id)
select x.code, x.name, r.id, sp.id
from (values ('DIAGNOSTIC_ORDER', 'Lab or radiology order', 'diagnostics_desk', 'ORDER_DEFAULT'), ('CRITICAL_RESULT', 'Critical result: tell the doctor now', 'nursing_incharge', 'CRITICAL_RESULT_15')) x(code, name, role_code, policy)
join crm.role r on r.code = x.role_code join crm.sla_policy sp on sp.code = x.policy
on conflict (code) do nothing;

create function crm_private.order_place(p_admission uuid, p_kind text, p_test text, p_urgency text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare a crm.admission; v_id uuid; v_tt uuid; v_task uuid; v_h1 text; v_bed text; v_min int; v_test text := left(nullif(btrim(coalesce(p_test, '')), ''), 120);
  v_urg text := coalesce(nullif(p_urgency, ''), 'routine'); v_training boolean;
begin
  select * into a from crm.admission where id = p_admission and deleted_at is null;
  if a.id is null then raise exception 'Patient not found'; end if;
  if not crm_private.can('order.place', a.centre_id) then
    raise exception 'You are not allowed to order tests at this centre' using errcode = 'insufficient_privilege';
  end if;
  if a.status <> 'admitted' then
    raise exception 'This patient is not in a bed' using errcode = 'check_violation';
  end if;
  if coalesce(p_kind, '') not in ('lab', 'radiology') then
    raise exception 'Pick lab or radiology' using errcode = 'check_violation';
  end if;
  if v_test is null or char_length(v_test) < 2 then
    raise exception 'Write the name of the test' using errcode = 'check_violation';
  end if;
  if v_urg not in ('routine', 'urgent', 'stat') then
    raise exception 'Pick how urgent it is' using errcode = 'check_violation';
  end if;
  select health1_id, is_training into v_h1, v_training from crm.person where id = a.person_id;
  insert into crm.order_status (centre_id, admission_id, person_id, order_kind, test_name, urgency, ordered_by, is_training, created_by)
  values (a.centre_id, a.id, a.person_id, p_kind, v_test, v_urg, crm_private.current_staff_id(), v_training, crm_private.current_staff_id())
  returning id into v_id;
  select target_minutes into v_min from crm.order_target where order_kind = p_kind and urgency = v_urg and active and deleted_at is null;
  select code into v_bed from crm.bed where id = a.current_bed_id;
  select id into v_tt from crm.task_type where code = 'DIAGNOSTIC_ORDER' and active and deleted_at is null;
  if v_tt is not null then
    v_task := crm_private.create_task(v_tt, a.centre_id, a.person_id, null, 'order', v_id, null, null);
    update crm.task set title = case p_kind when 'lab' then 'Lab: ' else 'Radiology: ' end || v_test || coalesce(' · bed ' || v_bed, '') || case when v_urg <> 'routine' then ' · ' || v_urg else '' end,
      due_at = now() + make_interval(mins => coalesce(v_min, 240)), warn_at = now() + make_interval(mins => (coalesce(v_min, 240) * 2 / 3))
    where id = v_task;
    update crm.order_status set task_id = v_task where id = v_id;
  end if;
  perform crm_private.write_event('order.placed', a.centre_id, 'order', v_id,
    jsonb_build_object('order_id', v_id, 'order_type', p_kind, 'urgency_code', v_urg, 'admission_id', a.id), a.person_id, v_h1, null, null, null, 'screen', null, null, a.speciality_id, a.consultant_id);
  return v_id;
end $$;

create function crm_private.order_step(p_order uuid, p_step text, p_critical boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare o crm.order_status; v_h1 text; v_tt uuid; v_task uuid; v_bed text;
begin
  select * into o from crm.order_status where id = p_order and deleted_at is null for update;
  if o.id is null then raise exception 'Order not found'; end if;
  if not crm_private.can('order.manage', o.centre_id) then
    raise exception 'You are not allowed to update orders at this centre' using errcode = 'insufficient_privilege';
  end if;
  if not ((p_step = 'collected' and o.status = 'ordered') or (p_step = 'done' and o.status in ('ordered', 'collected'))
       or (p_step = 'reported' and o.status = 'done') or (p_step = 'cancelled' and o.status in ('ordered', 'collected'))) then
    raise exception 'That step does not come next for this order' using errcode = 'check_violation';
  end if;
  update crm.order_status set status = p_step,
    collected_at = case when p_step = 'collected' then now() else collected_at end,
    done_at = case when p_step = 'done' then now() else done_at end,
    reported_at = case when p_step = 'reported' then now() else reported_at end,
    is_critical = case when p_step = 'reported' then coalesce(p_critical, false) else is_critical end
  where id = o.id;
  select health1_id into v_h1 from crm.person where id = o.person_id;
  if p_step in ('reported', 'cancelled') and o.task_id is not null then
    perform crm_private.finish_task(o.task_id, case when p_step = 'reported' then 'done' else 'cancelled' end, case when p_step = 'reported' then 'Reported' else 'Order cancelled' end, 'screen', null, null);
  end if;
  if p_step <> 'cancelled' then
    perform crm_private.write_event(case p_step when 'collected' then 'order.sample_taken' when 'done' then 'order.done' else 'order.reported' end, o.centre_id, 'order', o.id,
      jsonb_strip_nulls(jsonb_build_object('order_id', o.id, 'turnaround_seconds', case when p_step = 'reported' then extract(epoch from now() - o.created_at)::int end)),
      o.person_id, v_h1, null, null, null, 'screen');
  end if;
  if p_step = 'reported' and coalesce(p_critical, false) then
    perform crm_private.write_event('order.critical', o.centre_id, 'order', o.id, jsonb_build_object('order_id', o.id, 'admission_id', o.admission_id), o.person_id, v_h1, null, null, null, 'screen');
    select id into v_tt from crm.task_type where code = 'CRITICAL_RESULT' and active and deleted_at is null;
    if v_tt is not null then
      select b.code into v_bed from crm.admission a join crm.bed b on b.id = a.current_bed_id where a.id = o.admission_id;
      v_task := crm_private.create_task(v_tt, o.centre_id, o.person_id, null, 'critical_result', o.admission_id, null, null);
      update crm.task set title = 'Critical result (' || o.test_name || ')' || coalesce(' · bed ' || v_bed, '') || ': tell the doctor now' where id = v_task;
    end if;
  end if;
end $$;

create function crm.order_place(p_admission uuid, p_kind text, p_test text, p_urgency text default 'routine') returns uuid
language sql set search_path = '' as $$ select crm_private.order_place(p_admission, p_kind, p_test, p_urgency) $$;
create function crm.order_step(p_order uuid, p_step text, p_critical boolean default false) returns void
language sql set search_path = '' as $$ select crm_private.order_step(p_order, p_step, p_critical) $$;

create view crm.order_live with (security_invoker = true) as
  select o.id, o.centre_id, o.admission_id, o.person_id, p.full_name, p.health1_id, o.order_kind, o.test_name, o.urgency, o.status, o.created_at as ordered_at,
    o.collected_at, o.done_at, o.reported_at, o.is_critical, o.is_training, b.code as bed_code, w.name as ward_name, a.consultant_id, co.full_name as consultant_name,
    k.due_at, case when o.status in ('ordered', 'collected', 'done') and k.due_at is not null then extract(epoch from k.due_at - now())::int end as seconds_left,
    case o.urgency when 'stat' then 1 when 'urgent' then 2 else 3 end as urgency_order
  from crm.order_status o
  join crm.person p on p.id = o.person_id
  join crm.admission a on a.id = o.admission_id
  join crm.consultant co on co.id = a.consultant_id
  left join crm.bed b on b.id = a.current_bed_id
  left join crm.ward w on w.id = b.ward_id
  left join crm.task k on k.id = o.task_id
  where o.deleted_at is null;

revoke execute on function crm_private.order_place(uuid, text, text, text), crm_private.order_step(uuid, text, boolean), crm.order_place(uuid, text, text, text), crm.order_step(uuid, text, boolean) from public, anon;
grant execute on function crm_private.order_place(uuid, text, text, text), crm_private.order_step(uuid, text, boolean), crm.order_place(uuid, text, text, text), crm.order_step(uuid, text, boolean) to authenticated, service_role;
