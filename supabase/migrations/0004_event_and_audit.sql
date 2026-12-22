-- Phase 0, slice 2: the event log (append-only, one partition a month) and the audit log.
-- Touches nothing in public.
-- Rollback: drop table crm.event cascade; drop table crm.audit_log cascade; drop table crm_private.event_key;
--           then drop the crm_private functions created below.

-- ---------------------------------------------------------------- event log

create table crm.event (
  id uuid not null default gen_random_uuid(),
  name text not null check (name ~ '^[a-z0-9_]+(\.[a-z0-9_]+)+$'),
  version int not null default 1,
  occurred_at timestamptz not null default now(),
  recorded_at timestamptz not null default now(),
  centre_id uuid not null references crm.centre (id),
  person_id uuid,
  health1_id text,
  speciality_id uuid references crm.speciality (id),
  consultant_id uuid references crm.consultant (id),
  subject_type text not null,
  subject_id uuid not null,
  actor_type text not null check (actor_type in ('staff', 'patient', 'connector', 'engine', 'api')),
  actor_id uuid,
  source text not null,
  correlation_id uuid not null,
  causation_id uuid,
  idempotency_key text not null,
  is_override boolean not null default false,
  override_reason text,
  payload jsonb not null default '{}'::jsonb,
  primary key (id, occurred_at),
  check (not is_override or nullif(btrim(override_reason), '') is not null)
) partition by range (occurred_at);
comment on table crm.event is 'System event log. Append-only. Not related to conferences, which live in programme_* tables.';

create index event_person_idx on crm.event (person_id, occurred_at desc);
create index event_subject_idx on crm.event (subject_type, subject_id, occurred_at desc);
create index event_name_idx on crm.event (name, occurred_at desc);
create index event_centre_idx on crm.event (centre_id, occurred_at desc);
create index event_correlation_idx on crm.event (correlation_id);

alter table crm.event enable row level security;
revoke insert, update, delete on crm.event from authenticated;
create policy event_read on crm.event for select to authenticated using (crm_private.sees_centre(centre_id));

-- One row per idempotency key, so the same event sent twice is written once.
create table crm_private.event_key (
  idempotency_key text primary key,
  event_id uuid not null,
  recorded_at timestamptz not null default now()
);
alter table crm_private.event_key enable row level security;
revoke all on crm_private.event_key from public, anon, authenticated;

create function crm_private.block_change() returns trigger
language plpgsql set search_path = '' as $$
begin
  raise exception '% is append-only', tg_table_name using errcode = 'insufficient_privilege';
end $$;

create trigger event_append_only before update or delete on crm.event
  for each row execute function crm_private.block_change();

-- Makes the partition for the month that holds p_month, with the same protection as the parent.
create function crm_private.ensure_event_partition(p_month date) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_from date := date_trunc('month', p_month)::date;
  v_to date := (date_trunc('month', p_month) + interval '1 month')::date;
  v_name text := 'event_' || to_char(v_from, 'YYYY_MM');
begin
  if to_regclass('crm.' || v_name) is not null then
    return;
  end if;
  execute format('create table crm.%I partition of crm.event for values from (%L) to (%L)', v_name, v_from, v_to);
  execute format('alter table crm.%I enable row level security', v_name);
  execute format('revoke insert, update, delete on crm.%I from authenticated', v_name);
  execute format('create policy %I on crm.%I for select to authenticated using (crm_private.sees_centre(centre_id))',
                 v_name || '_read', v_name);
end $$;

do $$
begin
  for i in 0..12 loop
    perform crm_private.ensure_event_partition((date '2026-12-01' + make_interval(months => i))::date);
  end loop;
end $$;

