-- Phase 1, slice 4: enquiries from the Health1 website become leads.
-- The website keeps writing to its own tables in public. This only READS them, once a minute, and changes nothing there.
-- Rollback: select cron.unschedule('crm-website-pull'); drop function crm_private.website_pull(), crm_private.website_take(text, jsonb),
--   crm_private.website_lead_payload(text, jsonb); drop table crm_private.website_pull_state; restore webhook_retry from 0021.

create table crm_private.website_pull_state (
  source_table text primary key check (source_table in ('appointments', 'contact_messages', 'second_opinion_requests', 'chatbot_leads')),
  last_created_at timestamptz not null default now(),
  last_run_at timestamptz,
  rows_taken bigint not null default 0
);
comment on table crm_private.website_pull_state is 'How far the website pull has read each website table. Starts at the moment this was installed; older rows are not imported.';
alter table crm_private.website_pull_state enable row level security;
create policy website_pull_state_none on crm_private.website_pull_state for all to public using (false) with check (false);
insert into crm_private.website_pull_state (source_table)
values ('appointments'), ('contact_messages'), ('second_opinion_requests'), ('chatbot_leads');

insert into crm.connector_status (connector, name, is_stub)
values ('website', 'Health1 website forms and chat', false)
on conflict (connector) do update set is_stub = false, name = excluded.name;

-- Turns one website row into the body that lead intake understands.
create function crm_private.website_lead_payload(p_table text, r jsonb) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_name text := nullif(btrim(coalesce(r ->> 'patient_name', r ->> 'name', '')), '');
  v_branch text := nullif(btrim(coalesce(r ->> 'branch', r ->> 'branch_preference', '')), '');
  v_dept text := nullif(btrim(coalesce(r ->> 'department', r ->> 'preferred_specialist', '')), '');
  v_centre uuid; v_spec uuid; v_concern text;
begin
  if v_branch is not null then
    select c.id into v_centre from crm.centre c
    where c.deleted_at is null and c.active
      and (c.code = upper(regexp_replace(v_branch, '[^A-Za-z]', '', 'g')) or c.name ilike '%' || v_branch || '%' or c.city ilike v_branch)
    order by c.display_order limit 1;
  end if;
  if v_dept is not null then
    select s.id into v_spec from crm.speciality s
    where s.deleted_at is null and s.active
      and (s.name ilike v_dept or s.code = lower(regexp_replace(v_dept, '\s+', '_', 'g')) or s.name ilike v_dept || '%' or s.name ilike '%' || v_dept || '%')
    order by (s.name ilike v_dept) desc, (s.name ilike v_dept || '%') desc, s.name limit 1;
  end if;
  v_concern := case p_table
    when 'appointments' then concat_ws('. ', 'Asked for an appointment on the website',
      'Department: ' || v_dept, 'Doctor: ' || nullif(btrim(r ->> 'doctor_name'), ''),
      'Wants: ' || nullif(concat_ws(' ', r ->> 'preferred_date', r ->> 'preferred_time'), ''),
      case when (r ->> 'is_existing_patient')::boolean then 'Says they are an existing patient' end,
      nullif(btrim(r ->> 'notes'), ''))
    when 'contact_messages' then concat_ws('. ', 'Website contact form', nullif(btrim(r ->> 'message'), ''))
    when 'second_opinion_requests' then concat_ws('. ', 'Second opinion request',
      nullif(btrim(r ->> 'condition_summary'), ''), 'Diagnosis told: ' || nullif(btrim(r ->> 'existing_diagnosis'), ''),
      'Specialist wanted: ' || v_dept)
    else concat_ws('. ', 'Website chat', 'Asked about: ' || nullif(btrim(r ->> 'intent'), ''), nullif(btrim(r ->> 'message'), ''))
  end;
  return jsonb_strip_nulls(jsonb_build_object(
    'full_name', coalesce(case when length(v_name) >= 2 then v_name end, 'Website visitor'),
    'mobile', r ->> 'phone',
    'centre_id', v_centre, 'speciality_id', v_spec,
    'source_code', case when p_table = 'chatbot_leads' then 'WEBSITE_CHAT' else 'WEBSITE' end,
    'kind', case when p_table = 'chatbot_leads' then 'message' else 'form' end,
    'concern', left(v_concern, 300),
    'landing_page_url', r ->> 'page_url',
    'entry_point', 'lead:website',
    'idempotency_key', 'website:' || p_table || ':' || (r ->> 'id'),
    'raw', jsonb_build_object('website_table', p_table, 'website_id', r ->> 'id')));
end $$;

-- Stores one website row raw, then makes or updates the lead. Safe to call twice for the same row.
create function crm_private.website_take(p_table text, r jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_inbox uuid; v_delivery text := p_table || ':' || (r ->> 'id');
begin
  insert into crm.webhook_inbox (connector, signature_ok, delivery_id, headers, raw_body)
  values ('website', true, v_delivery, jsonb_build_object('website_table', p_table), crm_private.website_lead_payload(p_table, r)::text)
  on conflict (connector, delivery_id) do nothing
  returning id into v_inbox;
  if v_inbox is null then
    return jsonb_build_object('ok', true, 'already_received', true);
  end if;
  return crm_private.inbox_process_lead(v_inbox);
end $$;

-- Reads website rows newer than the last one taken. Runs every minute.
create function crm_private.website_pull() returns int
language plpgsql security definer set search_path = '' as $$
declare st record; r record; n int := 0; k int; v_last timestamptz;
begin
  for st in select * from crm_private.website_pull_state order by source_table for update skip locked loop
    v_last := st.last_created_at; k := 0;
    for r in execute format(
      'select to_jsonb(t) as j, t.created_at from public.%I t where t.created_at > $1 and t.created_at <= now() - interval ''5 seconds'' order by t.created_at, t.id limit 200',
      st.source_table) using st.last_created_at
    loop
      perform crm_private.website_take(st.source_table, r.j);
      v_last := r.created_at; n := n + 1; k := k + 1;
    end loop;
    update crm_private.website_pull_state
    set last_created_at = v_last, last_run_at = now(), rows_taken = rows_taken + k
    where source_table = st.source_table;
  end loop;
  update crm.connector_status set last_success_at = now(), last_error = null,
    items_waiting = (select count(*) from crm.webhook_inbox where connector = 'website' and status in ('received', 'failed', 'review'))
  where connector = 'website';
  return n;
exception when others then
  update crm.connector_status set last_failure_at = now(), last_error = left(sqlerrm, 300) where connector = 'website';
  return -1;
end $$;

-- Failed website rows are retried on the same clock as API deliveries.
create or replace function crm_private.webhook_retry() returns int
language plpgsql security definer set search_path = '' as $$
declare r record; n int := 0;
begin
  for r in select id from crm.webhook_inbox
           where status = 'failed' and next_attempt_at <= now() and (connector like 'api:%' or connector = 'website')
           order by next_attempt_at limit 50 for update skip locked
  loop
    perform crm_private.inbox_process_lead(r.id);
    n := n + 1;
  end loop;
  return n;
end $$;

revoke execute on function crm_private.website_lead_payload(text, jsonb), crm_private.website_take(text, jsonb), crm_private.website_pull()
  from public, anon, authenticated;
grant execute on function crm_private.website_pull() to service_role;

select cron.schedule('crm-website-pull', '* * * * *', 'select crm_private.website_pull()');
