-- From the first click: on the public page the patient says which hospital is nearest and when they would like to come, and the call centre books that day.
--   Until now every enquiry through a campaign for all hospitals was given to the first hospital, because nobody asked. The link of a campaign that was
--   stopped answered with an error after the patient had typed everything; now a printed code keeps working for as long as the campaign exists.
--   Who asks a second time while the first enquiry is still open is called again within the time of a first call, whatever was agreed before.
--   A campaign can be about one speciality: its enquiries carry it from the first moment, so the call centre sees the right doctors first. A speciality sent by
--   an ad platform or through the enquiry API was never recognised, because its code was compared in capital letters; that is put right too.
-- Rollback: the pages of before call crm.api_public_enquiry, which stays; put crm_private.open_item, call_card and lead_page back (0150, 0153, 0156). The two columns can stay empty.
alter table crm.lead add column if not exists wants_on date, add column if not exists wants_part text check (wants_part in ('morning', 'afternoon', 'evening'));
alter table crm.campaign add column if not exists speciality_id uuid references crm.speciality (id);
-- The name of a hospital as patients read it, in the other two languages of the public pages.
alter table crm.centre add column if not exists name_gu text, add column if not exists name_hi text;
update crm.centre c set name_gu = coalesce(c.name_gu, x.gu), name_hi = coalesce(c.name_hi, x.hi)
  from (values ('Health1 Shilaj', 'શીલજ', 'शीलज'), ('Health1 Vastral', 'વસ્ત્રાલ', 'वस्त्राल'), ('Health1 Modasa', 'મોડાસા', 'मोडासा'), ('Health1 Gandhinagar', 'ગાંધીનગર', 'गांधीनगर'), ('Health1 Himmatnagar', 'હિંમતનગર', 'हिम्मतनगर'), ('Health1 Palanpur', 'પાલનપુર', 'पालनपुर')) x(name, gu, hi)
  where c.name = x.name and (c.name_gu is null or c.name_hi is null);

comment on column crm.lead.wants_on is 'The day the patient would like to come, as said on the public page.';

-- The line of an enquiry says the wish until somebody has spoken to the patient.
do $$
declare v text := pg_get_viewdef('crm_private.open_item'::regclass); n text; i int; a text := 'WHEN (l.first_response_at IS NULL) THEN ''Not called yet''::text'; b text := 'NULL::date AS state_on'; w text := '((l.contacted_at IS NULL) AND (l.wants_on >= ((now() AT TIME ZONE ''Asia/Kolkata''::text))::date))';
begin
  if position('wants_on' in v) > 0 then return; end if;
  if length(v) - length(replace(v, a, '')) <> length(a) then raise exception 'open_item is not what this migration expects: the state of an enquiry'; end if;
  n := replace(v, a, 'WHEN ' || w || ' THEN ''Wants to come on''::text ' || a);
  i := position(b in n); if i = 0 or i > position('UNION' in n) then raise exception 'open_item is not what this migration expects: the day of an enquiry'; end if;
  execute 'create or replace view crm_private.open_item as ' || overlay(n placing 'CASE WHEN ' || w || ' THEN l.wants_on ELSE NULL::date END AS state_on' from i for length(b));
