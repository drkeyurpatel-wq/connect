-- A referring doctor's own link: a page without sign-in where the doctor sends a patient with a short note and sees how the patients
-- they sent are doing, only where the patient agreed (referral.share_status and a standing referrer_status consent).
-- Only a scrambled form of each link is stored, as for patient links (0066). Relationships and outcomes only: no fee or payout fields.
-- Touches nothing in public.
-- Rollback: revoke execute on and remove the functions named referrer_link_* and api_referrer_* in crm and crm_private; remove table crm.referrer_link.

create table crm.referrer_link (
  id uuid primary key default gen_random_uuid(),
  centre_id uuid not null references crm.centre (id),
  referrer_id uuid not null references crm.referrer (id),
  token_hash text not null unique,
  expires_at timestamptz not null,
  revoked_at timestamptz,
  last_used_at timestamptz,
  uses int not null default 0,
  created_at timestamptz not null default now(),
  created_by uuid references crm.staff (id),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
comment on table crm.referrer_link is 'A signed link a referring doctor opens without signing in, to send patients and see their status where the patient agreed. Only a scrambled form of the link is stored.';
create trigger referrer_link_touch before update on crm.referrer_link for each row execute function crm_private.touch_updated_at();
create index referrer_link_referrer_idx on crm.referrer_link (referrer_id);
alter table crm.referrer_link enable row level security;
create policy referrer_link_read on crm.referrer_link for select to authenticated using (crm_private.can('network.view', centre_id) or crm_private.can('network.manage', centre_id));
revoke insert, update, delete on crm.referrer_link from authenticated;
revoke select on crm.referrer_link from authenticated;
grant select (id, centre_id, referrer_id, expires_at, revoked_at, last_used_at, uses, created_at, created_by) on crm.referrer_link to authenticated;
select crm_private.attach_audit();

-- Staff: make a new link (the old one stops working) or stop the link.
create function crm_private.referrer_link_issue(p_referrer uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare r crm.referrer; v_token text := encode(extensions.gen_random_bytes(18), 'hex'); v_id uuid;
begin
  select * into r from crm.referrer where id = p_referrer and deleted_at is null;
  if r.id is null then raise exception 'Referrer not found'; end if;
  if not crm_private.can('network.manage', r.centre_id) then raise exception 'You are not allowed to make links for this centre' using errcode = 'insufficient_privilege'; end if;
  if not r.active then raise exception 'This referrer is marked as no longer in touch' using errcode = 'check_violation'; end if;
  update crm.referrer_link set revoked_at = now() where referrer_id = r.id and revoked_at is null and deleted_at is null;
  insert into crm.referrer_link (centre_id, referrer_id, token_hash, expires_at, created_by)
  values (r.centre_id, r.id, encode(extensions.digest(v_token, 'sha256'), 'hex'), now() + interval '180 days', crm_private.current_staff_id()) returning id into v_id;
  perform crm_private.write_event('referrer.link.issued', r.centre_id, 'referrer', r.id, jsonb_build_object('referrer_id', r.id, 'referrer_link_id', v_id));
  return v_token;
end $$;

create function crm_private.referrer_link_revoke(p_referrer uuid) returns int
language plpgsql security definer set search_path = '' as $$
declare r crm.referrer; n int;
begin
  select * into r from crm.referrer where id = p_referrer and deleted_at is null;
  if r.id is null then raise exception 'Referrer not found'; end if;
  if not crm_private.can('network.manage', r.centre_id) then raise exception 'You are not allowed to change links for this centre' using errcode = 'insufficient_privilege'; end if;
  update crm.referrer_link set revoked_at = now() where referrer_id = r.id and revoked_at is null and deleted_at is null;
  get diagnostics n = row_count;
  if n > 0 then
    perform crm_private.write_event('referrer.link.revoked', r.centre_id, 'referrer', r.id, jsonb_build_object('referrer_id', r.id));
  end if;
  return n;
end $$;

-- Finds the live link for a token and notes the use. Null when unknown, stopped, past its date, or the referrer is no longer in touch.
create function crm_private.referrer_link_open(p_token text) returns crm.referrer_link
language plpgsql security definer set search_path = '' as $$
declare l crm.referrer_link;
begin
  if coalesce(p_token, '') !~ '^[0-9a-f]{36}$' then return null; end if;
  select k.* into l from crm.referrer_link k join crm.referrer r on r.id = k.referrer_id
  where k.token_hash = encode(extensions.digest(p_token, 'sha256'), 'hex') and k.revoked_at is null and k.deleted_at is null and k.expires_at > now()
    and r.active and r.deleted_at is null;
  if l.id is null then return null; end if;
  update crm.referrer_link set uses = uses + 1, last_used_at = now() where id = l.id;
  return l;
end $$;

-- The doctor's page: who they are, and the patients they sent in the last 180 days. A patient's progress is shown only where the patient agreed
-- and has not withdrawn; otherwise only that the patient was received. Names are shortened to first name and initial. No diagnosis, no amounts.
create function crm_private.api_referrer_page(p_token text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare l crm.referrer_link := crm_private.referrer_link_open(p_token); r crm.referrer;
begin
  if l.id is null then return null; end if;
  select * into r from crm.referrer where id = l.referrer_id;
  return jsonb_build_object(
    'name', r.full_name, 'clinic', r.clinic_name, 'centre', (select name from crm.centre where id = l.centre_id),
    'patients', coalesce((
      select jsonb_agg(x.j order by x.referred_on desc, x.created_at desc) from (
        select f.referred_on, f.created_at, jsonb_build_object(
          'name', split_part(btrim(p.full_name), ' ', 1) || coalesce(' ' || nullif(left(split_part(btrim(p.full_name), ' ', 2), 1), '') || '.', ''),
          'sent_on', f.referred_on,
          'note', f.note,
          'shared', s.ok,
          'status', case when not s.ok then null
                         when st.discharged_at is not null then 'home'
                         when st.admitted_at is not null then 'admitted'
                         when st.seen_on is not null then 'seen'
                         when st.next_appt is not null then 'appointment'
                         else 'contacting' end,
          'status_on', case when not s.ok then null
                            when st.discharged_at is not null then (st.discharged_at at time zone 'Asia/Kolkata')::date
                            when st.admitted_at is not null then (st.admitted_at at time zone 'Asia/Kolkata')::date
                            when st.seen_on is not null then st.seen_on
                            when st.next_appt is not null then (st.next_appt at time zone 'Asia/Kolkata')::date end) as j
        from crm.referral f
        join crm.person p on p.id = f.person_id
        cross join lateral (select f.share_status and coalesce((select c.granted from crm.consent_current c where c.person_id = f.person_id and c.purpose = 'referrer_status' and c.channel = 'all'), false) as ok) s
        cross join lateral (select
            (select min(v.visit_date) from crm.opd_visit v where v.person_id = f.person_id and v.deleted_at is null and v.status <> 'cancelled' and v.visit_date >= f.referred_on) as seen_on,
            (select min(a.admitted_at) from crm.admission a where a.person_id = f.person_id and a.deleted_at is null and a.admitted_at >= f.referred_on::timestamp) as admitted_at,
            (select min(a.discharged_at) from crm.admission a where a.person_id = f.person_id and a.deleted_at is null and a.admitted_at >= f.referred_on::timestamp) as discharged_at,
            (select min(ap.slot_start) from crm.appointment ap where ap.person_id = f.person_id and ap.deleted_at is null and ap.status = 'booked' and ap.slot_start >= now()) as next_appt) st
        where f.referrer_id = l.referrer_id and f.deleted_at is null and p.deleted_at is null
          and f.referred_on >= (now() at time zone 'Asia/Kolkata')::date - 180
        order by f.referred_on desc, f.created_at desc
        limit 100) x), '[]'::jsonb));
end $$;

-- The doctor sends a patient. The same path as staff adding a referral: a lead from source REFERRER, a referral row, and consent when the doctor
-- ticks that the patient agreed. Limited to 10 an hour and 30 a day per link; the same number sent again within a day is taken once.
create function crm_private.api_referrer_send(p_token text, p_full_name text, p_mobile text, p_note text, p_share boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare l crm.referrer_link := crm_private.referrer_link_open(p_token); r crm.referrer; j jsonb; v_person uuid; v_id uuid; v_h1 text;
  v_name text := btrim(coalesce(p_full_name, '')); v_mobile text := coalesce(p_mobile, ''); v_note text := left(nullif(btrim(coalesce(p_note, '')), ''), 500);
begin
  if l.id is null then return jsonb_build_object('ok', false, 'error', 'This link is no longer in use. Please call the hospital.'); end if;
  if char_length(v_name) < 2 then return jsonb_build_object('ok', false, 'error', 'Enter the patient''s name.'); end if;
  if v_mobile !~ '^\+91[6-9][0-9]{9}$' then return jsonb_build_object('ok', false, 'error', 'Enter a 10-digit mobile number.'); end if;
  if (select count(*) from crm.referral f where f.referrer_id = l.referrer_id and f.created_by is null and f.created_at > now() - interval '1 hour') >= 10
     or (select count(*) from crm.referral f where f.referrer_id = l.referrer_id and f.created_by is null and f.created_at > now() - interval '1 day') >= 30 then
    return jsonb_build_object('ok', false, 'error', 'Many patients have been sent from this link today. Please call the hospital for more.');
  end if;
  select * into r from crm.referrer where id = l.referrer_id;
  if exists (select 1 from crm.referral f join crm.person_contact c on c.person_id = f.person_id and c.kind = 'mobile' and c.deleted_at is null
             where f.referrer_id = r.id and f.deleted_at is null and f.created_at > now() - interval '1 day' and c.value = v_mobile) then
    return jsonb_build_object('ok', true, 'already', true);
  end if;
  j := crm_private.lead_intake(jsonb_strip_nulls(jsonb_build_object('full_name', left(v_name, 120), 'mobile', v_mobile, 'centre_id', r.centre_id, 'source_code', 'REFERRER', 'kind', 'form',
    'concern', v_note, 'entry_point', 'referrer_link:' || r.id)));
  v_person := (j ->> 'person_id')::uuid;
  insert into crm.referral (centre_id, referrer_id, person_id, lead_id, note, referred_on, share_status, created_by)
  values (r.centre_id, r.id, v_person, (j ->> 'lead_id')::uuid, v_note, (now() at time zone 'Asia/Kolkata')::date, coalesce(p_share, false), null)
  returning id into v_id;
  if coalesce(p_share, false) and not exists (select 1 from crm.consent_current c where c.person_id = v_person and c.purpose = 'referrer_status' and c.channel = 'all') then
    insert into crm.consent (centre_id, person_id, purpose, channel, granted, wording_version, captured_via)
    values (r.centre_id, v_person, 'referrer_status', 'all', true, 'referrer-status-v1', 'referrer_link');
  end if;
  select health1_id into v_h1 from crm.person where id = v_person;
  perform crm_private.write_event('referral.received', r.centre_id, 'referral', v_id, jsonb_build_object('referral_id', v_id, 'referrer_id', r.id, 'raised_via', 'referrer_link'),
    v_person, v_h1, null, null, null, 'referrer_link', 'api');
  return jsonb_build_object('ok', true);
end $$;

create function crm.referrer_link_issue(p_referrer uuid) returns text language sql set search_path = '' as $$ select crm_private.referrer_link_issue(p_referrer) $$;
create function crm.referrer_link_revoke(p_referrer uuid) returns int language sql set search_path = '' as $$ select crm_private.referrer_link_revoke(p_referrer) $$;
create function crm.api_referrer_page(p_token text) returns jsonb language sql set search_path = '' as $$ select crm_private.api_referrer_page(p_token) $$;
create function crm.api_referrer_send(p_token text, p_full_name text, p_mobile text, p_note text, p_share boolean) returns jsonb language sql set search_path = '' as $$ select crm_private.api_referrer_send(p_token, p_full_name, p_mobile, p_note, p_share) $$;

revoke execute on function crm_private.referrer_link_issue(uuid), crm_private.referrer_link_revoke(uuid), crm_private.referrer_link_open(text),
  crm_private.api_referrer_page(text), crm_private.api_referrer_send(text, text, text, text, boolean),
  crm.referrer_link_issue(uuid), crm.referrer_link_revoke(uuid), crm.api_referrer_page(text), crm.api_referrer_send(text, text, text, text, boolean) from public, anon, authenticated;
grant execute on function crm_private.referrer_link_issue(uuid), crm_private.referrer_link_revoke(uuid), crm.referrer_link_issue(uuid), crm.referrer_link_revoke(uuid) to authenticated, service_role;
grant execute on function crm_private.api_referrer_page(text), crm_private.api_referrer_send(text, text, text, text, boolean),
  crm.api_referrer_page(text), crm.api_referrer_send(text, text, text, text, boolean) to anon, authenticated, service_role;
