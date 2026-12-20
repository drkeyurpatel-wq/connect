-- Phase 3, slice 4: service requests, bedside happiness rounds and complaints. Touches nothing in public.
-- Rollback: drop view crm.stay_experience_live; drop the crm.service_request_*, crm.round_record, crm.complaint_* functions and their crm_private twins;
--   drop table crm.complaint, crm.round_entry, crm.service_request, crm.service_request_type; delete permission stay.service with its role rows;
--   delete task types SERVICE_REQUEST and COMPLAINT_CLOSE and sla policies SERVICE_REQ_30 and COMPLAINT_4H.

create table crm.service_request_type (
  id uuid primary key default gen_random_uuid(),
  centre_id uuid references crm.centre (id),
  code text not null unique,
  name text not null,
  owner_role_id uuid not null references crm.role (id),
  target_minutes int not null default 30 check (target_minutes between 5 and 1440),
  active boolean not null default true,
  display_order int not null default 100
);
comment on table crm.service_request_type is 'Kinds of request a patient, family member or nurse can raise, who owns each and how long it may take.';

create table crm.service_request (
  id uuid primary key default gen_random_uuid(),
  centre_id uuid not null references crm.centre (id),
  admission_id uuid not null references crm.admission (id),
  person_id uuid not null references crm.person (id),
  service_request_type_id uuid not null references crm.service_request_type (id),
  note text,
  raised_via text not null default 'staff' check (raised_via in ('staff', 'bedside_qr', 'whatsapp')),
  status text not null default 'open' check (status in ('open', 'closed')),
  task_id uuid references crm.task (id),
  raised_by uuid references crm.staff (id),
  closed_at timestamptz,
  closed_by uuid references crm.staff (id),
  close_note text
);

create table crm.round_entry (
  id uuid primary key default gen_random_uuid(),
  centre_id uuid not null references crm.centre (id),
  admission_id uuid not null references crm.admission (id),
  person_id uuid not null references crm.person (id),
  rating_doctor int not null check (rating_doctor between 1 and 5),
  rating_nursing int not null check (rating_nursing between 1 and 5),
  rating_room int not null check (rating_room between 1 and 5),
  rating_food int not null check (rating_food between 1 and 5),
  rating_billing int not null check (rating_billing between 1 and 5),
  comment text,
  done_by uuid references crm.staff (id),
  done_at timestamptz not null default now()
);
comment on table crm.round_entry is 'One bedside round: five ratings from 1 to 5 and a comment. A rating of 3 or lower opens a complaint.';

create table crm.complaint (
  id uuid primary key default gen_random_uuid(),
  centre_id uuid not null references crm.centre (id),
  admission_id uuid not null references crm.admission (id),
  person_id uuid not null references crm.person (id),
  origin text not null default 'staff' check (origin in ('round', 'staff', 'request')),
  department text not null check (department in ('doctor', 'nursing', 'room', 'food', 'billing', 'other')),
  detail text,
  round_entry_id uuid references crm.round_entry (id),
  status text not null default 'open' check (status in ('open', 'closed')),
  task_id uuid references crm.task (id),
  opened_by uuid references crm.staff (id),
  closed_at timestamptz,
  closed_by uuid references crm.staff (id),
  close_note text
);

do $$
declare t text;
begin
  foreach t in array array['service_request_type', 'service_request', 'round_entry', 'complaint'] loop
    execute format('alter table crm.%I add column created_at timestamptz not null default now(), add column created_by uuid references crm.staff (id), add column updated_at timestamptz not null default now(), add column deleted_at timestamptz', t);
    execute format('create trigger %I before update on crm.%I for each row execute function crm_private.touch_updated_at()', t || '_touch', t);
    execute format('alter table crm.%I enable row level security', t);
  end loop;
  foreach t in array array['service_request', 'round_entry', 'complaint'] loop
    execute format('revoke insert, update, delete on crm.%I from authenticated', t);
    execute format('create policy %I on crm.%I for select to authenticated using (crm_private.can(''bed.view'', centre_id))', t || '_read', t);
    execute format('create index %I on crm.%I (admission_id, created_at desc)', t || '_admission_idx', t);
    execute format('create index %I on crm.%I (person_id)', t || '_person_idx', t);
  end loop;
