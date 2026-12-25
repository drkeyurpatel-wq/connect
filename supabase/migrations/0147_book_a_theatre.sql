-- 0147 Booking a theatre with the day in view
-- The page that books an operation was a blank form: the theatre desk could not see which times are free, and a patient who was not in a bed yet did not even
-- arrive on it, because the page read the patient from a list this desk may not open. Now one call gives everything the booking needs.
--   1. crm.ot_plan: the patient, how long this operation usually takes (same doctor first, else everybody), the first free times (theatre and surgeon both free),
--      with nobody booked in the surgeon's OPD at that time, what else the surgeon has that day (operations and OPD), the anaesthetists of the last months, and the day in every theatre.
--   2. crm.ot_place: puts a booked operation in another theatre, at another time, or both. ot_move (time only) stays for the screens that are live and uses it.
--   3. crm.theatre: opening and closing time of each theatre (settings), used for the free times.
--   4. crm_private.ot_details changes only what it is given, so "the implant is here" is one tap and does not wipe out the anaesthetist.
-- Touches nothing in public. Rollback: apply ot_move and ot_details from 0128 again; the new functions and the two columns can stay.

alter table crm.theatre add column if not exists opens_at time not null default '08:00';
alter table crm.theatre add column if not exists closes_at time not null default '20:00';
comment on column crm.theatre.opens_at is 'First time a planned operation starts here.';
comment on column crm.theatre.closes_at is 'Planned operations end by this time.';

-- "Total knee replacement (right)" and "Total knee replacement, left" are the same operation when we ask how long it takes and where it is usually done.
create or replace function crm_private.op_key(p_text text) returns text language sql immutable set search_path = '' as $$
  select btrim(regexp_replace(regexp_replace(lower(coalesce(p_text, '')), '\m(left|right|lt|rt)\M', ' ', 'g'), '[^a-z0-9]+', ' ', 'g'))
$$;

