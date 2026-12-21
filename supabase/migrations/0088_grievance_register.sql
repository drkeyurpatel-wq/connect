-- Grievance register (NABH): every complaint from any patient, family member or visitor, by any channel, with a reference
-- number, category and severity; acknowledged within 24 hours; investigated (root cause, corrective and preventive action);
-- resolved within a target set by severity; the complainant told the outcome; major and critical grievances reviewed and closed
-- by the unit head or Medical Director. Ward and bedside complaints (crm.complaint) enter the register by themselves and are
-- resolved when the ward closes them. Monthly numbers and a register download for the quality team.
-- Target times are ordinary target-time settings (GRIEVANCE_*), editable in Settings.
-- Touches nothing in public.
-- Rollback: remove triggers complaint_to_grievance and complaint_closed_to_grievance on crm.complaint; revoke execute on and remove
-- the grievance_* functions in crm and crm_private; remove view crm.grievance_live, table crm.grievance and sequence
-- crm.grievance_no_seq; remove the grievance permissions, task types GRIEVANCE_* and target times GRIEVANCE_*.

insert into crm.permission (code, name, permission_group, display_order) values
  ('grievance.view', 'See the grievance register', 'general', 85),
  ('grievance.manage', 'Record, acknowledge and resolve grievances', 'general', 86),
  ('grievance.close', 'Review and close grievances for the quality record', 'general', 87)
on conflict (code) do nothing;
insert into crm.role_permission (role_id, permission_id)
select r.id, p.id from crm.role r, crm.permission p
where ((p.code = 'grievance.view' and r.code in ('patient_coordinator', 'front_desk', 'nursing_incharge', 'followup_desk', 'call_centre_head', 'unit_head', 'cmd', 'medical_director', 'billing'))
    or (p.code = 'grievance.manage' and r.code in ('patient_coordinator', 'front_desk', 'nursing_incharge', 'followup_desk', 'call_centre_head', 'unit_head', 'cmd', 'medical_director'))
    or (p.code = 'grievance.close' and r.code in ('unit_head', 'cmd', 'medical_director')))
  and not exists (select 1 from crm.role_permission x where x.role_id = r.id and x.permission_id = p.id);

-- Target times and tasks ------------------------------------------------------------------------------------------------
insert into crm.sla_policy (code, name, target_minutes, warn_percent) values
  ('GRIEVANCE_ACK_24H', 'Grievance: acknowledge to the complainant', 1440, 75),
  ('GRIEVANCE_MINOR_3D', 'Grievance (minor): resolve', 4320, 75),
  ('GRIEVANCE_MAJOR_7D', 'Grievance (major): resolve', 10080, 75),
  ('GRIEVANCE_CRITICAL_2D', 'Grievance (critical): resolve', 2880, 50),
  ('GRIEVANCE_REVIEW_3D', 'Grievance: review and close', 4320, 75)
on conflict (code) do nothing;
insert into crm.sla_escalation_level (sla_policy_id, level, after_minutes, to_role_id)
select sp.id, 1, x.after, r.id from crm.sla_policy sp
join (values ('GRIEVANCE_ACK_24H', 60, 'unit_head'), ('GRIEVANCE_MINOR_3D', 240, 'unit_head'), ('GRIEVANCE_MAJOR_7D', 240, 'unit_head'),
             ('GRIEVANCE_CRITICAL_2D', 60, 'medical_director'), ('GRIEVANCE_REVIEW_3D', 1440, 'cmd')) x(code, after, role_code) on x.code = sp.code
join crm.role r on r.code = x.role_code
where not exists (select 1 from crm.sla_escalation_level e where e.sla_policy_id = sp.id and e.level = 1 and e.deleted_at is null);
insert into crm.task_type (code, name, owner_role_id, sla_policy_id)
select x.code, x.name, r.id, sp.id from (values
  ('GRIEVANCE_ACK', 'Acknowledge the grievance to the complainant', 'patient_coordinator', 'GRIEVANCE_ACK_24H'),
  ('GRIEVANCE_RESOLVE_MINOR', 'Resolve the grievance', 'patient_coordinator', 'GRIEVANCE_MINOR_3D'),
  ('GRIEVANCE_RESOLVE_MAJOR', 'Resolve the grievance', 'patient_coordinator', 'GRIEVANCE_MAJOR_7D'),
  ('GRIEVANCE_RESOLVE_CRITICAL', 'Resolve the critical grievance', 'unit_head', 'GRIEVANCE_CRITICAL_2D'),
  ('GRIEVANCE_REVIEW', 'Review and close the grievance', 'unit_head', 'GRIEVANCE_REVIEW_3D')) as x(code, name, role_code, policy)
