-- Phase 6, slice 2: referring doctors with field visits and referred patients, and corporate accounts with contracts. Touches nothing in public.
-- By rule, nothing here holds a fee, commission or payout: the module records relationships, activity and outcomes only.
-- Rollback: drop view crm.corporate_live, crm.referral_live, crm.referrer_live; drop function crm.corporate_lead_add(jsonb), crm.referral_add(jsonb),
--   crm.referrer_visit_record(uuid, text, date, numeric, numeric) and their crm_private twins; alter table crm.lead drop column corporate_account_id;
--   drop table crm.corporate_contract, crm.corporate_account, crm.referral, crm.referrer_visit, crm.referrer; delete permissions network.view, network.manage with their role rows.

create table crm.referrer (
  id uuid primary key default gen_random_uuid(),
  centre_id uuid not null references crm.centre (id),
  kind text not null default 'doctor' check (kind in ('doctor', 'clinic', 'hospital', 'other')),
  full_name text not null check (char_length(full_name) between 2 and 120),
  clinic_name text,
  speciality_text text,
  area text,
  city text,
  mobile text check (mobile is null or mobile ~ '^\+91[6-9][0-9]{9}$'),
  clinic_timings text,
  tier text not null default 'B' check (tier in ('A', 'B', 'C')),
  owner_staff_id uuid references crm.staff (id),
  person_id uuid references crm.person (id),
  notes text,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  created_by uuid references crm.staff (id),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
comment on table crm.referrer is 'A doctor, clinic or hospital that sends patients to Health1. Relationship and activity only; no fee, commission or payout is recorded anywhere.';

create table crm.referrer_visit (
  id uuid primary key default gen_random_uuid(),
  centre_id uuid not null references crm.centre (id),
  referrer_id uuid not null references crm.referrer (id),
  visited_by uuid references crm.staff (id),
  visited_at timestamptz not null default now(),
  latitude numeric(9, 6),
  longitude numeric(9, 6),
  notes text not null,
  next_visit_on date,
  created_at timestamptz not null default now(),
  created_by uuid references crm.staff (id),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
comment on table crm.referrer_visit is 'A field visit to a referrer, with where it was logged from when the phone gave a location.';

create table crm.referral (
  id uuid primary key default gen_random_uuid(),
  centre_id uuid not null references crm.centre (id),
  referrer_id uuid not null references crm.referrer (id),
  person_id uuid not null references crm.person (id),
  lead_id uuid references crm.lead (id),
  note text,
  referred_on date not null,
  share_status boolean not null default false,
  created_at timestamptz not null default now(),
  created_by uuid references crm.staff (id),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
comment on table crm.referral is 'One patient sent by one referrer. share_status records that the patient agreed the referrer may be told how they are doing.';

create table crm.corporate_account (
  id uuid primary key default gen_random_uuid(),
  centre_id uuid not null references crm.centre (id),
  kind text not null default 'corporate' check (kind in ('corporate', 'insurer', 'tpa', 'government', 'other')),
  name text not null check (char_length(name) between 2 and 160),
  contact_name text,
  contact_mobile text check (contact_mobile is null or contact_mobile ~ '^\+91[6-9][0-9]{9}$'),
  contact_email text,
  employee_count int check (employee_count is null or employee_count >= 0),
  credit_days int check (credit_days is null or credit_days between 0 and 365),
  owner_staff_id uuid references crm.staff (id),
  notes text,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  created_by uuid references crm.staff (id),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
comment on table crm.corporate_account is 'A company, insurer or scheme whose people come to Health1.';

create table crm.corporate_contract (
  id uuid primary key default gen_random_uuid(),
  centre_id uuid not null references crm.centre (id),
  corporate_account_id uuid not null references crm.corporate_account (id),
  title text not null check (char_length(title) between 2 and 160),
  starts_on date not null,
  ends_on date not null,
  tariff_note text,
  created_at timestamptz not null default now(),
  created_by uuid references crm.staff (id),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  check (ends_on >= starts_on)
);
comment on table crm.corporate_contract is 'A contract or tariff agreement with an account, with the dates it is valid for.';

alter table crm.lead add column corporate_account_id uuid references crm.corporate_account (id);
comment on column crm.lead.corporate_account_id is 'The corporate account this enquiry came through, when it did.';

create index referrer_centre_idx on crm.referrer (centre_id) where deleted_at is null;
create index referrer_visit_idx on crm.referrer_visit (referrer_id, visited_at desc);
create index referral_referrer_idx on crm.referral (referrer_id, referred_on desc);
create index referral_person_idx on crm.referral (person_id);
create index corporate_contract_idx on crm.corporate_contract (corporate_account_id, ends_on desc);
create index lead_corporate_idx on crm.lead (corporate_account_id) where corporate_account_id is not null;

insert into crm.permission (code, name, permission_group, display_order) values
  ('network.view', 'See referring doctors and corporate accounts', 'general', 53),
  ('network.manage', 'Add and change referring doctors, visits and corporate accounts', 'general', 54)
on conflict (code) do nothing;
insert into crm.role_permission (role_id, permission_id)
select r.id, p.id from crm.role r, crm.permission p
where ((p.code = 'network.view' and r.code in ('cmd', 'unit_head', 'team_lead', 'marketing_head', 'app_admin'))
    or (p.code = 'network.manage' and r.code in ('unit_head', 'marketing_head', 'app_admin')))
  and not exists (select 1 from crm.role_permission x where x.role_id = r.id and x.permission_id = p.id);

do $$
declare t text;
begin
  foreach t in array array['referrer', 'referrer_visit', 'referral', 'corporate_account', 'corporate_contract'] loop
    execute format('create trigger %I before update on crm.%I for each row execute function crm_private.touch_updated_at()', t || '_touch', t);
    execute format('alter table crm.%I enable row level security', t);
    execute format('create policy %I on crm.%I for select to authenticated using (crm_private.can(''network.view'', centre_id) or crm_private.can(''network.manage'', centre_id))', t || '_read', t);
    execute format('revoke insert, update, delete on crm.%I from authenticated', t);
    execute format('grant select on crm.%I to authenticated', t);
  end loop;
  foreach t in array array['referrer', 'corporate_account', 'corporate_contract'] loop
    execute format('create policy %I on crm.%I for insert to authenticated with check (crm_private.can(''network.manage'', centre_id))', t || '_add', t);
    execute format('create policy %I on crm.%I for update to authenticated using (crm_private.can(''network.manage'', centre_id)) with check (crm_private.can(''network.manage'', centre_id))', t || '_change', t);
    execute format('grant insert, update on crm.%I to authenticated', t);
  end loop;
end $$;
select crm_private.attach_audit();

create function crm_private.referrer_visit_record(p_referrer uuid, p_notes text, p_next date, p_lat numeric, p_lng numeric) returns uuid
language plpgsql security definer set search_path = '' as $$
declare r crm.referrer; v_id uuid; v_notes text := btrim(coalesce(p_notes, ''));
begin
  select * into r from crm.referrer where id = p_referrer and deleted_at is null;
  if r.id is null then raise exception 'Referrer not found'; end if;
  if not crm_private.can('network.manage', r.centre_id) then raise exception 'You are not allowed to log visits for this centre' using errcode = 'insufficient_privilege'; end if;
  if char_length(v_notes) < 3 then raise exception 'Write a line about the visit' using errcode = 'check_violation'; end if;
  if p_next is not null and p_next < (now() at time zone 'Asia/Kolkata')::date then raise exception 'The next visit date cannot be in the past' using errcode = 'check_violation'; end if;
  if (p_lat is null) <> (p_lng is null) or p_lat not between -90 and 90 or p_lng not between -180 and 180 then p_lat := null; p_lng := null; end if;
  insert into crm.referrer_visit (centre_id, referrer_id, visited_by, latitude, longitude, notes, next_visit_on, created_by)
  values (r.centre_id, r.id, crm_private.current_staff_id(), p_lat, p_lng, left(v_notes, 1000), p_next, crm_private.current_staff_id()) returning id into v_id;
  perform crm_private.write_event('referrer.visit.logged', r.centre_id, 'referrer_visit', v_id, jsonb_build_object('referrer_visit_id', v_id, 'referrer_id', r.id));
  return v_id;
end $$;

create function crm_private.referral_add(p jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare r crm.referrer; v_id uuid; j jsonb; v_person uuid; v_share boolean := coalesce((p ->> 'share_status')::boolean, false);
begin
  select * into r from crm.referrer where id = nullif(p ->> 'referrer_id', '')::uuid and deleted_at is null;
  if r.id is null then raise exception 'Referrer not found'; end if;
  if not crm_private.can('network.manage', r.centre_id) then raise exception 'You are not allowed to add referred patients for this centre' using errcode = 'insufficient_privilege'; end if;
  if char_length(btrim(coalesce(p ->> 'full_name', ''))) < 2 then raise exception 'Enter the patient''s name' using errcode = 'check_violation'; end if;
  if coalesce(p ->> 'mobile', '') !~ '^\+91[6-9][0-9]{9}$' then raise exception 'Enter a 10-digit mobile number' using errcode = 'check_violation'; end if;
  j := crm_private.lead_intake(jsonb_strip_nulls(jsonb_build_object('full_name', btrim(p ->> 'full_name'), 'mobile', p ->> 'mobile', 'centre_id', r.centre_id, 'source_code', 'REFERRER', 'kind', 'form',
    'concern', left(nullif(btrim(coalesce(p ->> 'note', '')), ''), 500), 'entry_point', 'referrer:' || r.id, 'is_training', coalesce((p ->> 'is_training')::boolean, false))));
  v_person := (j ->> 'person_id')::uuid;
  insert into crm.referral (centre_id, referrer_id, person_id, lead_id, note, referred_on, share_status, created_by)
  values (r.centre_id, r.id, v_person, (j ->> 'lead_id')::uuid, left(nullif(btrim(coalesce(p ->> 'note', '')), ''), 500), (now() at time zone 'Asia/Kolkata')::date, v_share, crm_private.current_staff_id())
  returning id into v_id;
  if v_share then
    insert into crm.consent (centre_id, person_id, purpose, channel, granted, wording_version, captured_via)
    values (r.centre_id, v_person, 'referrer_status', 'all', true, 'referrer-status-v1', 'staff_screen');
  end if;
  perform crm_private.write_event('referral.received', r.centre_id, 'referral', v_id, jsonb_build_object('referral_id', v_id, 'referrer_id', r.id), v_person);
  return v_id;
end $$;

create function crm_private.corporate_lead_add(p jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare a crm.corporate_account; j jsonb; v_lead uuid;
begin
  select * into a from crm.corporate_account where id = nullif(p ->> 'account_id', '')::uuid and deleted_at is null;
  if a.id is null then raise exception 'Account not found'; end if;
  if not crm_private.can('network.manage', a.centre_id) then raise exception 'You are not allowed to add enquiries for this centre' using errcode = 'insufficient_privilege'; end if;
  if char_length(btrim(coalesce(p ->> 'full_name', ''))) < 2 then raise exception 'Enter the person''s name' using errcode = 'check_violation'; end if;
  if coalesce(p ->> 'mobile', '') !~ '^\+91[6-9][0-9]{9}$' then raise exception 'Enter a 10-digit mobile number' using errcode = 'check_violation'; end if;
  j := crm_private.lead_intake(jsonb_strip_nulls(jsonb_build_object('full_name', btrim(p ->> 'full_name'), 'mobile', p ->> 'mobile', 'centre_id', a.centre_id, 'source_code', 'CORPORATE', 'kind', 'form',
    'concern', left(nullif(btrim(coalesce(p ->> 'note', '')), ''), 500), 'entry_point', 'corporate:' || a.id, 'is_training', coalesce((p ->> 'is_training')::boolean, false))));
  v_lead := (j ->> 'lead_id')::uuid;
  update crm.lead set corporate_account_id = a.id where id = v_lead and corporate_account_id is null;
  return v_lead;
end $$;

create function crm.referrer_visit_record(p_referrer uuid, p_notes text, p_next date default null, p_lat numeric default null, p_lng numeric default null) returns uuid
language sql set search_path = '' as $$ select crm_private.referrer_visit_record(p_referrer, p_notes, p_next, p_lat, p_lng) $$;
create function crm.referral_add(p jsonb) returns uuid language sql set search_path = '' as $$ select crm_private.referral_add(p) $$;
create function crm.corporate_lead_add(p jsonb) returns uuid language sql set search_path = '' as $$ select crm_private.corporate_lead_add(p) $$;
revoke execute on function crm_private.referrer_visit_record(uuid, text, date, numeric, numeric), crm_private.referral_add(jsonb), crm_private.corporate_lead_add(jsonb),
  crm.referrer_visit_record(uuid, text, date, numeric, numeric), crm.referral_add(jsonb), crm.corporate_lead_add(jsonb) from public, anon;
grant execute on function crm_private.referrer_visit_record(uuid, text, date, numeric, numeric), crm_private.referral_add(jsonb), crm_private.corporate_lead_add(jsonb),
  crm.referrer_visit_record(uuid, text, date, numeric, numeric), crm.referral_add(jsonb), crm.corporate_lead_add(jsonb) to authenticated, service_role;

create view crm.referrer_live with (security_invoker = true) as
  select r.id, r.centre_id, c.name as centre_name, r.kind, r.full_name, r.clinic_name, r.speciality_text, r.area, r.city, r.mobile, r.clinic_timings, r.tier, r.owner_staff_id, s.full_name as owner_name,
    r.notes, r.active, r.created_at, v.last_visit_at, v.next_visit_on,
    (v.next_visit_on is not null and v.next_visit_on <= (now() at time zone 'Asia/Kolkata')::date) as visit_due,
    coalesce(f.total, 0) as referrals, coalesce(f.recent, 0) as referrals_90_days, f.last_on as last_referral_on,
    (coalesce(f.total, 0) > 0 and coalesce(f.recent, 0) = 0) as stopped_sending
  from crm.referrer r
  join crm.centre c on c.id = r.centre_id
  left join crm.staff s on s.id = r.owner_staff_id
  left join lateral (select max(x.visited_at) as last_visit_at, (array_agg(x.next_visit_on order by x.visited_at desc))[1] as next_visit_on
                     from crm.referrer_visit x where x.referrer_id = r.id and x.deleted_at is null) v on true
  left join lateral (select count(*)::int as total, (count(*) filter (where x.referred_on > (now() at time zone 'Asia/Kolkata')::date - 90))::int as recent, max(x.referred_on) as last_on
                     from crm.referral x join crm.person p on p.id = x.person_id where x.referrer_id = r.id and x.deleted_at is null and not p.is_training) f on true
  where r.deleted_at is null;

create view crm.referral_live with (security_invoker = true) as
  select f.id, f.centre_id, f.referrer_id, r.full_name as referrer_name, f.person_id, p.full_name, p.health1_id, f.lead_id, f.note, f.referred_on, f.share_status, p.is_training,
    (select min(v.visit_date) from crm.opd_visit v where v.person_id = f.person_id and v.deleted_at is null and v.status <> 'cancelled' and v.visit_date >= f.referred_on) as seen_on,
    (select min(a.admitted_at) from crm.admission a where a.person_id = f.person_id and a.deleted_at is null and a.admitted_at >= f.referred_on::timestamp) as admitted_at,
    (select min(a.discharged_at) from crm.admission a where a.person_id = f.person_id and a.deleted_at is null and a.admitted_at >= f.referred_on::timestamp) as discharged_at
  from crm.referral f join crm.referrer r on r.id = f.referrer_id join crm.person p on p.id = f.person_id
  where f.deleted_at is null;

create view crm.corporate_live with (security_invoker = true) as
  select a.id, a.centre_id, c.name as centre_name, a.kind, a.name, a.contact_name, a.contact_mobile, a.contact_email, a.employee_count, a.credit_days, a.owner_staff_id, s.full_name as owner_name, a.notes, a.active,
    k.title as contract_title, k.starts_on as contract_starts_on, k.ends_on as contract_ends_on,
    (k.ends_on is not null and k.ends_on < (now() at time zone 'Asia/Kolkata')::date) as contract_ended,
    (k.ends_on is not null and k.ends_on >= (now() at time zone 'Asia/Kolkata')::date and k.ends_on <= (now() at time zone 'Asia/Kolkata')::date + 60) as contract_ending_soon,
    (select count(*)::int from crm.lead l where l.corporate_account_id = a.id and l.deleted_at is null and not l.is_training) as leads,
    (select count(*)::int from crm.lead l where l.corporate_account_id = a.id and l.deleted_at is null and not l.is_training
       and exists (select 1 from crm.admission_case ac join crm.admission ad on ad.admission_case_id = ac.id and ad.deleted_at is null and ad.admitted_at is not null where ac.lead_id = l.id and ac.deleted_at is null)) as admissions
  from crm.corporate_account a
  join crm.centre c on c.id = a.centre_id
  left join crm.staff s on s.id = a.owner_staff_id
  left join lateral (select x.title, x.starts_on, x.ends_on from crm.corporate_contract x where x.corporate_account_id = a.id and x.deleted_at is null order by x.ends_on desc limit 1) k on true
  where a.deleted_at is null;
grant select on crm.referrer_live, crm.referral_live, crm.corporate_live to authenticated;
