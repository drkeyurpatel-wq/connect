-- Loyalty cards: three tiers (Care, Care Plus, Care Premier), one card per household.
-- A card is bought for a year at any tier; it moves up by itself when the household's spend at Health1 over the last
-- 12 months reaches a higher tier's level. At the desk, staff enter a bill: the tier's discount for that kind of bill is
-- worked out, a free consult or health check can be used, points can be spent, and points are earned on what is paid.
-- Tier fees, discounts, free visits, points and family size are a settings list (crm.loyalty_tier), not code.
-- Renewal: a task for the front desk 30 days before the card ends; the card expires on its end date.
-- The patient sees their card (tier, members, benefits left, points, QR) on a signed link that lasts while the card does.
-- Touches nothing in public.
-- Rollback: unschedule crm-loyalty-daily; revoke execute on and remove the loyalty_* and api_loyalty_* functions in crm and
-- crm_private; remove views crm.loyalty_card_live and crm.loyalty_ledger_live; remove tables crm.loyalty_link, crm.loyalty_ledger,
-- crm.loyalty_term, crm.loyalty_member, crm.loyalty_card, crm.loyalty_tier and sequence crm.loyalty_card_no_seq; remove the
-- loyalty permissions, the task type LOYALTY_RENEW and target time LOYALTY_RENEW_30D; restore crm.opd_visit_live from 0032.

insert into crm.permission (code, name, permission_group, display_order) values
  ('loyalty.view', 'See loyalty cards and their use', 'financial', 80),
  ('loyalty.manage', 'Issue, renew and change loyalty cards, and record bills against them', 'financial', 81)
on conflict (code) do nothing;
insert into crm.role_permission (role_id, permission_id)
select r.id, p.id from crm.role r, crm.permission p
where ((p.code = 'loyalty.view' and r.code in ('front_desk', 'billing', 'counsellor', 'patient_coordinator', 'call_centre_agent', 'call_centre_head', 'marketing_head', 'unit_head', 'cmd', 'followup_desk'))
    or (p.code = 'loyalty.manage' and r.code in ('front_desk', 'billing', 'unit_head', 'cmd')))
  and not exists (select 1 from crm.role_permission x where x.role_id = r.id and x.permission_id = p.id);