join crm.role r on r.code = x.role_code
join crm.sla_policy sp on sp.code = x.policy
on conflict (code) do nothing;

-- The register ------------------------------------------------------------------------------------------------------------
create sequence crm.grievance_no_seq start 1;

create table crm.grievance (
  id uuid primary key default gen_random_uuid(),
  centre_id uuid not null references crm.centre (id),
  ref_no text not null unique default ('GRV-' || to_char(now() at time zone 'Asia/Kolkata', 'YY') || '-' || lpad(nextval('crm.grievance_no_seq')::text, 5, '0')),
  person_id uuid references crm.person (id),
  complainant_name text,
  complainant_phone text,
  complainant_relation text check (complainant_relation in ('patient', 'family', 'visitor', 'other')),
  admission_id uuid references crm.admission (id),
  complaint_id uuid unique references crm.complaint (id),
  channel text not null check (channel in ('desk', 'phone', 'email', 'whatsapp', 'letter', 'feedback', 'review', 'ward', 'other')),
  category text not null check (category in ('doctor', 'nursing', 'room', 'food', 'billing', 'waiting', 'behaviour', 'cleanliness', 'facility', 'safety', 'other')),
  severity text not null default 'minor' check (severity in ('minor', 'major', 'critical')),
  detail text not null,
  status text not null default 'open' check (status in ('open', 'acknowledged', 'investigating', 'resolved', 'closed')),
  received_at timestamptz not null default now(),
  acknowledged_at timestamptz,
  acknowledged_by uuid references crm.staff (id),
  owner_staff_id uuid references crm.staff (id),
  target_at timestamptz,
  root_cause text,
  corrective_action text,
  preventive_action text,
  resolution_note text,
  resolved_at timestamptz,
  resolved_by uuid references crm.staff (id),
  complainant_informed boolean,
  complainant_satisfied text check (complainant_satisfied in ('yes', 'no', 'not_known')),
  reviewed_at timestamptz,
  reviewed_by uuid references crm.staff (id),
  review_note text,
  task_id uuid references crm.task (id),
  created_at timestamptz not null default now(),
  created_by uuid references crm.staff (id),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  check (person_id is not null or char_length(btrim(coalesce(complainant_name, ''))) >= 2)
);
comment on table crm.grievance is 'The grievance register (NABH): every complaint from any channel, its investigation, resolution and review.';
create index grievance_centre_idx on crm.grievance (centre_id, received_at desc);
create index grievance_person_idx on crm.grievance (person_id);
create index grievance_status_idx on crm.grievance (status) where deleted_at is null;
create trigger grievance_touch before update on crm.grievance for each row execute function crm_private.touch_updated_at();
alter table crm.grievance enable row level security;
create policy grievance_read on crm.grievance for select to authenticated using (crm_private.can('grievance.view', centre_id));
create policy grievance_own_scope on crm.grievance as restrictive for select to authenticated
  using ((select crm_private.own_consultant_id()) is null or person_id in (select crm_private.own_patient_ids()));
revoke insert, update, delete on crm.grievance from authenticated;
grant select on crm.grievance to authenticated;
select crm_private.attach_audit();

