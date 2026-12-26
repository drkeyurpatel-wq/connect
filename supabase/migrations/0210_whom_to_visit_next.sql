-- 0210: which referring doctor to visit next, and why.
-- The list of referring doctors only knew "nobody sent for 90 days": three months too late. Now every doctor in touch gets points for the reasons to go there, each reason in words:
-- sends fewer than before, stopped, the planned visit is due, sends regularly and has not been seen for long, new and not visited yet. The points and limits are a list in Settings ("Whom to visit next").
-- Nothing here is about money: no fee, no payout. Practice patients do not count.
-- 1. crm.visit_rule: the reasons. 2. crm.referrer_live gets sent_30, before_30, visit_points, visit_reasons at the end. 3. crm.network_numbers gets "next".
-- Safe to run twice. Run it again after the files that write referrer_live and network_numbers (0068, 0163, 0174). Rollback: switch the rules off in Settings; run the older files.

create table if not exists crm.visit_rule (
  id uuid primary key default gen_random_uuid(), centre_id uuid references crm.centre (id), code text not null, name text not null, reason text not null, limit_value numeric not null default 0, points numeric not null default 10, active boolean not null default true, display_order int not null default 0,
  created_at timestamptz not null default now(), created_by uuid default crm_private.current_staff_id() references crm.staff (id), updated_at timestamptz not null default now(), deleted_at timestamptz);
comment on table crm.visit_rule is 'Why a referring doctor should be visited now, with the points each reason gives. Read by crm.referrer_live.';
create unique index if not exists visit_rule_one on crm.visit_rule (code) where deleted_at is null;
create index if not exists visit_rule_centre_idx on crm.visit_rule (centre_id); create index if not exists visit_rule_created_by_idx on crm.visit_rule (created_by);
create or replace trigger visit_rule_touch before update on crm.visit_rule for each row execute function crm_private.touch_updated_at();
alter table crm.visit_rule enable row level security;
do $$ begin
  if not exists (select 1 from pg_policy where polrelid = 'crm.visit_rule'::regclass and polname = 'visit_rule_read') then
    create policy visit_rule_read on crm.visit_rule for select to authenticated using ((select crm_private.current_staff_id()) is not null);
    create policy visit_rule_add on crm.visit_rule for insert to authenticated with check (crm_private.can('masters.manage', centre_id));
    create policy visit_rule_change on crm.visit_rule for update to authenticated using (crm_private.can('masters.manage', centre_id)) with check (crm_private.can('masters.manage', centre_id));
  end if;
end $$;
revoke all on crm.visit_rule from anon; grant select, insert, update on crm.visit_rule to authenticated;
insert into crm.visit_rule (code, name, reason, limit_value, points, display_order)
select x.* from (values
  ('FALLING', 'Sends fewer patients than before', 'Sent {n} a month before, {m} in the last 30 days', 3, 12, 1),
  ('STOPPED', 'Stopped sending', 'Sent {n} in all, nobody since {d}', 2, 30, 2),
  ('DUE', 'The planned visit is due', 'Visit planned for {d}', 0, 20, 3),
  ('THANKS', 'Sends regularly and was not visited for long', 'Sent {n} in 90 days, {d}', 60, 3, 4),
  ('NEW', 'New and not visited yet', 'New, not visited yet', 60, 10, 5)
) x (code, name, reason, limit_value, points, display_order) where not exists (select 1 from crm.visit_rule r where r.code = x.code and r.deleted_at is null);

create or replace view crm.referrer_live with (security_invoker = true) as
select r.id, r.centre_id, c.name as centre_name, r.kind, r.full_name, r.clinic_name, r.speciality_text, r.area, r.city, r.mobile, r.clinic_timings, r.tier, r.owner_staff_id, coalesce(s.full_name, crm_private.staff_name(r.owner_staff_id)) as owner_name, r.notes, r.active, r.created_at,
  v.last_visit_at, v.next_visit_on, (v.next_visit_on is not null and v.next_visit_on <= (now() at time zone 'Asia/Kolkata')::date) as visit_due, coalesce(f.total, 0) as referrals, coalesce(f.recent, 0) as referrals_90_days, f.last_on as last_referral_on, (coalesce(f.total, 0) > 0 and coalesce(f.recent, 0) = 0) as stopped_sending,
  coalesce(f.sent_30, 0) as sent_30, round(coalesce(f.before, 0) / 2.0, 1) as before_30, coalesce(n.points, 0) as visit_points, n.reasons as visit_reasons