end $$;
select crm_private.put_in('crm_private.call_card(uuid)', 'wants_on', array['''city'', l.city, ''payer'', l.payer_type));', '''city'', l.city, ''payer'', l.payer_type, ''wants_on'', case when l.wants_on >= crm_private.today_ist() then l.wants_on end, ''wants_part'', case when l.wants_on >= crm_private.today_ist() then l.wants_part end));']);
select crm_private.put_in('crm_private.lead_page(uuid)', 'wants_on', array['''payer'', l.payer_type, ''city'', coalesce(l.city, pe.city),', '''payer'', l.payer_type, ''city'', coalesce(l.city, pe.city), ''wants_on'', l.wants_on, ''wants_part'', l.wants_part,']);
select crm_private.put_in('crm_private.booking_page(uuid, uuid, uuid)', 'wants_on', array['''speciality_id'', v_lead.speciality_id,', '''wants_on'', case when v_lead.wants_on >= crm_private.today_ist() then v_lead.wants_on end, ''wants_part'', v_lead.wants_part, ''speciality_id'', v_lead.speciality_id,']);
select crm_private.put_in('crm_private.lead_intake(jsonb)', 'k.speciality_id', array['(select id from crm.speciality where code = upper(coalesce(p ->> ''speciality_code'', '''')) and deleted_at is null));', '(select id from crm.speciality where lower(code) = lower(coalesce(p ->> ''speciality_code'', '''')) and deleted_at is null),
    (select k.speciality_id from crm.campaign k where k.id = v_campaign));']);

/** What the public form has to ask. Nothing when the code is not known. */
create or replace function crm_private.api_enquiry_form(p_code text) returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('centres', case when c.centre_id is null then (select jsonb_agg(jsonb_build_object('id', ce.id, 'name', regexp_replace(ce.name, '^Health1 ', ''), 'city', ce.city, 'gu', ce.name_gu, 'hi', ce.name_hi) order by ce.display_order, ce.name) from crm.centre ce where ce.active and ce.deleted_at is null) end)
  from crm.campaign c where c.short_code = lower(coalesce(p_code, '')) and c.deleted_at is null
$$;
create or replace function crm.api_enquiry_form(p_code text) returns jsonb language sql stable set search_path = '' as $$ select crm_private.api_enquiry_form(p_code) $$;

/** An enquiry from a public page. p: code, full_name, mobile, concern, consent, centre, day, part, page, language. The answer names what is wrong by a word, which the page says in its own language. */
create or replace function crm_private.api_enquiry(p jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare c crm.campaign; v_centre uuid; v_day date; v_part text := case when p ->> 'part' in ('morning', 'afternoon', 'evening') then p ->> 'part' end; v_new text := nullif(btrim(left(coalesce(p ->> 'concern', ''), 500)), ''); r jsonb; v_lead uuid; v_recent int; d0 date := crm_private.today_ist(); v_soon interval;
begin
  select * into c from crm.campaign where short_code = lower(coalesce(p ->> 'code', '')) and deleted_at is null;
  if c.id is null then return jsonb_build_object('ok', false, 'error', 'link'); end if;
  if coalesce(p ->> 'consent', '') <> 'true' then return jsonb_build_object('ok', false, 'error', 'consent'); end if;
  if char_length(btrim(coalesce(p ->> 'full_name', ''))) < 2 then return jsonb_build_object('ok', false, 'error', 'name'); end if;
  if coalesce(p ->> 'mobile', '') !~ '^\+91[6-9][0-9]{9}$' then return jsonb_build_object('ok', false, 'error', 'mobile'); end if;
  v_centre := coalesce(c.centre_id, (select ce.id from crm.centre ce where ce.id::text = p ->> 'centre' and ce.active and ce.deleted_at is null));
  if v_centre is null then return jsonb_build_object('ok', false, 'error', 'centre'); end if;
  select count(*) into v_recent from crm.touch t where t.campaign_id = c.id and t.occurred_at > now() - interval '1 minute';
  if v_recent >= 30 then return jsonb_build_object('ok', false, 'error', 'busy'); end if;
  if p ->> 'day' ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then
    begin v_day := (p ->> 'day')::date; exception when others then v_day := null; end;
    if v_day not between d0 and d0 + 90 then v_day := null; end if;
  end if;
  r := crm_private.lead_intake(jsonb_strip_nulls(jsonb_build_object('full_name', left(btrim(p ->> 'full_name'), 120), 'mobile', p ->> 'mobile', 'centre_id', v_centre, 'source_code', (select s.code from crm.source s where s.id = c.source_id),
    'campaign_code', c.code, 'kind', 'form', 'concern', v_new, 'entry_point', 'public:enquiry', 'language', case when p ->> 'language' in ('en', 'gu', 'hi') then p ->> 'language' end, 'landing_page_url', left(p ->> 'page', 300), 'utm_source', 'link', 'utm_campaign', c.code)));
  v_lead := (r ->> 'lead_id')::uuid;
  update crm.lead set wants_on = coalesce(v_day, wants_on), wants_part = case when v_day is null and v_part is null then wants_part else v_part end where id = v_lead and (v_day is not null or v_part is not null);
  if (r ->> 'is_repeat_enquiry')::boolean then
    -- Asked again: what is new is added to what was said before, and the call is due now.
    update crm.lead set concern_text = left(concat_ws('. ', nullif(btrim(concern_text), ''), v_new), 500) where id = v_lead and v_new is not null and position(lower(v_new) in lower(coalesce(concern_text, ''))) = 0;
    update crm.lead set callback_at = null where id = v_lead and callback_at > now();
    v_soon := coalesce((select make_interval(mins => y.target_minutes) from crm.task_type tt join crm.sla_policy y on y.id = tt.sla_policy_id where tt.code = 'LEAD_FIRST_CONTACT' and tt.deleted_at is null limit 1), interval '5 minutes');
    update crm.task set due_at = now() + v_soon where subject_type = 'lead' and subject_id = v_lead and status = 'open' and deleted_at is null and due_at > now() + v_soon;
  end if;
  insert into crm.consent (centre_id, person_id, purpose, channel, granted, wording_version, captured_via) values (v_centre, (r ->> 'person_id')::uuid, 'care_communication', 'all', true, 'enquiry-form-v1', 'public_form');
  return jsonb_build_object('ok', true);
end $$;
create or replace function crm.api_enquiry(p jsonb) returns jsonb language sql set search_path = '' as $$ select crm_private.api_enquiry(p) $$;

/** The form of before, for pages that are still open: it cannot ask for the hospital, so a campaign for all of them goes to the first one. */
create or replace function crm_private.api_public_enquiry(p_code text, p_name text, p_mobile text, p_concern text, p_consent boolean) returns jsonb language plpgsql security definer set search_path = '' as $$
declare r jsonb := crm_private.api_enquiry(jsonb_build_object('code', p_code, 'full_name', p_name, 'mobile', p_mobile, 'concern', p_concern, 'consent', coalesce(p_consent, false), 'centre', (select ce.id from crm.centre ce where ce.active and ce.deleted_at is null order by ce.display_order limit 1)));
begin
  if (r ->> 'ok')::boolean then return r; end if;
  return jsonb_build_object('ok', false, 'error', case r ->> 'error' when 'link' then 'This link is no longer in use. Please call Health1.' when 'consent' then 'Please tick the box so that Health1 may contact you.' when 'name' then 'Please enter your name.' when 'mobile' then 'Please enter your 10-digit mobile number.'
    when 'busy' then 'We are receiving many requests. Please try again in a minute, or call Health1.' else 'Something went wrong. Please try again, or call Health1.' end);
end $$;

-- A code that is printed stays good, also after the campaign was stopped.
create or replace function crm_private.api_campaign_click(p_code text, p_device text) returns jsonb language plpgsql security definer set search_path = '' as $$
declare c crm.campaign; v_slug text;
begin
  select * into c from crm.campaign where short_code = lower(coalesce(p_code, '')) and deleted_at is null;
  if c.id is null then return null; end if;
  select slug into v_slug from crm.landing_page where campaign_id = c.id and status = 'published' and deleted_at is null limit 1;
  if v_slug is null then insert into crm.campaign_click (campaign_id, device) values (c.id, left(p_device, 20)); end if;
  return jsonb_build_object('campaign_code', c.code, 'name', c.name, 'target_url', c.target_url, 'page_slug', v_slug);
end $$;
select crm_private.put_in('crm_private.api_landing_page(text, text)', 'centres', array['''code'', c.short_code, ''programme'', v_prog)', '''code'', c.short_code, ''programme'', v_prog, ''centres'', crm_private.api_enquiry_form(c.short_code) -> ''centres'')']);

/** Makes a page: for a campaign that is there already, for an event, or with a new campaign of its own. Without a hospital it is for all of them. */
create or replace function crm_private.landing_page_create(p jsonb) returns uuid language plpgsql security definer set search_path = '' as $$
declare v_centre uuid := nullif(p ->> 'centre_id', '')::uuid; v_prog uuid := nullif(p ->> 'programme_id', '')::uuid; v_campaign uuid := nullif(p ->> 'campaign_id', '')::uuid; v_slug text := lower(btrim(coalesce(p ->> 'slug', ''))); v_title text := btrim(coalesce(p ->> 'title', '')); c crm.campaign; v_id uuid; v_short text; v_home uuid;
begin
  if not crm_private.can_any('marketing.manage') then raise exception 'You are not allowed to make pages' using errcode = 'insufficient_privilege'; end if;
  if char_length(v_title) < 3 then raise exception 'Enter a title for the page' using errcode = 'check_violation'; end if;
  if v_slug !~ '^[a-z0-9][a-z0-9-]{2,59}$' then raise exception 'The page address may use small letters, numbers and dashes only' using errcode = 'check_violation'; end if;
  if exists (select 1 from crm.landing_page where slug = v_slug) then raise exception 'That page address is already used. Pick another.' using errcode = 'check_violation'; end if;
  if v_campaign is not null then
    select * into c from crm.campaign where id = v_campaign and deleted_at is null; if c.id is null then raise exception 'Campaign not found' using errcode = 'check_violation'; end if;
    if exists (select 1 from crm.landing_page where campaign_id = c.id and deleted_at is null) then raise exception 'This campaign has a page already' using errcode = 'check_violation'; end if;
    v_centre := c.centre_id; v_prog := null;
  elsif v_prog is not null then
    select centre_id into v_centre from crm.programme where id = v_prog and deleted_at is null; if v_centre is null then raise exception 'Event not found' using errcode = 'check_violation'; end if;
  elsif v_centre is not null and not exists (select 1 from crm.centre where id = v_centre and deleted_at is null) then raise exception 'Pick the hospital' using errcode = 'check_violation'; end if;
  if not crm_private.can('marketing.manage', v_centre) then raise exception 'You can make pages for your own hospital only' using errcode = 'insufficient_privilege'; end if;
  if c.id is null or c.short_code is null then
    loop v_short := left(translate(encode(extensions.gen_random_bytes(8), 'hex'), '01', 'xy'), 8); exit when not exists (select 1 from crm.campaign where short_code = v_short); end loop;
  end if;
  if c.id is null then
    insert into crm.campaign (centre_id, source_id, code, name, kind, short_code, created_by) values (v_centre, (select id from crm.source where code = 'LANDING_PAGE'), 'PAGE_' || upper(replace(v_slug, '-', '_')) || '_' || upper(left(v_short, 4)), 'Page: ' || left(v_title, 110), 'online', v_short, crm_private.current_staff_id()) returning id into v_campaign;
  elsif c.short_code is null then update crm.campaign set short_code = v_short where id = c.id; end if;
  -- Every page belongs to one hospital in the lists; who fills in the form is asked by the campaign.
  v_home := coalesce(v_centre, (select id from crm.centre where active and deleted_at is null order by display_order limit 1));
  insert into crm.landing_page (centre_id, campaign_id, programme_id, slug, title, template, language, blocks, created_by) values (v_home, v_campaign, v_prog, v_slug, left(v_title, 120), coalesce(nullif(p ->> 'template', ''), 'blank'), coalesce(nullif(p ->> 'language', ''), 'en'), coalesce(p -> 'blocks', '[]'::jsonb), crm_private.current_staff_id()) returning id into v_id;
  perform crm_private.write_event('landing_page.created', v_home, 'landing_page', v_id, jsonb_build_object('landing_page_id', v_id, 'campaign_id', v_campaign, 'slug', v_slug));
  return v_id;
end $$;

revoke execute on function crm_private.api_enquiry_form(text), crm_private.api_enquiry(jsonb), crm.api_enquiry_form(text), crm.api_enquiry(jsonb) from public;
grant execute on function crm_private.api_enquiry_form(text), crm_private.api_enquiry(jsonb), crm.api_enquiry_form(text), crm.api_enquiry(jsonb) to anon, authenticated, service_role;
select crm_private.line_refresh(null);
