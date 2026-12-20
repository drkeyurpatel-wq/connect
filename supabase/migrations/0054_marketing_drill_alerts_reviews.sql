-- Phase 5, slice 4: the leads behind each marketing number, campaigns that need a look, and the reviews list. Touches nothing in public.
-- Rollback: drop view crm.review_summary, crm.review_live; drop function crm.review_reply(uuid, text), crm.review_add(jsonb) and their crm_private twins,
--   crm.marketing_alerts(uuid), crm.marketing_leads(date, date, uuid, uuid, uuid, text); drop table crm.review;
--   delete permission review.reply with its role rows, task type REVIEW_LOW and sla policy REVIEW_24H.

-- The leads counted in one number on the Marketing screen. Same rules as crm.marketing_return, so the list always matches the number.
create function crm.marketing_leads(p_from date, p_to date, p_centre uuid, p_campaign uuid, p_source uuid, p_step text)
returns table (lead_id uuid)
language sql stable set search_path = '' as $$
  select le.id
  from crm.lead le
  where le.deleted_at is null and not le.is_training and (p_centre is null or le.centre_id = p_centre)
    and (le.created_at at time zone 'Asia/Kolkata')::date between p_from and p_to
    and (p_source is null or le.source_id = p_source)
    and (p_source is null or le.campaign_id is not distinct from p_campaign)
    and case p_step
      when 'leads' then true
      when 'contacted' then le.first_response_at is not null
      when 'appointments' then exists (select 1 from crm.appointment a where a.lead_id = le.id and a.deleted_at is null)
      when 'visits' then exists (select 1 from crm.opd_visit v where v.lead_id = le.id and v.deleted_at is null and v.status <> 'cancelled')
      when 'admissions' then exists (select 1 from crm.admission_case c join crm.admission ad on ad.admission_case_id = c.id and ad.deleted_at is null and ad.admitted_at is not null
                                     where c.lead_id = le.id and c.deleted_at is null)
      else false end
  order by le.created_at desc
  limit 500
$$;

-- Campaigns that need a look: spend over or close to the budget, and running campaigns that brought no lead in the last 48 hours.
create function crm.marketing_alerts(p_centre uuid default null)
returns table (campaign_id uuid, campaign_name text, alert text, spend_paise bigint, budget_paise bigint)
language sql stable set search_path = '' as $$
  with c as (
    select ca.id, ca.name, ca.budget_paise, ca.starts_on, ca.ends_on, ca.created_at,
      coalesce((select sum(os.amount_paise) from crm.offline_spend os where os.campaign_id = ca.id and os.deleted_at is null), 0)::bigint as spend
    from crm.campaign ca
    where ca.deleted_at is null and ca.active and (p_centre is null or ca.centre_id is null or ca.centre_id = p_centre)
  )
  select c.id, c.name, 'over_budget', c.spend, c.budget_paise from c where c.budget_paise > 0 and c.spend > c.budget_paise
  union all
  select c.id, c.name, 'near_budget', c.spend, c.budget_paise from c where c.budget_paise > 0 and c.spend <= c.budget_paise and c.spend * 10 >= c.budget_paise * 9
  union all
  select c.id, c.name, 'no_leads_48h', c.spend, c.budget_paise from c
  where c.created_at < now() - interval '48 hours'
    and (c.starts_on is null or c.starts_on <= (now() at time zone 'Asia/Kolkata')::date - 2)
    and (c.ends_on is null or c.ends_on >= (now() at time zone 'Asia/Kolkata')::date)
    and (c.spend > 0 or exists (select 1 from crm.campaign_click k where k.campaign_id = c.id and k.clicked_at > now() - interval '48 hours'))
    and not exists (select 1 from crm.lead le where le.campaign_id = c.id and le.deleted_at is null and not le.is_training and le.created_at > now() - interval '48 hours')
$$;
grant execute on function crm.marketing_leads(date, date, uuid, uuid, uuid, text), crm.marketing_alerts(uuid) to authenticated, service_role;
revoke execute on function crm.marketing_leads(date, date, uuid, uuid, uuid, text), crm.marketing_alerts(uuid) from public, anon;

