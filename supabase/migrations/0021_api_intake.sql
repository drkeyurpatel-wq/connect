-- Phase 1, slice 2: API keys, POST /api/v1/leads, raw storage of every delivery, retries with back-off.
-- Touches nothing in public.
-- Rollback: select cron.unschedule('crm-webhook-retry'); drop the functions below; drop table crm_private.api_key.

create table crm_private.api_key (
  id uuid primary key default gen_random_uuid(),
  name text not null unique check (name ~ '^[a-z0-9][a-z0-9_-]{1,39}$'),
  key_prefix text not null,
  key_hash text not null unique,
  scopes text[] not null,
  centre_id uuid references crm.centre (id),
  active boolean not null default true,
  last_used_at timestamptz,
  created_by uuid references crm.staff (id),
  created_at timestamptz not null default now(),
  revoked_at timestamptz
);
comment on table crm_private.api_key is 'One key per integration. Only a hash of the key is stored; the key itself is shown once, when it is made.';
alter table crm_private.api_key enable row level security;
revoke all on crm_private.api_key from public, anon, authenticated;
create policy api_key_no_direct_access on crm_private.api_key for all to authenticated, anon using (false) with check (false);

create function crm_private.api_key_create(p_name text, p_scopes text[], p_centre uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_raw text := 'h1c_live_' || encode(extensions.gen_random_bytes(24), 'hex'); v_id uuid;
begin
  if not crm_private.can('masters.manage', p_centre) then
    raise exception 'You are not allowed to make API keys' using errcode = 'insufficient_privilege';
  end if;
  if p_scopes is null or cardinality(p_scopes) = 0 or not (p_scopes <@ array['leads:write', 'leads:read', 'events:read']) then
    raise exception 'Pick what this key may do' using errcode = 'check_violation';
  end if;
  insert into crm_private.api_key (name, key_prefix, key_hash, scopes, centre_id, created_by)
  values (lower(btrim(p_name)), left(v_raw, 14), encode(extensions.digest(v_raw, 'sha256'), 'hex'), p_scopes, p_centre, crm_private.current_staff_id())
  returning id into v_id;
  insert into crm.audit_log (centre_id, actor_staff_id, actor_auth_uid, action, table_name, row_id, diff)
  values (p_centre, crm_private.current_staff_id(), (select auth.uid()), 'create', 'api_key', v_id,
          jsonb_build_object('name', lower(btrim(p_name)), 'scopes', p_scopes));
  return jsonb_build_object('id', v_id, 'key', v_raw);
end $$;

create function crm_private.api_key_revoke(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_k crm_private.api_key;
begin
  select * into v_k from crm_private.api_key where id = p_id;
  if v_k.id is null then
    raise exception 'Key not found';
  end if;
  if not crm_private.can('masters.manage', v_k.centre_id) then
    raise exception 'You are not allowed to switch off API keys' using errcode = 'insufficient_privilege';
  end if;
  update crm_private.api_key set active = false, revoked_at = now() where id = p_id and active;
  insert into crm.audit_log (centre_id, actor_staff_id, actor_auth_uid, action, table_name, row_id, diff)
  values (v_k.centre_id, crm_private.current_staff_id(), (select auth.uid()), 'update', 'api_key', p_id, jsonb_build_object('active', false));
end $$;

create function crm_private.api_key_list()
returns table (id uuid, name text, key_prefix text, scopes text[], centre_name text, active boolean, last_used_at timestamptz, created_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select k.id, k.name, k.key_prefix, k.scopes, c.name, k.active, k.last_used_at, k.created_at
  from crm_private.api_key k left join crm.centre c on c.id = k.centre_id
  where crm_private.can_any('masters.manage')
  order by k.active desc, k.created_at desc
$$;

-- Returns the key's row when the key is live and holds the scope; nothing otherwise.
create function crm_private.api_key_check(p_key text, p_scope text) returns crm_private.api_key
language plpgsql security definer set search_path = '' as $$
declare v_k crm_private.api_key;
begin
  update crm_private.api_key set last_used_at = now()
  where key_hash = encode(extensions.digest(coalesce(p_key, ''), 'sha256'), 'hex') and active and p_scope = any (scopes)
  returning * into v_k;
  return v_k;
end $$;

-- Runs one stored delivery through lead intake and records how it went.
create function crm_private.inbox_process_lead(p_inbox uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_row crm.webhook_inbox; v_res jsonb; v_gap interval;
begin
  select * into v_row from crm.webhook_inbox where id = p_inbox for update;
  begin
    v_res := crm_private.lead_intake(v_row.raw_body::jsonb);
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

-- POST /api/v1/leads. Checks the key, stores the body raw, then processes it.
create function crm_private.api_lead_intake(p_key text, p jsonb, p_delivery text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_k crm_private.api_key := crm_private.api_key_check(p_key, 'leads:write'); v_body jsonb; v_inbox uuid;
begin
  if v_k.id is null then
    return jsonb_build_object('ok', false, 'status', 401, 'error', 'invalid_key');
  end if;
  v_body := coalesce(p, '{}'::jsonb)
    || jsonb_build_object('entry_point', 'api:' || v_k.name)
    || case when v_k.centre_id is not null then jsonb_build_object('centre_id', v_k.centre_id) else '{}'::jsonb end
    || case when nullif(p_delivery, '') is not null and not (coalesce(p, '{}'::jsonb) ? 'idempotency_key')
            then jsonb_build_object('idempotency_key', v_k.name || ':' || p_delivery) else '{}'::jsonb end;
  insert into crm.webhook_inbox (centre_id, connector, signature_ok, delivery_id, raw_body)
  values (v_k.centre_id, 'api:' || v_k.name, true, nullif(p_delivery, ''), v_body::text)
  on conflict (connector, delivery_id) do nothing
  returning id into v_inbox;
  if v_inbox is null then
    -- The same delivery id was sent before: answer from the lead it made, write nothing new.
    return jsonb_build_object('ok', true, 'status', 200) || crm_private.lead_intake(v_body);
  end if;
  return crm_private.inbox_process_lead(v_inbox);
end $$;

-- Tries failed deliveries again: after 1, 5, 15, 60 and 240 minutes, then leaves them for a person.
create function crm_private.webhook_retry() returns int
language plpgsql security definer set search_path = '' as $$
declare r record; n int := 0;
begin
  for r in select id from crm.webhook_inbox
           where status = 'failed' and next_attempt_at <= now() and connector like 'api:%'
           order by next_attempt_at limit 50 for update skip locked
  loop
    perform crm_private.inbox_process_lead(r.id);
    n := n + 1;
  end loop;
  return n;
end $$;

create function crm.api_key_create(p_name text, p_scopes text[], p_centre uuid default null) returns jsonb
language sql set search_path = '' as $$ select crm_private.api_key_create(p_name, p_scopes, p_centre) $$;
create function crm.api_key_revoke(p_id uuid) returns void
language sql set search_path = '' as $$ select crm_private.api_key_revoke(p_id) $$;
create function crm.api_key_list()
returns table (id uuid, name text, key_prefix text, scopes text[], centre_name text, active boolean, last_used_at timestamptz, created_at timestamptz)
language sql stable set search_path = '' as $$ select * from crm_private.api_key_list() $$;
create function crm.api_lead_intake(p_key text, p jsonb, p_delivery text default null) returns jsonb
language sql set search_path = '' as $$ select crm_private.api_lead_intake(p_key, p, p_delivery) $$;

revoke execute on all functions in schema crm_private from public, anon;
revoke execute on all functions in schema crm from public, anon;
grant execute on all functions in schema crm to authenticated, service_role;
grant execute on function crm_private.api_key_create(text, text[], uuid), crm_private.api_key_revoke(uuid), crm_private.api_key_list()
  to authenticated, service_role;
-- Open to callers who are not signed in: sign-in, set PIN, and lead intake (which checks its own API key).
grant execute on function crm.staff_sign_in(text, text), crm.staff_set_pin(text, text), crm.api_lead_intake(text, jsonb, text) to anon;
grant execute on function crm_private.staff_sign_in(text, text), crm_private.staff_set_pin(text, text),
  crm_private.api_lead_intake(text, jsonb, text) to anon, authenticated, service_role;

select cron.schedule('crm-webhook-retry', '* * * * *', 'select crm_private.webhook_retry()');
