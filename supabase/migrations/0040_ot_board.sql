-- Phase 3, slice 3: theatre and cath lab bookings with clash checks, the six-tap case clock, late and cancel reasons.
-- Touches nothing in public.
-- Rollback: drop view crm.ot_board_live; drop the crm.ot_* and crm_private.ot_* functions; drop table crm.ot_booking, crm.ot_reason;
--   delete the permissions ot.view and ot.manage with their role_permission rows.

create table crm.ot_reason (
  id uuid primary key default gen_random_uuid(),
  centre_id uuid references crm.centre (id),
  code text not null unique,
  name text not null,
  active boolean not null default true,
  display_order int not null default 100
);
comment on table crm.ot_reason is 'Fixed list of reasons a theatre or cath lab case starts late or is cancelled.';

create table crm.ot_booking (
  id uuid primary key default gen_random_uuid(),
  centre_id uuid not null references crm.centre (id),
  theatre_id uuid not null references crm.theatre (id),
  person_id uuid not null references crm.person (id),
  admission_id uuid references crm.admission (id),
  admission_case_id uuid references crm.admission_case (id),
  consultant_id uuid not null references crm.consultant (id),
  anaesthetist text,
  procedure_text text not null check (char_length(procedure_text) between 2 and 200),
  slot_start timestamptz not null,
  duration_minutes int not null check (duration_minutes between 10 and 720),
  slot_end timestamptz not null,
  equipment text,
  implant_ready boolean,
  is_emergency boolean not null default false,
  status text not null default 'booked' check (status in ('booked', 'sent_for', 'in_ot', 'anaesthesia', 'started', 'ended', 'out', 'cancelled')),
  sent_for_at timestamptz, in_at timestamptz, anaesthesia_at timestamptz, started_at timestamptz, ended_at timestamptz, out_at timestamptz,
  out_to text check (out_to in ('recovery', 'icu', 'ward')),
  delay_reason_id uuid references crm.ot_reason (id),
  cancel_reason_id uuid references crm.ot_reason (id),
  cancelled_at timestamptz,
  is_training boolean not null default false,
  check (slot_end > slot_start)
);
comment on table crm.ot_booking is 'One theatre or cath lab case: the slot and the six clock times. The clock times live on the booking, one row per case.';

do $$
declare t text;
begin
  foreach t in array array['ot_reason', 'ot_booking'] loop
    execute format('alter table crm.%I add column created_at timestamptz not null default now(), add column created_by uuid references crm.staff (id), add column updated_at timestamptz not null default now(), add column deleted_at timestamptz', t);
    execute format('create trigger %I before update on crm.%I for each row execute function crm_private.touch_updated_at()', t || '_touch', t);
    execute format('alter table crm.%I enable row level security', t);
  end loop;
  revoke insert, update, delete on crm.ot_booking from authenticated;
end $$;
create index ot_booking_theatre_idx on crm.ot_booking (theatre_id, slot_start);
create index ot_booking_centre_idx on crm.ot_booking (centre_id, slot_start);
create index ot_booking_consultant_idx on crm.ot_booking (consultant_id, slot_start);
create index ot_booking_person_idx on crm.ot_booking (person_id);
create index ot_booking_admission_idx on crm.ot_booking (admission_id);
create index ot_booking_case_idx on crm.ot_booking (admission_case_id);

insert into crm.permission (code, name, permission_group, display_order) values
  ('ot.view', 'See the theatre and cath lab board', 'general', 36),
  ('ot.manage', 'Book theatre slots and run the case clock', 'general', 37)
on conflict (code) do nothing;
insert into crm.role_permission (role_id, permission_id)
select r.id, p.id from crm.role r, crm.permission p
where ((p.code = 'ot.view' and r.code in ('cmd', 'unit_head', 'team_lead', 'medical_director', 'consultant', 'counsellor', 'room_coordinator', 'nursing_incharge', 'patient_coordinator', 'ot_coordinator', 'app_admin'))
    or (p.code = 'ot.manage' and r.code in ('ot_coordinator', 'app_admin')))
  and not exists (select 1 from crm.role_permission x where x.role_id = r.id and x.permission_id = p.id);

