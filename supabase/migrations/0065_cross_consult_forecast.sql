-- Stay gaps: opinions from another speciality (cross-consults) with a 4-hour target, and the bed forecast for the next days. Touches nothing in public.
-- Rollback: drop function crm.occupancy_forecast(uuid, int), crm.cross_consult_close(uuid, text, boolean), crm.cross_consult_request(uuid, uuid, uuid, text) and their crm_private twins;
--   drop table crm.cross_consult; delete task type CROSS_CONSULT and sla policy CROSS_CONSULT_240.
create table crm.cross_consult (
  id uuid primary key default gen_random_uuid(),
  centre_id uuid not null references crm.centre (id),
  admission_id uuid not null references crm.admission (id),
  person_id uuid not null references crm.person (id),
  to_speciality_id uuid not null references crm.speciality (id),
  to_consultant_id uuid references crm.consultant (id),
  reason text not null,
  status text not null default 'open' check (status in ('open', 'answered', 'cancelled')),
  task_id uuid references crm.task (id),
  requested_by uuid references crm.staff (id),
  answered_at timestamptz,
  answered_by uuid references crm.staff (id),
  answer_note text,
  created_at timestamptz not null default now(),
  created_by uuid references crm.staff (id),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
comment on table crm.cross_consult is 'A request for a doctor of another speciality to see an in-patient, with a 4-hour target for the answer.';
create trigger cross_consult_touch before update on crm.cross_consult for each row execute function crm_private.touch_updated_at();
create index cross_consult_admission_idx on crm.cross_consult (admission_id);
alter table crm.cross_consult enable row level security;
create policy cross_consult_read on crm.cross_consult for select to authenticated using (crm_private.can('bed.view', centre_id));
revoke insert, update, delete on crm.cross_consult from authenticated;
grant select on crm.cross_consult to authenticated;
select crm_private.attach_audit();

insert into crm.sla_policy (code, name, target_minutes, warn_percent) values ('CROSS_CONSULT_240', 'Opinion from another speciality: within 4 hours', 240, 66) on conflict (code) do nothing;
insert into crm.sla_escalation_level (sla_policy_id, level, after_minutes, to_role_id)
select sp.id, 1, 60, r.id from crm.sla_policy sp, crm.role r where sp.code = 'CROSS_CONSULT_240' and r.code = 'medical_director'
on conflict (sla_policy_id, level) do nothing;
insert into crm.task_type (code, name, owner_role_id, sla_policy_id)
select 'CROSS_CONSULT', 'See a patient of another doctor and give your opinion', r.id, sp.id from crm.role r, crm.sla_policy sp where r.code = 'consultant' and sp.code = 'CROSS_CONSULT_240'
on conflict (code) do nothing;

create function crm_private.cross_consult_request(p_admission uuid, p_speciality uuid, p_consultant uuid, p_reason text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare a crm.admission; sp crm.speciality; co crm.consultant; v_id uuid; v_tt uuid; v_task uuid; v_h1 text; v_reason text := btrim(coalesce(p_reason, ''));
begin
  select * into a from crm.admission where id = p_admission and deleted_at is null;
  if a.id is null or a.discharged_at is not null then raise exception 'This patient is not in a bed now' using errcode = 'check_violation'; end if;
  if not crm_private.can('stay.plan', a.centre_id) then raise exception 'You are not allowed to ask for an opinion at this centre' using errcode = 'insufficient_privilege'; end if;
  select * into sp from crm.speciality where id = p_speciality and active and deleted_at is null;
  if sp.id is null then raise exception 'Pick the speciality' using errcode = 'check_violation'; end if;
  if p_consultant is not null then
    select * into co from crm.consultant where id = p_consultant and active and deleted_at is null and speciality_id = sp.id;
    if co.id is null then raise exception 'That doctor is not of this speciality' using errcode = 'check_violation'; end if;
  end if;
  if char_length(v_reason) < 3 then raise exception 'Write why the opinion is needed' using errcode = 'check_violation'; end if;
  if exists (select 1 from crm.cross_consult x where x.admission_id = a.id and x.to_speciality_id = sp.id and x.status = 'open' and x.deleted_at is null) then
    raise exception 'An opinion from this speciality is already asked for and waiting' using errcode = 'check_violation';
  end if;
  insert into crm.cross_consult (centre_id, admission_id, person_id, to_speciality_id, to_consultant_id, reason, requested_by, created_by)
  values (a.centre_id, a.id, a.person_id, sp.id, co.id, left(v_reason, 500), crm_private.current_staff_id(), crm_private.current_staff_id()) returning id into v_id;
  select id into v_tt from crm.task_type where code = 'CROSS_CONSULT' and active and deleted_at is null;
  if v_tt is not null then
    v_task := crm_private.create_task(v_tt, a.centre_id, a.person_id, null, 'cross_consult', v_id, null, null);
    update crm.task set title = sp.name || ' opinion asked: ' || left(v_reason, 80), owner_staff_id = coalesce(co.staff_id, owner_staff_id) where id = v_task;
    update crm.cross_consult set task_id = v_task where id = v_id;
  end if;
  select health1_id into v_h1 from crm.person where id = a.person_id;
  perform crm_private.write_event('cross_consult.requested', a.centre_id, 'cross_consult', v_id, jsonb_build_object('cross_consult_id', v_id, 'to_speciality_id', sp.id, 'admission_id', a.id), a.person_id, v_h1);
  return v_id;
end $$;

create function crm_private.cross_consult_close(p_consult uuid, p_note text, p_cancel boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare c crm.cross_consult; v_h1 text; v_note text := left(nullif(btrim(coalesce(p_note, '')), ''), 1000);
begin
  select * into c from crm.cross_consult where id = p_consult and deleted_at is null for update;
  if c.id is null then raise exception 'Request not found'; end if;
  if not crm_private.can('stay.plan', c.centre_id) then raise exception 'You are not allowed to do this at this centre' using errcode = 'insufficient_privilege'; end if;
  if c.status <> 'open' then return; end if;
  if v_note is null or char_length(v_note) < 3 then raise exception 'Write the opinion, or why it is no longer needed' using errcode = 'check_violation'; end if;
  update crm.cross_consult set status = case when coalesce(p_cancel, false) then 'cancelled' else 'answered' end, answered_at = now(), answered_by = crm_private.current_staff_id(), answer_note = v_note where id = c.id;
  if c.task_id is not null then perform crm_private.finish_task(c.task_id, case when coalesce(p_cancel, false) then 'cancelled' else 'done' end, v_note, 'screen', null, null); end if;
  if not coalesce(p_cancel, false) then
    select health1_id into v_h1 from crm.person where id = c.person_id;
    perform crm_private.write_event('cross_consult.responded', c.centre_id, 'cross_consult', c.id, jsonb_build_object('cross_consult_id', c.id, 'response_seconds', extract(epoch from now() - c.created_at)::int), c.person_id, v_h1);
  end if;
end $$;

create function crm.cross_consult_request(p_admission uuid, p_speciality uuid, p_consultant uuid, p_reason text) returns uuid
language sql set search_path = '' as $$ select crm_private.cross_consult_request(p_admission, p_speciality, p_consultant, p_reason) $$;
create function crm.cross_consult_close(p_consult uuid, p_note text, p_cancel boolean default false) returns void
language sql set search_path = '' as $$ select crm_private.cross_consult_close(p_consult, p_note, p_cancel) $$;

-- Beds for the next days: who is expected in (admission dates booked) and out (expected discharge dates), and how many beds would be in use at the end of each day.
-- A patient with no expected discharge date is counted as staying. Today also counts discharges that are overdue.
create function crm.occupancy_forecast(p_centre uuid default null, p_days int default 7)
returns table (centre_id uuid, centre_name text, day date, beds int, expected_in int, expected_out int, in_bed_end int)
language sql stable set search_path = '' as $$
  with d as (select (now() at time zone 'Asia/Kolkata')::date as today),
  days as (select ce.id as centre_id, ce.name, ce.display_order, g.n, d.today + g.n as day from crm.centre ce cross join d cross join generate_series(0, least(greatest(p_days, 1), 14) - 1) g(n)
           where ce.deleted_at is null and ce.active and (p_centre is null or ce.id = p_centre) and crm_private.can('bed.view', ce.id)),
  x as (
    select y.centre_id, y.name, y.display_order, y.n, y.day,
      (select count(*)::int from crm.bed b where b.centre_id = y.centre_id and b.deleted_at is null and b.active) as beds,
      (select count(*)::int from crm.inpatient_live i where i.centre_id = y.centre_id and not i.is_training) as now_in,
      (select count(*)::int from crm.admission_case k where k.centre_id = y.centre_id and k.deleted_at is null and not k.is_training and k.closed_at is null and k.planned_admission_on = y.day
         and not exists (select 1 from crm.admission a where a.admission_case_id = k.id and a.deleted_at is null and a.admitted_at is not null)) as e_in,
      (select count(*)::int from crm.inpatient_live i where i.centre_id = y.centre_id and not i.is_training
         and (i.expected_discharge_on = y.day or (y.n = 0 and i.expected_discharge_on < y.day))) as e_out
    from days y)
  select x.centre_id, x.name, x.day, x.beds, x.e_in, x.e_out,
    (x.now_in + sum(x.e_in - x.e_out) over (partition by x.centre_id order by x.n))::int
  from x order by x.display_order, x.n
$$;

revoke execute on function crm_private.cross_consult_request(uuid, uuid, uuid, text), crm_private.cross_consult_close(uuid, text, boolean), crm.cross_consult_request(uuid, uuid, uuid, text),
  crm.cross_consult_close(uuid, text, boolean), crm.occupancy_forecast(uuid, int) from public, anon;
grant execute on function crm_private.cross_consult_request(uuid, uuid, uuid, text), crm_private.cross_consult_close(uuid, text, boolean), crm.cross_consult_request(uuid, uuid, uuid, text),
  crm.cross_consult_close(uuid, text, boolean), crm.occupancy_forecast(uuid, int) to authenticated, service_role;
