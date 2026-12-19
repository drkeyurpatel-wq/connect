-- Phase 1, slice 6: WhatsApp inbox. Message templates, conversations, messages, the 24-hour rule, opt-out,
-- and the "Reply on WhatsApp" task. No provider is connected yet: messages typed by staff wait as "queued".
-- Touches nothing in public.
-- Rollback: drop the functions and views below, then tables whatsapp_message, conversation, message_template;
--   remove the two permissions, task type WA_REPLY and target time WA_REPLY_5.

create table crm.message_template (
  id uuid primary key default gen_random_uuid(),
  centre_id uuid references crm.centre (id),
  code text not null,
  name text not null,
  channel text not null default 'whatsapp' check (channel in ('whatsapp', 'sms', 'email')),
  language text not null default 'en' check (language in ('en', 'gu', 'hi')),
  body text not null,
  approval_status text not null default 'draft' check (approval_status in ('draft', 'submitted', 'approved', 'rejected')),
  is_promotional boolean not null default false,
  active boolean not null default true,
  unique (code, channel, language)
);
comment on table crm.message_template is 'Wording of every message the app sends. A WhatsApp template can be sent only after the provider has approved it. {{name}} style words are filled in when sending.';

create table crm.conversation (
  id uuid primary key default gen_random_uuid(),
  centre_id uuid not null references crm.centre (id),
  person_id uuid not null references crm.person (id),
  channel text not null default 'whatsapp' check (channel in ('whatsapp')),
  lead_id uuid references crm.lead (id),
  status text not null default 'open' check (status in ('open', 'closed')),
  assigned_staff_id uuid references crm.staff (id),
  last_inbound_at timestamptz,
  last_message_at timestamptz not null default now(),
  last_preview text,
  unread_count int not null default 0,
  is_training boolean not null default false,
  unique (person_id, channel)
);
comment on table crm.conversation is 'One WhatsApp thread per person. This is the plan''s conversation_assignment: who has the chat and whether it is open.';

create table crm.whatsapp_message (
  id uuid primary key default gen_random_uuid(),
  centre_id uuid not null references crm.centre (id),
  conversation_id uuid not null references crm.conversation (id),
  person_id uuid not null references crm.person (id),
  lead_id uuid references crm.lead (id),
  direction text not null check (direction in ('in', 'out', 'note')),
  body text not null,
  template_code text,
  status text not null check (status in ('received', 'queued', 'sent', 'delivered', 'read', 'failed', 'note')),
  provider_message_id text unique,
  sent_by uuid references crm.staff (id),
  error text,
  sent_at timestamptz
);

do $$
declare t text;
begin
  foreach t in array array['message_template', 'conversation', 'whatsapp_message'] loop
    execute format('alter table crm.%I add column created_at timestamptz not null default now(), add column created_by uuid references crm.staff (id), add column updated_at timestamptz not null default now(), add column deleted_at timestamptz', t);
    execute format('create trigger %I before update on crm.%I for each row execute function crm_private.touch_updated_at()', t || '_touch', t);
    execute format('alter table crm.%I enable row level security', t);
  end loop;
end $$;
create index conversation_list_idx on crm.conversation (centre_id, status, last_message_at desc);
create index conversation_assigned_idx on crm.conversation (assigned_staff_id, status);
create index conversation_lead_idx on crm.conversation (lead_id);
create index whatsapp_message_thread_idx on crm.whatsapp_message (conversation_id, created_at);
create index whatsapp_message_person_idx on crm.whatsapp_message (person_id);
create index whatsapp_message_lead_idx on crm.whatsapp_message (lead_id);
create index message_template_centre_idx on crm.message_template (centre_id);

insert into crm.permission (code, name, permission_group, display_order) values
  ('inbox.view', 'See WhatsApp chats', 'general', 20),
  ('inbox.reply', 'Reply to WhatsApp chats', 'general', 21)
