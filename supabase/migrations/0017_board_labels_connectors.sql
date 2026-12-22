-- Phase 0, slice 10: journey board view, label translations, webhook inbox, connector status.
-- Touches nothing in public.
-- Rollback: drop view crm.journey_board; drop table crm.translation, crm.webhook_inbox, crm.connector_status.

-- ---------------------------------------------------------------- labels in three languages
create table crm.translation (
  id uuid primary key default gen_random_uuid(),
  centre_id uuid references crm.centre (id),
  key text not null unique check (key ~ '^[a-z0-9_.]+$'),
  en text not null,
  gu text,
  hi text,
  reviewed boolean not null default false,
  created_at timestamptz not null default now(),
  created_by uuid references crm.staff (id),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
comment on table crm.translation is 'Screen labels in English, Gujarati and Hindi. A missing Gujarati or Hindi text falls back to English.';
comment on column crm.translation.reviewed is 'True once a native speaker has checked the Gujarati and Hindi text.';

-- ---------------------------------------------------------------- connectors
create table crm.webhook_inbox (
  id uuid primary key default gen_random_uuid(),
  centre_id uuid references crm.centre (id),
  connector text not null,
  received_at timestamptz not null default now(),
  signature_ok boolean not null,
  delivery_id text,
  headers jsonb not null default '{}'::jsonb,
  raw_body text not null,
  status text not null default 'received' check (status in ('received', 'processed', 'failed', 'review', 'rejected')),
  attempts int not null default 0,
  next_attempt_at timestamptz,
  last_error text,
  processed_at timestamptz,
  created_at timestamptz not null default now(),
  created_by uuid references crm.staff (id),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  unique (connector, delivery_id)
);
comment on table crm.webhook_inbox is 'Every inbound webhook, stored raw before it is processed, so nothing is lost in an outage. After 5 failed attempts a row goes to review.';
create index webhook_inbox_queue_idx on crm.webhook_inbox (status, next_attempt_at);

create table crm.connector_status (
  id uuid primary key default gen_random_uuid(),
  centre_id uuid references crm.centre (id),
  connector text not null unique,
  name text not null,
  is_stub boolean not null default true,
  last_success_at timestamptz,
  last_failure_at timestamptz,
  last_error text,
  items_waiting int not null default 0,
  created_at timestamptz not null default now(),
  created_by uuid references crm.staff (id),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
comment on table crm.connector_status is 'One row per outside system: last success, last failure and items waiting, for the admin status tiles.';

do $$
declare t text;
begin
  foreach t in array array['translation', 'webhook_inbox', 'connector_status'] loop
    execute format('create trigger %I before update on crm.%I for each row execute function crm_private.touch_updated_at()', t || '_touch', t);
    execute format('alter table crm.%I enable row level security', t);
  end loop;
end $$;

create policy translation_read on crm.translation for select to authenticated using ((select crm_private.current_staff_id()) is not null);
create policy translation_add on crm.translation for insert to authenticated with check (crm_private.can('masters.manage', centre_id));
create policy translation_change on crm.translation for update to authenticated
  using (crm_private.can('masters.manage', centre_id)) with check (crm_private.can('masters.manage', centre_id));

-- Webhook bodies can hold patient details: only those who manage settings may read them; only the server writes.
revoke insert, update, delete on crm.webhook_inbox, crm.connector_status from authenticated;
create policy webhook_inbox_read on crm.webhook_inbox for select to authenticated using (crm_private.can('masters.manage', centre_id));
create policy connector_status_read on crm.connector_status for select to authenticated using ((select crm_private.current_staff_id()) is not null);
select crm_private.attach_audit();
-- Raw webhook bodies must not be copied into the audit log.
drop trigger if exists webhook_inbox_audit on crm.webhook_inbox;

insert into crm.connector_status (connector, name, is_stub)
values ('hrms', 'HRMS (staff list)', true)
on conflict (connector) do nothing;

insert into crm.translation (key, en, gu, hi) values
  ('nav.my_work', 'My work', 'મારું કામ', 'मेरा काम'),
  ('nav.patients', 'Patients', 'દર્દીઓ', 'मरीज़'),
  ('nav.board', 'Board', 'બોર્ડ', 'बोर्ड'),
  ('nav.settings', 'Settings', 'સેટિંગ્સ', 'सेटिंग्स'),
  ('nav.sign_out', 'Sign out', 'સાઇન આઉટ', 'साइन आउट'),
  ('nav.working_as', 'Working as', 'હાલની ભૂમિકા', 'वर्तमान भूमिका'),
  ('nav.change', 'Change', 'બદલો', 'बदलें'),
  ('home.title', 'My work', 'મારું કામ', 'मेरा काम'),
  ('home.subtitle', 'What is waiting on you, oldest first.', 'તમારા માટે બાકી કામ, સૌથી જૂનું પહેલા.', 'आपके लिए बाकी काम, सबसे पुराना पहले।'),
  ('home.empty', 'Nothing is waiting on you right now.', 'હાલ તમારા માટે કોઈ કામ બાકી નથી.', 'अभी आपके लिए कोई काम बाकी नहीं है।'),
  ('home.late_title', 'Late work sent up to you', 'મોડું થયેલું કામ, તમારી પાસે મોકલાયું', 'देर हुआ काम, आपके पास भेजा गया'),
  ('home.late_subtitle', 'Each one closes only with a note.', 'દરેક નોંધ લખ્યા પછી જ બંધ થશે.', 'हर एक नोट लिखने पर ही बंद होगा।'),
  ('task.done', 'Done', 'થઈ ગયું', 'हो गया'),
  ('task.on_time', 'On time', 'સમયસર', 'समय पर'),
  ('task.due_soon', 'Due soon', 'જલદી બાકી', 'जल्द बाकी'),
  ('task.late', 'Late', 'મોડું', 'देर')
on conflict (key) do nothing;

-- ---------------------------------------------------------------- board
-- One row per open journey, with its stage and the state of its open tasks. Read by the board screen.
create view crm.journey_board with (security_invoker = true) as
  select ji.id, ji.centre_id, ji.journey_definition_id, jd.name as journey_name, jd.is_training,
    ji.stage_id, s.code as stage_code, s.name as stage_name, s.display_order as stage_order,
    ji.stage_entered_at, ji.started_at, ji.person_id, p.full_name, p.health1_id,
    coalesce(t.open_tasks, 0) as open_tasks,
    coalesce(t.worst, 'none') as colour
  from crm.journey_instance ji
  join crm.journey_definition jd on jd.id = ji.journey_definition_id
  join crm.stage s on s.id = ji.stage_id
  left join crm.person p on p.id = ji.person_id
  left join lateral (
    select count(*)::int as open_tasks,
      case when bool_or(k.due_at is not null and now() >= k.due_at) then 'red'
           when bool_or(k.warn_at is not null and now() >= k.warn_at) then 'amber'
           else 'green' end as worst
    from crm.task k where k.journey_instance_id = ji.id and k.status = 'open' and k.deleted_at is null
    having count(*) > 0
  ) t on true
  where ji.ended_at is null and ji.deleted_at is null;
