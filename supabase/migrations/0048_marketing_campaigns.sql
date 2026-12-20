-- Phase 5, slice 1: campaigns with a short link and QR code, the offline spend ledger, a public enquiry form, and the marketing return numbers.
-- Touches nothing in public.
-- Rollback: drop function crm.marketing_return(date, date, uuid), crm.api_public_enquiry(text, text, text, text, boolean), crm.api_campaign_click(text, text) and the crm_private twins;
--   drop table crm.campaign_click, crm.offline_spend; alter table crm.campaign drop column kind, drop column short_code, drop column target_url, drop column budget_paise, drop column note;
--   delete permissions marketing.view and marketing.manage with their role rows; delete sources HOARDING, PRINT, RADIO.

alter table crm.campaign
  add column kind text not null default 'online' check (kind in ('online', 'hoarding', 'print', 'radio', 'camp', 'sponsorship', 'other')),
  add column short_code text unique check (short_code ~ '^[a-z0-9]{4,12}$'),
  add column target_url text check (target_url is null or target_url ~ '^https://'),
  add column budget_paise bigint check (budget_paise is null or budget_paise >= 0),
  add column note text;
comment on column crm.campaign.short_code is 'The code in the short link and QR code, /go/<code>. Each hoarding, print ad or banner gets its own campaign and so its own code.';
comment on column crm.campaign.target_url is 'Where the short link sends people. Empty means the Health1 enquiry form for this campaign.';