on conflict (code) do nothing;
insert into crm.role_permission (role_id, permission_id)
select r.id, p.id from crm.role r, crm.permission p
where ((p.code = 'inbox.view' and r.code in ('cmd', 'unit_head', 'marketing_head', 'call_centre_head', 'call_centre_agent', 'front_desk', 'patient_coordinator', 'followup_desk', 'app_admin'))
    or (p.code = 'inbox.reply' and r.code in ('call_centre_head', 'call_centre_agent', 'front_desk', 'patient_coordinator', 'followup_desk', 'app_admin')))
  and not exists (select 1 from crm.role_permission x where x.role_id = r.id and x.permission_id = p.id);

create policy message_template_read on crm.message_template for select to authenticated using ((select crm_private.current_staff_id()) is not null);
create policy message_template_add on crm.message_template for insert to authenticated with check (crm_private.can('masters.manage', centre_id));
create policy message_template_change on crm.message_template for update to authenticated using (crm_private.can('masters.manage', centre_id)) with check (crm_private.can('masters.manage', centre_id));
revoke insert, update, delete on crm.conversation, crm.whatsapp_message from authenticated;
revoke delete on crm.message_template from authenticated;
create policy conversation_read on crm.conversation for select to authenticated using (crm_private.can('inbox.view', centre_id));
create policy whatsapp_message_read on crm.whatsapp_message for select to authenticated using (crm_private.can('inbox.view', centre_id));
select crm_private.attach_audit();

insert into crm.message_template (code, name, body) values
  ('lead_welcome', 'First reply to a new enquiry', 'Namaste {{name}}, thank you for contacting Health1. Our team will call you shortly. Reply STOP if you do not want messages from us.'),
  ('appointment_confirmation', 'Appointment confirmed', 'Namaste {{name}}, your appointment with {{doctor}} at {{centre}} is booked for {{when}}.'),
  ('appointment_reminder_24h', 'Appointment reminder, a day before', 'Reminder: your appointment with {{doctor}} at {{centre}} is tomorrow at {{time}}.'),
  ('appointment_reminder_2h', 'Appointment reminder, 2 hours before', 'Reminder: your appointment with {{doctor}} at {{centre}} is today at {{time}}.'),
  ('appointment_rescheduled', 'Appointment moved', 'Namaste {{name}}, your appointment with {{doctor}} at {{centre}} is now on {{when}}.')
on conflict (code, channel, language) do nothing;

insert into crm.sla_policy (code, name, target_minutes, warn_percent)
values ('WA_REPLY_5', 'WhatsApp: reply to the patient', 5, 60)
on conflict (code) do nothing;
insert into crm.sla_escalation_level (sla_policy_id, level, after_minutes, to_role_id)
select sp.id, x.level, x.after, r.id
from crm.sla_policy sp, (values (1, 10, 'call_centre_head'), (2, 60, 'unit_head')) x(level, after, role_code) join crm.role r on r.code = x.role_code
where sp.code = 'WA_REPLY_5'
on conflict (sla_policy_id, level) do nothing;
insert into crm.task_type (code, name, owner_role_id, sla_policy_id)
select 'WA_REPLY', 'Reply on WhatsApp', r.id, sp.id from crm.role r, crm.sla_policy sp
where r.code = 'call_centre_agent' and sp.code = 'WA_REPLY_5'
on conflict (code) do nothing;

insert into crm.connector_status (connector, name, is_stub)
values ('whatsapp', 'WhatsApp Business', true)
on conflict (connector) do nothing;