end $$;
create policy service_request_type_read on crm.service_request_type for select to authenticated using ((select crm_private.current_staff_id()) is not null);
create policy service_request_type_insert on crm.service_request_type for insert to authenticated with check (crm_private.can_any('masters.manage'));
create policy service_request_type_update on crm.service_request_type for update to authenticated using (crm_private.can_any('masters.manage')) with check (crm_private.can_any('masters.manage'));
grant select, insert, update on crm.service_request_type to authenticated;
create index service_request_type_idx on crm.service_request (service_request_type_id);
create index service_request_task_idx on crm.service_request (task_id);
create index complaint_task_idx on crm.complaint (task_id);
create index complaint_round_idx on crm.complaint (round_entry_id);
select crm_private.attach_audit();

insert into crm.service_request_type (code, name, owner_role_id, target_minutes, display_order)
select x.code, x.name, r.id, x.mins, x.n
from (values ('HOUSEKEEPING', 'Housekeeping', 'room_coordinator', 30, 1), ('NURSING', 'Nurse needed', 'nursing_incharge', 10, 2), ('FOOD', 'Food or diet', 'patient_coordinator', 30, 3),
             ('MAINTENANCE', 'Something needs repair', 'room_coordinator', 60, 4), ('BILLING', 'Question about the bill', 'billing', 60, 5),
             ('DOCTOR', 'Question for the doctor', 'patient_coordinator', 120, 6)) x(code, name, role_code, mins, n)
join crm.role r on r.code = x.role_code
on conflict (code) do nothing;

insert into crm.permission (code, name, permission_group, display_order) values
  ('stay.service', 'Raise and close service requests, do rounds, handle complaints', 'general', 38)
on conflict (code) do nothing;
insert into crm.role_permission (role_id, permission_id)
select r.id, p.id from crm.role r, crm.permission p
where p.code = 'stay.service' and r.code in ('nursing_incharge', 'patient_coordinator', 'room_coordinator', 'billing', 'front_desk', 'unit_head', 'medical_director', 'app_admin')
  and not exists (select 1 from crm.role_permission x where x.role_id = r.id and x.permission_id = p.id);

insert into crm.sla_policy (code, name, target_minutes, warn_percent) values
  ('SERVICE_REQ_30', 'Service request', 30, 66), ('COMPLAINT_4H', 'Complaint: close', 240, 66)
on conflict (code) do nothing;
insert into crm.sla_escalation_level (sla_policy_id, level, after_minutes, to_role_id)
select sp.id, 1, x.after, r.id
from crm.sla_policy sp join (values ('SERVICE_REQ_30', 30, 'unit_head'), ('COMPLAINT_4H', 60, 'unit_head')) x(code, after, role_code) on x.code = sp.code
join crm.role r on r.code = x.role_code
on conflict (sla_policy_id, level) do nothing;
insert into crm.task_type (code, name, owner_role_id, sla_policy_id)
select x.code, x.name, r.id, sp.id
from (values ('SERVICE_REQUEST', 'Service request', 'patient_coordinator', 'SERVICE_REQ_30'), ('COMPLAINT_CLOSE', 'Complaint: speak to the patient and close it', 'patient_coordinator', 'COMPLAINT_4H')) x(code, name, role_code, policy)
join crm.role r on r.code = x.role_code join crm.sla_policy sp on sp.code = x.policy
on conflict (code) do nothing;

create function crm_private.stay_for_service(p_admission uuid) returns crm.admission
language plpgsql security definer set search_path = '' as $$
declare a crm.admission;
begin
  select * into a from crm.admission where id = p_admission and deleted_at is null;
  if a.id is null then raise exception 'Patient not found'; end if;
  if not crm_private.can('stay.service', a.centre_id) then
    raise exception 'You are not allowed to do this at this centre' using errcode = 'insufficient_privilege';
  end if;
  if a.status <> 'admitted' then
    raise exception 'This patient is not in a bed' using errcode = 'check_violation';
  end if;
  return a;
end $$;