create table crm.offline_spend (
  id uuid primary key default gen_random_uuid(),
  centre_id uuid references crm.centre (id),
  campaign_id uuid not null references crm.campaign (id),
  spent_on date not null,
  amount_paise bigint not null check (amount_paise > 0),
  description text,
  created_at timestamptz not null default now(),
  created_by uuid references crm.staff (id),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
comment on table crm.offline_spend is 'Money spent on a campaign outside the ad platforms: hoardings, print, radio, camps, sponsorships. Amounts in paise.';
create trigger offline_spend_touch before update on crm.offline_spend for each row execute function crm_private.touch_updated_at();
create index offline_spend_campaign_idx on crm.offline_spend (campaign_id, spent_on);

create table crm.campaign_click (
  id bigint generated always as identity primary key,
  campaign_id uuid not null references crm.campaign (id),
  clicked_at timestamptz not null default now(),
  device text
);
comment on table crm.campaign_click is 'One row each time a campaign''s short link or QR code is opened. Holds nothing about the person.';
create index campaign_click_idx on crm.campaign_click (campaign_id, clicked_at);

insert into crm.permission (code, name, permission_group, display_order) values
  ('marketing.view', 'See campaigns and what they bring in', 'general', 49),
  ('marketing.manage', 'Add campaigns and enter spend', 'general', 50)
on conflict (code) do nothing;
insert into crm.role_permission (role_id, permission_id)
select r.id, p.id from crm.role r, crm.permission p
where ((p.code = 'marketing.view' and r.code in ('cmd', 'unit_head', 'team_lead', 'marketing_head', 'app_admin'))
    or (p.code = 'marketing.manage' and r.code in ('marketing_head', 'app_admin')))
  and not exists (select 1 from crm.role_permission x where x.role_id = r.id and x.permission_id = p.id);

alter table crm.offline_spend enable row level security;
alter table crm.campaign_click enable row level security;
create policy offline_spend_read on crm.offline_spend for select to authenticated using (crm_private.can_any('marketing.view'));
create policy offline_spend_insert on crm.offline_spend for insert to authenticated with check (crm_private.can_any('marketing.manage'));
create policy offline_spend_update on crm.offline_spend for update to authenticated using (crm_private.can_any('marketing.manage')) with check (crm_private.can_any('marketing.manage'));
grant select, insert, update on crm.offline_spend to authenticated;
create policy campaign_click_read on crm.campaign_click for select to authenticated using (crm_private.can_any('marketing.view'));
revoke insert, update, delete on crm.campaign_click from authenticated;
alter policy campaign_add on crm.campaign with check (crm_private.can_any('masters.manage') or crm_private.can_any('marketing.manage'));
alter policy campaign_change on crm.campaign using (crm_private.can_any('masters.manage') or crm_private.can_any('marketing.manage'))
  with check (crm_private.can_any('masters.manage') or crm_private.can_any('marketing.manage'));
select crm_private.attach_audit();

insert into crm.source (code, name, channel, quality_score, display_order) values
  ('HOARDING', 'Hoarding or banner', 'other', 50, 30), ('PRINT', 'Newspaper or print', 'other', 50, 31), ('RADIO', 'Radio', 'other', 50, 32)
on conflict (code) do nothing;

create function crm_private.api_campaign_click(p_code text, p_device text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare c crm.campaign;
begin
  select * into c from crm.campaign where short_code = lower(coalesce(p_code, '')) and active and deleted_at is null;
  if c.id is null then return null; end if;
  insert into crm.campaign_click (campaign_id, device) values (c.id, left(p_device, 20));
  return jsonb_build_object('campaign_code', c.code, 'name', c.name, 'target_url', c.target_url);
end $$;

create function crm_private.api_public_enquiry(p_code text, p_name text, p_mobile text, p_concern text, p_consent boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare c crm.campaign; v_source text; v_centre uuid; r jsonb; v_recent int;
begin
  select * into c from crm.campaign where short_code = lower(coalesce(p_code, '')) and active and deleted_at is null;
  if c.id is null then return jsonb_build_object('ok', false, 'error', 'This link is no longer in use. Please call Health1.'); end if;
  if not coalesce(p_consent, false) then return jsonb_build_object('ok', false, 'error', 'Please tick the box so that Health1 may contact you.'); end if;
  if char_length(btrim(coalesce(p_name, ''))) < 2 then return jsonb_build_object('ok', false, 'error', 'Please enter your name.'); end if;
  if coalesce(p_mobile, '') !~ '^\+91[6-9][0-9]{9}$' then return jsonb_build_object('ok', false, 'error', 'Please enter your 10-digit mobile number.'); end if;
  select count(*) into v_recent from crm.touch t where t.campaign_id = c.id and t.occurred_at > now() - interval '1 minute';
  if v_recent >= 30 then return jsonb_build_object('ok', false, 'error', 'We are receiving many requests. Please try again in a minute, or call Health1.'); end if;
  select code into v_source from crm.source where id = c.source_id;
  v_centre := coalesce(c.centre_id, (select id from crm.centre where active and deleted_at is null order by display_order limit 1));
  r := crm_private.lead_intake(jsonb_strip_nulls(jsonb_build_object('full_name', btrim(p_name), 'mobile', p_mobile, 'centre_id', v_centre, 'source_code', v_source,
    'campaign_code', c.code, 'kind', 'form', 'concern', left(nullif(btrim(coalesce(p_concern, '')), ''), 500), 'entry_point', 'public:enquiry',
    'utm_source', 'qr', 'utm_campaign', c.code)));
  insert into crm.consent (centre_id, person_id, purpose, channel, granted, wording_version, captured_via)
  values (v_centre, (r ->> 'person_id')::uuid, 'care_communication', 'all', true, 'enquiry-form-v1', 'public_form');
  return jsonb_build_object('ok', true);
end $$;

create function crm.api_campaign_click(p_code text, p_device text default null) returns jsonb language sql set search_path = '' as $$ select crm_private.api_campaign_click(p_code, p_device) $$;
create function crm.api_public_enquiry(p_code text, p_name text, p_mobile text, p_concern text, p_consent boolean) returns jsonb
language sql set search_path = '' as $$ select crm_private.api_public_enquiry(p_code, p_name, p_mobile, p_concern, p_consent) $$;

create function crm.marketing_return(p_from date, p_to date, p_centre uuid default null)
returns table (campaign_id uuid, campaign_name text, campaign_code text, kind text, short_code text, source_id uuid, source_name text, budget_paise bigint,
  clicks bigint, leads bigint, contacted bigint, appointments bigint, visits bigint, advised bigint, admissions bigint, spend_paise bigint)
language sql stable set search_path = '' as $$
  with l as (
    select le.id, le.campaign_id, le.source_id, le.first_response_at
    from crm.lead le
    where le.deleted_at is null and not le.is_training and (p_centre is null or le.centre_id = p_centre)
      and (le.created_at at time zone 'Asia/Kolkata')::date between p_from and p_to
  ), g as (
    select l.campaign_id, l.source_id, count(*) as leads, count(l.first_response_at) as contacted,
      count(*) filter (where exists (select 1 from crm.appointment a where a.lead_id = l.id and a.deleted_at is null)) as appointments,
      count(*) filter (where exists (select 1 from crm.opd_visit v where v.lead_id = l.id and v.deleted_at is null and v.status <> 'cancelled')) as visits,
      count(*) filter (where exists (select 1 from crm.admission_case c where c.lead_id = l.id and c.deleted_at is null)) as advised,
      count(*) filter (where exists (select 1 from crm.admission_case c join crm.admission ad on ad.admission_case_id = c.id and ad.deleted_at is null and ad.admitted_at is not null
                                     where c.lead_id = l.id and c.deleted_at is null)) as admissions
    from l group by l.campaign_id, l.source_id
  ), k as (
    select coalesce(g.campaign_id, c.id) as campaign_id, coalesce(g.source_id, c.source_id) as source_id, g.leads, g.contacted, g.appointments, g.visits, g.advised, g.admissions
    from g full join (select id, source_id from crm.campaign where deleted_at is null and active and (p_centre is null or centre_id is null or centre_id = p_centre)) c on c.id = g.campaign_id
  )
  select k.campaign_id, c.name, c.code, c.kind, c.short_code, k.source_id, s.name, c.budget_paise,
    coalesce((select count(*) from crm.campaign_click cc where cc.campaign_id = k.campaign_id and (cc.clicked_at at time zone 'Asia/Kolkata')::date between p_from and p_to), 0),
    coalesce(k.leads, 0), coalesce(k.contacted, 0), coalesce(k.appointments, 0), coalesce(k.visits, 0), coalesce(k.advised, 0), coalesce(k.admissions, 0),
    coalesce((select sum(os.amount_paise) from crm.offline_spend os where os.campaign_id = k.campaign_id and os.deleted_at is null and os.spent_on between p_from and p_to), 0)::bigint
  from k join crm.source s on s.id = k.source_id left join crm.campaign c on c.id = k.campaign_id
  order by coalesce(k.leads, 0) desc, s.name
$$;

revoke execute on function crm_private.api_campaign_click(text, text), crm_private.api_public_enquiry(text, text, text, text, boolean), crm.marketing_return(date, date, uuid) from public, anon;
grant execute on function crm_private.api_campaign_click(text, text), crm_private.api_public_enquiry(text, text, text, text, boolean),
  crm.api_campaign_click(text, text), crm.api_public_enquiry(text, text, text, text, boolean) to anon, authenticated, service_role;
grant execute on function crm.marketing_return(date, date, uuid) to authenticated, service_role;