create or replace view crm.grievance_live with (security_invoker = true) as
  select g.id, g.centre_id, ce.name as centre_name, g.ref_no, g.person_id, p.full_name, p.health1_id,
    coalesce(p.full_name, g.complainant_name) as complainant, g.complainant_name, g.complainant_phone, g.complainant_relation,
    g.admission_id, g.complaint_id, g.channel, g.category, g.severity, g.detail, g.status, g.received_at, g.acknowledged_at,
    g.owner_staff_id, os.full_name as owner_name, g.target_at, g.root_cause, g.corrective_action, g.preventive_action, g.resolution_note,
    g.resolved_at, g.complainant_informed, g.complainant_satisfied, g.reviewed_at, rv.full_name as reviewed_by_name, g.review_note,
    round(extract(epoch from (coalesce(g.acknowledged_at, now()) - g.received_at)) / 3600.0, 1) as hours_to_acknowledge,
    round(extract(epoch from (coalesce(g.resolved_at, now()) - g.received_at)) / 86400.0, 1) as days_open,
    (g.acknowledged_at is not null and g.acknowledged_at <= g.received_at + interval '24 hours') as acknowledged_in_time,
    (g.resolved_at is not null and g.target_at is not null and g.resolved_at <= g.target_at) as resolved_in_time,
    (g.status in ('open', 'acknowledged', 'investigating') and (
       (g.acknowledged_at is null and now() > g.received_at + interval '24 hours') or (g.target_at is not null and now() > g.target_at))) as overdue,
    g.created_at
  from crm.grievance g
  join crm.centre ce on ce.id = g.centre_id
  left join crm.person p on p.id = g.person_id
  left join crm.staff os on os.id = g.owner_staff_id
  left join crm.staff rv on rv.id = g.reviewed_by
  where g.deleted_at is null;
grant select on crm.grievance_live to authenticated;