-- The one way an event is written. Returns the event id; a repeated key returns the first event's id.
create function crm_private.write_event(
  p_name text,
  p_centre_id uuid,
  p_subject_type text,
  p_subject_id uuid,
  p_payload jsonb default '{}'::jsonb,
  p_person_id uuid default null,
  p_health1_id text default null,
  p_idempotency_key text default null,
  p_correlation_id uuid default null,
  p_causation_id uuid default null,
  p_source text default 'screen',
  p_actor_type text default null,
  p_actor_id uuid default null,
  p_speciality_id uuid default null,
  p_consultant_id uuid default null,
  p_override_reason text default null,
  p_occurred_at timestamptz default now()
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid := gen_random_uuid();
  v_key text := coalesce(p_idempotency_key, v_id::text);
  v_staff uuid := crm_private.current_staff_id();
  v_existing uuid;
begin
  insert into crm_private.event_key (idempotency_key, event_id) values (v_key, v_id)
  on conflict (idempotency_key) do nothing;
  if not found then
    select event_id into v_existing from crm_private.event_key where idempotency_key = v_key;
    return v_existing;
  end if;

  perform crm_private.ensure_event_partition(p_occurred_at::date);

  insert into crm.event (id, name, occurred_at, centre_id, person_id, health1_id, speciality_id, consultant_id,
                         subject_type, subject_id, actor_type, actor_id, source, correlation_id, causation_id,
                         idempotency_key, is_override, override_reason, payload)
  values (v_id, p_name, p_occurred_at, p_centre_id, p_person_id, p_health1_id, p_speciality_id, p_consultant_id,
          p_subject_type, p_subject_id,
          coalesce(p_actor_type, case when v_staff is not null then 'staff' else 'engine' end),
          coalesce(p_actor_id, v_staff),
          p_source, coalesce(p_correlation_id, v_id), p_causation_id,
          v_key, p_override_reason is not null, p_override_reason, coalesce(p_payload, '{}'::jsonb));
  return v_id;
end $$;

-- ---------------------------------------------------------------- audit log

create table crm.audit_log (
  id uuid primary key default gen_random_uuid(),
  centre_id uuid references crm.centre (id),
  occurred_at timestamptz not null default now(),
  actor_staff_id uuid references crm.staff (id),
  actor_auth_uid uuid,
  action text not null check (action in ('read', 'create', 'update', 'export', 'message', 'sign_in', 'sign_out')),
  table_name text not null,
  row_id uuid,
  person_id uuid,
  diff jsonb,
  ip_address inet,
  user_agent text,
  device_id text
);
create index audit_log_person_idx on crm.audit_log (person_id, occurred_at desc);
create index audit_log_actor_idx on crm.audit_log (actor_staff_id, occurred_at desc);
create index audit_log_centre_idx on crm.audit_log (centre_id, occurred_at desc);
create index audit_log_row_idx on crm.audit_log (table_name, row_id);

alter table crm.audit_log enable row level security;
revoke insert, update, delete on crm.audit_log from authenticated;
create policy audit_log_read on crm.audit_log for select to authenticated using (crm_private.can('audit.view', centre_id));
create trigger audit_log_append_only before update or delete on crm.audit_log
  for each row execute function crm_private.block_change();

-- Writes one audit row for every insert and update on a crm table.
create function crm_private.audit_row() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_new jsonb := to_jsonb(new);
  v_diff jsonb;
begin
  if tg_op = 'INSERT' then
    v_diff := v_new;
  else
    select jsonb_object_agg(n.key, jsonb_build_object('from', o.value, 'to', n.value)) into v_diff
    from jsonb_each(v_new) n
    join jsonb_each(to_jsonb(old)) o on o.key = n.key
    where n.value is distinct from o.value and n.key <> 'updated_at';
    if v_diff is null then
      return new;
    end if;
  end if;
  insert into crm.audit_log (centre_id, actor_staff_id, actor_auth_uid, action, table_name, row_id, person_id, diff)
  values (
    case when tg_table_name = 'centre' then (v_new ->> 'id')::uuid else (v_new ->> 'centre_id')::uuid end,
    crm_private.current_staff_id(),
    (select auth.uid()),
    case when tg_op = 'INSERT' then 'create' else 'update' end,
    tg_table_name,
    (v_new ->> 'id')::uuid,
    case when tg_table_name = 'person' then (v_new ->> 'id')::uuid else (v_new ->> 'person_id')::uuid end,
    v_diff
  );
  return new;
end $$;

-- Adds the audit trigger to every crm table that lacks it. Run again after new tables are made.
create function crm_private.attach_audit() returns void
language plpgsql security definer set search_path = '' as $$
declare r record;
begin
  for r in
    select c.oid, c.relname from pg_catalog.pg_class c
    join pg_catalog.pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'crm' and c.relkind = 'r' and not c.relispartition
      and c.relname not in ('audit_log')
      and not exists (select 1 from pg_catalog.pg_trigger t where t.tgrelid = c.oid and t.tgname = c.relname || '_audit')
  loop
    execute format('create trigger %I after insert or update on crm.%I for each row execute function crm_private.audit_row()',
                   r.relname || '_audit', r.relname);
  end loop;
end $$;

select crm_private.attach_audit();

-- Staff may add read and export entries for themselves; everything else is written by the trigger.
grant insert on crm.audit_log to authenticated;
create policy audit_log_add on crm.audit_log for insert to authenticated
  with check (actor_staff_id = (select crm_private.current_staff_id()) and action in ('read', 'export'));

-- Records that a member of staff looked at patient data. Called by server code on every read.
create function crm.log_read(p_table text, p_row_id uuid, p_person_id uuid, p_centre_id uuid, p_action text default 'read')
returns void
language sql set search_path = '' as $$
  insert into crm.audit_log (centre_id, actor_staff_id, actor_auth_uid, action, table_name, row_id, person_id)
  values (p_centre_id, crm_private.current_staff_id(), (select auth.uid()), p_action, p_table, p_row_id, p_person_id)
$$;

revoke execute on all functions in schema crm_private from public, anon;
revoke execute on function crm.log_read(text, uuid, uuid, uuid, text) from public, anon;
grant execute on function crm.log_read(text, uuid, uuid, uuid, text) to authenticated, service_role;
grant execute on function crm_private.write_event(text, uuid, text, uuid, jsonb, uuid, text, text, uuid, uuid, text, text, uuid, uuid, uuid, text, timestamptz)
  to authenticated, service_role;
grant execute on function crm_private.ensure_event_partition(date) to service_role;
