-- 0152 Is here now
--   Desks lose patients who were in the house: the counsellor calls a surgery patient at home on the day that patient sits in the OPD, and nobody tells either of them.
--   1. crm.task_type.with_patient: a step that is a talk with the patient. A setting (Settings, Kinds of task).
--   2. here_now(centres): who is in the hospital at this moment: in a bed, in the OPD, or in the day-care.
--   3. Every work list: the row says where the patient is, a talk with a patient who is here comes first in the AI order, and the view "here" holds only those. The menu gets the number.
--   4. The panel says where the patient is and since when. The panel, the page and the board of an OPD visit say which desk wants to speak to the patient before the patient leaves.
--   5. wants_to_talk (0151) uses the same setting instead of a list of codes.
-- Replaces parts of queue, pulse, side, opd_flow and opd_page by name; stops with an error when they are not what this file expects. Touches nothing in public.
-- Rollback: set with_patient to false for every kind of task; the lists are then as before.

alter table crm.task_type add column if not exists with_patient boolean not null default false;
comment on column crm.task_type.with_patient is 'The step is a talk with the patient: it goes to the top of the list while the patient is in the hospital.';
update crm.task_type set with_patient = true where code in ('CASE_ESTIMATE', 'CASE_FOLLOW_UP', 'INSURANCE_TELL', 'SURGERY_REDATE', 'ADMIT_MISSED', 'PREOP_CALL', 'TEST_CALL', 'TEST_TELL', 'HC_REPORT', 'FOLLOWUP', 'FOLLOWUP_UNREACHED', 'HOMECARE_CALL', 'SERVICE_RECOVERY', 'VISIT_BOOK', 'SO_SHARE',
  'NO_OWNER', 'APPT_CONFIRM', 'NO_SHOW_CALLBACK', 'DAYCARE_CONFIRM', 'DAYCARE_MISSED', 'HC_CONFIRM', 'HC_REPEAT', 'LEAD_FIRST_CONTACT', 'LEAD_RETRY', 'LEAD_CALLBACK', 'LOYALTY_RENEW')
  and not exists (select 1 from crm.task_type x where x.with_patient);

create or replace function crm_private.here_now(p_centres uuid[]) returns table (person_id uuid, centre_id uuid, place text, spot text, ticket text, doctor text, since timestamptz) language sql stable security definer set search_path = '' as $fn$
  select distinct on (h.person_id, h.centre_id) h.person_id, h.centre_id, h.place, h.spot, h.ticket, h.doctor, h.since from (
    select a.person_id, a.centre_id, 'bed'::text as place, b.code as spot, b.code as ticket, c.full_name as doctor, a.admitted_at as since, 1 as rank from crm.admission a join crm.bed b on b.id = a.current_bed_id left join crm.consultant c on c.id = a.consultant_id
      where a.status = 'admitted' and a.deleted_at is null and a.centre_id = any (p_centres)
    union all select v.person_id, v.centre_id, 'opd', v.token_no::text, 'Token ' || v.token_no, c.full_name, v.arrived_at, case when v.status = 'consult_done' then 3 else 2 end from crm.opd_visit v left join crm.consultant c on c.id = v.consultant_id
      where v.visit_date = crm_private.today_ist() and v.status not in ('left', 'cancelled') and v.deleted_at is null and v.centre_id = any (p_centres)
    union all select s.person_id, s.centre_id, 'chair', ch.name, null, c.full_name, coalesce(s.arrived_at, s.started_at), 4 from crm.daycare_session s left join crm.daycare_chair ch on ch.id = s.chair_id left join crm.consultant c on c.id = s.consultant_id
      where s.status in ('arrived', 'in_chair') and s.deleted_at is null and s.starts_at > now() - interval '1 day' and s.centre_id = any (p_centres)) h
  order by h.person_id, h.centre_id, h.rank, h.since desc
$fn$;

-- The same for one patient, with how far the visit in the OPD is.
create or replace function crm_private.here_of(p_person uuid, p_centre uuid) returns jsonb language sql stable security definer set search_path = '' as $fn$
  select jsonb_strip_nulls(jsonb_build_object('place', h.place, 'spot', h.spot, 'doctor', h.doctor, 'since', h.since,
    'status', case when h.place = 'opd' then (select v.status from crm.opd_visit v where v.person_id = p_person and v.centre_id = p_centre and v.visit_date = crm_private.today_ist() and v.token_no::text = h.spot and v.status not in ('left', 'cancelled') and v.deleted_at is null order by v.arrived_at desc limit 1) end,
    'ward', case when h.place = 'bed' then (select w.name from crm.bed b join crm.ward w on w.id = b.ward_id where b.code = h.spot and w.centre_id = p_centre limit 1) end))
  from crm_private.here_now(array[p_centre]) h where h.person_id = p_person limit 1