create policy ot_booking_read on crm.ot_booking for select to authenticated using (crm_private.can('ot.view', centre_id));
create policy ot_reason_read on crm.ot_reason for select to authenticated using ((select crm_private.current_staff_id()) is not null);
create policy ot_reason_insert on crm.ot_reason for insert to authenticated with check (crm_private.can_any('masters.manage'));
create policy ot_reason_update on crm.ot_reason for update to authenticated using (crm_private.can_any('masters.manage')) with check (crm_private.can_any('masters.manage'));
grant select, insert, update on crm.ot_reason to authenticated;
select crm_private.attach_audit();

insert into crm.ot_reason (code, name, display_order) values
  ('PATIENT_NOT_READY', 'Patient not ready', 1), ('SURGEON_LATE', 'Surgeon late', 2), ('PREVIOUS_OVERRAN', 'Previous case overran', 3),
  ('IMPLANT_NOT_AVAILABLE', 'Implant not available', 4), ('FITNESS_PENDING', 'Fitness pending', 5), ('PAYER_APPROVAL_PENDING', 'Payer approval pending', 6),
  ('PATIENT_CANCELLED', 'Patient or family cancelled', 7), ('OTHER', 'Other', 99)
on conflict (code) do nothing;

create function crm_private.ot_clash(p_centre uuid, p_theatre uuid, p_consultant uuid, p_start timestamptz, p_minutes int, p_skip uuid) returns text
language sql stable security definer set search_path = '' as $$
  select case when b.theatre_id = p_theatre then 'That theatre already has a case at this time: ' else 'The surgeon already has a case at this time: ' end
    || b.procedure_text || ', ' || to_char(b.slot_start at time zone 'Asia/Kolkata', 'HH12:MI am') || ' to ' || to_char(b.slot_end at time zone 'Asia/Kolkata', 'HH12:MI am')
  from crm.ot_booking b
  where b.centre_id = p_centre and b.deleted_at is null and b.status not in ('cancelled', 'out') and b.id is distinct from p_skip
    and (b.theatre_id = p_theatre or b.consultant_id = p_consultant)
    and b.slot_start < p_start + make_interval(mins => p_minutes) and b.slot_end > p_start
  order by (b.theatre_id = p_theatre) desc, b.slot_start limit 1
$$;