-- Reviews.
create table crm.review (
  id uuid primary key default gen_random_uuid(),
  centre_id uuid not null references crm.centre (id),
  consultant_id uuid references crm.consultant (id),
  platform text not null check (platform in ('google', 'practo', 'justdial', 'facebook', 'other')),
  rating int not null check (rating between 1 and 5),
  reviewer_name text,
  review_text text,
  reviewed_on date not null,
  review_url text check (review_url is null or review_url ~ '^https://'),
  external_id text unique,
  entered_by_hand boolean not null default true,
  reply_text text,
  replied_at timestamptz,
  replied_by uuid references crm.staff (id),
  task_id uuid references crm.task (id),
  created_at timestamptz not null default now(),
  created_by uuid references crm.staff (id),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
comment on table crm.review is 'A public review of a centre or a consultant (Google and listing sites). Entered by hand until the Google Business Profile connector is live. The reply text is a record of what was posted on the platform.';
create trigger review_touch before update on crm.review for each row execute function crm_private.touch_updated_at();
create index review_centre_idx on crm.review (centre_id, reviewed_on desc);

insert into crm.permission (code, name, permission_group, display_order) values ('review.reply', 'Add public reviews and record replies', 'general', 51) on conflict (code) do nothing;
insert into crm.role_permission (role_id, permission_id)
select r.id, p.id from crm.role r, crm.permission p
where p.code = 'review.reply' and r.code in ('marketing_head', 'unit_head', 'cmd', 'app_admin')
  and not exists (select 1 from crm.role_permission x where x.role_id = r.id and x.permission_id = p.id);

alter table crm.review enable row level security;
create policy review_read on crm.review for select to authenticated
  using (crm_private.can('marketing.view', centre_id) or crm_private.can('review.reply', centre_id) or crm_private.can('survey.view', centre_id));
revoke insert, update, delete on crm.review from authenticated;
grant select on crm.review to authenticated;
select crm_private.attach_audit();

insert into crm.sla_policy (code, name, target_minutes, warn_percent) values ('REVIEW_24H', 'Low review: reply within 24 hours', 1440, 66) on conflict (code) do nothing;
insert into crm.sla_escalation_level (sla_policy_id, level, after_minutes, to_role_id)
select sp.id, 1, 240, r.id from crm.sla_policy sp, crm.role r where sp.code = 'REVIEW_24H' and r.code = 'unit_head'
on conflict (sla_policy_id, level) do nothing;
insert into crm.task_type (code, name, owner_role_id, sla_policy_id)
select 'REVIEW_LOW', 'Low review: reply and put it right', r.id, sp.id from crm.role r, crm.sla_policy sp where r.code = 'marketing_head' and sp.code = 'REVIEW_24H'
on conflict (code) do nothing;

create function crm_private.review_add(p jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_centre uuid := nullif(p ->> 'centre_id', '')::uuid; v_cons uuid := nullif(p ->> 'consultant_id', '')::uuid; v_rating int := (p ->> 'rating')::int;
  v_day date := nullif(p ->> 'reviewed_on', '')::date; v_id uuid; v_tt uuid; v_task uuid; v_event uuid;
begin
  if v_centre is null or not exists (select 1 from crm.centre where id = v_centre and deleted_at is null) then raise exception 'Pick the centre' using errcode = 'check_violation'; end if;
  if not (crm_private.can('review.reply', v_centre) or crm_private.can('marketing.manage', v_centre)) then
    raise exception 'You are not allowed to add reviews for this centre' using errcode = 'insufficient_privilege';
  end if;
  if v_rating is null or v_rating not between 1 and 5 then raise exception 'Pick the stars, 1 to 5' using errcode = 'check_violation'; end if;
  if v_day is null or v_day > (now() at time zone 'Asia/Kolkata')::date then raise exception 'Enter the day of the review; it cannot be in the future' using errcode = 'check_violation'; end if;
  if v_cons is not null and not exists (select 1 from crm.consultant where id = v_cons and deleted_at is null) then raise exception 'Doctor not found' using errcode = 'check_violation'; end if;
  insert into crm.review (centre_id, consultant_id, platform, rating, reviewer_name, review_text, reviewed_on, review_url, created_by)
  values (v_centre, v_cons, coalesce(nullif(p ->> 'platform', ''), 'google'), v_rating, left(nullif(btrim(coalesce(p ->> 'reviewer_name', '')), ''), 120),
    left(nullif(btrim(coalesce(p ->> 'review_text', '')), ''), 2000), v_day, nullif(btrim(coalesce(p ->> 'review_url', '')), ''), crm_private.current_staff_id())
  returning id into v_id;
  v_event := crm_private.write_event('review.received', v_centre, 'review', v_id, jsonb_strip_nulls(jsonb_build_object('review_id', v_id, 'rating', v_rating, 'consultant_id', v_cons)));
  if v_rating <= 3 then
    select id into v_tt from crm.task_type where code = 'REVIEW_LOW' and active and deleted_at is null;
    if v_tt is not null then
      v_task := crm_private.create_task(v_tt, v_centre, null, null, 'review', v_id, v_event, null);
      update crm.review set task_id = v_task where id = v_id;
    end if;
  end if;
  return v_id;
end $$;

create function crm_private.review_reply(p_review uuid, p_text text) returns void
language plpgsql security definer set search_path = '' as $$
declare r crm.review; v_text text := btrim(coalesce(p_text, ''));
begin
  select * into r from crm.review where id = p_review and deleted_at is null for update;
  if r.id is null then raise exception 'Review not found'; end if;
  if not (crm_private.can('review.reply', r.centre_id) or crm_private.can('marketing.manage', r.centre_id)) then
    raise exception 'You are not allowed to reply to reviews for this centre' using errcode = 'insufficient_privilege';
  end if;
  if r.replied_at is not null then raise exception 'A reply is already recorded for this review' using errcode = 'check_violation'; end if;
  if char_length(v_text) < 10 then raise exception 'Write the reply that was posted, at least a sentence' using errcode = 'check_violation'; end if;
  update crm.review set reply_text = left(v_text, 2000), replied_at = now(), replied_by = crm_private.current_staff_id() where id = r.id;
  if r.task_id is not null then perform crm_private.finish_task(r.task_id, 'done', 'Reply recorded', 'screen', null, null); end if;
  perform crm_private.write_event('review.replied', r.centre_id, 'review', r.id, jsonb_build_object('review_id', r.id, 'rating', r.rating));
end $$;

create function crm.review_add(p jsonb) returns uuid language sql set search_path = '' as $$ select crm_private.review_add(p) $$;
create function crm.review_reply(p_review uuid, p_text text) returns void language sql set search_path = '' as $$ select crm_private.review_reply(p_review, p_text) $$;
revoke execute on function crm_private.review_add(jsonb), crm_private.review_reply(uuid, text), crm.review_add(jsonb), crm.review_reply(uuid, text) from public, anon;
grant execute on function crm_private.review_add(jsonb), crm_private.review_reply(uuid, text), crm.review_add(jsonb), crm.review_reply(uuid, text) to authenticated, service_role;

create view crm.review_live with (security_invoker = true) as
  select r.id, r.centre_id, c.name as centre_name, r.consultant_id, d.full_name as consultant_name, r.platform, r.rating, r.reviewer_name, r.review_text, r.reviewed_on, r.review_url,
    r.reply_text, r.replied_at, s.full_name as replied_by_name, r.task_id, (r.rating <= 3 and r.replied_at is null) as needs_reply, r.created_at
  from crm.review r join crm.centre c on c.id = r.centre_id left join crm.consultant d on d.id = r.consultant_id left join crm.staff s on s.id = r.replied_by
  where r.deleted_at is null;

create view crm.review_summary with (security_invoker = true) as
  select r.centre_id, c.name as centre_name, count(*)::int as reviews, round(avg(r.rating), 1) as average_rating,
    count(*) filter (where r.rating <= 3)::int as low, count(*) filter (where r.rating <= 3 and r.replied_at is null)::int as low_not_replied
  from crm.review r join crm.centre c on c.id = r.centre_id
  where r.deleted_at is null
  group by r.centre_id, c.name;
grant select on crm.review_live, crm.review_summary to authenticated;