-- Helpers -----------------------------------------------------------------------------------------------------------------
create or replace function crm_private.grievance_new_task(g crm.grievance, p_code text, p_owner uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_tt uuid; v_task uuid;
begin
  select id into v_tt from crm.task_type where code = p_code and active and deleted_at is null;
  if v_tt is null then return null; end if;
  v_task := crm_private.create_task(v_tt, g.centre_id, g.person_id, null, 'grievance', g.id, null, null);
  update crm.task set title = (select name from crm.task_type where id = v_tt) || ' ' || g.ref_no, owner_staff_id = coalesce(p_owner, owner_staff_id) where id = v_task;
  update crm.grievance set task_id = v_task where id = g.id;
  return v_task;
end $$;

create or replace function crm_private.grievance_finish_task(p_grievance uuid, p_note text) returns void
language sql security definer set search_path = '' as $$
  select crm_private.finish_task(t.id, 'done', p_note, 'grievance', null, null) from crm.task t
  where t.subject_type = 'grievance' and t.subject_id = p_grievance and t.status = 'open'
$$;

create or replace function crm_private.grievance_resolve_code(p_severity text) returns text
language sql immutable set search_path = '' as $$
  select case p_severity when 'critical' then 'GRIEVANCE_RESOLVE_CRITICAL' when 'major' then 'GRIEVANCE_RESOLVE_MAJOR' else 'GRIEVANCE_RESOLVE_MINOR' end
$$;

create or replace function crm_private.grievance_target(p_severity text, p_from timestamptz) returns timestamptz
language sql stable security definer set search_path = '' as $$
  select p_from + make_interval(mins => sp.target_minutes) from crm.task_type tt join crm.sla_policy sp on sp.id = tt.sla_policy_id
  where tt.code = crm_private.grievance_resolve_code(p_severity)
$$;

-- Record ----------------------------------------------------------------------------------------------------------------
create or replace function crm_private.grievance_add(p jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare pe crm.person; v_centre uuid := nullif(p ->> 'centre_id', '')::uuid; v_id uuid; g crm.grievance; v_received timestamptz;
  v_adm uuid := nullif(p ->> 'admission_id', '')::uuid; v_detail text := btrim(coalesce(p ->> 'detail', ''));
begin
  if nullif(p ->> 'person_id', '') is not null then
    select * into pe from crm.person where id = (p ->> 'person_id')::uuid and deleted_at is null;
    if pe.id is null then raise exception 'Patient not found'; end if;
    v_centre := coalesce(v_centre, pe.centre_id);
  elsif char_length(btrim(coalesce(p ->> 'complainant_name', ''))) < 2 then
    raise exception 'Pick the patient, or write the name of the person complaining' using errcode = 'check_violation';
  end if;
  if v_centre is null then raise exception 'Pick the centre' using errcode = 'check_violation'; end if;
  if not crm_private.can('grievance.manage', v_centre) then raise exception 'You are not allowed to record grievances at this centre' using errcode = 'insufficient_privilege'; end if;
  if char_length(v_detail) < 5 then raise exception 'Write what the grievance is' using errcode = 'check_violation'; end if;
  v_received := coalesce(nullif(p ->> 'received_at', '')::timestamptz, now());
  if v_received > now() + interval '5 minutes' or v_received < now() - interval '30 days' then raise exception 'The date received must be within the last 30 days' using errcode = 'check_violation'; end if;
  if v_adm is not null and not exists (select 1 from crm.admission a where a.id = v_adm and a.person_id = pe.id) then v_adm := null; end if;
  insert into crm.grievance (centre_id, person_id, complainant_name, complainant_phone, complainant_relation, admission_id, channel, category, severity, detail, received_at, created_by)
  values (v_centre, pe.id, nullif(btrim(coalesce(p ->> 'complainant_name', '')), ''), nullif(regexp_replace(coalesce(p ->> 'complainant_phone', ''), '[^0-9+]', '', 'g'), ''),
    nullif(p ->> 'complainant_relation', ''), v_adm, coalesce(nullif(p ->> 'channel', ''), 'desk'), coalesce(nullif(p ->> 'category', ''), 'other'),
    coalesce(nullif(p ->> 'severity', ''), 'minor'), left(v_detail, 2000), v_received, crm_private.current_staff_id())
  returning * into g;
  perform crm_private.grievance_new_task(g, 'GRIEVANCE_ACK', null);
  perform crm_private.write_event('grievance.received', g.centre_id, 'grievance', g.id,
    jsonb_build_object('grievance_id', g.id, 'ref_no', g.ref_no, 'channel', g.channel, 'category', g.category, 'severity', g.severity), g.person_id, pe.health1_id);
  return g.id;
end $$;

-- One step: acknowledge, assign, investigate, resolve, close, reopen.
create or replace function crm_private.grievance_step(p_id uuid, p_action text, p jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare g crm.grievance; v_owner uuid := nullif(p ->> 'owner_staff_id', '')::uuid; v_h1 text; v_note text;
begin
  select * into g from crm.grievance where id = p_id and deleted_at is null for update;
  if g.id is null then raise exception 'Grievance not found'; end if;
  if p_action in ('close', 'reopen') then
    if not crm_private.can('grievance.close', g.centre_id) then raise exception 'Only the unit head or Medical Director can do this' using errcode = 'insufficient_privilege'; end if;
  elsif not crm_private.can('grievance.manage', g.centre_id) then
    raise exception 'You are not allowed to change grievances at this centre' using errcode = 'insufficient_privilege';
  end if;
  if v_owner is not null and not exists (select 1 from crm.staff_role sr where sr.staff_id = v_owner and sr.active and sr.deleted_at is null and (sr.centre_id = g.centre_id or sr.centre_id is null)) then
    raise exception 'Pick someone who works at this centre' using errcode = 'check_violation';
  end if;
  select health1_id into v_h1 from crm.person where id = g.person_id;

  if p_action = 'acknowledge' then
    if g.status <> 'open' then raise exception 'Already acknowledged' using errcode = 'check_violation'; end if;
    perform crm_private.grievance_finish_task(g.id, 'Acknowledged');
    update crm.grievance set status = 'acknowledged', acknowledged_at = now(), acknowledged_by = crm_private.current_staff_id(),
      owner_staff_id = coalesce(v_owner, crm_private.current_staff_id()), target_at = crm_private.grievance_target(g.severity, g.received_at),
      severity = coalesce(nullif(p ->> 'severity', ''), g.severity)
    where id = g.id returning * into g;
    update crm.grievance set target_at = crm_private.grievance_target(g.severity, g.received_at) where id = g.id returning * into g;
    perform crm_private.grievance_new_task(g, crm_private.grievance_resolve_code(g.severity), g.owner_staff_id);
  elsif p_action = 'assign' then
    if g.status in ('resolved', 'closed') then raise exception 'This grievance is already resolved' using errcode = 'check_violation'; end if;
    if v_owner is null then raise exception 'Pick who will resolve it' using errcode = 'check_violation'; end if;
    update crm.grievance set owner_staff_id = v_owner where id = g.id;
    update crm.task set owner_staff_id = v_owner where subject_type = 'grievance' and subject_id = g.id and status = 'open';
  elsif p_action = 'investigate' then
    if g.status in ('closed') then raise exception 'This grievance is closed' using errcode = 'check_violation'; end if;
    if g.status = 'open' then raise exception 'Acknowledge the grievance first' using errcode = 'check_violation'; end if;
    update crm.grievance set root_cause = coalesce(nullif(btrim(p ->> 'root_cause'), ''), root_cause),
      corrective_action = coalesce(nullif(btrim(p ->> 'corrective_action'), ''), corrective_action),
      preventive_action = coalesce(nullif(btrim(p ->> 'preventive_action'), ''), preventive_action),
      status = case when status = 'acknowledged' then 'investigating' else status end
    where id = g.id;
  elsif p_action = 'resolve' then
    if g.status not in ('acknowledged', 'investigating') then raise exception 'Acknowledge the grievance first' using errcode = 'check_violation'; end if;
    update crm.grievance set root_cause = coalesce(nullif(btrim(p ->> 'root_cause'), ''), root_cause),
      corrective_action = coalesce(nullif(btrim(p ->> 'corrective_action'), ''), corrective_action),
      preventive_action = coalesce(nullif(btrim(p ->> 'preventive_action'), ''), preventive_action)
    where id = g.id returning * into g;
    v_note := btrim(coalesce(p ->> 'resolution_note', ''));
    if char_length(v_note) < 5 then raise exception 'Write how it was resolved' using errcode = 'check_violation'; end if;
    if g.severity in ('major', 'critical') and (char_length(btrim(coalesce(g.root_cause, ''))) < 5 or char_length(btrim(coalesce(g.corrective_action, ''))) < 5) then
      raise exception 'A % grievance needs the root cause and the corrective action before it is resolved', g.severity using errcode = 'check_violation';
    end if;
    if (p ->> 'complainant_informed') is null then raise exception 'Say whether the complainant was told the outcome' using errcode = 'check_violation'; end if;
    perform crm_private.grievance_finish_task(g.id, 'Resolved');
    update crm.grievance set status = case when g.severity = 'minor' then 'closed' else 'resolved' end, resolution_note = left(v_note, 2000), resolved_at = now(),
      resolved_by = crm_private.current_staff_id(), complainant_informed = (p ->> 'complainant_informed')::boolean,
      complainant_satisfied = coalesce(nullif(p ->> 'complainant_satisfied', ''), 'not_known'),
      reviewed_at = case when g.severity = 'minor' then now() end, reviewed_by = case when g.severity = 'minor' then crm_private.current_staff_id() end
    where id = g.id returning * into g;
    if g.severity <> 'minor' then perform crm_private.grievance_new_task(g, 'GRIEVANCE_REVIEW', null); end if;
  elsif p_action = 'close' then
    if g.status <> 'resolved' then raise exception 'Only a resolved grievance can be closed' using errcode = 'check_violation'; end if;
    perform crm_private.grievance_finish_task(g.id, 'Reviewed and closed');
    update crm.grievance set status = 'closed', reviewed_at = now(), reviewed_by = crm_private.current_staff_id(), review_note = left(nullif(btrim(p ->> 'review_note'), ''), 2000) where id = g.id;
  elsif p_action = 'reopen' then
    if g.status not in ('resolved', 'closed') then raise exception 'Only a resolved or closed grievance can be opened again' using errcode = 'check_violation'; end if;
    if char_length(btrim(coalesce(p ->> 'review_note', ''))) < 3 then raise exception 'Say why it is opened again' using errcode = 'check_violation'; end if;
    perform crm_private.grievance_finish_task(g.id, 'Opened again');
    update crm.grievance set status = 'investigating', resolved_at = null, resolved_by = null, reviewed_at = null, reviewed_by = null,
      review_note = left(btrim(p ->> 'review_note'), 2000), target_at = now() + (coalesce(target_at, now()) - received_at) where id = g.id returning * into g;
    perform crm_private.grievance_new_task(g, crm_private.grievance_resolve_code(g.severity), g.owner_staff_id);
  else
    raise exception 'Unknown step' using errcode = 'check_violation';
  end if;
  perform crm_private.write_event('grievance.' || case p_action when 'acknowledge' then 'acknowledged' when 'assign' then 'assigned' when 'investigate' then 'investigated'
      when 'resolve' then 'resolved' when 'close' then 'closed' else 'reopened' end,
    g.centre_id, 'grievance', g.id, jsonb_build_object('grievance_id', g.id, 'ref_no', g.ref_no, 'severity', g.severity), g.person_id, v_h1);
end $$;

-- Ward complaints enter the register, and are resolved there when the ward closes them --------------------------------
create or replace function crm_private.complaint_to_grievance() returns trigger
language plpgsql security definer set search_path = '' as $$
declare g crm.grievance;
begin
  insert into crm.grievance (centre_id, person_id, complainant_relation, admission_id, complaint_id, channel, category, severity, detail, status,
    received_at, acknowledged_at, acknowledged_by, owner_staff_id, target_at, created_by)
  values (new.centre_id, new.person_id, 'patient', new.admission_id, new.id, 'ward',
    case new.department when 'other' then 'other' else new.department end, 'minor',
    coalesce(nullif(new.detail, ''), 'Raised on the ward'), 'acknowledged', new.created_at, new.created_at, new.opened_by, new.opened_by,
    crm_private.grievance_target('minor', new.created_at), new.created_by)
  returning * into g;
  perform crm_private.write_event('grievance.received', g.centre_id, 'grievance', g.id,
    jsonb_build_object('grievance_id', g.id, 'ref_no', g.ref_no, 'channel', 'ward', 'category', g.category, 'severity', 'minor', 'complaint_id', new.id), g.person_id,
    (select health1_id from crm.person where id = g.person_id));
  return new;
end $$;
create trigger complaint_to_grievance after insert on crm.complaint for each row execute function crm_private.complaint_to_grievance();

create or replace function crm_private.complaint_closed_to_grievance() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.status = 'closed' and old.status <> 'closed' then
    update crm.grievance set status = 'closed', resolution_note = coalesce(new.close_note, 'Closed on the ward'), resolved_at = coalesce(new.closed_at, now()),
      resolved_by = new.closed_by, complainant_informed = true, complainant_satisfied = coalesce(complainant_satisfied, 'not_known'),
      reviewed_at = coalesce(new.closed_at, now()), reviewed_by = new.closed_by
    where complaint_id = new.id and status not in ('resolved', 'closed');
  end if;
  return new;
end $$;
create trigger complaint_closed_to_grievance after update of status on crm.complaint for each row execute function crm_private.complaint_closed_to_grievance();

-- Register download (quality team). Needs the register right and the download right; the download is logged.
create or replace function crm_private.grievance_export(p_centre uuid, p_from date, p_to date) returns setof crm.grievance_live
language plpgsql security definer set search_path = '' as $$
begin
  if not crm_private.can('grievance.view', p_centre) or not crm_private.can('export.bulk', p_centre) then
    raise exception 'Your role is not allowed to download the register' using errcode = 'insufficient_privilege';
  end if;
  insert into crm.audit_log (centre_id, actor_staff_id, actor_auth_uid, action, table_name, row_id, person_id, diff)
  values (p_centre, crm_private.current_staff_id(), auth.uid(), 'read', 'grievance', null, null, jsonb_build_object('export', true, 'from', p_from, 'to', p_to));
  return query select * from crm.grievance_live gl
    where (p_centre is null or gl.centre_id = p_centre)
      and (gl.received_at at time zone 'Asia/Kolkata')::date between coalesce(p_from, '2000-01-01') and coalesce(p_to, '2999-12-31')
    order by gl.received_at;
end $$;

create or replace function crm.grievance_add(p jsonb) returns uuid language sql set search_path = '' as $$ select crm_private.grievance_add(p) $$;
create or replace function crm.grievance_step(p_id uuid, p_action text, p jsonb) returns void language sql set search_path = '' as $$ select crm_private.grievance_step(p_id, p_action, p) $$;
create or replace function crm.grievance_export(p_centre uuid, p_from date, p_to date) returns setof crm.grievance_live language sql set search_path = '' as $$
  select * from crm_private.grievance_export(p_centre, p_from, p_to) $$;

revoke execute on function crm_private.grievance_new_task(crm.grievance, text, uuid), crm_private.grievance_finish_task(uuid, text), crm_private.grievance_resolve_code(text),
  crm_private.grievance_target(text, timestamptz), crm_private.grievance_add(jsonb), crm_private.grievance_step(uuid, text, jsonb),
  crm_private.complaint_to_grievance(), crm_private.complaint_closed_to_grievance(), crm_private.grievance_export(uuid, date, date),
  crm.grievance_add(jsonb), crm.grievance_step(uuid, text, jsonb), crm.grievance_export(uuid, date, date) from public, anon;
grant execute on function crm_private.grievance_add(jsonb), crm_private.grievance_step(uuid, text, jsonb), crm_private.grievance_export(uuid, date, date),
  crm.grievance_add(jsonb), crm.grievance_step(uuid, text, jsonb), crm.grievance_export(uuid, date, date) to authenticated, service_role;

-- 0088b: people at the centre who can be given a grievance to resolve (for the "who resolves it" list).
create or replace function crm_private.grievance_people(p_centre uuid)
returns table (staff_id uuid, full_name text, role_names text)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not crm_private.can('grievance.manage', p_centre) then
    raise exception 'Your role does not handle grievances at this centre' using errcode = 'insufficient_privilege';
  end if;
  return query
    select s.id, s.full_name, string_agg(distinct r.name, ', ' order by r.name)
    from crm.staff s
    join crm.staff_role sr on sr.staff_id = s.id and sr.active and sr.deleted_at is null and (sr.centre_id = p_centre or sr.centre_id is null)
    join crm.role r on r.id = sr.role_id and r.active and r.deleted_at is null
    where s.active and s.deleted_at is null
    group by s.id, s.full_name order by s.full_name;
end $$;
create or replace function crm.grievance_people(p_centre uuid) returns table (staff_id uuid, full_name text, role_names text)
language sql stable set search_path = '' as $$ select * from crm_private.grievance_people(p_centre) $$;
revoke execute on function crm_private.grievance_people(uuid), crm.grievance_people(uuid) from public, anon;
grant execute on function crm_private.grievance_people(uuid), crm.grievance_people(uuid) to authenticated, service_role;

-- 0088c: with no centre picked, the download covers every centre where the person may see and download the register
-- (a centre-level unit head was refused before, because "all centres" needs a group-level right).
create or replace function crm_private.grievance_export(p_centre uuid, p_from date, p_to date) returns setof crm.grievance_live
language plpgsql security definer set search_path = '' as $$
begin
  if p_centre is not null and (not crm_private.can('grievance.view', p_centre) or not crm_private.can('export.bulk', p_centre)) then
    raise exception 'Your role is not allowed to download the register' using errcode = 'insufficient_privilege';
  end if;
  if p_centre is null and (not crm_private.can_any('grievance.view') or not crm_private.can_any('export.bulk')) then
    raise exception 'Your role is not allowed to download the register' using errcode = 'insufficient_privilege';
  end if;
  insert into crm.audit_log (centre_id, actor_staff_id, actor_auth_uid, action, table_name, row_id, person_id, diff)
  values (p_centre, crm_private.current_staff_id(), auth.uid(), 'read', 'grievance', null, null, jsonb_build_object('export', true, 'from', p_from, 'to', p_to));
  return query select * from crm.grievance_live gl
    where (p_centre is null or gl.centre_id = p_centre)
      and crm_private.can('grievance.view', gl.centre_id) and crm_private.can('export.bulk', gl.centre_id)
      and (gl.received_at at time zone 'Asia/Kolkata')::date between coalesce(p_from, '2000-01-01') and coalesce(p_to, '2999-12-31')
    order by gl.received_at;
end $$;