create or replace function crm_private.ot_plan(p_case uuid, p_stay uuid, p_booking uuid, p_centre uuid, p_day date) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare a crm.admission; c crm.admission_case; o crm.ot_booking; pe crm.person; v_centre uuid; v_day date; v_today date := crm_private.today_ist(); v_doc uuid; v_proc text; v_min int; v_own int := 0; v_all int := 0; v jsonb; v_people uuid[]; v_needs jsonb := '[]'::jsonb;
begin
  if p_booking is not null then
    select * into o from crm.ot_booking where id = p_booking and deleted_at is null and status in ('booked', 'sent_for');
    if o.id is null then return null; end if;
    select * into a from crm.admission where id = o.admission_id; select * into c from crm.admission_case where id = o.admission_case_id;
  elsif p_stay is not null then
    select * into a from crm.admission where id = p_stay and deleted_at is null and status in ('arrived', 'admitted'); if a.id is null then return null; end if;
    select * into c from crm.admission_case where id = a.admission_case_id;
  elsif p_case is not null then
    select * into c from crm.admission_case where id = p_case and deleted_at is null and lost_reason_id is null; if c.id is null then return null; end if;
    select * into a from crm.admission x where x.admission_case_id = c.id and x.deleted_at is null and x.status in ('arrived', 'admitted') limit 1;
  end if;
  v_centre := coalesce(o.centre_id, a.centre_id, c.centre_id, p_centre, (crm_private.my_centres('ot.manage', null))[1]);
  if v_centre is null or not crm_private.can('ot.manage', v_centre) then return null; end if;
  select * into pe from crm.person where id = coalesce(o.person_id, a.person_id, c.person_id);
  if pe.id is null then v_needs := crm_private.surgery_needs('theatre', v_centre); end if;
  v_doc := coalesce(o.consultant_id, a.consultant_id, c.consultant_id);
  v_proc := coalesce(o.procedure_text, nullif(btrim(coalesce(c.procedure_text, '')), ''), (select p.name from crm.procedure p where p.id = c.procedure_id));
  v_day := least(greatest(coalesce(p_day, (o.slot_start at time zone 'Asia/Kolkata')::date, case when a.id is null then c.planned_admission_on end, v_today), v_today), v_today + 180);
  -- How long it takes: the middle of what it took before, in theatre when that is known, rounded to a quarter of an hour.
  if v_proc is not null then
    select count(*) filter (where b.consultant_id = v_doc), count(*), 15 * round(coalesce(case when count(*) filter (where b.consultant_id = v_doc) >= 3 then percentile_cont(0.5) within group (order by x.m) filter (where b.consultant_id = v_doc) end, percentile_cont(0.5) within group (order by x.m)) / 15)
      into v_own, v_all, v_min
      from crm.ot_booking b, lateral (select case when b.in_at is not null and b.out_at > b.in_at then extract(epoch from b.out_at - b.in_at) / 60 else b.duration_minutes end as m) x
     where b.deleted_at is null and b.status <> 'cancelled' and b.slot_start > now() - interval '18 months' and b.id is distinct from o.id and crm_private.op_key(b.procedure_text) = crm_private.op_key(v_proc) and x.m between 10 and 720;
  end if;
  v_min := coalesce(o.duration_minutes, greatest(15, nullif(v_min, 0)), 60);
  with th as materialized (select h.*, (select count(*) from crm.ot_booking b where b.theatre_id = h.id and b.deleted_at is null and b.status <> 'cancelled' and crm_private.op_key(b.procedure_text) = crm_private.op_key(v_proc)) as used from crm.theatre h where h.centre_id = v_centre and h.active and h.deleted_at is null),
  busy as materialized (select b.theatre_id, b.consultant_id, coalesce(b.in_at, b.slot_start) as x0, greatest(b.slot_end, case when b.in_at is not null and b.out_at is null then b.in_at + make_interval(mins => b.duration_minutes) end) as x1
    from crm.ot_booking b where b.centre_id = v_centre and b.deleted_at is null and b.status not in ('cancelled', 'out') and b.id is distinct from o.id and b.slot_start >= v_day::timestamp at time zone 'Asia/Kolkata' - interval '12 hours' and b.slot_start < (v_day + 8)::timestamp at time zone 'Asia/Kolkata'),
  seen as materialized (select x.slot_start as x0, coalesce(x.slot_end, x.slot_start + interval '15 minutes') as x1 from crm.appointment x where x.consultant_id = v_doc and x.status = 'booked' and x.deleted_at is null and x.slot_start >= v_day::timestamp at time zone 'Asia/Kolkata' and x.slot_start < (v_day + 8)::timestamp at time zone 'Asia/Kolkata'),
  s as (select th.id, th.name, th.display_order, th.used, (v_day + n + th.opens_at + make_interval(mins => q * 15)) at time zone 'Asia/Kolkata' as at0, (v_day + n + th.closes_at) at time zone 'Asia/Kolkata' as shut from th, generate_series(0, 6) n, generate_series(0, 60) q),
  f as (select s.*, row_number() over (partition by s.id order by s.at0) as rn from s where s.at0 + make_interval(mins => v_min) <= s.shut and s.at0 > now() + interval '20 minutes'
      and not exists (select 1 from busy where (busy.theatre_id = s.id or busy.consultant_id = v_doc) and busy.x0 < s.at0 + make_interval(mins => v_min) and busy.x1 > s.at0)
      and not exists (select 1 from seen where seen.x0 < s.at0 + make_interval(mins => v_min) and seen.x1 > s.at0)
      and (extract(dow from s.at0 at time zone 'Asia/Kolkata') <> 0 or v_day = (s.at0 at time zone 'Asia/Kolkata')::date))
  select jsonb_build_object('at', now(), 'day', v_day, 'today', v_today, 'centre', v_centre,
    'patient', case when pe.id is not null then jsonb_build_object('key', case when a.id is not null then 'a:' || a.id else 'c:' || c.id end, 'person_id', pe.id, 'name', pe.full_name, 'h1', pe.health1_id, 'age', crm_private.age_of(pe.date_of_birth), 'sex', pe.gender, 'practice', pe.is_training, 'what', v_proc,
        'doctor', (select d.full_name from crm.consultant d where d.id = v_doc), 'payer_type', c.payer_type, 'urgency', c.urgency, 'room', c.room_type, 'comes_on', case when a.id is null then c.planned_admission_on end, 'bed', (select b.code from crm.bed b where b.id = a.current_bed_id), 'items', nullif(btrim(coalesce(c.special_items, '')), ''),
        'papers', (select jsonb_build_object('ok', z.items_ok, 'total', z.items_total) from crm.checklist_summary z where z.admission_case_id = c.id limit 1)) end,
    'booking', case when o.id is not null then jsonb_build_object('id', o.id, 'theatre_id', o.theatre_id, 'start', o.slot_start, 'minutes', o.duration_minutes) end,
    'minutes', v_min, 'known', case when v_own >= 3 then v_own when v_all >= 3 then v_all else 0 end, 'known_own', v_own >= 3,
    'theatres', (select jsonb_agg(jsonb_build_object('id', th.id, 'name', th.name, 'kind', th.kind, 'opens', to_char(th.opens_at, 'HH24:MI'), 'closes', to_char(th.closes_at, 'HH24:MI'), 'usual', th.used >= 3) order by th.display_order, th.name) from th),
    'free', coalesce((select jsonb_agg(jsonb_build_object('theatre', z.id, 'name', z.name, 'start', z.at0, 'usual', z.used >= 3) order by z.pos) from (select f.*, row_number() over (order by (f.used >= 3) desc, f.at0, f.display_order) as pos from f where f.rn = 1) z where z.pos <= 4), '[]'::jsonb),
    'busy', coalesce((select jsonb_agg(jsonb_build_object('from', b.slot_start, 'to', b.slot_end, 'where', h.name) order by b.slot_start) from crm.ot_booking b join crm.theatre h on h.id = b.theatre_id where b.consultant_id = v_doc and b.deleted_at is null and b.status not in ('cancelled', 'out') and b.id is distinct from o.id and (b.slot_start at time zone 'Asia/Kolkata')::date = v_day), '[]'::jsonb),
    'opd', (select coalesce(jsonb_agg(x.slot_start order by x.slot_start), '[]'::jsonb) from crm.appointment x where x.consultant_id = v_doc and x.status = 'booked' and x.deleted_at is null and (x.slot_start at time zone 'Asia/Kolkata')::date = v_day),
    'team', coalesce((select jsonb_agg(z.anaesthetist order by z.n desc, z.anaesthetist) from (select b.anaesthetist, count(*) as n from crm.ot_booking b where b.centre_id = v_centre and b.deleted_at is null and btrim(coalesce(b.anaesthetist, '')) like '% %' and b.slot_start > now() - interval '180 days' group by 1 order by 2 desc limit 20) z), '[]'::jsonb),
    'people', case when pe.id is null then coalesce((select jsonb_agg(z.j order by z.soon, z.name) from (
        select jsonb_build_object('key', 'c:' || (x ->> 'id'), 'name', x ->> 'name', 'what', x ->> 'what', 'doctor', x ->> 'doctor', 'on', x ->> 'planned_on', 'bed', x ->> 'bed') as j, coalesce((x ->> 'planned_on')::date, v_today) as soon, x ->> 'name' as name from jsonb_array_elements(v_needs) x
        union all select jsonb_build_object('key', 'a:' || y.id, 'name', p.full_name, 'what', k.procedure_text, 'doctor', d.full_name, 'on', null, 'bed', b.code), v_today + 1000, p.full_name
          from crm.admission y join crm.person p on p.id = y.person_id left join crm.admission_case k on k.id = y.admission_case_id left join crm.consultant d on d.id = y.consultant_id left join crm.bed b on b.id = y.current_bed_id
         where y.centre_id = v_centre and y.deleted_at is null and y.status in ('arrived', 'admitted') and not y.is_training and not exists (select 1 from crm.ot_booking q where q.admission_id = y.id and q.deleted_at is null and q.status in ('booked', 'sent_for'))
           and not exists (select 1 from jsonb_array_elements(v_needs) x where x ->> 'id' = k.id::text) limit 600) z), '[]'::jsonb) end,
    'board', crm_private.theatre_day(v_centre, v_day)) into v;
  select array_agg(y.person_id) into v_people from crm.admission y where pe.id is null and y.centre_id = v_centre and y.deleted_at is null and y.status in ('arrived', 'admitted');
  perform crm_private.log_list('ot_plan', case when pe.id is not null then array[pe.id] else v_people end, v_centre);
  return v;
