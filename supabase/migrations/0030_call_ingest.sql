-- NOT YET APPLIED to the database (19 Dec 2026): Supabase asks the owner to confirm it, because it replaces two access rules.
-- Call Centre Module, phase 1 (docs/call-centre-module.md): calls from an uploaded DialShree call log, matched to people
-- and leads, with a call-back task for every missed call nobody returned. Uses the existing crm.call and crm.staff
-- (owner's decision, 19 Dec 2026: no cc_ tables). Touches nothing in public.
-- Rollback: drop the functions and view below; drop the added columns on crm.call and crm.staff; restore policy call_read
--   from 0019; remove permissions call.view_all and call.import, task type MISSED_CALLBACK and target time MISSED_CALL_15.

alter table crm.staff add column telephony_agent_ref text;
comment on column crm.staff.telephony_agent_ref is 'This person''s agent name or id in the telephony system, so their calls are matched to them.';
create unique index staff_telephony_ref_idx on crm.staff (lower(telephony_agent_ref)) where telephony_agent_ref is not null and deleted_at is null;

alter table crm.call
  add column status text not null default 'answered' check (status in ('answered', 'missed', 'not_answered', 'failed')),
  add column party_hash text,
  add column party_masked text,
  add column dialled_number text,
  add column agent_ref text,
  add column queue text,
  add column answered_at timestamptz,
  add column ended_at timestamptz,
  add column wait_seconds int,
  add column recording_path text,
  add column match_status text not null default 'matched' check (match_status in ('matched', 'several', 'new_lead', 'none')),
  add column import_batch_id uuid references crm.import_batch (id),
  add column returned_by_call_id uuid references crm.call (id);
comment on column crm.call.party_hash is 'SHA-256 of the other party''s mobile number. Lets a later call to the same number close a missed call without storing the number here.';
comment on column crm.call.match_status is 'matched: one person had this number. several: more than one, the most recently active was chosen. new_lead: nobody had it, a lead was made. none: an outgoing call to a number not on record.';
create unique index call_provider_id_idx on crm.call (provider, provider_call_id) where provider_call_id is not null;
create index call_party_idx on crm.call (party_hash, started_at desc);
create index call_staff_idx on crm.call (staff_id, started_at desc);
create index call_batch_idx on crm.call (import_batch_id);
create index call_returned_by_idx on crm.call (returned_by_call_id);

alter table crm.import_batch drop constraint import_batch_kind_check;
alter table crm.import_batch add constraint import_batch_kind_check check (kind in ('lead', 'call'));
alter table crm.import_batch alter column source_id drop not null;

insert into crm.permission (code, name, permission_group, display_order) values
  ('call.view_all', 'See every agent''s calls', 'general', 22),
  ('call.import', 'Upload the call log', 'general', 23)
on conflict (code) do nothing;
insert into crm.role_permission (role_id, permission_id)
select r.id, p.id from crm.role r, crm.permission p
where ((p.code = 'call.view_all' and r.code in ('cmd', 'unit_head', 'marketing_head', 'call_centre_head', 'app_admin'))
    or (p.code = 'call.import' and r.code in ('call_centre_head', 'unit_head', 'app_admin')))
  and not exists (select 1 from crm.role_permission x where x.role_id = r.id and x.permission_id = p.id);

-- Agents see their own calls and the calls on leads they hold. The call centre head, unit heads and group roles see all.
drop policy call_read on crm.call;
create policy call_read on crm.call for select to authenticated using (
  crm_private.can('call.view_all', centre_id)
  or (crm_private.can('lead.view', centre_id) and (
        staff_id = (select crm_private.current_staff_id())
        or exists (select 1 from crm.lead l where l.id = call.lead_id and l.owner_staff_id = (select crm_private.current_staff_id())))));
drop policy import_batch_read on crm.import_batch;
create policy import_batch_read on crm.import_batch for select to authenticated using (
  (kind = 'lead' and crm_private.can('lead.import', centre_id)) or (kind = 'call' and crm_private.can('call.import', centre_id)));

insert into crm.sla_policy (code, name, target_minutes, warn_percent)
values ('MISSED_CALL_15', 'Missed call: call back', 15, 60)
on conflict (code) do nothing;
insert into crm.sla_escalation_level (sla_policy_id, level, after_minutes, to_role_id)
select sp.id, x.level, x.after, r.id
from crm.sla_policy sp, (values (1, 15, 'call_centre_head'), (2, 60, 'unit_head')) x(level, after, role_code) join crm.role r on r.code = x.role_code
where sp.code = 'MISSED_CALL_15'
on conflict (sla_policy_id, level) do nothing;
insert into crm.task_type (code, name, owner_role_id, sla_policy_id)
select 'MISSED_CALLBACK', 'Call back a missed call', r.id, sp.id from crm.role r, crm.sla_policy sp
where r.code = 'call_centre_agent' and sp.code = 'MISSED_CALL_15'
on conflict (code) do nothing;

insert into crm.connector_status (connector, name, is_stub)
values ('telephony', 'Telephony (DialShree): call log uploads', true)
on conflict (connector) do nothing;

create function crm_private.call_import_start(p jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_centre uuid := nullif(p ->> 'centre_id', '')::uuid; v_id uuid;
begin
  if v_centre is null or not crm_private.can('call.import', v_centre) then
    raise exception 'You are not allowed to upload the call log for this centre' using errcode = 'insufficient_privilege';
  end if;
  if coalesce((p ->> 'rows_total')::int, 0) not between 1 and 20000 then
    raise exception 'A file can hold up to 20,000 calls' using errcode = 'check_violation';
  end if;
  insert into crm.import_batch (centre_id, kind, file_name, file_hash, rows_total, is_training, created_by)
  values (v_centre, 'call', left(coalesce(nullif(btrim(p ->> 'file_name'), ''), 'call log'), 200), left(p ->> 'file_hash', 64),
          (p ->> 'rows_total')::int, coalesce((p ->> 'is_training')::boolean, false), crm_private.current_staff_id())
  returning id into v_id;
  return v_id;
end $$;

-- One chunk of a call log. Each row: row_no, call_id, direction (in|out), status (answered|missed|not_answered|failed),
-- mobile, dialled, agent, queue, started_at, answered_at, ended_at, duration, wait.
-- Calls must be sent oldest first, so that a later call can close an earlier missed one.
create function crm_private.call_import(p_batch uuid, p_rows jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare b crm.import_batch; r jsonb; v_mobile text; v_hash text; v_person uuid; v_lead uuid; v_several boolean; v_staff uuid; v_call uuid;
  v_match text; v_res jsonb; v_dir text; v_status text; v_start timestamptz; v_h1 text; v_centre uuid; v_tt uuid; t record;
  n_new int := 0; n_seen int := 0; n_bad int := 0; n_leads int := 0; v_problems jsonb := '[]'::jsonb;
begin
  select * into b from crm.import_batch where id = p_batch and kind = 'call' and deleted_at is null for update;
  if b.id is null or not crm_private.can('call.import', b.centre_id) or b.created_by is distinct from crm_private.current_staff_id() then
    raise exception 'Upload not found' using errcode = 'insufficient_privilege';
  end if;
  if b.finished_at is not null then
    raise exception 'This upload is already finished';
  end if;
  if jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) > 500 then
    raise exception 'Too many rows in one go';
  end if;
  select id into v_tt from crm.task_type where code = 'MISSED_CALLBACK' and active and deleted_at is null;
  for r in select * from jsonb_array_elements(p_rows) loop
    begin
      if nullif(r ->> 'call_id', '') is null then
        raise exception 'No call id' using errcode = 'check_violation';
      end if;
      if exists (select 1 from crm.call where provider = 'dialshree' and provider_call_id = r ->> 'call_id') then
        n_seen := n_seen + 1;
        continue;
      end if;
      v_dir := r ->> 'direction'; v_status := r ->> 'status'; v_start := (r ->> 'started_at')::timestamptz;
      if v_dir not in ('in', 'out') or v_status not in ('answered', 'missed', 'not_answered', 'failed') or v_start is null then
        raise exception 'Direction, status or time could not be read' using errcode = 'check_violation';
      end if;
      if v_start > now() + interval '1 day' or v_start < now() - interval '2 years' then
        raise exception 'The call time is in the future or more than 2 years old' using errcode = 'check_violation';
      end if;
      perform crm_private.ensure_event_partition(v_start::date);
      v_mobile := crm_private.normalise_mobile(r ->> 'mobile');
      v_hash := case when v_mobile is not null then encode(extensions.digest(v_mobile, 'sha256'), 'hex') end;
      v_person := null; v_lead := null; v_several := false; v_centre := b.centre_id; v_match := 'none';
      select s.id into v_staff from crm.staff s
      where s.deleted_at is null and nullif(btrim(r ->> 'agent'), '') is not null and lower(s.telephony_agent_ref) = lower(btrim(r ->> 'agent'));

      if v_mobile is not null then
        select pe.id, count(*) over () > 1 into v_person, v_several
        from crm.person pe join crm.person_contact c on c.person_id = pe.id
        where c.kind = 'mobile' and c.value = v_mobile and c.deleted_at is null and pe.deleted_at is null and pe.merged_into_id is null
        order by exists (select 1 from crm.lead l where l.person_id = pe.id and l.closed_at is null and l.deleted_at is null) desc,
                 pe.updated_at desc
        limit 1;
        if v_person is not null then
          v_match := case when v_several then 'several' else 'matched' end;
          select l.id, l.centre_id into v_lead, v_centre from crm.lead l
          where l.person_id = v_person and l.deleted_at is null order by (l.closed_at is null) desc, l.created_at desc limit 1;
          v_centre := coalesce(v_centre, b.centre_id);
        elsif v_dir = 'in' then
          -- Nobody has this number: an incoming call makes a lead.
          v_res := crm_private.lead_intake(jsonb_build_object(
            'full_name', 'Caller ' || right(v_mobile, 4), 'mobile', v_mobile, 'centre_id', b.centre_id,
            'source_code', case when v_status = 'answered' then 'INBOUND_CALL' else 'MISSED_CALL' end, 'kind', 'call',
            'entry_point', 'lead:call', 'is_training', b.is_training, 'idempotency_key', 'call:' || (r ->> 'call_id'),
            'raw', jsonb_build_object('import_batch_id', b.id, 'call_id', r ->> 'call_id')));
          v_person := (v_res ->> 'person_id')::uuid; v_lead := (v_res ->> 'lead_id')::uuid; v_match := 'new_lead'; n_leads := n_leads + 1;
        end if;
      end if;

      insert into crm.call (centre_id, person_id, lead_id, staff_id, direction, started_at, duration_seconds, disposition_code, provider,
                            provider_call_id, status, party_hash, party_masked, dialled_number, agent_ref, queue, answered_at, ended_at,
                            wait_seconds, match_status, import_batch_id)
      values (v_centre, v_person, v_lead, v_staff, v_dir, v_start, nullif(r ->> 'duration', '')::int,
              case v_status when 'answered' then 'spoke' when 'missed' then 'missed' else 'no_answer' end, 'dialshree', r ->> 'call_id', v_status,
              v_hash, case when v_mobile is not null then 'XXXXXX' || right(v_mobile, 4) end, left(r ->> 'dialled', 20), left(r ->> 'agent', 80),
              left(r ->> 'queue', 80), nullif(r ->> 'answered_at', '')::timestamptz, nullif(r ->> 'ended_at', '')::timestamptz,
              nullif(r ->> 'wait', '')::int, v_match, b.id)
      returning id into v_call;
      n_new := n_new + 1;
      if v_person is not null then
        select health1_id into v_h1 from crm.person where id = v_person;
      else
        v_h1 := null;
      end if;
      perform crm_private.write_event(case when v_dir = 'in' and v_status = 'missed' then 'call.missed' else 'call.ended' end, v_centre, 'call', v_call,
        jsonb_build_object('call_id', v_call, 'direction', v_dir, 'status', v_status, 'lead_id', v_lead, 'match_status', v_match),
        v_person, v_h1, 'call:dialshree:' || (r ->> 'call_id'), null, null, 'connector', 'connector', null, null, null, null, v_start);

      if v_status = 'answered' then
        -- A connected call returns every earlier missed call from this number and closes its call-back task.
        update crm.call set returned_by_call_id = v_call
        where party_hash = v_hash and direction = 'in' and status = 'missed' and returned_by_call_id is null and started_at < v_start;
        if v_person is not null then
          for t in select k.id from crm.task k join crm.task_type tt on tt.id = k.task_type_id
                   where tt.code = 'MISSED_CALLBACK' and k.status = 'open' and k.person_id = v_person loop
            perform crm_private.finish_task(t.id, 'done', 'A later call connected', 'engine', null, null);
          end loop;
        end if;
        if v_lead is not null then
          update crm.lead set first_response_at = coalesce(first_response_at, greatest(v_start, created_at)),
            contacted_at = coalesce(contacted_at, greatest(v_start, created_at))
          where id = v_lead and closed_at is null and contacted_at is null;
          if found then
            perform crm_private.write_event('lead.contacted', v_centre, 'lead', v_lead,
              jsonb_build_object('lead_id', v_lead, 'call_id', v_call), v_person, v_h1, null, null, null, 'connector', 'connector');
          end if;
        end if;
      elsif v_dir = 'in' and v_status = 'missed' and v_person is not null and v_match <> 'new_lead' and v_tt is not null
            and not exists (select 1 from crm.task k where k.task_type_id = v_tt and k.status = 'open' and k.person_id = v_person) then
        -- A missed call from someone we know: one call-back task. (A new lead already has its own call task.)
        perform crm_private.create_task(v_tt, v_centre, v_person, null, case when v_lead is not null then 'lead' else 'person' end,
                                        coalesce(v_lead, v_person), null, null);
      end if;
    exception when others then
      n_bad := n_bad + 1;
      if jsonb_array_length(v_problems) < 100 then
        v_problems := v_problems || jsonb_build_object('row', r ->> 'row_no', 'why', left(sqlerrm, 120));
      end if;
    end;
  end loop;
  update crm.import_batch set rows_new = rows_new + n_new, rows_seen_before = rows_seen_before + n_seen, rows_refused = rows_refused + n_bad,
    rows_repeat = rows_repeat + n_leads,
    problems = case when jsonb_array_length(problems) < 100 then problems || v_problems else problems end,
    finished_at = case when rows_new + rows_seen_before + rows_refused + n_new + n_seen + n_bad >= rows_total then now() end
  where id = b.id;
  update crm.connector_status set last_success_at = now(), last_error = null where connector = 'telephony';
  return jsonb_build_object('new', n_new, 'seen_before', n_seen, 'refused', n_bad, 'leads_made', n_leads);
end $$;

create function crm.call_import_start(p jsonb) returns uuid
language sql set search_path = '' as $$ select crm_private.call_import_start(p) $$;
create function crm.call_import(p_batch uuid, p_rows jsonb) returns jsonb
language sql set search_path = '' as $$ select crm_private.call_import(p_batch, p_rows) $$;

create view crm.call_live with (security_invoker = true) as
  select c.id, c.centre_id, ce.name as centre_name, c.person_id, p.full_name, p.health1_id, c.lead_id, c.staff_id, s.full_name as staff_name,
    c.agent_ref, c.direction, c.status, c.disposition_code, c.started_at, c.duration_seconds, c.wait_seconds, c.queue, c.party_masked,
    c.match_status, c.provider, c.note, c.returned_by_call_id, (c.recording_path is not null) as has_recording, c.import_batch_id,
    (c.direction = 'in' and c.status = 'missed' and c.returned_by_call_id is null) as waiting_for_call_back
  from crm.call c
  join crm.centre ce on ce.id = c.centre_id
  left join crm.person p on p.id = c.person_id
  left join crm.staff s on s.id = c.staff_id
  where c.deleted_at is null;

revoke execute on function crm_private.call_import_start(jsonb), crm_private.call_import(uuid, jsonb), crm.call_import_start(jsonb), crm.call_import(uuid, jsonb) from public, anon;
grant execute on function crm_private.call_import_start(jsonb), crm_private.call_import(uuid, jsonb), crm.call_import_start(jsonb), crm.call_import(uuid, jsonb) to authenticated, service_role;