create function crm_private.ot_book(p jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_adm crm.admission; v_case crm.admission_case; v_th crm.theatre; v_cons uuid; v_person uuid; v_centre uuid; v_start timestamptz := (p ->> 'slot_start')::timestamptz;
  v_min int := coalesce((p ->> 'duration_minutes')::int, 60); v_emerg boolean := coalesce((p ->> 'is_emergency')::boolean, false); v_clash text; v_id uuid; v_h1 text; v_training boolean;
  v_proc text := nullif(btrim(coalesce(p ->> 'procedure_text', '')), '');
begin
  select * into v_th from crm.theatre where id = nullif(p ->> 'theatre_id', '')::uuid and active and deleted_at is null;
  if v_th.id is null then
    raise exception 'Pick the theatre or cath lab' using errcode = 'check_violation';
  end if;
  v_centre := v_th.centre_id;
  if not crm_private.can('ot.manage', v_centre) then
    raise exception 'You are not allowed to book theatre slots at this centre' using errcode = 'insufficient_privilege';
  end if;
  if nullif(p ->> 'admission_id', '') is not null then
    select * into v_adm from crm.admission where id = (p ->> 'admission_id')::uuid and deleted_at is null and status in ('arrived', 'admitted');
    if v_adm.id is null then raise exception 'Patient not found' using errcode = 'check_violation'; end if;
    v_person := v_adm.person_id; v_cons := v_adm.consultant_id;
    select * into v_case from crm.admission_case where id = v_adm.admission_case_id;
  elsif nullif(p ->> 'admission_case_id', '') is not null then
    select * into v_case from crm.admission_case where id = (p ->> 'admission_case_id')::uuid and deleted_at is null and lost_reason_id is null;
    if v_case.id is null then raise exception 'Patient not found' using errcode = 'check_violation'; end if;
    v_person := v_case.person_id; v_cons := v_case.consultant_id;
    select * into v_adm from crm.admission where admission_case_id = v_case.id and deleted_at is null and status in ('arrived', 'admitted');
  else
    raise exception 'Pick the patient' using errcode = 'check_violation';
  end if;
  if v_centre <> coalesce(v_adm.centre_id, v_case.centre_id) then
    raise exception 'The patient is at another centre' using errcode = 'check_violation';
  end if;
  v_cons := coalesce(nullif(p ->> 'consultant_id', '')::uuid, v_cons);
  v_proc := coalesce(v_proc, v_case.procedure_text);
  if v_proc is null or char_length(v_proc) < 2 then
    raise exception 'Write the procedure' using errcode = 'check_violation';
  end if;
  if v_start is null or v_start < now() - interval '15 minutes' then
    raise exception 'Pick a start time that has not passed' using errcode = 'check_violation';
  end if;
  if v_min not between 10 and 720 then
    raise exception 'Enter how long the case should take, in minutes' using errcode = 'check_violation';
  end if;
  if not v_emerg then
    v_clash := crm_private.ot_clash(v_centre, v_th.id, v_cons, v_start, v_min, null);
    if v_clash is not null then
      raise exception '%', v_clash using errcode = 'check_violation';
    end if;
  end if;
  select health1_id, is_training into v_h1, v_training from crm.person where id = v_person;
  insert into crm.ot_booking (centre_id, theatre_id, person_id, admission_id, admission_case_id, consultant_id, anaesthetist, procedure_text, slot_start, duration_minutes, slot_end,
    equipment, implant_ready, is_emergency, is_training, created_by)
  values (v_centre, v_th.id, v_person, v_adm.id, v_case.id, v_cons, left(nullif(btrim(coalesce(p ->> 'anaesthetist', '')), ''), 120), left(v_proc, 200), v_start, v_min,
    v_start + make_interval(mins => v_min),
    left(nullif(btrim(coalesce(p ->> 'equipment', '')), ''), 200), (p ->> 'implant_ready')::boolean, v_emerg, v_training, crm_private.current_staff_id())
  returning id into v_id;
  perform crm_private.write_event('ot.slot.booked', v_centre, 'ot_booking', v_id,
    jsonb_build_object('ot_booking_id', v_id, 'theatre_id', v_th.id, 'slot_start', v_start, 'duration_minutes', v_min, 'is_emergency', v_emerg, 'admission_case_id', v_case.id),
    v_person, v_h1, null, null, null, 'screen', null, null, null, v_cons);
  return v_id;
end $$;

create function crm_private.ot_for_change(p_booking uuid) returns crm.ot_booking
language plpgsql security definer set search_path = '' as $$
declare b crm.ot_booking;
begin
  select * into b from crm.ot_booking where id = p_booking and deleted_at is null for update;
  if b.id is null then raise exception 'Case not found'; end if;
  if not crm_private.can('ot.manage', b.centre_id) then
    raise exception 'You are not allowed to change theatre cases at this centre' using errcode = 'insufficient_privilege';
  end if;
  return b;
end $$;

create function crm_private.ot_step(p_booking uuid, p_step text, p_reason_code text, p_out_to text) returns void
language plpgsql security definer set search_path = '' as $$
declare b crm.ot_booking := crm_private.ot_for_change(p_booking); v_h1 text; v_reason uuid; v_late int; v_event text;
begin
  if b.status in ('cancelled', 'out') then
    raise exception 'This case is over' using errcode = 'check_violation';
  end if;
  if not ((p_step = 'sent_for' and b.status = 'booked') or (p_step = 'in_ot' and b.status in ('booked', 'sent_for'))
       or (p_step = 'anaesthesia' and b.status = 'in_ot') or (p_step = 'started' and b.status in ('in_ot', 'anaesthesia'))
       or (p_step = 'ended' and b.status = 'started') or (p_step = 'out' and b.status = 'ended')) then
    raise exception 'That step does not come next for this case' using errcode = 'check_violation';
  end if;
  select health1_id into v_h1 from crm.person where id = b.person_id;
  if p_step = 'in_ot' then
    v_late := greatest(0, (extract(epoch from now() - b.slot_start) / 60)::int);
    if v_late > 15 then
      select id into v_reason from crm.ot_reason where code = upper(coalesce(p_reason_code, '')) and active and deleted_at is null;
      if v_reason is null then
        raise exception 'This case is starting late. Pick the reason.' using errcode = 'check_violation';
      end if;
      perform crm_private.write_event('ot.case.delayed', b.centre_id, 'ot_booking', b.id,
        jsonb_build_object('ot_booking_id', b.id, 'reason_code', upper(p_reason_code), 'delay_minutes', v_late), b.person_id, v_h1, null, null, null, 'screen');
    end if;
  end if;
  if p_step = 'out' and coalesce(p_out_to, '') not in ('recovery', 'icu', 'ward') then
    raise exception 'Pick where the patient is going' using errcode = 'check_violation';
  end if;
  update crm.ot_booking set status = p_step,
    sent_for_at = case when p_step = 'sent_for' then now() else sent_for_at end,
    in_at = case when p_step = 'in_ot' then now() else in_at end,
    anaesthesia_at = case when p_step = 'anaesthesia' then now() else anaesthesia_at end,
    started_at = case when p_step = 'started' then now() else started_at end,
    ended_at = case when p_step = 'ended' then now() else ended_at end,
    out_at = case when p_step = 'out' then now() else out_at end,
    out_to = case when p_step = 'out' then p_out_to else out_to end,
    delay_reason_id = coalesce(v_reason, delay_reason_id)
  where id = b.id;
  v_event := case p_step when 'sent_for' then 'ot.case.sent_for' when 'in_ot' then 'ot.case.in' when 'anaesthesia' then 'ot.case.anaesthesia_started'
    when 'started' then 'ot.case.started' when 'ended' then 'ot.case.ended' else 'ot.case.out' end;
  perform crm_private.write_event(v_event, b.centre_id, 'ot_booking', b.id,
    jsonb_strip_nulls(jsonb_build_object('ot_booking_id', b.id, 'to', case when p_step = 'out' then p_out_to end)), b.person_id, v_h1, null, null, null, 'screen', null, null, null, b.consultant_id);
end $$;

create function crm_private.ot_cancel(p_booking uuid, p_reason_code text) returns void
language plpgsql security definer set search_path = '' as $$
declare b crm.ot_booking := crm_private.ot_for_change(p_booking); v_reason uuid; v_h1 text;
begin
  if b.status not in ('booked', 'sent_for') then
    raise exception 'A case that has gone into theatre cannot be cancelled' using errcode = 'check_violation';
  end if;
  select id into v_reason from crm.ot_reason where code = upper(coalesce(p_reason_code, '')) and active and deleted_at is null;
  if v_reason is null then
    raise exception 'Pick why the case is cancelled' using errcode = 'check_violation';
  end if;
  update crm.ot_booking set status = 'cancelled', cancel_reason_id = v_reason, cancelled_at = now() where id = b.id;
  select health1_id into v_h1 from crm.person where id = b.person_id;
  perform crm_private.write_event('ot.slot.cancelled', b.centre_id, 'ot_booking', b.id,
    jsonb_build_object('ot_booking_id', b.id, 'reason_code', upper(p_reason_code)), b.person_id, v_h1, null, null, null, 'screen');
end $$;

create function crm_private.ot_move(p_booking uuid, p_slot_start timestamptz, p_duration_minutes int) returns void
language plpgsql security definer set search_path = '' as $$
declare b crm.ot_booking := crm_private.ot_for_change(p_booking); v_clash text; v_h1 text; v_min int := coalesce(p_duration_minutes, b.duration_minutes);
begin
  if b.status not in ('booked', 'sent_for') then
    raise exception 'A case that has gone into theatre cannot be moved' using errcode = 'check_violation';
  end if;
  if p_slot_start is null or p_slot_start < now() - interval '15 minutes' then
    raise exception 'Pick a start time that has not passed' using errcode = 'check_violation';
  end if;
  if v_min not between 10 and 720 then
    raise exception 'Enter how long the case should take, in minutes' using errcode = 'check_violation';
  end if;
  v_clash := crm_private.ot_clash(b.centre_id, b.theatre_id, b.consultant_id, p_slot_start, v_min, b.id);
  if v_clash is not null then
    raise exception '%', v_clash using errcode = 'check_violation';
  end if;
  update crm.ot_booking set slot_start = p_slot_start, duration_minutes = v_min, slot_end = p_slot_start + make_interval(mins => v_min) where id = b.id;
  select health1_id into v_h1 from crm.person where id = b.person_id;
  perform crm_private.write_event('ot.slot.changed', b.centre_id, 'ot_booking', b.id,
    jsonb_build_object('ot_booking_id', b.id, 'from_slot_start', b.slot_start, 'to_slot_start', p_slot_start), b.person_id, v_h1, null, null, null, 'screen');
end $$;

create function crm.ot_book(p jsonb) returns uuid language sql set search_path = '' as $$ select crm_private.ot_book(p) $$;
create function crm.ot_step(p_booking uuid, p_step text, p_reason_code text default null, p_out_to text default null) returns void
language sql set search_path = '' as $$ select crm_private.ot_step(p_booking, p_step, p_reason_code, p_out_to) $$;
create function crm.ot_cancel(p_booking uuid, p_reason_code text) returns void language sql set search_path = '' as $$ select crm_private.ot_cancel(p_booking, p_reason_code) $$;
create function crm.ot_move(p_booking uuid, p_slot_start timestamptz, p_duration_minutes int default null) returns void
language sql set search_path = '' as $$ select crm_private.ot_move(p_booking, p_slot_start, p_duration_minutes) $$;

create view crm.ot_board_live with (security_invoker = true) as
  select b.id, b.centre_id, b.theatre_id, t.name as theatre_name, t.kind as theatre_kind, t.display_order as theatre_order, b.person_id, p.full_name, p.health1_id,
    b.admission_id, b.admission_case_id, b.consultant_id, co.full_name as consultant_name, b.anaesthetist, b.procedure_text, b.slot_start, b.slot_end, b.duration_minutes,
    (b.slot_start at time zone 'Asia/Kolkata')::date as slot_date, b.equipment, b.implant_ready, b.is_emergency, b.status,
    b.sent_for_at, b.in_at, b.anaesthesia_at, b.started_at, b.ended_at, b.out_at, b.out_to, dr.name as delay_reason_name, cr.name as cancel_reason_name, b.is_training,
    bd.code as bed_code, cs.readiness_percent, cs.items_total, cs.items_ok,
    (b.status in ('booked', 'sent_for') and now() > b.slot_start + interval '15 minutes') as is_late,
    case when b.in_at is not null then greatest(0, (extract(epoch from b.in_at - b.slot_start) / 60)::int) end as late_minutes
  from crm.ot_booking b
  join crm.theatre t on t.id = b.theatre_id
  join crm.person p on p.id = b.person_id
  join crm.consultant co on co.id = b.consultant_id
  left join crm.ot_reason dr on dr.id = b.delay_reason_id
  left join crm.ot_reason cr on cr.id = b.cancel_reason_id
  left join crm.admission a on a.id = b.admission_id
  left join crm.bed bd on bd.id = a.current_bed_id
  left join crm.checklist_summary cs on cs.admission_case_id = b.admission_case_id
  where b.deleted_at is null;

revoke execute on function crm_private.ot_clash(uuid, uuid, uuid, timestamptz, int, uuid), crm_private.ot_for_change(uuid), crm_private.ot_book(jsonb),
  crm_private.ot_step(uuid, text, text, text), crm_private.ot_cancel(uuid, text), crm_private.ot_move(uuid, timestamptz, int),
  crm.ot_book(jsonb), crm.ot_step(uuid, text, text, text), crm.ot_cancel(uuid, text), crm.ot_move(uuid, timestamptz, int) from public, anon;
grant execute on function crm_private.ot_book(jsonb), crm_private.ot_step(uuid, text, text, text), crm_private.ot_cancel(uuid, text), crm_private.ot_move(uuid, timestamptz, int),
  crm.ot_book(jsonb), crm.ot_step(uuid, text, text, text), crm.ot_cancel(uuid, text), crm.ot_move(uuid, timestamptz, int) to authenticated, service_role;
