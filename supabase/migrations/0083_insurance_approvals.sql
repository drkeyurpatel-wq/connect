-- Insurance and scheme approvals (the cashless desk), kept by hand until the ClaimOne connector feeds the same records.
-- One row per request: pre-authorisation, more approval during the stay (enhancement), or final approval at discharge. Each moves
-- to send -> sent -> (query -> answered ->) approved, partly approved or refused, or is withdrawn. Every step writes an event and
-- opens or closes a task on the usual target-time and escalation engine. Amounts are money: only roles with the new
-- cashless.view right see this table. Touches nothing in public.
-- Rollback: revoke execute on and remove the insurance_request_* functions in crm and crm_private; remove view
-- crm.insurance_request_live and table crm.insurance_request; set active = false on the three task types and five policies below;
-- remove the role_permission rows for cashless.view and cashless.manage, then the two permissions.

insert into crm.permission (code, name, permission_group, display_order) values
  ('cashless.view', 'See insurance and scheme approvals', 'financial', 61),
  ('cashless.manage', 'Record insurance and scheme approvals', 'financial', 62)
on conflict (code) do nothing;
insert into crm.role_permission (role_id, permission_id)
select r.id, p.id from crm.role r, crm.permission p
where ((p.code = 'cashless.view' and r.code in ('cashless_desk', 'counsellor', 'billing', 'unit_head', 'cmd'))
    or (p.code = 'cashless.manage' and r.code in ('cashless_desk', 'unit_head', 'cmd')))
  and not exists (select 1 from crm.role_permission x where x.role_id = r.id and x.permission_id = p.id);

create table crm.insurance_request (
  id uuid primary key default gen_random_uuid(),
  centre_id uuid not null references crm.centre (id),
  person_id uuid not null references crm.person (id),
  admission_case_id uuid references crm.admission_case (id),
  admission_id uuid references crm.admission (id),
  payer_id uuid not null references crm.payer (id),
  tpa_name text,
  kind text not null check (kind in ('preauth', 'enhancement', 'final')),
  status text not null default 'to_send' check (status in ('to_send', 'sent', 'query', 'approved', 'partly_approved', 'refused', 'withdrawn')),
  claim_ref text,
  requested_paise bigint check (requested_paise is null or requested_paise >= 0),
  approved_paise bigint check (approved_paise is null or approved_paise >= 0),
  sent_at timestamptz,
  query_at timestamptz,
  query_text text,
  answered_at timestamptz,
  decided_at timestamptz,
  note text,
  task_id uuid references crm.task (id),
  is_training boolean not null default false,
  created_at timestamptz not null default now(),
  created_by uuid references crm.staff (id),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  check (admission_case_id is not null or admission_id is not null)
);
comment on table crm.insurance_request is 'One insurance or scheme approval request (pre-authorisation, more approval, final approval) and where it stands. Filled by hand until ClaimOne is connected.';
create index insurance_request_centre_idx on crm.insurance_request (centre_id, status);
create index insurance_request_payer_idx on crm.insurance_request (payer_id, sent_at);
create index insurance_request_case_idx on crm.insurance_request (admission_case_id);
create index insurance_request_admission_idx on crm.insurance_request (admission_id);
create unique index insurance_request_one_open on crm.insurance_request (coalesce(admission_id, admission_case_id), kind)
  where deleted_at is null and status in ('to_send', 'sent', 'query');
create trigger insurance_request_touch before update on crm.insurance_request for each row execute function crm_private.touch_updated_at();
alter table crm.insurance_request enable row level security;
create policy insurance_request_read on crm.insurance_request for select to authenticated using (crm_private.can('cashless.view', centre_id));
create policy insurance_request_own_scope on crm.insurance_request as restrictive for select to authenticated
  using ((select crm_private.own_consultant_id()) is null or person_id in (select crm_private.own_patient_ids()));
revoke insert, update, delete on crm.insurance_request from authenticated;
grant select on crm.insurance_request to authenticated;
select crm_private.attach_audit();