end $$;
create or replace function crm.ot_plan(p_case uuid, p_stay uuid, p_booking uuid, p_centre uuid, p_day date) returns jsonb language sql set search_path = '' as $$ select crm_private.ot_plan(p_case, p_stay, p_booking, p_centre, p_day) $$;
revoke execute on function crm_private.ot_plan(uuid, uuid, uuid, uuid, date), crm.ot_plan(uuid, uuid, uuid, uuid, date) from public, anon;
grant execute on function crm_private.ot_plan(uuid, uuid, uuid, uuid, date), crm.ot_plan(uuid, uuid, uuid, uuid, date) to authenticated, service_role;

create or replace function crm_private.ot_place(p_booking uuid, p_theatre uuid, p_start timestamptz, p_minutes integer, p_force boolean default false) returns void
language plpgsql security definer set search_path = '' as $$
declare b crm.ot_booking := crm_private.ot_for_change(p_booking); v_clash text; v_h1 text; v_min int := coalesce(p_minutes, b.duration_minutes); v_room uuid := coalesce(p_theatre, b.theatre_id);
begin
  if b.status not in ('booked', 'sent_for') then
    raise exception 'A case that has gone into theatre cannot be moved' using errcode = 'check_violation';
  end if;
  if not exists (select 1 from crm.theatre h where h.id = v_room and h.centre_id = b.centre_id and h.active and h.deleted_at is null) then
    raise exception 'Pick the theatre or cath lab' using errcode = 'check_violation';
  end if;
  if p_start is null or p_start < now() - interval '15 minutes' then
    raise exception 'Pick a start time that has not passed' using errcode = 'check_violation';
  end if;
  if v_min not between 10 and 720 then
    raise exception 'Enter how long the case should take, in minutes' using errcode = 'check_violation';
  end if;
  if b.admission_id is null and exists (select 1 from crm.admission_case c where c.id = b.admission_case_id and c.planned_admission_on > (p_start at time zone 'Asia/Kolkata')::date) then
    raise exception 'The patient comes in on %. Pick that day or later, or ask the counsellor to change the date.', (select to_char(c.planned_admission_on, 'FMDD Mon') from crm.admission_case c where c.id = b.admission_case_id) using errcode = 'check_violation';
  end if;
  if not (p_force or b.is_emergency) then
    v_clash := crm_private.ot_clash(b.centre_id, v_room, b.consultant_id, p_start, v_min, b.id);
    if v_clash is not null then raise exception '%', v_clash using errcode = 'check_violation'; end if;
  end if;
  update crm.ot_booking set theatre_id = v_room, slot_start = p_start, duration_minutes = v_min, slot_end = p_start + make_interval(mins => v_min), is_emergency = is_emergency or p_force where id = b.id;
  select health1_id into v_h1 from crm.person where id = b.person_id;
  perform crm_private.write_event('ot.slot.changed', b.centre_id, 'ot_booking', b.id,
    jsonb_build_object('ot_booking_id', b.id, 'from_slot_start', b.slot_start, 'to_slot_start', p_start, 'from_theatre_id', b.theatre_id, 'to_theatre_id', v_room), b.person_id, v_h1, null, null, null, 'screen');