$fn$;

-- Which desks want to speak to this patient: open talks of the next 7 days at this hospital. Only the desk and the person, never what it is about. The call centre is not in the house: its calls do not count.
create or replace function crm_private.wants_to_talk(p_person uuid, p_centre uuid, p_since timestamptz default now()) returns jsonb language sql stable security definer set search_path = '' as $fn$
  select coalesce(jsonb_agg(jsonb_build_object('desk', q.name, 'staff', q.staff) order by q.due_at), '[]'::jsonb) from (
    select distinct on (r.id) r.name, s.full_name as staff, k.due_at from crm.task k join crm.task_type tt on tt.id = k.task_type_id join crm.role r on r.id = k.owner_role_id left join crm.staff s on s.id = k.owner_staff_id
    where k.person_id = p_person and k.centre_id = p_centre and k.status = 'open' and k.deleted_at is null and k.due_at < now() + interval '7 days' and tt.with_patient and coalesce(tt.stop_code, '') not in ('enquiry', 'appointment')
      and (k.created_at < p_since or k.due_at < (crm_private.today_ist() + 1)::timestamp at time zone 'Asia/Kolkata')
      and not crm_private.has_role(k.owner_role_id, p_centre)
    order by r.id, k.due_at) q
$fn$;

create or replace function crm_private.put_in(p_sig text, p_marker text, p_pairs text[]) returns void language plpgsql set search_path = '' as $fn$
declare v text := pg_get_functiondef(p_sig::regprocedure); i int := 1; n int; begin
  if position(p_marker in v) > 0 then return; end if;
  while i < array_length(p_pairs, 1) loop
    n := (length(v) - length(replace(v, p_pairs[i], ''))) / length(p_pairs[i]);
    if n <> 1 then raise exception '% is not what this migration expects: found % times: %', p_sig, n, left(p_pairs[i], 90); end if;
    v := replace(v, p_pairs[i], p_pairs[i + 1]); i := i + 2;
  end loop;
  execute v;
end $fn$;

select crm_private.put_in('crm_private.queue(jsonb)', 'here_now', array[
  ' v_money uuid[]; v_num text;', ' v_money uuid[]; v_num text; v_talk text[];',
  $a$  if v_q is not null then
    v_num := $a$, $b$  select coalesce(array_agg(t.code), '{}') into v_talk from crm.task_type t where t.with_patient and t.active and t.deleted_at is null;
  if v_q is not null then
    v_num := $b$,
  $a$  b as materialized (
    select src.*, (src.nobody or$a$, $b$  -- Who is in the hospital now. "here" is only said where it is news: not of a patient in bed in the list of the beds. "talk": the desk wants to speak to the patient, and can do it now. A call that was planned for another day since the patient came in is the result of a talk that has just happened.
  hr as materialized (select h.* from crm_private.here_now((select array_agg(distinct s0.centre_id) from src s0)) h),
  b as materialized (
    select src.*, hh.talk, hh.talk or (hr.place is not null and src.stop not in ('opd', 'bed', 'theatre', 'home') and src.ticket is distinct from hr.ticket) as here, hr.place as here_place, hr.spot as here_spot, hr.doctor as here_doctor, hr.since as here_since, (src.nobody or$b$,
  'src.due_at, src.value_paise) as score from src', $b$src.due_at, src.value_paise) + case when hh.talk then 1000 else 0 end as score
    from src left join hr on hr.person_id = src.person_id and hr.centre_id = src.centre_id cross join lateral (select hr.place is not null and src.task_code is not null and src.task_code = any (v_talk) and exists (select 1 from crm.task k0 where k0.id = src.task_id and (k0.created_at < hr.since or k0.due_at < v_end)) as talk) hh$b$,
  $a$when 'up' then b.tab = 'up' else true end),$a$, $b$when 'up' then b.tab = 'up' when 'here' then case when v_stop = 'mine' then b.talk and b.tab <> 'up' else b.here end else true end),$b$,
  $a$'up', count(distinct b.grp) filter (where b.tab = 'up')) from b),$a$, $b$'up', count(distinct b.grp) filter (where b.tab = 'up'), 'here', count(distinct b.grp) filter (where case when v_stop = 'mine' then b.talk and b.tab <> 'up' else b.here end)) from b),
    -- The patients the desk can speak to face to face right now, whatever the list shows.
    'here', case when v_stop = 'mine' and not v_export then coalesce((select jsonb_agg(jsonb_strip_nulls(jsonb_build_object('id', 'task:' || z.task_id, 'pid', z.person_id, 'name', pe.full_name, 'place', z.here_place, 'spot', z.here_spot, 'doctor', z.here_doctor, 'since', z.here_since)) order by z.here_place = 'opd' desc, z.here_since desc)
      from (select distinct on (b.grp) b.* from b where b.talk and b.tab <> 'up' order by b.grp, b.score desc nulls last, b.task_id) z join crm.person pe on pe.id = z.person_id), '[]'::jsonb) end,$b$,
  $a$'last', x.last_contact_at, 'up_from', x.up_from)$a$, $b$'last', x.last_contact_at, 'up_from', x.up_from, 'here', case when x.here then jsonb_strip_nulls(jsonb_build_object('place', x.here_place, 'spot', x.here_spot, 'doctor', x.here_doctor, 'since', x.here_since)) end)$b$,
  $a$from jsonb_array_elements(v -> 'rows') r where$a$, $b$from jsonb_array_elements((v -> 'rows') || coalesce(nullif(v -> 'here', 'null'::jsonb), '[]'::jsonb)) r where$b$]);