-- Target times: send within an hour; the insurer's answer is chased after 6 h (pre-authorisation), 4 h (more approval) or 3 h (final);
-- a query is answered within 2 h. Late work goes to the unit head after an hour.
insert into crm.sla_policy (code, name, target_minutes, warn_percent) values
  ('CASHLESS_SEND_60', 'Send the request to the insurer', 60, 75),
  ('CASHLESS_PREAUTH_WAIT', 'Insurer to answer a pre-authorisation', 360, 75),
  ('CASHLESS_ENH_WAIT', 'Insurer to answer a request for more approval', 240, 75),
  ('CASHLESS_FINAL_WAIT', 'Insurer to give final approval', 180, 75),
  ('CASHLESS_QUERY_120', 'Answer the insurer''s query', 120, 75)
on conflict (code) do nothing;
insert into crm.sla_escalation_level (sla_policy_id, level, after_minutes, to_role_id)
select sp.id, 1, 60, r.id from crm.sla_policy sp, crm.role r
where sp.code in ('CASHLESS_SEND_60', 'CASHLESS_PREAUTH_WAIT', 'CASHLESS_ENH_WAIT', 'CASHLESS_FINAL_WAIT', 'CASHLESS_QUERY_120') and r.code = 'unit_head'
on conflict (sla_policy_id, level) do nothing;
insert into crm.task_type (code, name, owner_role_id, sla_policy_id)
select x.code, x.name, r.id, sp.id from (values
  ('CASHLESS_SEND', 'Send the request to the insurer', 'CASHLESS_SEND_60'),
  ('CASHLESS_CHASE', 'Chase the insurer for an answer', 'CASHLESS_PREAUTH_WAIT'),
  ('CASHLESS_QUERY', 'Answer the insurer''s query', 'CASHLESS_QUERY_120')) as x(code, name, policy)
join crm.role r on r.code = 'cashless_desk'
join crm.sla_policy sp on sp.code = x.policy
on conflict (code) do nothing;

-- Opens the task for the step the request is now at, closing the previous one.
create or replace function crm_private.insurance_request_next_task(q crm.insurance_request) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_code text; v_tt uuid; v_task uuid; v_minutes int; v_title text; v_payer text;
begin
  if q.task_id is not null then
    perform crm_private.finish_task(q.task_id, 'done', 'Moved on', 'screen', null, null);
  end if;
  select name into v_payer from crm.payer where id = q.payer_id;
  v_code := case q.status when 'to_send' then 'CASHLESS_SEND' when 'sent' then 'CASHLESS_CHASE' when 'query' then 'CASHLESS_QUERY' end;
  if v_code is null then return null; end if;
  select id into v_tt from crm.task_type where code = v_code and active and deleted_at is null;
  if v_tt is null then return null; end if;
  v_task := crm_private.create_task(v_tt, q.centre_id, q.person_id, null, 'insurance_request', q.id, null, null);
  v_title := case q.status
    when 'to_send' then 'Send the ' || case q.kind when 'preauth' then 'pre-authorisation' when 'enhancement' then 'request for more approval' else 'final approval request' end || ' to ' || v_payer
    when 'sent' then 'Chase ' || v_payer || ' for an answer'
    else 'Answer the query from ' || v_payer end;
  if q.status = 'sent' then
    v_minutes := case q.kind when 'preauth' then 360 when 'enhancement' then 240 else 180 end;
    update crm.task set title = v_title, due_at = now() + make_interval(mins => v_minutes), warn_at = now() + make_interval(mins => (v_minutes * 3 / 4)) where id = v_task;
  else
    update crm.task set title = v_title where id = v_task;
  end if;
  return v_task;
end $$;

