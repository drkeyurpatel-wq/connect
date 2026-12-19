-- Phase 1, slice 5: Meta and Google lead-form webhooks. The route checks the provider's signature, then hands the
-- raw body here to be stored before anything is processed. Touches nothing in public.
-- Rollback: drop function crm.api_webhook_lead, crm_private.api_webhook_lead; restore inbox_process_lead and webhook_retry
--   from 0021/0025; alter table crm.webhook_inbox drop column lead_payload; delete the two connector_status rows.

alter table crm.webhook_inbox add column lead_payload jsonb;
comment on column crm.webhook_inbox.lead_payload is 'The enquiry worked out from the raw body. Empty when the raw body is already in that form, or when it could not be worked out yet.';

insert into crm.connector_status (connector, name, is_stub) values
  ('meta', 'Meta lead forms (Facebook, Instagram)', true),
  ('google-ads', 'Google Ads lead forms', true)
on conflict (connector) do nothing;

create or replace function crm_private.inbox_process_lead(p_inbox uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_row crm.webhook_inbox; v_res jsonb; v_gap interval;
begin
  select * into v_row from crm.webhook_inbox where id = p_inbox for update;
  begin
    v_res := crm_private.lead_intake(coalesce(v_row.lead_payload, v_row.raw_body::jsonb));
    update crm.webhook_inbox set status = 'processed', processed_at = now(), attempts = attempts + 1, last_error = null, next_attempt_at = null
    where id = p_inbox;
    return jsonb_build_object('ok', true, 'status', case when v_res ? 'already_received' then 200 else 201 end) || v_res;
  exception
    when check_violation or invalid_text_representation or invalid_datetime_format or datetime_field_overflow or not_null_violation then
      update crm.webhook_inbox set status = 'rejected', attempts = attempts + 1, last_error = sqlerrm, next_attempt_at = null where id = p_inbox;
      return jsonb_build_object('ok', false, 'status', 422, 'error', sqlerrm);
    when others then
      v_gap := case v_row.attempts when 0 then interval '1 minute' when 1 then interval '5 minutes' when 2 then interval '15 minutes'
                                   when 3 then interval '60 minutes' else interval '240 minutes' end;
      update crm.webhook_inbox set attempts = attempts + 1, last_error = sqlerrm,
        status = case when attempts + 1 >= 5 then 'review' else 'failed' end,
        next_attempt_at = case when attempts + 1 >= 5 then null else now() + v_gap end
      where id = p_inbox;
      return jsonb_build_object('ok', false, 'status', 500, 'error', 'stored_for_retry');
  end;
end $$;

-- Every failed delivery that carries an enquiry is retried, whichever connector it came from.
create or replace function crm_private.webhook_retry() returns int
language plpgsql security definer set search_path = '' as $$
declare r record; n int := 0;
begin
  for r in select id from crm.webhook_inbox
           where status = 'failed' and next_attempt_at <= now()
           order by next_attempt_at limit 50 for update skip locked
  loop
    perform crm_private.inbox_process_lead(r.id);
    n := n + 1;
  end loop;
  return n;
end $$;

-- Called by the webhook routes after they have checked the provider's signature.
-- p_lead empty means the route could not read the enquiry yet (for example no page token): the row waits for a person.
create function crm_private.api_webhook_lead(
  p_key text, p_connector text, p_delivery text, p_signature_ok boolean, p_headers jsonb, p_raw text, p_lead jsonb, p_note text
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_k crm_private.api_key := crm_private.api_key_check(p_key, 'leads:write'); v_inbox uuid; v_lead jsonb; v_res jsonb;
begin
  if v_k.id is null then
    return jsonb_build_object('ok', false, 'status', 401, 'error', 'invalid_key');
  end if;
  if p_connector not in ('meta', 'google-ads') or nullif(p_delivery, '') is null or p_raw is null or length(p_raw) > 200000 then
    return jsonb_build_object('ok', false, 'status', 422, 'error', 'invalid_delivery');
  end if;
  v_lead := case when p_lead is null then null else p_lead
    || jsonb_build_object('entry_point', 'lead:' || p_connector, 'idempotency_key', p_connector || ':' || p_delivery) end;
  insert into crm.webhook_inbox (connector, signature_ok, delivery_id, headers, raw_body, lead_payload, status, last_error)
  values (p_connector, coalesce(p_signature_ok, false), p_delivery, coalesce(p_headers, '{}'::jsonb), p_raw, v_lead,
          case when not coalesce(p_signature_ok, false) then 'rejected' when v_lead is null then 'review' else 'received' end,
          case when not coalesce(p_signature_ok, false) then 'Signature did not match' when v_lead is null then left(coalesce(p_note, 'The enquiry could not be read'), 300) end)
  on conflict (connector, delivery_id) do nothing
  returning id into v_inbox;
  if v_inbox is null then
    return jsonb_build_object('ok', true, 'status', 200, 'already_received', true);
  end if;
  if not coalesce(p_signature_ok, false) then
    update crm.connector_status set last_failure_at = now(), last_error = 'A delivery came with a signature that did not match' where connector = p_connector;
    return jsonb_build_object('ok', false, 'status', 401, 'error', 'bad_signature');
  end if;
  if v_lead is null then
    update crm.connector_status set last_failure_at = now(), last_error = left(coalesce(p_note, 'The enquiry could not be read'), 300),
      items_waiting = (select count(*) from crm.webhook_inbox where connector = p_connector and status in ('received', 'failed', 'review'))
    where connector = p_connector;
    return jsonb_build_object('ok', true, 'status', 202, 'waiting', true);
  end if;
  v_res := crm_private.inbox_process_lead(v_inbox);
  update crm.connector_status set is_stub = false,
    last_success_at = case when (v_res ->> 'ok')::boolean then now() else last_success_at end,
    last_failure_at = case when (v_res ->> 'ok')::boolean then last_failure_at else now() end,
    last_error = case when (v_res ->> 'ok')::boolean then null else v_res ->> 'error' end,
    items_waiting = (select count(*) from crm.webhook_inbox where connector = p_connector and status in ('received', 'failed', 'review'))
  where connector = p_connector;
  return v_res;
end $$;

create function crm.api_webhook_lead(
  p_key text, p_connector text, p_delivery text, p_signature_ok boolean, p_headers jsonb, p_raw text, p_lead jsonb default null, p_note text default null
) returns jsonb
language sql set search_path = '' as $$ select crm_private.api_webhook_lead(p_key, p_connector, p_delivery, p_signature_ok, p_headers, p_raw, p_lead, p_note) $$;

revoke execute on function crm_private.api_webhook_lead(text, text, text, boolean, jsonb, text, jsonb, text) from public;
revoke execute on function crm.api_webhook_lead(text, text, text, boolean, jsonb, text, jsonb, text) from public;
grant execute on function crm_private.api_webhook_lead(text, text, text, boolean, jsonb, text, jsonb, text) to anon, authenticated, service_role;
grant execute on function crm.api_webhook_lead(text, text, text, boolean, jsonb, text, jsonb, text) to anon, authenticated, service_role;