from crm.referrer r join crm.centre c on c.id = r.centre_id left join crm.staff s on s.id = r.owner_staff_id
  left join lateral (select max(x.visited_at) as last_visit_at, (array_agg(x.next_visit_on order by x.visited_at desc))[1] as next_visit_on from crm.referrer_visit x where x.referrer_id = r.id and x.deleted_at is null) v on true
  left join lateral (select count(*)::int as total, (count(*) filter (where x.referred_on > (now() at time zone 'Asia/Kolkata')::date - 90))::int as recent, max(x.referred_on) as last_on,
      (count(*) filter (where x.referred_on > (now() at time zone 'Asia/Kolkata')::date - 30))::int as sent_30, count(*) filter (where x.referred_on > (now() at time zone 'Asia/Kolkata')::date - 90 and x.referred_on <= (now() at time zone 'Asia/Kolkata')::date - 30) as before
    from crm.referral x join crm.person p on p.id = x.person_id where x.referrer_id = r.id and x.deleted_at is null and not p.is_training) f on true
  -- Whoever was visited in the last two weeks needs no visit, unless one was promised.
  left join lateral (select round(sum(z.p))::int as points, array_agg(replace(replace(replace(u.reason, '{n}', coalesce(z.n::text, '')), '{m}', f.sent_30::text), '{d}', coalesce(z.d, '')) order by z.p desc) as reasons
    from crm.visit_rule u cross join lateral (select
        case u.code when 'FALLING' then case when f.before / 2.0 >= u.limit_value and f.sent_30 < 0.6 * f.before / 2.0 then least(60, u.points * (f.before / 2.0 - f.sent_30)) end
          when 'STOPPED' then case when f.total >= u.limit_value and f.recent = 0 and f.last_on > (now() at time zone 'Asia/Kolkata')::date - 365 then u.points end
          when 'DUE' then case when v.next_visit_on <= (now() at time zone 'Asia/Kolkata')::date then u.points + least(20, ((now() at time zone 'Asia/Kolkata')::date - v.next_visit_on) / 3.0) end
          when 'THANKS' then case when f.recent >= 3 and coalesce(v.last_visit_at, '-infinity') < now() - make_interval(days => u.limit_value::int) then least(30, u.points * f.recent) end
          when 'NEW' then case when f.total = 0 and v.last_visit_at is null and r.created_at > now() - make_interval(days => u.limit_value::int) then u.points end end as p,
        case u.code when 'FALLING' then round(f.before / 2.0) when 'STOPPED' then f.total when 'THANKS' then f.recent end as n,
        case u.code when 'STOPPED' then to_char(f.last_on, 'FMDD Mon') when 'DUE' then to_char(v.next_visit_on, 'FMDD Mon') when 'THANKS' then case when v.last_visit_at is null then 'never visited' else 'last visit ' || to_char(v.last_visit_at at time zone 'Asia/Kolkata', 'FMDD Mon') end end as d) z
    where u.active and u.deleted_at is null and r.active and z.p > 0 and (u.code = 'DUE' or coalesce(v.last_visit_at, '-infinity') < now() - interval '14 days')) n on true
where r.deleted_at is null;

select crm_private.put_in('crm.network_numbers(uuid)', $m$'next'$m$, array[
  $a$    'all', count(*), 'due',$a$, $b$    'all', count(*), 'next', (select count(*) from crm.referrer_live n where n.active and n.visit_points > 0 and (p_centre is null or n.centre_id = p_centre)), 'due',$b$]);
select crm_private.attach_audit();