end $$;
create or replace function crm_private.ot_move(p_booking uuid, p_slot_start timestamptz, p_duration_minutes integer) returns void
language sql security definer set search_path = '' as $$ select crm_private.ot_place(p_booking, null, p_slot_start, p_duration_minutes, false) $$;
create or replace function crm.ot_place(p_booking uuid, p_theatre uuid, p_start timestamptz, p_minutes integer, p_force boolean default false) returns void language sql set search_path = '' as $$ select crm_private.ot_place(p_booking, p_theatre, p_start, p_minutes, p_force) $$;
revoke execute on function crm_private.ot_place(uuid, uuid, timestamptz, integer, boolean), crm.ot_place(uuid, uuid, timestamptz, integer, boolean) from public, anon;
grant execute on function crm_private.ot_place(uuid, uuid, timestamptz, integer, boolean), crm.ot_place(uuid, uuid, timestamptz, integer, boolean) to authenticated, service_role;

create or replace function crm_private.ot_details(p_booking uuid, p jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare b crm.ot_booking; v_need boolean; v_ready boolean;
begin
  select * into b from crm.ot_booking where id = p_booking and deleted_at is null for update;
  if b.id is null then raise exception 'Operation not found' using errcode = 'check_violation'; end if;
  if not crm_private.can('ot.manage', b.centre_id) then raise exception 'You are not allowed to change operations at this centre' using errcode = 'insufficient_privilege'; end if;
  if b.status in ('out', 'cancelled') then raise exception 'This operation is over' using errcode = 'check_violation'; end if;
  v_need := case when p ? 'implant_needed' then nullif(p ->> 'implant_needed', '')::boolean else b.implant_needed end;
  v_ready := case when v_need is false then null when p ? 'implant_ready' then nullif(p ->> 'implant_ready', '')::boolean else b.implant_ready end;
  update crm.ot_booking set anaesthetist = case when p ? 'anaesthetist' then left(nullif(btrim(coalesce(p ->> 'anaesthetist', '')), ''), 120) else anaesthetist end,
    equipment = case when p ? 'equipment' then left(nullif(btrim(coalesce(p ->> 'equipment', '')), ''), 200) else equipment end, implant_ready = v_ready, implant_needed = v_need where id = b.id;
  perform crm_private.write_event('ot.details.changed', b.centre_id, 'ot_booking', b.id, jsonb_build_object('ot_booking_id', b.id, 'implant_ready', v_ready), b.person_id, (select health1_id from crm.person where id = b.person_id),
    null, null, null, 'screen', null, null, null, b.consultant_id);
end $$;
