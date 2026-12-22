-- Home-care handover. When a patient needs care at home after going home (nurse visits, physio, dressing, injections,
-- a blood sample at home, equipment such as oxygen or a bed, a trained attendant), the ward or discharge desk raises a
-- home-care request. The home-care / follow-up desk gets "Accept the home-care request"; accepting plans the visits
-- (start day, how many, every how many days). Each morning that desk gets one task per visit due that day; each visit
-- is marked done or missed. When no planned visit is left, the request is done and the desk gets "Call to ask how home
-- care went". Touches nothing in public.
-- Rollback: unschedule crm-home-care-daily; revoke execute on and remove the home_care_* functions; remove tables
-- crm.home_care_visit and crm.home_care_request; remove task types HOMECARE_ACCEPT, HOMECARE_VISIT, HOMECARE_CALL.

create table crm.home_care_request (
  id uuid primary key default gen_random_uuid(),
  centre_id uuid not null references crm.centre (id),
  person_id uuid not null references crm.person (id),
  admission_id uuid references crm.admission (id),
  services text[] not null check (cardinality(services) > 0 and services <@ array['nurse', 'physio', 'dressing', 'injection', 'sample', 'equipment', 'attendant']),
  address text not null check (length(btrim(address)) between 5 and 300),
  contact_mobile text check (contact_mobile ~ '^\+91[6-9]\d{9}$'),
  start_on date not null,
  visits_planned int not null default 1 check (visits_planned between 1 and 60),
  every_days int not null default 1 check (every_days between 1 and 14),
  note text,
  status text not null default 'requested' check (status in ('requested', 'active', 'done', 'cancelled')),
  owner_staff_id uuid references crm.staff (id),
  accepted_at timestamptz,
  done_at timestamptz,
  cancel_reason text,
  created_at timestamptz not null default now(),
  created_by uuid references crm.staff (id),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
comment on table crm.home_care_request is 'Care at home after going home: services, address, visits planned, and who looks after it.';
create index home_care_request_centre_idx on crm.home_care_request (centre_id, status);
create index home_care_request_person_idx on crm.home_care_request (person_id);
create trigger home_care_request_touch before update on crm.home_care_request for each row execute function crm_private.touch_updated_at();

create table crm.home_care_visit (
  id uuid primary key default gen_random_uuid(),
  centre_id uuid not null references crm.centre (id),
  request_id uuid not null references crm.home_care_request (id),
  person_id uuid not null references crm.person (id),
  visit_no int not null,
  visit_on date not null,
  status text not null default 'planned' check (status in ('planned', 'done', 'missed', 'cancelled')),
  done_at timestamptz,
  done_by uuid references crm.staff (id),
  note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
comment on table crm.home_care_visit is 'One planned home visit, and whether it was done.';
create index home_care_visit_day_idx on crm.home_care_visit (centre_id, visit_on);
create index home_care_visit_req_idx on crm.home_care_visit (request_id);
create trigger home_care_visit_touch before update on crm.home_care_visit for each row execute function crm_private.touch_updated_at();

alter table crm.home_care_request enable row level security;
alter table crm.home_care_visit enable row level security;
create or replace function crm_private.home_care_sees(p_centre uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select crm_private.can('followup.view', p_centre) or crm_private.can('discharge.work', p_centre) or crm_private.can('stay.plan', p_centre)
$$;
create policy home_care_request_read on crm.home_care_request for select to authenticated using (crm_private.home_care_sees(centre_id));
create policy home_care_request_own_scope on crm.home_care_request as restrictive for select to authenticated
  using ((select crm_private.own_consultant_id()) is null or person_id in (select crm_private.own_patient_ids()));
create policy home_care_visit_read on crm.home_care_visit for select to authenticated using (crm_private.home_care_sees(centre_id));
create policy home_care_visit_own_scope on crm.home_care_visit as restrictive for select to authenticated
  using ((select crm_private.own_consultant_id()) is null or person_id in (select crm_private.own_patient_ids()));
revoke insert, update, delete on crm.home_care_request, crm.home_care_visit from authenticated;
grant select on crm.home_care_request, crm.home_care_visit to authenticated;
select crm_private.attach_audit();

create or replace view crm.home_care_live with (security_invoker = true) as
  select r.id, r.centre_id, r.person_id, p.full_name, p.health1_id, r.admission_id, r.services, r.address, r.contact_mobile, r.start_on, r.visits_planned, r.every_days,
    r.note, r.status, r.owner_staff_id, s.full_name as owner_name, r.accepted_at, r.done_at, r.cancel_reason, r.created_at,
    (select count(*) from crm.home_care_visit v where v.request_id = r.id and v.status = 'done' and v.deleted_at is null) as visits_done,
    (select min(v.visit_on) from crm.home_care_visit v where v.request_id = r.id and v.status = 'planned' and v.deleted_at is null) as next_visit_on
  from crm.home_care_request r join crm.person p on p.id = r.person_id left join crm.staff s on s.id = r.owner_staff_id
  where r.deleted_at is null;
grant select on crm.home_care_live to authenticated;

insert into crm.sla_policy (code, name, target_minutes, warn_percent) values
  ('HOMECARE_ACCEPT_4H', 'Home care: accept the request', 240, 75),
  ('HOMECARE_VISIT_12H', 'Home care: visit due today', 720, 75),
  ('HOMECARE_CALL_24H', 'Home care: call after the last visit', 1440, 75)
on conflict (code) do nothing;
insert into crm.task_type (code, name, owner_role_id, sla_policy_id)
select x.code, x.name, r.id, sp.id from (values
  ('HOMECARE_ACCEPT', 'Accept the home-care request and plan the visits', 'followup_desk', 'HOMECARE_ACCEPT_4H'),
  ('HOMECARE_VISIT', 'Home visit due today', 'followup_desk', 'HOMECARE_VISIT_12H'),
  ('HOMECARE_CALL', 'Call to ask how home care went', 'followup_desk', 'HOMECARE_CALL_24H')) as x(code, name, role_code, policy)
join crm.role r on r.code = x.role_code join crm.sla_policy sp on sp.code = x.policy
where not exists (select 1 from crm.task_type t where t.code = x.code);

create or replace function crm_private.hcare_close(p_subject_type text, p_subject uuid, p_code text, p_status text, p_note text) returns void
language plpgsql security definer set search_path = '' as $$
declare tk record;
begin
  for tk in select t.id from crm.task t join crm.task_type tt on tt.id = t.task_type_id
            where tt.code = p_code and t.subject_type = p_subject_type and t.subject_id = p_subject and t.status = 'open' and t.deleted_at is null loop
    perform crm_private.finish_task(tk.id, p_status, p_note, 'home-care', null, null);
  end loop;
end $$;

-- Raise a request. p: person_id, admission_id, services[], address, contact_mobile, start_on, visits_planned, every_days, note.
create or replace function crm_private.home_care_request_add(p jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare pe crm.person; v_adm uuid := nullif(p ->> 'admission_id', '')::uuid; v_centre uuid; v_id uuid; v_services text[];
  v_mob text := nullif(regexp_replace(coalesce(p ->> 'contact_mobile', ''), '\D', '', 'g'), ''); v_start date := nullif(p ->> 'start_on', '')::date;
begin
  select * into pe from crm.person where id = nullif(p ->> 'person_id', '')::uuid and deleted_at is null and merged_into_id is null;
  if pe.id is null then raise exception 'Patient not found' using errcode = 'check_violation'; end if;
  v_centre := coalesce((select centre_id from crm.admission where id = v_adm and person_id = pe.id), pe.centre_id);
  if not (crm_private.can('discharge.work', v_centre) or crm_private.can('followup.work', v_centre) or crm_private.can('stay.plan', v_centre) or crm_private.can('admission.manage', v_centre)) then
    raise exception 'You are not allowed to arrange home care here' using errcode = 'insufficient_privilege';
  end if;
  select coalesce(array_agg(distinct x), '{}') into v_services from jsonb_array_elements_text(coalesce(p -> 'services', '[]'::jsonb)) x;
  if cardinality(v_services) = 0 then raise exception 'Pick at least one kind of care' using errcode = 'check_violation'; end if;
  if v_start is null or v_start < (now() at time zone 'Asia/Kolkata')::date then raise exception 'Pick today or a later day to start' using errcode = 'check_violation'; end if;
  if v_mob is not null then
    v_mob := case when length(v_mob) = 10 then '+91' || v_mob when length(v_mob) = 12 and left(v_mob, 2) = '91' then '+' || v_mob else v_mob end;
    if v_mob !~ '^\+91[6-9]\d{9}$' then raise exception 'Mobile number should have 10 digits' using errcode = 'check_violation'; end if;
  end if;
  insert into crm.home_care_request (centre_id, person_id, admission_id, services, address, contact_mobile, start_on, visits_planned, every_days, note, created_by)
  values (v_centre, pe.id, (select id from crm.admission where id = v_adm and person_id = pe.id), v_services, btrim(coalesce(p ->> 'address', '')), v_mob, v_start,
    coalesce(nullif(p ->> 'visits_planned', '')::int, 1), coalesce(nullif(p ->> 'every_days', '')::int, 1), left(nullif(btrim(coalesce(p ->> 'note', '')), ''), 500),
    crm_private.current_staff_id()) returning id into v_id;
  perform crm_private.create_task((select id from crm.task_type where code = 'HOMECARE_ACCEPT'), v_centre, pe.id, null, 'home_care_request', v_id, null, null);
  perform crm_private.write_event('home_care.requested', v_centre, 'home_care_request', v_id, jsonb_build_object('home_care_request_id', v_id, 'services', to_jsonb(v_services)), pe.id, pe.health1_id);
  return v_id;
end $$;

-- accept (plans the visits from start_on), cancel (with a reason).
create or replace function crm_private.home_care_step(p_request uuid, p_step text, p_note text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare r crm.home_care_request; v_note text := left(nullif(btrim(coalesce(p_note, '')), ''), 300); i int; vv record;
begin
  select * into r from crm.home_care_request where id = p_request and deleted_at is null for update;
  if r.id is null then raise exception 'Home-care request not found' using errcode = 'check_violation'; end if;
  if not crm_private.can('followup.work', r.centre_id) then raise exception 'You are not allowed to change home care here' using errcode = 'insufficient_privilege'; end if;
  if p_step = 'accept' then
    if r.status <> 'requested' then raise exception 'This request is already accepted' using errcode = 'check_violation'; end if;
    update crm.home_care_request set status = 'active', accepted_at = now(), owner_staff_id = crm_private.current_staff_id() where id = r.id;
    for i in 1 .. r.visits_planned loop
      insert into crm.home_care_visit (centre_id, request_id, person_id, visit_no, visit_on) values (r.centre_id, r.id, r.person_id, i, greatest(r.start_on, (now() at time zone 'Asia/Kolkata')::date) + (i - 1) * r.every_days);
    end loop;
    perform crm_private.hcare_close('home_care_request', r.id, 'HOMECARE_ACCEPT', 'done', 'Accepted');
    -- A visit due today gets its task straight away.
    for vv in select * from crm.home_care_visit where request_id = r.id and visit_on = (now() at time zone 'Asia/Kolkata')::date loop
      perform crm_private.create_task((select id from crm.task_type where code = 'HOMECARE_VISIT'), r.centre_id, r.person_id, null, 'home_care_visit', vv.id, null, null);
    end loop;
  elsif p_step = 'cancel' then
    if r.status not in ('requested', 'active') then raise exception 'This request is already closed' using errcode = 'check_violation'; end if;
    if v_note is null then raise exception 'Say why it is cancelled' using errcode = 'check_violation'; end if;
    update crm.home_care_request set status = 'cancelled', cancel_reason = v_note where id = r.id;
    for vv in select id from crm.home_care_visit where request_id = r.id and status = 'planned' loop
      update crm.home_care_visit set status = 'cancelled' where id = vv.id;
      perform crm_private.hcare_close('home_care_visit', vv.id, 'HOMECARE_VISIT', 'cancelled', 'Home care cancelled');
    end loop;
    perform crm_private.hcare_close('home_care_request', r.id, 'HOMECARE_ACCEPT', 'cancelled', 'Cancelled');
  else raise exception 'Unknown step' using errcode = 'check_violation';
  end if;
  perform crm_private.write_event('home_care.' || case when p_step = 'accept' then 'accepted' else 'cancelled' end, r.centre_id, 'home_care_request', r.id,
    jsonb_build_object('home_care_request_id', r.id, 'note', v_note), r.person_id, (select health1_id from crm.person where id = r.person_id));
end $$;

-- A visit: done or missed, with a short note. The last one closes the request and asks for a call.
create or replace function crm_private.home_care_visit_step(p_visit uuid, p_step text, p_note text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare v crm.home_care_visit; r crm.home_care_request; v_note text := left(nullif(btrim(coalesce(p_note, '')), ''), 300);
begin
  select * into v from crm.home_care_visit where id = p_visit and deleted_at is null for update;
  if v.id is null then raise exception 'Visit not found' using errcode = 'check_violation'; end if;
  if not crm_private.can('followup.work', v.centre_id) then raise exception 'You are not allowed to record home visits here' using errcode = 'insufficient_privilege'; end if;
  if v.status <> 'planned' then raise exception 'This visit is already recorded' using errcode = 'check_violation'; end if;
  if p_step not in ('done', 'missed') then raise exception 'Pick done or missed' using errcode = 'check_violation'; end if;
  if p_step = 'missed' and v_note is null then raise exception 'Say why the visit was missed' using errcode = 'check_violation'; end if;
  update crm.home_care_visit set status = p_step, done_at = now(), done_by = crm_private.current_staff_id(), note = v_note where id = v.id;
  perform crm_private.hcare_close('home_care_visit', v.id, 'HOMECARE_VISIT', 'done', 'Visit ' || p_step);
  perform crm_private.write_event('home_care.visit.' || p_step, v.centre_id, 'home_care_request', v.request_id,
    jsonb_build_object('home_care_request_id', v.request_id, 'visit_no', v.visit_no, 'note', v_note), v.person_id, (select health1_id from crm.person where id = v.person_id));
  if not exists (select 1 from crm.home_care_visit where request_id = v.request_id and status = 'planned' and deleted_at is null) then
    update crm.home_care_request set status = 'done', done_at = now() where id = v.request_id and status = 'active' returning * into r;
    if r.id is not null then
      perform crm_private.create_task((select id from crm.task_type where code = 'HOMECARE_CALL'), r.centre_id, r.person_id, null, 'home_care_request', r.id, null, null);
      perform crm_private.write_event('home_care.done', r.centre_id, 'home_care_request', r.id, jsonb_build_object('home_care_request_id', r.id), r.person_id, (select health1_id from crm.person where id = r.person_id));
    end if;
  end if;
end $$;

-- The follow-up call after the last visit.
create or replace function crm_private.home_care_call_done(p_request uuid, p_note text) returns void
language plpgsql security definer set search_path = '' as $$
declare r crm.home_care_request; v_note text := left(nullif(btrim(coalesce(p_note, '')), ''), 300);
begin
  select * into r from crm.home_care_request where id = p_request and deleted_at is null;
  if r.id is null then raise exception 'Home-care request not found' using errcode = 'check_violation'; end if;
  if not crm_private.can('followup.work', r.centre_id) then raise exception 'You are not allowed to change home care here' using errcode = 'insufficient_privilege'; end if;
  if v_note is null then raise exception 'Write what the patient said' using errcode = 'check_violation'; end if;
  perform crm_private.hcare_close('home_care_request', r.id, 'HOMECARE_CALL', 'done', v_note);
  perform crm_private.write_event('home_care.call.done', r.centre_id, 'home_care_request', r.id, jsonb_build_object('home_care_request_id', r.id, 'note', v_note), r.person_id, (select health1_id from crm.person where id = r.person_id));
end $$;

-- Morning job: one task per visit due today.
create or replace function crm_private.home_care_daily() returns int
language plpgsql security definer set search_path = '' as $$
declare vv record; n int := 0; v_tt uuid := (select id from crm.task_type where code = 'HOMECARE_VISIT');
begin
  for vv in select v.* from crm.home_care_visit v where v.status = 'planned' and v.deleted_at is null and v.visit_on = (now() at time zone 'Asia/Kolkata')::date
             and not exists (select 1 from crm.task t where t.task_type_id = v_tt and t.subject_type = 'home_care_visit' and t.subject_id = v.id) loop
    perform crm_private.create_task(v_tt, vv.centre_id, vv.person_id, null, 'home_care_visit', vv.id, null, null); n := n + 1;
  end loop;
  return n;
end $$;
select cron.schedule('crm-home-care-daily', '40 2 * * *', 'select crm_private.home_care_daily()');

create or replace function crm.home_care_request_add(p jsonb) returns uuid language sql set search_path = '' as $$ select crm_private.home_care_request_add(p) $$;
create or replace function crm.home_care_step(p_request uuid, p_step text, p_note text default null) returns void language sql set search_path = '' as $$ select crm_private.home_care_step(p_request, p_step, p_note) $$;
create or replace function crm.home_care_visit_step(p_visit uuid, p_step text, p_note text default null) returns void language sql set search_path = '' as $$ select crm_private.home_care_visit_step(p_visit, p_step, p_note) $$;
create or replace function crm.home_care_call_done(p_request uuid, p_note text) returns void language sql set search_path = '' as $$ select crm_private.home_care_call_done(p_request, p_note) $$;
revoke execute on function crm_private.home_care_sees(uuid), crm_private.hcare_close(text, uuid, text, text, text), crm_private.home_care_request_add(jsonb),
  crm_private.home_care_step(uuid, text, text), crm_private.home_care_visit_step(uuid, text, text), crm_private.home_care_call_done(uuid, text), crm_private.home_care_daily(),
  crm.home_care_request_add(jsonb), crm.home_care_step(uuid, text, text), crm.home_care_visit_step(uuid, text, text), crm.home_care_call_done(uuid, text) from public, anon;
grant execute on function crm_private.home_care_sees(uuid), crm_private.home_care_request_add(jsonb), crm_private.home_care_step(uuid, text, text),
  crm_private.home_care_visit_step(uuid, text, text), crm_private.home_care_call_done(uuid, text),
  crm.home_care_request_add(jsonb), crm.home_care_step(uuid, text, text), crm.home_care_visit_step(uuid, text, text), crm.home_care_call_done(uuid, text) to authenticated, service_role;
grant execute on function crm_private.home_care_daily() to service_role;
