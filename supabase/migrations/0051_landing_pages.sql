-- Phase 5, slice 3: landing pages built from blocks, with an enquiry form or an event registration form. Touches nothing in public.
-- Rollback: drop function crm.api_landing_page(text, text), crm.api_public_programme_register(text, text, text, text, text, uuid, boolean),
--   crm.landing_page_create(jsonb), crm.landing_page_set_status(uuid, text) and their crm_private twins; drop table crm.landing_page.

create table crm.landing_page (
  id uuid primary key default gen_random_uuid(),
  centre_id uuid not null references crm.centre (id),
  campaign_id uuid not null references crm.campaign (id),
  programme_id uuid references crm.programme (id),
  slug text not null unique check (slug ~ '^[a-z0-9][a-z0-9-]{2,59}$'),
  title text not null check (char_length(title) between 3 and 120),
  template text not null,
  language text not null default 'en' check (language in ('en', 'gu', 'hi')),
  status text not null default 'draft' check (status in ('draft', 'published')),
  blocks jsonb not null default '[]'::jsonb check (jsonb_typeof(blocks) = 'array'),
  published_at timestamptz,
  created_at timestamptz not null default now(),
  created_by uuid references crm.staff (id),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
comment on table crm.landing_page is 'A public page at /p/<slug>, made of blocks. Each page has its own campaign, so its visits and enquiries are counted like any other campaign. A page for an event carries the registration form.';
comment on column crm.landing_page.blocks is 'The page from top to bottom: a list of blocks, each {type, ...fields}. Checked by the server before saving.';
create trigger landing_page_touch before update on crm.landing_page for each row execute function crm_private.touch_updated_at();
create index landing_page_campaign_idx on crm.landing_page (campaign_id);
create index landing_page_programme_idx on crm.landing_page (programme_id) where programme_id is not null;

alter table crm.landing_page enable row level security;
create policy landing_page_read on crm.landing_page for select to authenticated using (crm_private.can_any('marketing.view') or crm_private.can_any('marketing.manage'));
create policy landing_page_update on crm.landing_page for update to authenticated using (crm_private.can_any('marketing.manage')) with check (crm_private.can_any('marketing.manage'));
grant select on crm.landing_page to authenticated;
grant update (title, language, blocks) on crm.landing_page to authenticated;
select crm_private.attach_audit();

-- Makes a page and the campaign that counts its visits and enquiries.
create function crm_private.landing_page_create(p jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_centre uuid := nullif(p ->> 'centre_id', '')::uuid; v_prog uuid := nullif(p ->> 'programme_id', '')::uuid; v_slug text := lower(btrim(coalesce(p ->> 'slug', '')));
  v_title text := btrim(coalesce(p ->> 'title', '')); v_campaign uuid; v_id uuid; v_short text;
begin
  if not crm_private.can_any('marketing.manage') then raise exception 'You are not allowed to make pages' using errcode = 'insufficient_privilege'; end if;
  if char_length(v_title) < 3 then raise exception 'Enter a title for the page' using errcode = 'check_violation'; end if;
  if v_slug !~ '^[a-z0-9][a-z0-9-]{2,59}$' then raise exception 'The page address may use small letters, numbers and dashes only' using errcode = 'check_violation'; end if;
  if exists (select 1 from crm.landing_page where slug = v_slug) then raise exception 'That page address is already used. Pick another.' using errcode = 'check_violation'; end if;
  if v_prog is not null then
    select centre_id into v_centre from crm.programme where id = v_prog and deleted_at is null;
    if v_centre is null then raise exception 'Event not found' using errcode = 'check_violation'; end if;
  end if;
  if v_centre is null or not exists (select 1 from crm.centre where id = v_centre and deleted_at is null) then raise exception 'Pick the centre' using errcode = 'check_violation'; end if;
  loop
    v_short := left(translate(encode(extensions.gen_random_bytes(8), 'hex'), '01', 'xy'), 8);
    exit when not exists (select 1 from crm.campaign where short_code = v_short);
  end loop;
  insert into crm.campaign (centre_id, source_id, code, name, kind, short_code, created_by)
  values (v_centre, (select id from crm.source where code = 'LANDING_PAGE'), 'PAGE_' || upper(replace(v_slug, '-', '_')) || '_' || upper(left(v_short, 4)), 'Page: ' || left(v_title, 110), 'online', v_short, crm_private.current_staff_id())
  returning id into v_campaign;
  insert into crm.landing_page (centre_id, campaign_id, programme_id, slug, title, template, language, blocks, created_by)
  values (v_centre, v_campaign, v_prog, v_slug, left(v_title, 120), coalesce(nullif(p ->> 'template', ''), 'blank'), coalesce(nullif(p ->> 'language', ''), 'en'), coalesce(p -> 'blocks', '[]'::jsonb), crm_private.current_staff_id())
  returning id into v_id;
  perform crm_private.write_event('landing_page.created', v_centre, 'landing_page', v_id, jsonb_build_object('landing_page_id', v_id, 'campaign_id', v_campaign, 'slug', v_slug));
  return v_id;
end $$;

-- Puts a page live, or takes it down.
create function crm_private.landing_page_set_status(p_page uuid, p_status text) returns void
language plpgsql security definer set search_path = '' as $$
declare lp crm.landing_page;
begin
  if not crm_private.can_any('marketing.manage') then raise exception 'You are not allowed to publish pages' using errcode = 'insufficient_privilege'; end if;
  select * into lp from crm.landing_page where id = p_page and deleted_at is null for update;
  if lp.id is null then raise exception 'Page not found'; end if;
  if p_status not in ('draft', 'published') then raise exception 'Unknown status' using errcode = 'check_violation'; end if;
  if lp.status = p_status then return; end if;
  if p_status = 'published' and jsonb_array_length(lp.blocks) = 0 then raise exception 'Add at least one block before putting the page live' using errcode = 'check_violation'; end if;
  update crm.landing_page set status = p_status, published_at = case when p_status = 'published' then now() else published_at end where id = lp.id;
  perform crm_private.write_event(case when p_status = 'published' then 'landing_page.published' else 'landing_page.unpublished' end, lp.centre_id, 'landing_page', lp.id,
    jsonb_build_object('landing_page_id', lp.id, 'slug', lp.slug));
end $$;

-- What the public page shows. Counts one visit. Gives nothing for a page that is not live.
create function crm_private.api_landing_page(p_slug text, p_device text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare lp crm.landing_page; c crm.campaign; pr crm.programme; v_prog jsonb; v_taken int;
begin
  select * into lp from crm.landing_page where slug = lower(coalesce(p_slug, '')) and status = 'published' and deleted_at is null;
  if lp.id is null then return null; end if;
  select * into c from crm.campaign where id = lp.campaign_id;
  insert into crm.campaign_click (campaign_id, device) values (c.id, left(p_device, 20));
  if lp.programme_id is not null then
    select * into pr from crm.programme where id = lp.programme_id and deleted_at is null;
    if pr.id is not null then
      select count(*) into v_taken from crm.programme_registration r where r.programme_id = pr.id and r.deleted_at is null and r.status in ('pending', 'registered');
      v_prog := jsonb_build_object('name', pr.name, 'tagline', pr.tagline, 'start_date', pr.start_date, 'end_date', pr.end_date, 'venue_name', pr.venue_name, 'venue_city', pr.venue_city,
        'open', pr.registration_open and (pr.capacity is null or v_taken < pr.capacity),
        'full', pr.capacity is not null and v_taken >= pr.capacity,
        'categories', coalesce((select jsonb_agg(jsonb_build_object('id', k.id, 'name', k.name, 'fee_paise', k.fee_paise) order by k.display_order, k.name)
                                from crm.programme_category k where k.programme_id = pr.id and k.active and k.deleted_at is null), '[]'::jsonb));
    end if;
  end if;
  return jsonb_build_object('title', lp.title, 'language', lp.language, 'blocks', lp.blocks, 'code', c.short_code, 'programme', v_prog);
end $$;

-- A member of the public registers for an event from its page. The registration waits for approval.
create function crm_private.api_public_programme_register(p_slug text, p_name text, p_mobile text, p_organisation text, p_city text, p_category uuid, p_consent boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare lp crm.landing_page; c crm.campaign; pr crm.programme; v_person uuid; v_h1 text; v_id uuid; v_recent int; v_taken int; old crm.programme_registration; r jsonb;
  v_sorry constant text := 'We could not register you here. Please call Health1.';
begin
  select * into lp from crm.landing_page where slug = lower(coalesce(p_slug, '')) and status = 'published' and deleted_at is null and programme_id is not null;
  if lp.id is null then return jsonb_build_object('ok', false, 'error', 'This page is no longer in use. Please call Health1.'); end if;
  select * into pr from crm.programme where id = lp.programme_id and deleted_at is null;
  select * into c from crm.campaign where id = lp.campaign_id;
  if pr.id is null or not pr.registration_open then return jsonb_build_object('ok', false, 'error', 'Registration is closed.'); end if;
  if not coalesce(p_consent, false) then return jsonb_build_object('ok', false, 'error', 'Please tick the box so that Health1 may contact you.'); end if;
  if char_length(btrim(coalesce(p_name, ''))) < 2 then return jsonb_build_object('ok', false, 'error', 'Please enter your name.'); end if;
  if coalesce(p_mobile, '') !~ '^\+91[6-9][0-9]{9}$' then return jsonb_build_object('ok', false, 'error', 'Please enter your 10-digit mobile number.'); end if;
  if exists (select 1 from crm.programme_category k where k.programme_id = pr.id and k.active and k.deleted_at is null)
     and not exists (select 1 from crm.programme_category k where k.id = p_category and k.programme_id = pr.id and k.active and k.deleted_at is null) then
    return jsonb_build_object('ok', false, 'error', 'Please pick the kind of registration.');
  end if;
  select count(*) into v_recent from crm.programme_registration x where x.programme_id = pr.id and x.created_at > now() - interval '1 minute';
  if v_recent >= 30 then return jsonb_build_object('ok', false, 'error', 'We are receiving many requests. Please try again in a minute.'); end if;
  select count(*) into v_taken from crm.programme_registration x where x.programme_id = pr.id and x.deleted_at is null and x.status in ('pending', 'registered');
  if pr.capacity is not null and v_taken >= pr.capacity then return jsonb_build_object('ok', false, 'error', 'All places are taken.'); end if;

  if pr.programme_type in ('public_talk', 'camp') then
    -- Members of the public become leads with this page's campaign as the source.
    r := crm_private.lead_intake(jsonb_strip_nulls(jsonb_build_object('full_name', btrim(p_name), 'mobile', p_mobile, 'centre_id', pr.centre_id, 'source_code', 'LANDING_PAGE',
      'campaign_code', c.code, 'kind', 'form', 'city', left(nullif(btrim(coalesce(p_city, '')), ''), 80), 'concern', 'Registered for ' || pr.name, 'entry_point', 'public:programme:' || pr.code,
      'utm_source', 'landing_page', 'utm_campaign', c.code)));
    v_person := (r ->> 'person_id')::uuid;
    select health1_id into v_h1 from crm.person where id = v_person;
  else
    select x.person_id, x.health1_id into v_person, v_h1
    from crm_private.person_resolve(pr.centre_id, btrim(p_name), p_mobile, null, left(nullif(btrim(coalesce(p_city, '')), ''), 80), null, 'public:programme:' || pr.code, false) x;
  end if;

  select * into old from crm.programme_registration x where x.programme_id = pr.id and x.person_id = v_person;
  if old.id is not null then
    if old.deleted_at is null and old.status in ('pending', 'registered') then return jsonb_build_object('ok', true, 'already', true); end if;
    if old.deleted_at is not null or old.status <> 'cancelled' then return jsonb_build_object('ok', false, 'error', v_sorry); end if;
    update crm.programme_registration set status = 'pending', status_notes = 'Registered again from the public page', status_changed_at = now(), category_id = coalesce(p_category, category_id) where id = old.id;
    v_id := old.id;
  else
    insert into crm.programme_registration (centre_id, programme_id, person_id, category_id, status, organisation, city, mobile_as_entered, utm_source, utm_campaign, registered_at)
    values (pr.centre_id, pr.id, v_person, p_category, 'pending', left(nullif(btrim(coalesce(p_organisation, '')), ''), 200), left(nullif(btrim(coalesce(p_city, '')), ''), 80), p_mobile, 'landing_page', c.code, now())
    returning id into v_id;
  end if;
  insert into crm.consent (centre_id, person_id, purpose, channel, granted, wording_version, captured_via)
  values (pr.centre_id, v_person, 'care_communication', 'all', true, 'event-form-v1', 'public_form');
  perform crm_private.write_event('programme.registration.created', pr.centre_id, 'programme_registration', v_id,
    jsonb_build_object('registration_id', v_id, 'programme_id', pr.id, 'category_id', p_category, 'landing_page_id', lp.id), v_person, v_h1, null, null, null, 'public_form', 'patient');
  return jsonb_build_object('ok', true);
end $$;

create function crm.landing_page_create(p jsonb) returns uuid language sql set search_path = '' as $$ select crm_private.landing_page_create(p) $$;
create function crm.landing_page_set_status(p_page uuid, p_status text) returns void language sql set search_path = '' as $$ select crm_private.landing_page_set_status(p_page, p_status) $$;
create function crm.api_landing_page(p_slug text, p_device text) returns jsonb language sql set search_path = '' as $$ select crm_private.api_landing_page(p_slug, p_device) $$;
create function crm.api_public_programme_register(p_slug text, p_name text, p_mobile text, p_organisation text, p_city text, p_category uuid, p_consent boolean) returns jsonb
language sql set search_path = '' as $$ select crm_private.api_public_programme_register(p_slug, p_name, p_mobile, p_organisation, p_city, p_category, p_consent) $$;

revoke execute on function crm_private.landing_page_create(jsonb), crm_private.landing_page_set_status(uuid, text), crm.landing_page_create(jsonb), crm.landing_page_set_status(uuid, text),
  crm_private.api_landing_page(text, text), crm.api_landing_page(text, text),
  crm_private.api_public_programme_register(text, text, text, text, text, uuid, boolean), crm.api_public_programme_register(text, text, text, text, text, uuid, boolean) from public, anon;
grant execute on function crm_private.landing_page_create(jsonb), crm_private.landing_page_set_status(uuid, text), crm.landing_page_create(jsonb), crm.landing_page_set_status(uuid, text) to authenticated, service_role;
grant execute on function crm_private.api_landing_page(text, text), crm.api_landing_page(text, text),
  crm_private.api_public_programme_register(text, text, text, text, text, uuid, boolean), crm.api_public_programme_register(text, text, text, text, text, uuid, boolean) to anon, authenticated, service_role;