-- Tiers ---------------------------------------------------------------------------------------------------------------
create table crm.loyalty_tier (
  id uuid primary key default gen_random_uuid(),
  centre_id uuid references crm.centre (id),
  code text not null unique check (code ~ '^[A-Z][A-Z0-9_]{1,30}$'),
  name text not null,
  rank int not null unique check (rank between 1 and 9),
  yearly_fee_paise bigint not null default 0 check (yearly_fee_paise >= 0),
  spend_level_paise bigint check (spend_level_paise is null or spend_level_paise > 0),
  max_members int not null default 4 check (max_members between 1 and 20),
  opd_discount_pct numeric(5,2) not null default 0 check (opd_discount_pct between 0 and 100),
  diagnostics_discount_pct numeric(5,2) not null default 0 check (diagnostics_discount_pct between 0 and 100),
  inpatient_discount_pct numeric(5,2) not null default 0 check (inpatient_discount_pct between 0 and 100),
  pharmacy_discount_pct numeric(5,2) not null default 0 check (pharmacy_discount_pct between 0 and 100),
  free_consults int not null default 0 check (free_consults between 0 and 99),
  free_health_checks int not null default 0 check (free_health_checks between 0 and 99),
  points_per_100_rupees numeric(6,2) not null default 0 check (points_per_100_rupees between 0 and 100),
  point_value_paise int not null default 100 check (point_value_paise between 1 and 10000),
  priority_opd boolean not null default false,
  helpline text,
  colour text not null default 'teal' check (colour in ('teal', 'blue', 'gold', 'slate', 'rose')),
  active boolean not null default true,
  display_order int not null default 0,
  created_at timestamptz not null default now(),
  created_by uuid references crm.staff (id),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
comment on table crm.loyalty_tier is 'Loyalty card tiers and what each gives. Edited in Settings > Loyalty card tiers.';
comment on column crm.loyalty_tier.spend_level_paise is 'Household spend over the last 12 months that moves a card up to this tier. Empty: only by buying.';
comment on column crm.loyalty_tier.point_value_paise is 'What one point is worth when spent against a bill, in paise (100 = one rupee).';
create trigger loyalty_tier_touch before update on crm.loyalty_tier for each row execute function crm_private.touch_updated_at();
alter table crm.loyalty_tier enable row level security;
create policy loyalty_tier_read on crm.loyalty_tier for select to authenticated using ((select crm_private.current_staff_id()) is not null);
create policy loyalty_tier_add on crm.loyalty_tier for insert to authenticated with check (crm_private.can('masters.manage', centre_id));
create policy loyalty_tier_change on crm.loyalty_tier for update to authenticated
  using (crm_private.can('masters.manage', centre_id)) with check (crm_private.can('masters.manage', centre_id));
grant select, insert, update on crm.loyalty_tier to authenticated;

-- Starting values. All are placeholders for the owner to set in Settings.
insert into crm.loyalty_tier (code, name, rank, yearly_fee_paise, spend_level_paise, max_members, opd_discount_pct, diagnostics_discount_pct,
  inpatient_discount_pct, pharmacy_discount_pct, free_consults, free_health_checks, points_per_100_rupees, point_value_paise, priority_opd, helpline, colour, display_order)
values
  ('CARE', 'Care', 1, 99900, null, 4, 10, 10, 0, 0, 1, 0, 1, 100, false, null, 'teal', 1),
  ('CARE_PLUS', 'Care Plus', 2, 299900, 5000000, 6, 15, 15, 5, 0, 2, 1, 2, 100, true, null, 'blue', 2),
  ('CARE_PREMIER', 'Care Premier', 3, 599900, 20000000, 8, 20, 20, 10, 5, 4, 2, 3, 100, true, null, 'gold', 3)
on conflict (code) do nothing;

-- Cards ---------------------------------------------------------------------------------------------------------------
create sequence crm.loyalty_card_no_seq start 1001;

create table crm.loyalty_card (
  id uuid primary key default gen_random_uuid(),
  centre_id uuid not null references crm.centre (id),
  card_no text not null unique default ('H1C-' || lpad(nextval('crm.loyalty_card_no_seq')::text, 6, '0')),
  holder_person_id uuid not null references crm.person (id),
  household_id uuid references crm.household (id),
  tier_id uuid not null references crm.loyalty_tier (id),
  bought_tier_id uuid not null references crm.loyalty_tier (id),
  status text not null default 'active' check (status in ('active', 'expired', 'cancelled')),
  starts_on date not null,
  ends_on date not null,
  cancelled_reason text,
  created_at timestamptz not null default now(),
  created_by uuid references crm.staff (id),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  check (ends_on >= starts_on)
);
comment on table crm.loyalty_card is 'One loyalty card per household (or per person without a household). tier_id is the tier now; bought_tier_id the tier paid for.';
create unique index loyalty_card_one_per_household on crm.loyalty_card (coalesce(household_id, holder_person_id)) where status <> 'cancelled' and deleted_at is null;
create index loyalty_card_ends_idx on crm.loyalty_card (ends_on) where status = 'active' and deleted_at is null;
create trigger loyalty_card_touch before update on crm.loyalty_card for each row execute function crm_private.touch_updated_at();

create table crm.loyalty_member (
  id uuid primary key default gen_random_uuid(),
  centre_id uuid not null references crm.centre (id),
  card_id uuid not null references crm.loyalty_card (id),
  person_id uuid not null references crm.person (id),
  added_at timestamptz not null default now(),
  removed_at timestamptz,
  created_at timestamptz not null default now(),
  created_by uuid references crm.staff (id),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create unique index loyalty_member_once on crm.loyalty_member (card_id, person_id) where removed_at is null and deleted_at is null;
create index loyalty_member_person_idx on crm.loyalty_member (person_id) where removed_at is null and deleted_at is null;
create trigger loyalty_member_touch before update on crm.loyalty_member for each row execute function crm_private.touch_updated_at();

create table crm.loyalty_term (
  id uuid primary key default gen_random_uuid(),
  centre_id uuid not null references crm.centre (id),
  card_id uuid not null references crm.loyalty_card (id),
  kind text not null check (kind in ('new', 'renewal')),
  starts_on date not null,
  ends_on date not null,
  created_at timestamptz not null default now(),
  created_by uuid references crm.staff (id),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
comment on table crm.loyalty_term is 'Each year a card runs for. Free consults and health checks are counted per term.';
create index loyalty_term_card_idx on crm.loyalty_term (card_id, starts_on);
create trigger loyalty_term_touch before update on crm.loyalty_term for each row execute function crm_private.touch_updated_at();

create table crm.loyalty_ledger (
  id uuid primary key default gen_random_uuid(),
  centre_id uuid not null references crm.centre (id),
  card_id uuid not null references crm.loyalty_card (id),
  person_id uuid references crm.person (id),
  kind text not null check (kind in ('fee', 'bill', 'points_adjust')),
  area text check (area in ('opd', 'diagnostics', 'inpatient', 'pharmacy', 'health_check')),
  bill_ref text,
  amount_paise bigint not null default 0 check (amount_paise >= 0),
  discount_paise bigint not null default 0 check (discount_paise >= 0),
  free_used text check (free_used in ('consult', 'health_check')),
  points_redeemed int not null default 0 check (points_redeemed >= 0),
  points_value_paise bigint not null default 0 check (points_value_paise >= 0),
  payable_paise bigint not null default 0 check (payable_paise >= 0),
  points_earned int not null default 0,
  note text,
  created_at timestamptz not null default now(),
  created_by uuid references crm.staff (id),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
comment on table crm.loyalty_ledger is 'Every money and points movement on a card: fees paid, bills with their discount and points, and points corrections.';
create index loyalty_ledger_card_idx on crm.loyalty_ledger (card_id, created_at desc);
create trigger loyalty_ledger_touch before update on crm.loyalty_ledger for each row execute function crm_private.touch_updated_at();

create table crm.loyalty_link (
  id uuid primary key default gen_random_uuid(),
  centre_id uuid not null references crm.centre (id),
  card_id uuid not null references crm.loyalty_card (id),
  token_hash text not null unique,
  revoked_at timestamptz,
  last_used_at timestamptz,
  uses int not null default 0,
  created_at timestamptz not null default now(),
  created_by uuid references crm.staff (id),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create trigger loyalty_link_touch before update on crm.loyalty_link for each row execute function crm_private.touch_updated_at();

-- Access: read by loyalty.view at the card's centre; a doctor's login sees only own patients. All writes go through functions.
alter table crm.loyalty_card enable row level security;
alter table crm.loyalty_member enable row level security;
alter table crm.loyalty_term enable row level security;
alter table crm.loyalty_ledger enable row level security;
alter table crm.loyalty_link enable row level security;
create policy loyalty_card_read on crm.loyalty_card for select to authenticated using (crm_private.can('loyalty.view', centre_id));
create policy loyalty_card_own_scope on crm.loyalty_card as restrictive for select to authenticated
  using ((select crm_private.own_consultant_id()) is null or holder_person_id in (select crm_private.own_patient_ids()));
create policy loyalty_member_read on crm.loyalty_member for select to authenticated using (crm_private.can('loyalty.view', centre_id));
create policy loyalty_term_read on crm.loyalty_term for select to authenticated using (crm_private.can('loyalty.view', centre_id));
create policy loyalty_ledger_read on crm.loyalty_ledger for select to authenticated using (crm_private.can('loyalty.view', centre_id));
create policy loyalty_link_read on crm.loyalty_link for select to authenticated using (crm_private.can('loyalty.view', centre_id));
revoke insert, update, delete on crm.loyalty_card, crm.loyalty_member, crm.loyalty_term, crm.loyalty_ledger, crm.loyalty_link from authenticated;
grant select on crm.loyalty_card, crm.loyalty_member, crm.loyalty_term, crm.loyalty_ledger to authenticated;
revoke select on crm.loyalty_link from authenticated;
grant select (id, centre_id, card_id, revoked_at, last_used_at, uses, created_at, created_by) on crm.loyalty_link to authenticated;
select crm_private.attach_audit();

-- Helpers ---------------------------------------------------------------------------------------------------------------
-- The live card covering a person (as holder or member), if any.
create or replace function crm_private.loyalty_card_of(p_person uuid) returns uuid
language sql stable security definer set search_path = '' as $$
  select c.id from crm.loyalty_card c
  where c.status = 'active' and c.deleted_at is null and c.ends_on >= (now() at time zone 'Asia/Kolkata')::date
    and (c.holder_person_id = p_person or exists (select 1 from crm.loyalty_member m where m.card_id = c.id and m.person_id = p_person and m.removed_at is null and m.deleted_at is null))
  order by c.created_at desc limit 1
$$;

-- Rank of the tier that gives OPD priority to this person today (null when none). Used to order the OPD queue.
create or replace function crm_private.loyalty_priority(p_person uuid) returns int
language sql stable security definer set search_path = '' as $$
  select t.rank from crm.loyalty_card c join crm.loyalty_tier t on t.id = c.tier_id
  where c.id = crm_private.loyalty_card_of(p_person) and t.priority_opd
$$;

create or replace function crm_private.loyalty_term_now(p_card uuid) returns crm.loyalty_term
language sql stable security definer set search_path = '' as $$
  select * from crm.loyalty_term t where t.card_id = p_card and t.deleted_at is null
    and t.starts_on <= (now() at time zone 'Asia/Kolkata')::date order by t.starts_on desc limit 1
$$;

create or replace view crm.loyalty_card_live with (security_invoker = true) as
  select c.id, c.centre_id, ce.name as centre_name, c.card_no, c.status, c.starts_on, c.ends_on,
    (c.ends_on - (now() at time zone 'Asia/Kolkata')::date) as days_left,
    c.holder_person_id, p.full_name as holder_name, p.health1_id as holder_health1_id, p.mobile_masked as holder_mobile,
    c.household_id, t.id as tier_id, t.code as tier_code, t.name as tier_name, t.rank as tier_rank, t.colour as tier_colour,
    bt.name as bought_tier_name, t.max_members,
    (select count(*) from crm.loyalty_member m where m.card_id = c.id and m.removed_at is null and m.deleted_at is null)::int as members,
    coalesce((select sum(l.points_earned) - sum(l.points_redeemed) from crm.loyalty_ledger l where l.card_id = c.id and l.deleted_at is null), 0)::int as points,
    coalesce((select sum(l.amount_paise) from crm.loyalty_ledger l where l.card_id = c.id and l.kind = 'bill' and l.deleted_at is null
      and l.created_at > now() - interval '365 days'), 0)::bigint as spend_12m_paise,
    coalesce((select sum(l.discount_paise + l.points_value_paise) from crm.loyalty_ledger l where l.card_id = c.id and l.kind = 'bill' and l.deleted_at is null), 0)::bigint as saved_paise,
    c.created_at
  from crm.loyalty_card c
  join crm.person p on p.id = c.holder_person_id
  join crm.centre ce on ce.id = c.centre_id
  join crm.loyalty_tier t on t.id = c.tier_id
  join crm.loyalty_tier bt on bt.id = c.bought_tier_id
  where c.deleted_at is null;
grant select on crm.loyalty_card_live to authenticated;

-- Benefits left in the current term, and what the next tier needs.
create or replace function crm_private.loyalty_summary(p_card uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare c crm.loyalty_card; t crm.loyalty_tier; tm crm.loyalty_term; v_consults int; v_checks int; v_points int; v_spend bigint; nx crm.loyalty_tier;
begin
  select * into c from crm.loyalty_card where id = p_card;
  select * into t from crm.loyalty_tier where id = c.tier_id;
  tm := crm_private.loyalty_term_now(p_card);
  select count(*) filter (where free_used = 'consult'), count(*) filter (where free_used = 'health_check') into v_consults, v_checks
    from crm.loyalty_ledger where card_id = p_card and kind = 'bill' and deleted_at is null
      and (created_at at time zone 'Asia/Kolkata')::date between coalesce(tm.starts_on, c.starts_on) and coalesce(tm.ends_on, c.ends_on);
  select coalesce(sum(points_earned) - sum(points_redeemed), 0) into v_points from crm.loyalty_ledger where card_id = p_card and deleted_at is null;
  select coalesce(sum(amount_paise), 0) into v_spend from crm.loyalty_ledger where card_id = p_card and kind = 'bill' and deleted_at is null and created_at > now() - interval '365 days';
  select * into nx from crm.loyalty_tier where active and deleted_at is null and rank > t.rank and spend_level_paise is not null order by rank limit 1;
  return jsonb_build_object(
    'tier', t.name, 'tier_code', t.code, 'rank', t.rank, 'colour', t.colour,
    'opd_discount_pct', t.opd_discount_pct, 'diagnostics_discount_pct', t.diagnostics_discount_pct,
    'inpatient_discount_pct', t.inpatient_discount_pct, 'pharmacy_discount_pct', t.pharmacy_discount_pct,
    'free_consults', t.free_consults, 'free_consults_left', greatest(t.free_consults - v_consults, 0),
    'free_health_checks', t.free_health_checks, 'free_health_checks_left', greatest(t.free_health_checks - v_checks, 0),
    'points', v_points, 'point_value_paise', t.point_value_paise, 'points_per_100_rupees', t.points_per_100_rupees,
    'priority_opd', t.priority_opd, 'helpline', t.helpline, 'max_members', t.max_members,
    'term_starts_on', coalesce(tm.starts_on, c.starts_on), 'term_ends_on', coalesce(tm.ends_on, c.ends_on),
    'spend_12m_paise', v_spend, 'next_tier', nx.name, 'next_tier_spend_paise', nx.spend_level_paise,
    'next_tier_gap_paise', case when nx.id is null then null else greatest(nx.spend_level_paise - v_spend, 0) end);
end $$;

-- Staff actions -----------------------------------------------------------------------------------------------------------
create or replace function crm_private.loyalty_card_issue(p jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare pe crm.person; t crm.loyalty_tier; v_centre uuid := nullif(p ->> 'centre_id', '')::uuid; v_card uuid; v_fee bigint; v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v_staff uuid := crm_private.current_staff_id(); v_added int := 0; r record;
begin
  select * into pe from crm.person where id = nullif(p ->> 'person_id', '')::uuid and deleted_at is null and merged_into_id is null;
  if pe.id is null then raise exception 'Patient not found'; end if;
  v_centre := coalesce(v_centre, pe.centre_id);
  if not crm_private.can('loyalty.manage', v_centre) then raise exception 'You are not allowed to issue loyalty cards at this centre' using errcode = 'insufficient_privilege'; end if;
  select * into t from crm.loyalty_tier where id = nullif(p ->> 'tier_id', '')::uuid and active and deleted_at is null;
  if t.id is null then raise exception 'Pick a tier' using errcode = 'check_violation'; end if;
  if crm_private.loyalty_card_of(pe.id) is not null or exists (select 1 from crm.loyalty_card c where coalesce(c.household_id, c.holder_person_id) = coalesce(pe.household_id, pe.id) and c.status <> 'cancelled' and c.deleted_at is null) then
    raise exception 'This family already has a loyalty card. Renew or change it instead.' using errcode = 'unique_violation';
  end if;
  v_fee := coalesce(nullif(p ->> 'fee_paise', '')::bigint, t.yearly_fee_paise);
  if v_fee < 0 then raise exception 'The fee cannot be below zero' using errcode = 'check_violation'; end if;
  insert into crm.loyalty_card (centre_id, holder_person_id, household_id, tier_id, bought_tier_id, starts_on, ends_on, created_by)
  values (v_centre, pe.id, pe.household_id, t.id, t.id, v_today, (v_today + interval '1 year' - interval '1 day')::date, v_staff) returning id into v_card;
  insert into crm.loyalty_term (centre_id, card_id, kind, starts_on, ends_on, created_by) values (v_centre, v_card, 'new', v_today, (v_today + interval '1 year' - interval '1 day')::date, v_staff);
  insert into crm.loyalty_member (centre_id, card_id, person_id, created_by) values (v_centre, v_card, pe.id, v_staff);
  -- The rest of the household joins, oldest record first, up to the tier's limit.
  if pe.household_id is not null and coalesce((p ->> 'add_family')::boolean, true) then
    for r in select x.id from crm.person x where x.household_id = pe.household_id and x.id <> pe.id and x.deleted_at is null and x.merged_into_id is null order by x.created_at loop
      exit when v_added + 1 >= t.max_members;
      insert into crm.loyalty_member (centre_id, card_id, person_id, created_by) values (v_centre, v_card, r.id, v_staff);
      v_added := v_added + 1;
    end loop;
  end if;
  insert into crm.loyalty_ledger (centre_id, card_id, person_id, kind, amount_paise, bill_ref, note, created_by)
  values (v_centre, v_card, pe.id, 'fee', v_fee, nullif(btrim(p ->> 'receipt'), ''), 'New card: ' || t.name, v_staff);
  perform crm_private.write_event('loyalty.card.issued', v_centre, 'loyalty_card', v_card,
    jsonb_build_object('loyalty_card_id', v_card, 'tier', t.code, 'fee_paise', v_fee, 'members', v_added + 1), pe.id, pe.health1_id);
  return v_card;
end $$;

create or replace function crm_private.loyalty_member_change(p_card uuid, p_person uuid, p_action text) returns void
language plpgsql security definer set search_path = '' as $$
declare c crm.loyalty_card; t crm.loyalty_tier; pe crm.person; v_n int;
begin
  select * into c from crm.loyalty_card where id = p_card and deleted_at is null for update;
  if c.id is null or c.status = 'cancelled' then raise exception 'Card not found'; end if;
  if not crm_private.can('loyalty.manage', c.centre_id) then raise exception 'You are not allowed to change this card' using errcode = 'insufficient_privilege'; end if;
  select * into pe from crm.person where id = p_person and deleted_at is null;
  if pe.id is null then raise exception 'Patient not found'; end if;
  if p_action = 'add' then
    if c.household_id is null or pe.household_id is distinct from c.household_id then
      raise exception 'Only family on the same record can join. Link them to the family first.' using errcode = 'check_violation';
    end if;
    if crm_private.loyalty_card_of(pe.id) is not null then raise exception 'They are already on a card' using errcode = 'unique_violation'; end if;
    select * into t from crm.loyalty_tier where id = c.tier_id;
    select count(*) into v_n from crm.loyalty_member where card_id = c.id and removed_at is null and deleted_at is null;
    if v_n >= t.max_members then raise exception 'This card is full: % allows % people', t.name, t.max_members using errcode = 'check_violation'; end if;
    insert into crm.loyalty_member (centre_id, card_id, person_id, created_by) values (c.centre_id, c.id, pe.id, crm_private.current_staff_id());
  elsif p_action = 'remove' then
    if pe.id = c.holder_person_id then raise exception 'The card holder cannot be taken off the card' using errcode = 'check_violation'; end if;
    update crm.loyalty_member set removed_at = now() where card_id = c.id and person_id = pe.id and removed_at is null and deleted_at is null;
  else raise exception 'Unknown step' using errcode = 'check_violation'; end if;
  perform crm_private.write_event('loyalty.member.' || case p_action when 'add' then 'added' else 'removed' end, c.centre_id, 'loyalty_card', c.id,
    jsonb_build_object('loyalty_card_id', c.id), pe.id, pe.health1_id);
end $$;

-- Renew for a year from the end date (or from today if it has run out), at the same or another tier.
create or replace function crm_private.loyalty_card_renew(p jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare c crm.loyalty_card; t crm.loyalty_tier; v_from date; v_to date; v_fee bigint; v_today date := (now() at time zone 'Asia/Kolkata')::date; v_staff uuid := crm_private.current_staff_id();
begin
  select * into c from crm.loyalty_card where id = nullif(p ->> 'card_id', '')::uuid and deleted_at is null for update;
  if c.id is null or c.status = 'cancelled' then raise exception 'Card not found'; end if;
  if not crm_private.can('loyalty.manage', c.centre_id) then raise exception 'You are not allowed to renew this card' using errcode = 'insufficient_privilege'; end if;
  if c.ends_on > v_today + 60 then raise exception 'This card can be renewed from 60 days before it ends' using errcode = 'check_violation'; end if;
  select * into t from crm.loyalty_tier where id = coalesce(nullif(p ->> 'tier_id', '')::uuid, c.bought_tier_id) and active and deleted_at is null;
  if t.id is null then raise exception 'Pick a tier' using errcode = 'check_violation'; end if;
  v_fee := coalesce(nullif(p ->> 'fee_paise', '')::bigint, t.yearly_fee_paise);
  v_from := greatest(c.ends_on + 1, v_today);
  v_to := (v_from + interval '1 year' - interval '1 day')::date;
  insert into crm.loyalty_term (centre_id, card_id, kind, starts_on, ends_on, created_by) values (c.centre_id, c.id, 'renewal', v_from, v_to, v_staff);
  update crm.loyalty_card set status = 'active', ends_on = v_to, bought_tier_id = t.id,
    tier_id = case when (select rank from crm.loyalty_tier where id = c.tier_id) > t.rank and c.status = 'active' then c.tier_id else t.id end
  where id = c.id;
  insert into crm.loyalty_ledger (centre_id, card_id, person_id, kind, amount_paise, bill_ref, note, created_by)
  values (c.centre_id, c.id, c.holder_person_id, 'fee', v_fee, nullif(btrim(p ->> 'receipt'), ''), 'Renewal: ' || t.name, v_staff);
  perform crm_private.finish_task(tk.id, 'done', 'Card renewed', 'loyalty', null, null)
    from crm.task tk join crm.task_type tt on tt.id = tk.task_type_id
    where tt.code = 'LOYALTY_RENEW' and tk.subject_type = 'loyalty_card' and tk.subject_id = c.id and tk.status = 'open';
  perform crm_private.write_event('loyalty.card.renewed', c.centre_id, 'loyalty_card', c.id,
    jsonb_build_object('loyalty_card_id', c.id, 'tier', t.code, 'fee_paise', v_fee, 'ends_on', v_to), c.holder_person_id, (select health1_id from crm.person where id = c.holder_person_id));
end $$;

-- Move to another tier now: up when the family pays the difference, or down. The end date stays.
create or replace function crm_private.loyalty_card_change_tier(p jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare c crm.loyalty_card; t crm.loyalty_tier; old crm.loyalty_tier; v_fee bigint; v_n int;
begin
  select * into c from crm.loyalty_card where id = nullif(p ->> 'card_id', '')::uuid and deleted_at is null for update;
  if c.id is null or c.status <> 'active' then raise exception 'Only a card in use can change tier'; end if;
  if not crm_private.can('loyalty.manage', c.centre_id) then raise exception 'You are not allowed to change this card' using errcode = 'insufficient_privilege'; end if;
  select * into t from crm.loyalty_tier where id = nullif(p ->> 'tier_id', '')::uuid and active and deleted_at is null;
  select * into old from crm.loyalty_tier where id = c.tier_id;
  if t.id is null or t.id = c.tier_id then raise exception 'Pick a different tier' using errcode = 'check_violation'; end if;
  select count(*) into v_n from crm.loyalty_member where card_id = c.id and removed_at is null and deleted_at is null;
  if v_n > t.max_members then raise exception '% allows % people; take % off the card first', t.name, t.max_members, v_n - t.max_members using errcode = 'check_violation'; end if;
  v_fee := greatest(coalesce(nullif(p ->> 'fee_paise', '')::bigint, 0), 0);
  update crm.loyalty_card set tier_id = t.id, bought_tier_id = case when t.rank > old.rank or v_fee > 0 then t.id else bought_tier_id end where id = c.id;
  if v_fee > 0 then
    insert into crm.loyalty_ledger (centre_id, card_id, person_id, kind, amount_paise, bill_ref, note, created_by)
    values (c.centre_id, c.id, c.holder_person_id, 'fee', v_fee, nullif(btrim(p ->> 'receipt'), ''), 'Moved to ' || t.name, crm_private.current_staff_id());
  end if;
  perform crm_private.write_event('loyalty.card.tier_changed', c.centre_id, 'loyalty_card', c.id,
    jsonb_build_object('loyalty_card_id', c.id, 'from', old.code, 'to', t.code, 'by', 'staff', 'fee_paise', v_fee), c.holder_person_id, (select health1_id from crm.person where id = c.holder_person_id));
end $$;

create or replace function crm_private.loyalty_card_cancel(p_card uuid, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
declare c crm.loyalty_card;
begin
  select * into c from crm.loyalty_card where id = p_card and deleted_at is null for update;
  if c.id is null or c.status = 'cancelled' then raise exception 'Card not found'; end if;
  if not crm_private.can('loyalty.manage', c.centre_id) then raise exception 'You are not allowed to cancel this card' using errcode = 'insufficient_privilege'; end if;
  if char_length(btrim(coalesce(p_reason, ''))) < 3 then raise exception 'Say why the card is cancelled' using errcode = 'check_violation'; end if;
  update crm.loyalty_card set status = 'cancelled', cancelled_reason = btrim(p_reason) where id = c.id;
  update crm.loyalty_link set revoked_at = now() where card_id = c.id and revoked_at is null;
  perform crm_private.finish_task(tk.id, 'cancelled', 'Card cancelled', 'loyalty', null, null)
    from crm.task tk join crm.task_type tt on tt.id = tk.task_type_id
    where tt.code = 'LOYALTY_RENEW' and tk.subject_type = 'loyalty_card' and tk.subject_id = c.id and tk.status = 'open';
  perform crm_private.write_event('loyalty.card.cancelled', c.centre_id, 'loyalty_card', c.id, jsonb_build_object('loyalty_card_id', c.id), c.holder_person_id,
    (select health1_id from crm.person where id = c.holder_person_id));
end $$;

-- A bill at the desk. Returns what the patient pays and what changed on the card.
-- p: card_id, person_id, area, amount_paise, bill_ref, use_free (consult | health_check), redeem_points (int), preview (bool).
create or replace function crm_private.loyalty_bill(p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare c crm.loyalty_card; t crm.loyalty_tier; s jsonb; v_area text := p ->> 'area'; v_amount bigint := nullif(p ->> 'amount_paise', '')::bigint;
  v_person uuid := nullif(p ->> 'person_id', '')::uuid; v_free text := nullif(p ->> 'use_free', ''); v_redeem int := coalesce(nullif(p ->> 'redeem_points', '')::int, 0);
  v_pct numeric; v_discount bigint := 0; v_after bigint; v_redeem_value bigint := 0; v_payable bigint; v_earned int; v_preview boolean := coalesce((p ->> 'preview')::boolean, false);
  v_new_spend bigint; up crm.loyalty_tier; v_id uuid;
begin
  select * into c from crm.loyalty_card where id = nullif(p ->> 'card_id', '')::uuid and deleted_at is null;
  if c.id is null then raise exception 'Card not found'; end if;
  if not crm_private.can('loyalty.manage', c.centre_id) then raise exception 'You are not allowed to record bills on this card' using errcode = 'insufficient_privilege'; end if;
  if c.status <> 'active' or c.ends_on < (now() at time zone 'Asia/Kolkata')::date then raise exception 'This card is not in use. Renew it first.' using errcode = 'check_violation'; end if;
  if v_person is null then v_person := c.holder_person_id; end if;
  if not exists (select 1 from crm.loyalty_member m where m.card_id = c.id and m.person_id = v_person and m.removed_at is null and m.deleted_at is null) then
    raise exception 'This patient is not on the card' using errcode = 'check_violation';
  end if;
  if v_area is null or v_area not in ('opd', 'diagnostics', 'inpatient', 'pharmacy', 'health_check') then raise exception 'Pick what the bill is for' using errcode = 'check_violation'; end if;
  if v_amount is null or v_amount <= 0 then raise exception 'Enter the bill amount' using errcode = 'check_violation'; end if;
  if v_redeem < 0 then raise exception 'Points cannot be below zero' using errcode = 'check_violation'; end if;
  select * into t from crm.loyalty_tier where id = c.tier_id;
  s := crm_private.loyalty_summary(c.id);
  if v_free is not null then
    if v_free = 'consult' and v_area <> 'opd' then raise exception 'A free consult is used on an OPD bill' using errcode = 'check_violation'; end if;
    if v_free = 'health_check' and v_area <> 'health_check' then raise exception 'A free health check is used on a health check bill' using errcode = 'check_violation'; end if;
    if (v_free = 'consult' and (s ->> 'free_consults_left')::int < 1) or (v_free = 'health_check' and (s ->> 'free_health_checks_left')::int < 1) then
      raise exception 'No free % left this year', case v_free when 'consult' then 'consults' else 'health checks' end using errcode = 'check_violation';
    end if;
    v_discount := v_amount;
  else
    v_pct := case v_area when 'opd' then t.opd_discount_pct when 'diagnostics' then t.diagnostics_discount_pct when 'inpatient' then t.inpatient_discount_pct
                         when 'pharmacy' then t.pharmacy_discount_pct else t.opd_discount_pct end;
    v_discount := round(v_amount * v_pct / 100);
  end if;
  v_after := v_amount - v_discount;
  if v_redeem > (s ->> 'points')::int then raise exception 'Only % points are on the card', (s ->> 'points')::int using errcode = 'check_violation'; end if;
  v_redeem := least(v_redeem, floor(v_after::numeric / t.point_value_paise)::int);
  v_redeem_value := v_redeem::bigint * t.point_value_paise;
  v_payable := v_after - v_redeem_value;
  v_earned := floor((v_payable::numeric / 10000) * t.points_per_100_rupees)::int;
  if v_preview then
    return jsonb_build_object('amount_paise', v_amount, 'discount_paise', v_discount, 'points_redeemed', v_redeem, 'points_value_paise', v_redeem_value,
      'payable_paise', v_payable, 'points_earned', v_earned, 'tier', t.name, 'discount_pct', coalesce(v_pct, 100));
  end if;
  insert into crm.loyalty_ledger (centre_id, card_id, person_id, kind, area, bill_ref, amount_paise, discount_paise, free_used, points_redeemed, points_value_paise, payable_paise, points_earned, created_by)
  values (c.centre_id, c.id, v_person, 'bill', v_area, nullif(btrim(p ->> 'bill_ref'), ''), v_amount, v_discount, v_free, v_redeem, v_redeem_value, v_payable, v_earned, crm_private.current_staff_id())
  returning id into v_id;
  perform crm_private.write_event('loyalty.bill.recorded', c.centre_id, 'loyalty_card', c.id,
    jsonb_build_object('loyalty_card_id', c.id, 'ledger_id', v_id, 'area', v_area, 'amount_paise', v_amount, 'discount_paise', v_discount,
      'free_used', v_free, 'points_redeemed', v_redeem, 'points_earned', v_earned), v_person, (select health1_id from crm.person where id = v_person));
  -- Moving up by spend: the highest tier whose 12-month level the family has now reached.
  select coalesce(sum(amount_paise), 0) into v_new_spend from crm.loyalty_ledger where card_id = c.id and kind = 'bill' and deleted_at is null and created_at > now() - interval '365 days';
  select * into up from crm.loyalty_tier where active and deleted_at is null and spend_level_paise is not null and spend_level_paise <= v_new_spend and rank > t.rank order by rank desc limit 1;
  if up.id is not null then
    update crm.loyalty_card set tier_id = up.id where id = c.id;
    perform crm_private.write_event('loyalty.card.tier_changed', c.centre_id, 'loyalty_card', c.id,
      jsonb_build_object('loyalty_card_id', c.id, 'from', t.code, 'to', up.code, 'by', 'spend', 'spend_12m_paise', v_new_spend), c.holder_person_id,
      (select health1_id from crm.person where id = c.holder_person_id));
  end if;
  return jsonb_build_object('ledger_id', v_id, 'amount_paise', v_amount, 'discount_paise', v_discount, 'points_redeemed', v_redeem, 'points_value_paise', v_redeem_value,
    'payable_paise', v_payable, 'points_earned', v_earned, 'moved_up_to', up.name);
end $$;

create or replace function crm_private.loyalty_points_adjust(p_card uuid, p_points int, p_note text) returns void
language plpgsql security definer set search_path = '' as $$
declare c crm.loyalty_card; v_bal int;
begin
  select * into c from crm.loyalty_card where id = p_card and deleted_at is null;
  if c.id is null then raise exception 'Card not found'; end if;
  if not crm_private.can('loyalty.manage', c.centre_id) or not crm_private.can('financial.view', c.centre_id) then
    raise exception 'Only a unit head or billing can correct points' using errcode = 'insufficient_privilege';
  end if;
  if p_points = 0 or abs(p_points) > 100000 then raise exception 'Enter the points to add (or take away with a minus sign)' using errcode = 'check_violation'; end if;
  if char_length(btrim(coalesce(p_note, ''))) < 3 then raise exception 'Say why' using errcode = 'check_violation'; end if;
  select coalesce(sum(points_earned) - sum(points_redeemed), 0) into v_bal from crm.loyalty_ledger where card_id = c.id and deleted_at is null;
  if v_bal + p_points < 0 then raise exception 'The card has only % points', v_bal using errcode = 'check_violation'; end if;
  insert into crm.loyalty_ledger (centre_id, card_id, kind, points_earned, points_redeemed, note, created_by)
  values (c.centre_id, c.id, 'points_adjust', greatest(p_points, 0), greatest(-p_points, 0), btrim(p_note), crm_private.current_staff_id());
  perform crm_private.write_event('loyalty.points.adjusted', c.centre_id, 'loyalty_card', c.id, jsonb_build_object('loyalty_card_id', c.id, 'points', p_points),
    c.holder_person_id, (select health1_id from crm.person where id = c.holder_person_id));
end $$;

-- The patient's card link ----------------------------------------------------------------------------------------------
create or replace function crm_private.loyalty_link_issue(p_card uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare c crm.loyalty_card; v_token text := encode(extensions.gen_random_bytes(18), 'hex'); v_id uuid;
begin
  select * into c from crm.loyalty_card where id = p_card and deleted_at is null and status <> 'cancelled';
  if c.id is null then raise exception 'Card not found'; end if;
  if not crm_private.can('loyalty.manage', c.centre_id) then raise exception 'You are not allowed to share this card' using errcode = 'insufficient_privilege'; end if;
  update crm.loyalty_link set revoked_at = now() where card_id = c.id and revoked_at is null;
  insert into crm.loyalty_link (centre_id, card_id, token_hash, created_by)
  values (c.centre_id, c.id, encode(extensions.digest(v_token, 'sha256'), 'hex'), crm_private.current_staff_id()) returning id into v_id;
  perform crm_private.write_event('loyalty.link.issued', c.centre_id, 'loyalty_card', c.id, jsonb_build_object('loyalty_link_id', v_id), c.holder_person_id,
    (select health1_id from crm.person where id = c.holder_person_id));
  return v_token;
end $$;

-- What the patient sees: first names only, tier, dates, benefits left, points, last few uses. No amounts of other people's bills.
create or replace function crm_private.api_loyalty_card(p_token text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare l crm.loyalty_link; c crm.loyalty_card; s jsonb;
begin
  if coalesce(p_token, '') !~ '^[0-9a-f]{36}$' then return null; end if;
  select * into l from crm.loyalty_link where token_hash = encode(extensions.digest(p_token, 'sha256'), 'hex') and revoked_at is null and deleted_at is null;
  if l.id is null then return null; end if;
  select * into c from crm.loyalty_card where id = l.card_id and deleted_at is null and status <> 'cancelled';
  if c.id is null then return null; end if;
  update crm.loyalty_link set uses = uses + 1, last_used_at = now() where id = l.id;
  s := crm_private.loyalty_summary(c.id);
  return s || jsonb_build_object(
    'card_no', c.card_no, 'status', case when c.status = 'active' and c.ends_on >= (now() at time zone 'Asia/Kolkata')::date then 'active' else 'expired' end,
    'ends_on', c.ends_on, 'centre', (select name from crm.centre where id = c.centre_id),
    'language', (select preferred_language from crm.person where id = c.holder_person_id),
    'members', coalesce((select jsonb_agg(split_part(btrim(p.full_name), ' ', 1) order by (p.id <> c.holder_person_id), m.added_at)
       from crm.loyalty_member m join crm.person p on p.id = m.person_id where m.card_id = c.id and m.removed_at is null and m.deleted_at is null), '[]'::jsonb),
    'recent', coalesce((select jsonb_agg(x order by x.on_date desc) from (
       select (l2.created_at at time zone 'Asia/Kolkata')::date as on_date, l2.area, l2.free_used, l2.discount_paise + l2.points_value_paise as saved_paise, l2.points_earned
       from crm.loyalty_ledger l2 where l2.card_id = c.id and l2.kind = 'bill' and l2.deleted_at is null order by l2.created_at desc limit 5) x), '[]'::jsonb));
end $$;

-- Daily: renewal tasks 30 days ahead, and cards past their end date expire.
insert into crm.sla_policy (code, name, target_minutes, warn_percent) values ('LOYALTY_RENEW_30D', 'Call the family to renew their loyalty card', 43200, 75)
on conflict (code) do nothing;
insert into crm.task_type (code, name, owner_role_id, sla_policy_id)
select 'LOYALTY_RENEW', 'Call the family to renew their loyalty card', r.id, sp.id from crm.role r, crm.sla_policy sp
where r.code = 'front_desk' and sp.code = 'LOYALTY_RENEW_30D'
on conflict (code) do nothing;

create or replace function crm_private.loyalty_daily() returns void
language plpgsql security definer set search_path = '' as $$
declare r record; v_tt uuid; v_today date := (now() at time zone 'Asia/Kolkata')::date;
begin
  select id into v_tt from crm.task_type where code = 'LOYALTY_RENEW' and active and deleted_at is null;
  if v_tt is not null then
    for r in select c.* from crm.loyalty_card c where c.status = 'active' and c.deleted_at is null and c.ends_on between v_today and v_today + 30
        and not exists (select 1 from crm.task tk where tk.task_type_id = v_tt and tk.subject_type = 'loyalty_card' and tk.subject_id = c.id and tk.created_at > now() - interval '60 days') loop
      perform crm_private.create_task(v_tt, r.centre_id, r.holder_person_id, null, 'loyalty_card', r.id, null, null);
    end loop;
  end if;
  for r in select c.* from crm.loyalty_card c where c.status = 'active' and c.deleted_at is null and c.ends_on < v_today loop
    update crm.loyalty_card set status = 'expired' where id = r.id;
    perform crm_private.write_event('loyalty.card.expired', r.centre_id, 'loyalty_card', r.id, jsonb_build_object('loyalty_card_id', r.id), r.holder_person_id,
      (select health1_id from crm.person where id = r.holder_person_id), null, null, null, 'loyalty_daily', 'engine');
  end loop;
end $$;
select cron.schedule('crm-loyalty-daily', '35 0 * * *', 'select crm_private.loyalty_daily()');

-- OPD queue: show the card and put priority tiers first among those waiting.
create or replace view crm.opd_visit_live with (security_invoker = true) as
  select v.id, v.centre_id, c.name as centre_name, v.person_id, p.full_name, p.health1_id, p.mobile_masked, v.appointment_id, v.lead_id,
    v.consultant_id, co.full_name as consultant_name, v.speciality_id, sp.name as speciality_name, v.visit_date, v.token_no, v.is_walk_in,
    v.status, v.arrived_at, v.vitals_at, v.called_at, v.consult_ended_at, v.billing_done_at, v.left_at,
    o.code as outcome_code, o.name as outcome_name, v.outcome_note, v.followup_on, v.is_training,
    case when v.status in ('waiting', 'vitals_done') then extract(epoch from now() - v.arrived_at)::int
         when v.called_at is not null then extract(epoch from v.called_at - v.arrived_at)::int end as waited_seconds,
    crm_private.loyalty_priority(v.person_id) as loyalty_priority,
    (select t.name from crm.loyalty_card lc join crm.loyalty_tier t on t.id = lc.tier_id where lc.id = crm_private.loyalty_card_of(v.person_id)) as loyalty_tier
  from crm.opd_visit v
  join crm.person p on p.id = v.person_id
  join crm.centre c on c.id = v.centre_id
  join crm.consultant co on co.id = v.consultant_id
  left join crm.speciality sp on sp.id = v.speciality_id
  left join crm.visit_outcome o on o.id = v.outcome_id
  where v.deleted_at is null;

-- The card covering a person, for Patient 360 and the desk (null when none or not allowed).
create or replace function crm_private.loyalty_for_person(p_person uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_card uuid; c crm.loyalty_card;
begin
  if not crm_private.can_any('loyalty.view') or not crm_private.is_own_patient(p_person) then return null; end if;
  v_card := coalesce(crm_private.loyalty_card_of(p_person),
    (select c2.id from crm.loyalty_card c2 join crm.person pe on pe.id = p_person
     where coalesce(c2.household_id, c2.holder_person_id) = coalesce(pe.household_id, pe.id) and c2.status <> 'cancelled' and c2.deleted_at is null order by c2.created_at desc limit 1));
  if v_card is null then return null; end if;
  select * into c from crm.loyalty_card where id = v_card;
  if not crm_private.can('loyalty.view', c.centre_id) then return null; end if;
  return crm_private.loyalty_summary(c.id) || jsonb_build_object('card_id', c.id, 'card_no', c.card_no, 'ends_on', c.ends_on,
    'status', case when c.status = 'active' and c.ends_on >= (now() at time zone 'Asia/Kolkata')::date then 'active' else 'expired' end,
    'on_card', exists (select 1 from crm.loyalty_member m where m.card_id = c.id and m.person_id = p_person and m.removed_at is null and m.deleted_at is null));
end $$;

-- Wrappers --------------------------------------------------------------------------------------------------------------
create or replace function crm.loyalty_card_issue(p jsonb) returns uuid language sql set search_path = '' as $$ select crm_private.loyalty_card_issue(p) $$;
create or replace function crm.loyalty_member_change(p_card uuid, p_person uuid, p_action text) returns void language sql set search_path = '' as $$ select crm_private.loyalty_member_change(p_card, p_person, p_action) $$;
create or replace function crm.loyalty_card_renew(p jsonb) returns void language sql set search_path = '' as $$ select crm_private.loyalty_card_renew(p) $$;
create or replace function crm.loyalty_card_change_tier(p jsonb) returns void language sql set search_path = '' as $$ select crm_private.loyalty_card_change_tier(p) $$;
create or replace function crm.loyalty_card_cancel(p_card uuid, p_reason text) returns void language sql set search_path = '' as $$ select crm_private.loyalty_card_cancel(p_card, p_reason) $$;
create or replace function crm.loyalty_bill(p jsonb) returns jsonb language sql set search_path = '' as $$ select crm_private.loyalty_bill(p) $$;
create or replace function crm.loyalty_points_adjust(p_card uuid, p_points int, p_note text) returns void language sql set search_path = '' as $$ select crm_private.loyalty_points_adjust(p_card, p_points, p_note) $$;
create or replace function crm.loyalty_link_issue(p_card uuid) returns text language sql set search_path = '' as $$ select crm_private.loyalty_link_issue(p_card) $$;
create or replace function crm.loyalty_summary(p_card uuid) returns jsonb language sql stable set search_path = '' as $$
  select crm_private.loyalty_summary(p_card) where exists (select 1 from crm.loyalty_card c where c.id = p_card) $$;
create or replace function crm.loyalty_for_person(p_person uuid) returns jsonb language sql stable set search_path = '' as $$ select crm_private.loyalty_for_person(p_person) $$;
create or replace function crm.api_loyalty_card(p_token text) returns jsonb language sql set search_path = '' as $$ select crm_private.api_loyalty_card(p_token) $$;

revoke execute on function crm_private.loyalty_card_of(uuid), crm_private.loyalty_priority(uuid), crm_private.loyalty_term_now(uuid), crm_private.loyalty_summary(uuid),
  crm_private.loyalty_card_issue(jsonb), crm_private.loyalty_member_change(uuid, uuid, text), crm_private.loyalty_card_renew(jsonb), crm_private.loyalty_card_change_tier(jsonb),
  crm_private.loyalty_card_cancel(uuid, text), crm_private.loyalty_bill(jsonb), crm_private.loyalty_points_adjust(uuid, int, text), crm_private.loyalty_link_issue(uuid),
  crm_private.api_loyalty_card(text), crm_private.loyalty_daily(), crm_private.loyalty_for_person(uuid),
  crm.loyalty_card_issue(jsonb), crm.loyalty_member_change(uuid, uuid, text), crm.loyalty_card_renew(jsonb), crm.loyalty_card_change_tier(jsonb), crm.loyalty_card_cancel(uuid, text),
  crm.loyalty_bill(jsonb), crm.loyalty_points_adjust(uuid, int, text), crm.loyalty_link_issue(uuid), crm.loyalty_summary(uuid), crm.loyalty_for_person(uuid), crm.api_loyalty_card(text)
  from public, anon;
grant execute on function crm_private.loyalty_card_of(uuid), crm_private.loyalty_priority(uuid), crm_private.loyalty_term_now(uuid), crm_private.loyalty_summary(uuid),
  crm_private.loyalty_card_issue(jsonb), crm_private.loyalty_member_change(uuid, uuid, text), crm_private.loyalty_card_renew(jsonb), crm_private.loyalty_card_change_tier(jsonb),
  crm_private.loyalty_card_cancel(uuid, text), crm_private.loyalty_bill(jsonb), crm_private.loyalty_points_adjust(uuid, int, text), crm_private.loyalty_link_issue(uuid),
  crm_private.loyalty_for_person(uuid),
  crm.loyalty_card_issue(jsonb), crm.loyalty_member_change(uuid, uuid, text), crm.loyalty_card_renew(jsonb), crm.loyalty_card_change_tier(jsonb), crm.loyalty_card_cancel(uuid, text),
  crm.loyalty_bill(jsonb), crm.loyalty_points_adjust(uuid, int, text), crm.loyalty_link_issue(uuid), crm.loyalty_summary(uuid), crm.loyalty_for_person(uuid)
  to authenticated, service_role;
grant execute on function crm_private.api_loyalty_card(text), crm.api_loyalty_card(text) to anon, authenticated, service_role;
grant execute on function crm_private.loyalty_daily() to service_role;