-- Start a request from an admission case (before admission) or a stay (during or at the end of it).
create or replace function crm_private.insurance_request_create(p jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare c crm.admission_case; a crm.admission; py crm.payer; q crm.insurance_request; v_kind text := coalesce(p ->> 'kind', 'preauth');
  v_centre uuid; v_person uuid; v_training boolean := false; v_h1 text; v_req bigint := nullif(p ->> 'requested_paise', '')::bigint;
begin
  if nullif(p ->> 'admission_id', '') is not null then
    select * into a from crm.admission where id = (p ->> 'admission_id')::uuid and deleted_at is null;
    if a.id is null then raise exception 'Stay not found'; end if;
    v_centre := a.centre_id; v_person := a.person_id;
    select * into c from crm.admission_case where id = a.admission_case_id;
  else
    select * into c from crm.admission_case where id = nullif(p ->> 'admission_case_id', '')::uuid and deleted_at is null;
    if c.id is null then raise exception 'Admission case not found'; end if;
    v_centre := c.centre_id; v_person := c.person_id;
  end if;
  if not crm_private.can('cashless.manage', v_centre) then
    raise exception 'You are not allowed to record insurance approvals at this centre' using errcode = 'insufficient_privilege';
  end if;
  if v_kind not in ('preauth', 'enhancement', 'final') then raise exception 'Pick the kind of request' using errcode = 'check_violation'; end if;
  if v_kind in ('enhancement', 'final') and a.id is null then raise exception 'More approval and final approval are asked during the stay' using errcode = 'check_violation'; end if;
  select * into py from crm.payer where id = nullif(p ->> 'payer_id', '')::uuid and deleted_at is null and active;
  if py.id is null then raise exception 'Pick the insurer or scheme' using errcode = 'check_violation'; end if;
  if py.payer_type = 'cash' then raise exception 'Self-pay patients need no approval' using errcode = 'check_violation'; end if;
  if v_req is not null and v_req < 0 then raise exception 'The amount cannot be below zero' using errcode = 'check_violation'; end if;
  select is_training, health1_id into v_training, v_h1 from crm.person where id = v_person;
  begin
    insert into crm.insurance_request (centre_id, person_id, admission_case_id, admission_id, payer_id, tpa_name, kind, requested_paise, note, is_training, created_by)
    values (v_centre, v_person, c.id, a.id, py.id, left(nullif(btrim(coalesce(p ->> 'tpa_name', '')), ''), 120), v_kind, v_req,
            left(nullif(btrim(coalesce(p ->> 'note', '')), ''), 500), coalesce(v_training, false), crm_private.current_staff_id())
    returning * into q;
  exception when unique_violation then
    raise exception 'A request of this kind is already open for this patient' using errcode = 'check_violation';
  end;
  update crm.insurance_request set task_id = crm_private.insurance_request_next_task(q) where id = q.id;
  perform crm_private.write_event('insurance.request.created', v_centre, 'insurance_request', q.id,
    jsonb_build_object('insurance_request_id', q.id, 'kind', v_kind, 'payer_id', py.id, 'requested_paise', v_req), v_person, v_h1);
  return q.id;
end $$;

-- Move a request on: sent, query, answered, decided, withdrawn.
create or replace function crm_private.insurance_request_update(p_id uuid, p_action text, p jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare q crm.insurance_request; v_h1 text; v_note text := left(nullif(btrim(coalesce(p ->> 'note', '')), ''), 500);
  v_amount bigint; v_outcome text;
begin
  select * into q from crm.insurance_request where id = p_id and deleted_at is null for update;
  if q.id is null then raise exception 'Request not found'; end if;
  if not crm_private.can('cashless.manage', q.centre_id) then
    raise exception 'You are not allowed to record insurance approvals at this centre' using errcode = 'insufficient_privilege';
  end if;
  if q.status not in ('to_send', 'sent', 'query') then raise exception 'This request is already closed' using errcode = 'check_violation'; end if;
  select health1_id into v_h1 from crm.person where id = q.person_id;
  if p_action = 'sent' then
    if q.status <> 'to_send' then raise exception 'This request was already sent' using errcode = 'check_violation'; end if;
    v_amount := coalesce(nullif(p ->> 'requested_paise', '')::bigint, q.requested_paise);
    if v_amount is null or v_amount <= 0 then raise exception 'Enter the amount asked for' using errcode = 'check_violation'; end if;
    update crm.insurance_request set status = 'sent', sent_at = now(), requested_paise = v_amount,
      claim_ref = coalesce(left(nullif(btrim(coalesce(p ->> 'claim_ref', '')), ''), 80), claim_ref) where id = q.id returning * into q;
  elsif p_action = 'query' then
    if q.status <> 'sent' then raise exception 'A query can come only after the request is sent' using errcode = 'check_violation'; end if;
    if v_note is null then raise exception 'Write what the insurer asked' using errcode = 'check_violation'; end if;
    update crm.insurance_request set status = 'query', query_at = now(), query_text = v_note where id = q.id returning * into q;
  elsif p_action = 'answered' then
    if q.status <> 'query' then raise exception 'There is no open query' using errcode = 'check_violation'; end if;
    update crm.insurance_request set status = 'sent', answered_at = now() where id = q.id returning * into q;
  elsif p_action = 'decided' then
    if q.status = 'to_send' then raise exception 'Send the request first' using errcode = 'check_violation'; end if;
    v_outcome := p ->> 'outcome';
    v_amount := nullif(p ->> 'approved_paise', '')::bigint;
    if v_outcome not in ('approved', 'partly_approved', 'refused') then raise exception 'Pick what the insurer decided' using errcode = 'check_violation'; end if;
    if v_outcome = 'refused' then
      if v_note is null then raise exception 'Write why it was refused' using errcode = 'check_violation'; end if;
      v_amount := 0;
    else
      if v_amount is null or v_amount <= 0 then raise exception 'Enter the amount approved' using errcode = 'check_violation'; end if;
      if v_outcome = 'approved' and q.requested_paise is not null and v_amount < q.requested_paise then v_outcome := 'partly_approved'; end if;
    end if;
    update crm.insurance_request set status = v_outcome, approved_paise = v_amount, decided_at = now(), note = coalesce(v_note, note) where id = q.id returning * into q;
  elsif p_action = 'withdrawn' then
    if v_note is null then raise exception 'Write why it is withdrawn' using errcode = 'check_violation'; end if;
    update crm.insurance_request set status = 'withdrawn', decided_at = now(), note = v_note where id = q.id returning * into q;
  else
    raise exception 'Unknown step' using errcode = 'check_violation';
  end if;
  update crm.insurance_request set task_id = crm_private.insurance_request_next_task(q) where id = q.id;
  perform crm_private.write_event('insurance.request.' || p_action, q.centre_id, 'insurance_request', q.id,
    jsonb_build_object('insurance_request_id', q.id, 'kind', q.kind, 'status', q.status, 'payer_id', q.payer_id,
      'requested_paise', q.requested_paise, 'approved_paise', q.approved_paise), q.person_id, v_h1);
end $$;

create or replace function crm.insurance_request_create(p jsonb) returns uuid language sql set search_path = '' as $$ select crm_private.insurance_request_create(p) $$;
create or replace function crm.insurance_request_update(p_id uuid, p_action text, p jsonb default '{}'::jsonb) returns void language sql set search_path = '' as $$ select crm_private.insurance_request_update(p_id, p_action, p) $$;
revoke execute on function crm_private.insurance_request_next_task(crm.insurance_request), crm_private.insurance_request_create(jsonb), crm_private.insurance_request_update(uuid, text, jsonb),
  crm.insurance_request_create(jsonb), crm.insurance_request_update(uuid, text, jsonb) from public, anon;
revoke execute on function crm_private.insurance_request_next_task(crm.insurance_request) from authenticated;
grant execute on function crm_private.insurance_request_create(jsonb), crm_private.insurance_request_update(uuid, text, jsonb),
  crm.insurance_request_create(jsonb), crm.insurance_request_update(uuid, text, jsonb) to authenticated, service_role;

-- The desk's list, with patient, insurer and how long the request has waited at its current step.
create or replace view crm.insurance_request_live with (security_invoker = true) as
  select q.id, q.centre_id, ce.name as centre_name, q.person_id, p.full_name, p.health1_id, q.admission_case_id, q.admission_id,
    q.payer_id, py.name as payer_name, py.payer_type, q.tpa_name, q.kind, q.status, q.claim_ref, q.requested_paise, q.approved_paise,
    q.sent_at, q.query_at, q.query_text, q.answered_at, q.decided_at, q.note, q.is_training, q.created_at,
    co.full_name as consultant_name,
    extract(epoch from (now() - coalesce(case q.status when 'sent' then coalesce(q.answered_at, q.sent_at) when 'query' then q.query_at end, q.created_at)))::int as waiting_seconds,
    case when q.decided_at is not null and q.sent_at is not null then extract(epoch from (q.decided_at - q.sent_at))::int end as turnaround_seconds,
    t.colour, t.due_at
  from crm.insurance_request q
  join crm.person p on p.id = q.person_id
  join crm.payer py on py.id = q.payer_id
  join crm.centre ce on ce.id = q.centre_id
  left join crm.admission_case c on c.id = q.admission_case_id
  left join crm.admission a on a.id = q.admission_id
  left join crm.consultant co on co.id = coalesce(a.consultant_id, c.consultant_id)
  left join crm.task_live t on t.id = q.task_id and t.status = 'open'
  where q.deleted_at is null;
grant select on crm.insurance_request_live to authenticated;