create function crm_private.complaint_flag_sync(p_admission uuid, p_centre uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_ft uuid; v_open boolean;
begin
  select id into v_ft from crm.flag_type where code = 'COMPLAINT_OPEN';
  if v_ft is null then return; end if;
  v_open := exists (select 1 from crm.complaint where admission_id = p_admission and status = 'open' and deleted_at is null);
  if v_open then
    insert into crm.flag (centre_id, admission_id, flag_type_id, note, raised_by, created_by)
    values (p_centre, p_admission, v_ft, null, crm_private.current_staff_id(), crm_private.current_staff_id())
    on conflict (admission_id, flag_type_id) where cleared_at is null do nothing;
  else
    update crm.flag set cleared_at = now(), cleared_by = crm_private.current_staff_id() where admission_id = p_admission and flag_type_id = v_ft and cleared_at is null;
  end if;
end $$;

create function crm_private.complaint_open_inner(a crm.admission, p_origin text, p_department text, p_detail text, p_round uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_id uuid; v_tt uuid; v_task uuid; v_h1 text; v_names constant jsonb := '{"doctor":"Doctor","nursing":"Nursing","room":"Room","food":"Food","billing":"Billing","other":"Other"}';
begin
  insert into crm.complaint (centre_id, admission_id, person_id, origin, department, detail, round_entry_id, opened_by, created_by)
  values (a.centre_id, a.id, a.person_id, p_origin, p_department, left(nullif(btrim(coalesce(p_detail, '')), ''), 500), p_round, crm_private.current_staff_id(), crm_private.current_staff_id())
  returning id into v_id;
  select id into v_tt from crm.task_type where code = 'COMPLAINT_CLOSE' and active and deleted_at is null;
  if v_tt is not null then
    v_task := crm_private.create_task(v_tt, a.centre_id, a.person_id, null, 'complaint', v_id, null, null);
    update crm.task set title = 'Complaint (' || (v_names ->> p_department) || '): speak to the patient and close it' where id = v_task;
    update crm.complaint set task_id = v_task where id = v_id;
  end if;
  select health1_id into v_h1 from crm.person where id = a.person_id;
  perform crm_private.write_event('complaint.opened', a.centre_id, 'complaint', v_id,
    jsonb_build_object('complaint_id', v_id, 'origin', p_origin, 'department_code', p_department, 'admission_id', a.id), a.person_id, v_h1, null, null, null, 'screen');
  perform crm_private.complaint_flag_sync(a.id, a.centre_id);
  return v_id;
end $$;

create function crm_private.service_request_raise(p_admission uuid, p_type_code text, p_note text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare a crm.admission := crm_private.stay_for_service(p_admission); ty crm.service_request_type; v_id uuid; v_tt uuid; v_task uuid; v_h1 text; v_bed text;
begin
  select * into ty from crm.service_request_type where code = upper(coalesce(p_type_code, '')) and active and deleted_at is null;
  if ty.id is null then
    raise exception 'Pick what is needed' using errcode = 'check_violation';
  end if;
  insert into crm.service_request (centre_id, admission_id, person_id, service_request_type_id, note, raised_by, created_by)
  values (a.centre_id, a.id, a.person_id, ty.id, left(nullif(btrim(coalesce(p_note, '')), ''), 300), crm_private.current_staff_id(), crm_private.current_staff_id())
  returning id into v_id;
  select code into v_bed from crm.bed where id = a.current_bed_id;
  select id into v_tt from crm.task_type where code = 'SERVICE_REQUEST' and active and deleted_at is null;
  if v_tt is not null then
    v_task := crm_private.create_task(v_tt, a.centre_id, a.person_id, null, 'service_request', v_id, null, null);
    update crm.task set title = ty.name || coalesce(' · bed ' || v_bed, ''), owner_role_id = ty.owner_role_id,
      due_at = now() + make_interval(mins => ty.target_minutes), warn_at = now() + make_interval(mins => (ty.target_minutes * 2 / 3))
    where id = v_task;
    update crm.service_request set task_id = v_task where id = v_id;
  end if;
  select health1_id into v_h1 from crm.person where id = a.person_id;
  perform crm_private.write_event('service_request.raised', a.centre_id, 'service_request', v_id,
    jsonb_build_object('service_request_id', v_id, 'type_code', ty.code, 'raised_via', 'staff', 'admission_id', a.id), a.person_id, v_h1, null, null, null, 'screen');
  return v_id;
end $$;

create function crm_private.service_request_close(p_request uuid, p_note text) returns void
language plpgsql security definer set search_path = '' as $$
declare s crm.service_request; v_h1 text;
begin
  select * into s from crm.service_request where id = p_request and deleted_at is null for update;
  if s.id is null then raise exception 'Request not found'; end if;
  if not crm_private.can('stay.service', s.centre_id) then
    raise exception 'You are not allowed to do this at this centre' using errcode = 'insufficient_privilege';
  end if;
  if s.status = 'closed' then return; end if;
  update crm.service_request set status = 'closed', closed_at = now(), closed_by = crm_private.current_staff_id(), close_note = left(nullif(btrim(coalesce(p_note, '')), ''), 300) where id = s.id;
  if s.task_id is not null then
    perform crm_private.finish_task(s.task_id, 'done', coalesce(nullif(btrim(coalesce(p_note, '')), ''), 'Done'), 'screen', null, null);
  end if;
  select health1_id into v_h1 from crm.person where id = s.person_id;
  perform crm_private.write_event('service_request.closed', s.centre_id, 'service_request', s.id,
    jsonb_build_object('service_request_id', s.id, 'closed_seconds', extract(epoch from now() - s.created_at)::int), s.person_id, v_h1, null, null, null, 'screen');
end $$;

create function crm_private.round_record(p_admission uuid, p jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare a crm.admission := crm_private.stay_for_service(p_admission); v_id uuid; v_h1 text; d text; v int; v_comment text := left(nullif(btrim(coalesce(p ->> 'comment', '')), ''), 500);
begin
  foreach d in array array['doctor', 'nursing', 'room', 'food', 'billing'] loop
    v := (p ->> d)::int;
    if v is null or v not between 1 and 5 then
      raise exception 'Give all five ratings' using errcode = 'check_violation';
    end if;
  end loop;
  insert into crm.round_entry (centre_id, admission_id, person_id, rating_doctor, rating_nursing, rating_room, rating_food, rating_billing, comment, done_by, created_by)
  values (a.centre_id, a.id, a.person_id, (p ->> 'doctor')::int, (p ->> 'nursing')::int, (p ->> 'room')::int, (p ->> 'food')::int, (p ->> 'billing')::int, v_comment,
    crm_private.current_staff_id(), crm_private.current_staff_id())
  returning id into v_id;
  select health1_id into v_h1 from crm.person where id = a.person_id;
  perform crm_private.write_event('round.recorded', a.centre_id, 'round_entry', v_id,
    jsonb_build_object('round_entry_id', v_id, 'admission_id', a.id, 'has_comment', v_comment is not null,
      'ratings', jsonb_build_object('doctor', (p ->> 'doctor')::int, 'nursing', (p ->> 'nursing')::int, 'room', (p ->> 'room')::int, 'food', (p ->> 'food')::int, 'billing', (p ->> 'billing')::int)),
    a.person_id, v_h1, null, null, null, 'screen');
  foreach d in array array['doctor', 'nursing', 'room', 'food', 'billing'] loop
    if (p ->> d)::int <= 3 and not exists (select 1 from crm.complaint c where c.admission_id = a.id and c.department = d and c.status = 'open' and c.deleted_at is null) then
      perform crm_private.complaint_open_inner(a, 'round', d, coalesce(v_comment, 'Low rating at the bedside round: ' || (p ->> d) || ' out of 5'), v_id);
    end if;
  end loop;
  return v_id;
end $$;

create function crm_private.complaint_open(p_admission uuid, p_department text, p_detail text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare a crm.admission := crm_private.stay_for_service(p_admission);
begin
  if coalesce(p_department, '') not in ('doctor', 'nursing', 'room', 'food', 'billing', 'other') then
    raise exception 'Pick what the complaint is about' using errcode = 'check_violation';
  end if;
  if nullif(btrim(coalesce(p_detail, '')), '') is null then
    raise exception 'Write what the complaint is' using errcode = 'check_violation';
  end if;
  return crm_private.complaint_open_inner(a, 'staff', p_department, p_detail, null);
end $$;

create function crm_private.complaint_close(p_complaint uuid, p_note text) returns void
language plpgsql security definer set search_path = '' as $$
declare c crm.complaint; v_h1 text; v_note text := left(nullif(btrim(coalesce(p_note, '')), ''), 500);
begin
  select * into c from crm.complaint where id = p_complaint and deleted_at is null for update;
  if c.id is null then raise exception 'Complaint not found'; end if;
  if not crm_private.can('stay.service', c.centre_id) then
    raise exception 'You are not allowed to do this at this centre' using errcode = 'insufficient_privilege';
  end if;
  if c.status = 'closed' then return; end if;
  if v_note is null then
    raise exception 'Write what was done before closing the complaint' using errcode = 'check_violation';
  end if;
  update crm.complaint set status = 'closed', closed_at = now(), closed_by = crm_private.current_staff_id(), close_note = v_note where id = c.id;
  if c.task_id is not null then
    perform crm_private.finish_task(c.task_id, 'done', v_note, 'screen', null, null);
  end if;
  select health1_id into v_h1 from crm.person where id = c.person_id;
  perform crm_private.write_event('complaint.closed', c.centre_id, 'complaint', c.id,
    jsonb_build_object('complaint_id', c.id, 'closed_seconds', extract(epoch from now() - c.created_at)::int), c.person_id, v_h1, null, null, null, 'screen');
  perform crm_private.complaint_flag_sync(c.admission_id, c.centre_id);
end $$;

create function crm.service_request_raise(p_admission uuid, p_type_code text, p_note text default null) returns uuid
language sql set search_path = '' as $$ select crm_private.service_request_raise(p_admission, p_type_code, p_note) $$;
create function crm.service_request_close(p_request uuid, p_note text default null) returns void
language sql set search_path = '' as $$ select crm_private.service_request_close(p_request, p_note) $$;
create function crm.round_record(p_admission uuid, p jsonb) returns uuid
language sql set search_path = '' as $$ select crm_private.round_record(p_admission, p) $$;
create function crm.complaint_open(p_admission uuid, p_department text, p_detail text) returns uuid
language sql set search_path = '' as $$ select crm_private.complaint_open(p_admission, p_department, p_detail) $$;
create function crm.complaint_close(p_complaint uuid, p_note text) returns void
language sql set search_path = '' as $$ select crm_private.complaint_close(p_complaint, p_note) $$;

create view crm.stay_experience_live with (security_invoker = true) as
  select a.id as admission_id, a.centre_id,
    (select count(*)::int from crm.service_request s where s.admission_id = a.id and s.status = 'open' and s.deleted_at is null) as open_requests,
    (select count(*)::int from crm.complaint c where c.admission_id = a.id and c.status = 'open' and c.deleted_at is null) as open_complaints,
    r.done_at as last_round_at,
    round((r.rating_doctor + r.rating_nursing + r.rating_room + r.rating_food + r.rating_billing) / 5.0, 1) as last_round_score,
    (r.done_at is not null and (r.done_at at time zone 'Asia/Kolkata')::date = (now() at time zone 'Asia/Kolkata')::date) as round_done_today
  from crm.admission a
  left join lateral (select * from crm.round_entry re where re.admission_id = a.id and re.deleted_at is null order by re.done_at desc limit 1) r on true
  where a.deleted_at is null and a.status = 'admitted';

revoke execute on function crm_private.stay_for_service(uuid), crm_private.complaint_flag_sync(uuid, uuid), crm_private.complaint_open_inner(crm.admission, text, text, text, uuid),
  crm_private.service_request_raise(uuid, text, text), crm_private.service_request_close(uuid, text), crm_private.round_record(uuid, jsonb),
  crm_private.complaint_open(uuid, text, text), crm_private.complaint_close(uuid, text),
  crm.service_request_raise(uuid, text, text), crm.service_request_close(uuid, text), crm.round_record(uuid, jsonb), crm.complaint_open(uuid, text, text), crm.complaint_close(uuid, text) from public, anon;
grant execute on function crm_private.service_request_raise(uuid, text, text), crm_private.service_request_close(uuid, text), crm_private.round_record(uuid, jsonb),
  crm_private.complaint_open(uuid, text, text), crm_private.complaint_close(uuid, text),
  crm.service_request_raise(uuid, text, text), crm.service_request_close(uuid, text), crm.round_record(uuid, jsonb), crm.complaint_open(uuid, text, text), crm.complaint_close(uuid, text) to authenticated, service_role;