-- One message coming in from a patient. p: mobile, text, provider_message_id, profile_name, centre_code, is_training.
create function crm_private.whatsapp_receive(p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_mobile text := crm_private.normalise_mobile(p ->> 'mobile');
  v_text text := left(nullif(btrim(coalesce(p ->> 'text', '')), ''), 4000);
  v_pmid text := nullif(p ->> 'provider_message_id', '');
  v_person uuid; v_h1 text; v_centre uuid; v_lead uuid; v_conv crm.conversation; v_msg uuid; v_new_lead boolean := false; v_res jsonb; v_tt uuid;
  v_several boolean := false;
begin
  if v_mobile is null then
    raise exception 'Mobile number is not valid' using errcode = 'check_violation';
  end if;
  if v_text is null then
    v_text := '(a message that is not text)';
  end if;
  if v_pmid is not null and exists (select 1 from crm.whatsapp_message where provider_message_id = v_pmid) then
    return jsonb_build_object('already_received', true);
  end if;

  -- Who is this? A mobile can belong to several family members: prefer the one with an open chat, then an open lead, then the newest.
  select pe.id, pe.health1_id, pe.centre_id, count(*) over () > 1
  into v_person, v_h1, v_centre, v_several
  from crm.person pe join crm.person_contact c on c.person_id = pe.id
  where c.kind = 'mobile' and c.value = v_mobile and c.deleted_at is null and pe.deleted_at is null and pe.merged_into_id is null
  order by exists (select 1 from crm.conversation cv where cv.person_id = pe.id and cv.status = 'open') desc,
           exists (select 1 from crm.lead l where l.person_id = pe.id and l.closed_at is null and l.deleted_at is null) desc,
           pe.created_at desc
  limit 1;

  if v_person is null then
    v_res := crm_private.lead_intake(jsonb_strip_nulls(jsonb_build_object(
      'full_name', coalesce(nullif(btrim(p ->> 'profile_name'), ''), 'WhatsApp user'), 'mobile', v_mobile, 'source_code', 'WHATSAPP', 'kind', 'message',
      'centre_code', p ->> 'centre_code', 'concern', left(v_text, 300), 'entry_point', 'lead:whatsapp',
      'is_training', coalesce((p ->> 'is_training')::boolean, false),
      'idempotency_key', case when v_pmid is not null then 'whatsapp:' || v_pmid end)));
    v_person := (v_res ->> 'person_id')::uuid; v_lead := (v_res ->> 'lead_id')::uuid; v_new_lead := true;
    select health1_id, centre_id into v_h1, v_centre from crm.person where id = v_person;
  else
    select id into v_lead from crm.lead where person_id = v_person and closed_at is null and deleted_at is null order by created_at desc limit 1;
  end if;

  insert into crm.conversation as cv (centre_id, person_id, lead_id, last_inbound_at, last_message_at, last_preview, unread_count, is_training)
  values (v_centre, v_person, v_lead, now(), now(), left(v_text, 120), 1, coalesce((select is_training from crm.person where id = v_person), false))
  on conflict (person_id, channel) do update
    set status = 'open', lead_id = coalesce(excluded.lead_id, cv.lead_id), last_inbound_at = now(), last_message_at = now(),
        last_preview = excluded.last_preview, unread_count = cv.unread_count + 1
  returning * into v_conv;

  insert into crm.whatsapp_message (centre_id, conversation_id, person_id, lead_id, direction, body, status, provider_message_id)
  values (v_conv.centre_id, v_conv.id, v_person, v_lead, 'in', v_text, 'received', v_pmid)
  returning id into v_msg;
  perform crm_private.write_event('whatsapp.message.received', v_conv.centre_id, 'conversation', v_conv.id,
    jsonb_build_object('message_id', v_msg, 'conversation_id', v_conv.id, 'lead_id', v_lead, 'several_people_on_number', v_several),
    v_person, v_h1, case when v_pmid is not null then 'wa-in:' || v_pmid end, null, null, 'connector', 'connector');

  -- STOP means no more promotional messages on WhatsApp.
  if v_text ~* '^\s*(stop|unsubscribe|band karo|बंद|બંધ)\s*[.!]*\s*$' then
    insert into crm.consent (centre_id, person_id, purpose, channel, granted, wording_version, captured_via)
    values (v_conv.centre_id, v_person, 'marketing', 'whatsapp', false, 'whatsapp-stop-v1', 'whatsapp');
    perform crm_private.write_event('consent.withdrawn', v_conv.centre_id, 'person', v_person,
      jsonb_build_object('purpose', 'marketing', 'channel', 'whatsapp', 'wording_version', 'whatsapp-stop-v1'), v_person, v_h1,
      null, null, null, 'connector', 'connector');
  end if;

  -- A new lead already has its "call the new enquiry" task. Otherwise make one reply task per chat.
  if not v_new_lead and not exists (
      select 1 from crm.task t join crm.task_type tt on tt.id = t.task_type_id
      where tt.code = 'WA_REPLY' and t.status = 'open' and t.subject_type = 'conversation' and t.subject_id = v_conv.id) then
    select id into v_tt from crm.task_type where code = 'WA_REPLY' and active and deleted_at is null;
    if v_tt is not null then
      perform crm_private.create_task(v_tt, v_conv.centre_id, v_person, null, 'conversation', v_conv.id, null, null);
      update crm.task set owner_staff_id = v_conv.assigned_staff_id
      where subject_type = 'conversation' and subject_id = v_conv.id and status = 'open' and v_conv.assigned_staff_id is not null;
    end if;
  end if;
  return jsonb_build_object('conversation_id', v_conv.id, 'message_id', v_msg, 'person_id', v_person, 'lead_id', v_lead, 'is_new_lead', v_new_lead);
end $$;

-- A delivery report from the provider: sent, delivered, read or failed.
create function crm_private.whatsapp_status(p_provider_message_id text, p_status text, p_error text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare v_m crm.whatsapp_message;
begin
  if p_status not in ('sent', 'delivered', 'read', 'failed') then
    return false;
  end if;
  update crm.whatsapp_message set status = p_status, error = case when p_status = 'failed' then left(p_error, 300) end,
    sent_at = coalesce(sent_at, case when p_status <> 'failed' then now() end)
  where provider_message_id = p_provider_message_id and direction = 'out'
    and array_position(array['queued', 'sent', 'delivered', 'read'], status) < array_position(array['queued', 'sent', 'delivered', 'read', 'failed'], p_status)
  returning * into v_m;
  if v_m.id is null then
    return false;
  end if;
  if p_status in ('sent', 'failed') then
    perform crm_private.write_event('whatsapp.message.' || p_status, v_m.centre_id, 'conversation', v_m.conversation_id,
      jsonb_build_object('message_id', v_m.id, 'conversation_id', v_m.conversation_id, 'template_code', v_m.template_code),
      v_m.person_id, null, null, null, null, 'connector', 'connector');
  end if;
  return true;
end $$;

create function crm_private.conversation_for_work(p_conversation uuid) returns crm.conversation
language plpgsql security definer set search_path = '' as $$
declare v crm.conversation;
begin
  select * into v from crm.conversation where id = p_conversation and deleted_at is null for update;
  if v.id is null then
    raise exception 'Chat not found';
  end if;
  if not crm_private.can('inbox.reply', v.centre_id) then
    raise exception 'You are not allowed to reply to chats at this centre' using errcode = 'insufficient_privilege';
  end if;
  return v;
end $$;

-- Staff reply. Free text is allowed for 24 hours after the patient last wrote; after that only an approved template.
create function crm_private.whatsapp_reply(p_conversation uuid, p_body text, p_template_code text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v crm.conversation := crm_private.conversation_for_work(p_conversation); v_body text := nullif(btrim(coalesce(p_body, '')), '');
  v_tpl crm.message_template; v_msg uuid; v_staff uuid := crm_private.current_staff_id(); t record; v_name text;
begin
  if nullif(p_template_code, '') is not null then
    select * into v_tpl from crm.message_template
    where code = p_template_code and channel = 'whatsapp' and active and deleted_at is null
    order by (language = (select preferred_language from crm.person where id = v.person_id)) desc, (language = 'en') desc limit 1;
    if v_tpl.id is null then
      raise exception 'Pick a template from the list' using errcode = 'check_violation';
    end if;
    if v_tpl.approval_status <> 'approved' then
      raise exception 'This template is not approved by WhatsApp yet, so it cannot be sent' using errcode = 'check_violation';
    end if;
    if v_tpl.is_promotional and exists (select 1 from crm.consent_current cc
        where cc.person_id = v.person_id and cc.purpose = 'marketing' and cc.channel in ('whatsapp', 'all') and not cc.granted) then
      raise exception 'This patient has asked not to get promotional messages' using errcode = 'check_violation';
    end if;
    select full_name into v_name from crm.person where id = v.person_id;
    v_body := replace(v_tpl.body, '{{name}}', coalesce(v_name, ''));
  else
    if v_body is null then
      raise exception 'Type a message first' using errcode = 'check_violation';
    end if;
    if length(v_body) > 4000 then
      raise exception 'The message is too long' using errcode = 'check_violation';
    end if;
    if v.last_inbound_at is null or v.last_inbound_at < now() - interval '24 hours' then
      raise exception 'More than 24 hours have passed since the patient wrote. WhatsApp allows only an approved template now.' using errcode = 'check_violation';
    end if;
  end if;
  insert into crm.whatsapp_message (centre_id, conversation_id, person_id, lead_id, direction, body, template_code, status, sent_by, created_by)
  values (v.centre_id, v.id, v.person_id, v.lead_id, 'out', v_body, v_tpl.code, 'queued', v_staff, v_staff)
  returning id into v_msg;
  update crm.conversation set last_message_at = now(), last_preview = left('You: ' || v_body, 120), unread_count = 0,
    assigned_staff_id = coalesce(assigned_staff_id, v_staff), status = 'open'
  where id = v.id;
  for t in select k.id from crm.task k join crm.task_type tt on tt.id = k.task_type_id
           where tt.code = 'WA_REPLY' and k.status = 'open' and k.subject_type = 'conversation' and k.subject_id = v.id loop
    perform crm_private.finish_task(t.id, 'done', 'Replied on WhatsApp', 'screen', null, null);
  end loop;
  return v_msg;
end $$;

create function crm_private.whatsapp_note(p_conversation uuid, p_body text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v crm.conversation := crm_private.conversation_for_work(p_conversation); v_id uuid; v_body text := nullif(btrim(coalesce(p_body, '')), '');
begin
  if v_body is null or length(v_body) > 2000 then
    raise exception 'Type a short note' using errcode = 'check_violation';
  end if;
  insert into crm.whatsapp_message (centre_id, conversation_id, person_id, lead_id, direction, body, status, sent_by, created_by)
  values (v.centre_id, v.id, v.person_id, v.lead_id, 'note', v_body, 'note', crm_private.current_staff_id(), crm_private.current_staff_id())
  returning id into v_id;
  return v_id;
end $$;

-- Takes the chat, gives it to someone, or (p_staff empty) puts it back for anyone.
create function crm_private.conversation_assign(p_conversation uuid, p_staff uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v crm.conversation := crm_private.conversation_for_work(p_conversation);
begin
  if p_staff is not null and p_staff <> crm_private.current_staff_id() and not crm_private.can('lead.assign', v.centre_id) then
    raise exception 'You can take a chat yourself, but only a supervisor can give it to someone else' using errcode = 'insufficient_privilege';
  end if;
  if p_staff is not null and not exists (select 1 from crm.staff where id = p_staff and active and deleted_at is null) then
    raise exception 'That staff member is not active';
  end if;
  update crm.conversation set assigned_staff_id = p_staff where id = v.id;
  update crm.task set owner_staff_id = p_staff where subject_type = 'conversation' and subject_id = v.id and status = 'open';
end $$;

create function crm_private.conversation_set_status(p_conversation uuid, p_status text) returns void
language plpgsql security definer set search_path = '' as $$
declare v crm.conversation := crm_private.conversation_for_work(p_conversation); t record;
begin
  if p_status not in ('open', 'closed') then
    raise exception 'Unknown status';
  end if;
  update crm.conversation set status = p_status, unread_count = case when p_status = 'closed' then 0 else unread_count end where id = v.id;
  if p_status = 'closed' then
    for t in select k.id from crm.task k where k.subject_type = 'conversation' and k.subject_id = v.id and k.status = 'open' loop
      perform crm_private.finish_task(t.id, 'cancelled', 'Chat closed', 'screen', null, null);
    end loop;
  end if;
end $$;

create function crm_private.conversation_mark_read(p_conversation uuid) returns void
language sql security definer set search_path = '' as $$
  update crm.conversation set unread_count = 0
  where id = p_conversation and unread_count > 0 and crm_private.can('inbox.reply', centre_id)
$$;

-- A made-up incoming message, for training and for testing before WhatsApp is connected. Always a practice record.
create function crm_private.whatsapp_practice_inbound(p_mobile text, p_name text, p_text text) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if not crm_private.can_any('masters.manage') then
    raise exception 'Only an admin can send a practice message' using errcode = 'insufficient_privilege';
  end if;
  if exists (select 1 from crm.person pe join crm.person_contact c on c.person_id = pe.id
             where c.kind = 'mobile' and c.value = crm_private.normalise_mobile(p_mobile) and c.deleted_at is null and pe.deleted_at is null and not pe.is_training) then
    raise exception 'That number belongs to a real patient. Use a number that is not on record.' using errcode = 'check_violation';
  end if;
  return crm_private.whatsapp_receive(jsonb_build_object('mobile', p_mobile, 'profile_name', p_name, 'text', p_text, 'is_training', true));
end $$;

-- Called by the WhatsApp webhook route after it has checked the provider's signature.
create function crm_private.api_whatsapp_inbound(p_key text, p_delivery text, p_raw text, p_message jsonb, p_status jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_k crm_private.api_key := crm_private.api_key_check(p_key, 'leads:write'); v_inbox uuid; v_res jsonb;
begin
  if v_k.id is null then
    return jsonb_build_object('ok', false, 'status', 401, 'error', 'invalid_key');
  end if;
  if nullif(p_delivery, '') is null or p_raw is null or length(p_raw) > 200000 or (p_message is null and p_status is null) then
    return jsonb_build_object('ok', false, 'status', 422, 'error', 'invalid_delivery');
  end if;
  insert into crm.webhook_inbox (connector, signature_ok, delivery_id, raw_body, lead_payload)
  values ('whatsapp', true, p_delivery, p_raw, coalesce(p_message, p_status))
  on conflict (connector, delivery_id) do nothing returning id into v_inbox;
  if v_inbox is null then
    return jsonb_build_object('ok', true, 'status', 200, 'already_received', true);
  end if;
  begin
    if p_message is not null then
      v_res := crm_private.whatsapp_receive(p_message);
    else
      v_res := jsonb_build_object('updated', crm_private.whatsapp_status(p_status ->> 'provider_message_id', p_status ->> 'status', p_status ->> 'error'));
    end if;
    update crm.webhook_inbox set status = 'processed', processed_at = now(), attempts = 1 where id = v_inbox;
    update crm.connector_status set is_stub = false, last_success_at = now(), last_error = null where connector = 'whatsapp';
    return jsonb_build_object('ok', true, 'status', 200) || v_res;
  exception when others then
    update crm.webhook_inbox set status = 'review', attempts = 1, last_error = left(sqlerrm, 300) where id = v_inbox;
    update crm.connector_status set last_failure_at = now(), last_error = left(sqlerrm, 300),
      items_waiting = (select count(*) from crm.webhook_inbox where connector = 'whatsapp' and status = 'review') where connector = 'whatsapp';
    return jsonb_build_object('ok', true, 'status', 202, 'waiting', true);
  end;
end $$;

create function crm.whatsapp_reply(p_conversation uuid, p_body text default null, p_template_code text default null) returns uuid
language sql set search_path = '' as $$ select crm_private.whatsapp_reply(p_conversation, p_body, p_template_code) $$;
create function crm.whatsapp_note(p_conversation uuid, p_body text) returns uuid
language sql set search_path = '' as $$ select crm_private.whatsapp_note(p_conversation, p_body) $$;
create function crm.conversation_assign(p_conversation uuid, p_staff uuid) returns void
language sql set search_path = '' as $$ select crm_private.conversation_assign(p_conversation, p_staff) $$;
create function crm.conversation_set_status(p_conversation uuid, p_status text) returns void
language sql set search_path = '' as $$ select crm_private.conversation_set_status(p_conversation, p_status) $$;
create function crm.conversation_mark_read(p_conversation uuid) returns void
language sql set search_path = '' as $$ select crm_private.conversation_mark_read(p_conversation) $$;
create function crm.whatsapp_practice_inbound(p_mobile text, p_name text, p_text text) returns jsonb
language sql set search_path = '' as $$ select crm_private.whatsapp_practice_inbound(p_mobile, p_name, p_text) $$;
create function crm.api_whatsapp_inbound(p_key text, p_delivery text, p_raw text, p_message jsonb default null, p_status jsonb default null) returns jsonb
language sql set search_path = '' as $$ select crm_private.api_whatsapp_inbound(p_key, p_delivery, p_raw, p_message, p_status) $$;

create view crm.conversation_live with (security_invoker = true) as
  select cv.id, cv.centre_id, c.name as centre_name, cv.person_id, p.full_name, p.health1_id, p.mobile_masked, cv.lead_id, cv.status,
    cv.assigned_staff_id, s.full_name as assigned_name, cv.last_inbound_at, cv.last_message_at, cv.last_preview, cv.unread_count, cv.is_training,
    (cv.last_inbound_at is not null and cv.last_inbound_at >= now() - interval '24 hours') as can_free_text,
    exists (select 1 from crm.consent_current cc where cc.person_id = cv.person_id and cc.purpose = 'marketing'
            and cc.channel in ('whatsapp', 'all') and not cc.granted) as opted_out
  from crm.conversation cv
  join crm.person p on p.id = cv.person_id
  join crm.centre c on c.id = cv.centre_id
  left join crm.staff s on s.id = cv.assigned_staff_id
  where cv.deleted_at is null;

revoke execute on all functions in schema crm_private from public, anon;
revoke execute on all functions in schema crm from public, anon;
grant execute on all functions in schema crm to authenticated, service_role;
grant execute on function crm_private.whatsapp_reply(uuid, text, text), crm_private.whatsapp_note(uuid, text),
  crm_private.conversation_assign(uuid, uuid), crm_private.conversation_set_status(uuid, text), crm_private.conversation_mark_read(uuid),
  crm_private.whatsapp_practice_inbound(text, text, text) to authenticated, service_role;
grant execute on function crm.staff_sign_in(text, text), crm.staff_set_pin(text, text), crm.api_lead_intake(text, jsonb, text),
  crm.api_webhook_lead(text, text, text, boolean, jsonb, text, jsonb, text), crm.api_whatsapp_inbound(text, text, text, jsonb, jsonb) to anon;
grant execute on function crm_private.staff_sign_in(text, text), crm_private.staff_set_pin(text, text), crm_private.api_lead_intake(text, jsonb, text),
  crm_private.api_webhook_lead(text, text, text, boolean, jsonb, text, jsonb, text), crm_private.api_whatsapp_inbound(text, text, text, jsonb, jsonb)
  to anon, authenticated, service_role;