select crm_private.put_in('crm_private.pulse(uuid,uuid)', 'here_now', array[
  $a$(k.due_at < now()) is true as late, coalesce(k.person_id, k.id) as grp from crm_private.my_tasks(p_role, p_centre) m join crm.task k on k.id = m.id)$a$,
  $b$(k.due_at < now()) is true as late, coalesce(k.person_id, k.id) as grp, tt.with_patient and m.tab <> 'up' and h.person_id is not null and (k.created_at < h.since or k.due_at < (crm_private.today_ist() + 1)::timestamp at time zone 'Asia/Kolkata') as here from crm_private.my_tasks(p_role, p_centre) m join crm.task k on k.id = m.id join crm.task_type tt on tt.id = k.task_type_id
    left join crm_private.here_now((select array_agg(c.id) from crm.centre c where c.deleted_at is null and (p_centre is null or c.id = p_centre))) h on h.person_id = k.person_id and h.centre_id = k.centre_id)$b$,
  $a$'up', count(distinct t.grp) filter (where t.tab = 'up'))$a$, $b$'up', count(distinct t.grp) filter (where t.tab = 'up'), 'here', count(distinct t.grp) filter (where t.here))$b$]);

select crm_private.put_in('crm_private.side(text,uuid)', 'here_of', array[
  $a$'ticket', crm_private.ticket_of(pe.id),$a$, $b$'ticket', crm_private.ticket_of(pe.id), 'here', crm_private.here_of(pe.id, v_centre),$b$,
  -- "Try in the evening" is no advice for a patient who sits in the OPD.
  $a$'reasons', case when v_contact then l.reasons$a$, $b$'reasons', case when v_contact and crm_private.here_of(pe.id, v_centre) is null then l.reasons$b$,
  $a$    'log', crm_private.chart_log(pe.id, 7));$a$, $b$    'calls', case when l.kind in ('opd', 'stay') and l.open then crm_private.wants_to_talk(pe.id, v_centre, coalesce(l.since, now())) end,
    'log', crm_private.chart_log(pe.id, 7));$b$]);

select crm_private.put_in('crm_private.opd_flow(uuid)', 'wants_to_talk', array[
  $a$'plan', nullif(v.to_plan, 0),$a$, $b$'plan', nullif(v.to_plan, 0), 'call', case when v.status <> 'left' and v_own is null and crm_private.wants_to_talk(v.person_id, v.centre_id, v.arrived_at) <> '[]'::jsonb then true end,$b$]);

select crm_private.put_in('crm_private.opd_page(uuid)', 'wants_to_talk', array[
  $a$    'brief', crm_private.visit_brief($a$, $b$    'calls', case when v.status not in ('left', 'cancelled') then crm_private.wants_to_talk(v.person_id, v.centre_id, v.arrived_at) end,
    'brief', crm_private.visit_brief($b$]);

revoke all on function crm_private.here_now(uuid[]), crm_private.here_of(uuid, uuid), crm_private.wants_to_talk(uuid, uuid, timestamptz), crm_private.put_in(text, text, text[]) from public, anon, authenticated;
