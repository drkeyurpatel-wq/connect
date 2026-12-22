-- Visitor and attendant passes. Visiting hours per centre and ward kind live in Settings. For each stay the desk or ward gives
-- one attendant pass (valid until the patient goes home; a new one replaces the old) and any number of visitor passes for the
-- day. Each pass is a link with a QR code on the visitor's phone and an 8-letter pass code. The gate scans it: allowed in /
-- outside visiting hours / room full / patient has gone home / pass stopped or ended; in and out are counted.
-- New role "Security / gate" with permission visitor.scan. Touches nothing in public.
-- Rollback: revoke execute on and remove the visit_* functions; remove tables crm.visiting_hours, crm.visitor_pass and
-- crm.visitor_scan; remove permission visitor.scan and role security from their role links.

create table crm.visiting_hours (
  id uuid primary key default gen_random_uuid(),
  centre_id uuid references crm.centre (id),
  ward_kind text not null default 'ward' check (ward_kind in ('ward', 'icu')),
  slots text not null check (slots ~ '^\d{2}:\d{2}-\d{2}:\d{2}(\s*,\s*\d{2}:\d{2}-\d{2}:\d{2})*$'),
  max_visitors int not null default 2 check (max_visitors between 1 and 10),
  active boolean not null default true,
  display_order int not null default 0,
  created_at timestamptz not null default now(),
  created_by uuid references crm.staff (id),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
comment on table crm.visiting_hours is 'Visiting hours for wards or ICUs: slots such as 10:00-11:00, 17:00-19:00 (India time) and visitors allowed at the bedside at once. A row with no centre applies to every centre without its own.';
create trigger visiting_hours_touch before update on crm.visiting_hours for each row execute function crm_private.touch_updated_at();
alter table crm.visiting_hours enable row level security;
create policy visiting_hours_read on crm.visiting_hours for select to authenticated using ((select crm_private.current_staff_id()) is not null);
create policy visiting_hours_add on crm.visiting_hours for insert to authenticated with check (crm_private.can('masters.manage', centre_id));
create policy visiting_hours_change on crm.visiting_hours for update to authenticated using (crm_private.can('masters.manage', centre_id)) with check (crm_private.can('masters.manage', centre_id));
grant select, insert, update on crm.visiting_hours to authenticated;
insert into crm.visiting_hours (ward_kind, slots, max_visitors, display_order) values ('ward', '10:00-12:00, 17:00-20:00', 2, 1), ('icu', '11:00-11:30, 18:00-18:30', 1, 2);

create table crm.visitor_pass (
  id uuid primary key default gen_random_uuid(),
  centre_id uuid not null references crm.centre (id),
  admission_id uuid not null references crm.admission (id),
  person_id uuid not null references crm.person (id),
  kind text not null check (kind in ('attendant', 'visitor')),
  name text not null check (length(btrim(name)) between 2 and 80),
  mobile text check (mobile ~ '^\+91[6-9]\d{9}$'),
  relation text,
  token_hash text not null unique,
  short_code text not null,
  expires_at timestamptz not null,
  stopped_at timestamptz,
  stopped_by uuid references crm.staff (id),
  inside boolean not null default false,
  last_in_at timestamptz,
  last_out_at timestamptz,
  created_at timestamptz not null default now(),
  created_by uuid references crm.staff (id),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
comment on table crm.visitor_pass is 'A pass for an attendant (until the patient goes home) or a visitor (for one day) of a patient in hospital.';
create unique index visitor_pass_code_uq on crm.visitor_pass (short_code) where stopped_at is null and deleted_at is null;
create index visitor_pass_adm_idx on crm.visitor_pass (admission_id);
create trigger visitor_pass_touch before update on crm.visitor_pass for each row execute function crm_private.touch_updated_at();
alter table crm.visitor_pass enable row level security;
create policy visitor_pass_read on crm.visitor_pass for select to authenticated
  using (crm_private.family_can(centre_id) or crm_private.can('visitor.scan', centre_id) or crm_private.can('bed.view', centre_id));
revoke insert, update, delete on crm.visitor_pass from authenticated;
grant select on crm.visitor_pass to authenticated;

create table crm.visitor_scan (
  id uuid primary key default gen_random_uuid(),
  centre_id uuid not null references crm.centre (id),
  pass_id uuid references crm.visitor_pass (id),
  direction text not null check (direction in ('in', 'out')),
  result text not null,
  scanned_by uuid references crm.staff (id),
  created_at timestamptz not null default now()
);
comment on table crm.visitor_scan is 'Every gate scan of a visitor pass, allowed or not.';
create index visitor_scan_centre_idx on crm.visitor_scan (centre_id, created_at desc);
alter table crm.visitor_scan enable row level security;
create policy visitor_scan_read on crm.visitor_scan for select to authenticated using (crm_private.can('visitor.scan', centre_id) or crm_private.family_can(centre_id));
revoke insert, update, delete on crm.visitor_scan from authenticated;
grant select on crm.visitor_scan to authenticated;
select crm_private.attach_audit();

insert into crm.permission (code, name, permission_group, display_order)
select 'visitor.scan', 'Scan visitor passes at the gate and give passes', 'general', 90
where not exists (select 1 from crm.permission where code = 'visitor.scan');
insert into crm.role (code, name, scope, display_order)
select 'security', 'Security / gate', 'centre', 90 where not exists (select 1 from crm.role where code = 'security');
insert into crm.role_permission (role_id, permission_id)
select r.id, p.id from crm.role r, crm.permission p
where p.code = 'visitor.scan' and r.code in ('security', 'front_desk', 'admission_desk', 'nursing_incharge', 'patient_coordinator', 'unit_head', 'app_admin', 'cmd')
  and not exists (select 1 from crm.role_permission x where x.role_id = r.id and x.permission_id = p.id);

-- The visiting hours that apply to a stay now: its centre's own row for the ward kind, else the group row.
create or replace function crm_private.visit_hours_for(p_admission uuid) returns crm.visiting_hours
language sql stable security definer set search_path = '' as $$
  select vh.* from crm.admission a left join crm.bed b on b.id = a.current_bed_id left join crm.ward w on w.id = b.ward_id
  join crm.visiting_hours vh on vh.ward_kind = coalesce(w.kind, 'ward') and vh.active and vh.deleted_at is null and (vh.centre_id = a.centre_id or vh.centre_id is null)
  where a.id = p_admission order by (vh.centre_id is null), vh.display_order limit 1
$$;

create or replace function crm_private.visit_in_slot(p_slots text, p_at timestamptz) returns boolean
language sql immutable set search_path = '' as $$
  select exists (select 1 from regexp_split_to_table(p_slots, '\s*,\s*') s
    where (p_at at time zone 'Asia/Kolkata')::time between split_part(s, '-', 1)::time and split_part(s, '-', 2)::time)
$$;

-- Give a pass. Returns the link token (shown once) and the pass code.
create or replace function crm_private.visit_pass_issue(p_admission uuid, p_kind text, p_name text, p_mobile text, p_relation text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare d crm.admission; v_token text := encode(extensions.gen_random_bytes(18), 'hex'); v_code text; v_id uuid; v_exp timestamptz;
  v_mob text := nullif(regexp_replace(coalesce(p_mobile, ''), '\D', '', 'g'), '');
begin
  select * into d from crm.admission where id = p_admission and deleted_at is null;
  if d.id is null then raise exception 'Stay not found' using errcode = 'check_violation'; end if;
  if not (crm_private.family_can(d.centre_id) or crm_private.can('visitor.scan', d.centre_id)) then raise exception 'You are not allowed to give passes here' using errcode = 'insufficient_privilege'; end if;
  if d.status not in ('arrived', 'admitted') then raise exception 'The patient is not in hospital now' using errcode = 'check_violation'; end if;
  if p_kind not in ('attendant', 'visitor') then raise exception 'Pick attendant or visitor' using errcode = 'check_violation'; end if;
  if length(btrim(coalesce(p_name, ''))) < 2 then raise exception 'Write the visitor''s name' using errcode = 'check_violation'; end if;
  if v_mob is not null then
    v_mob := case when length(v_mob) = 10 then '+91' || v_mob when length(v_mob) = 12 and left(v_mob, 2) = '91' then '+' || v_mob else v_mob end;
    if v_mob !~ '^\+91[6-9]\d{9}$' then raise exception 'Mobile number should have 10 digits' using errcode = 'check_violation'; end if;
  end if;
  if p_kind = 'attendant' then
    update crm.visitor_pass set stopped_at = now(), stopped_by = crm_private.current_staff_id()
    where admission_id = d.id and kind = 'attendant' and stopped_at is null and deleted_at is null;
    v_exp := now() + interval '60 days';
  else
    v_exp := (((now() at time zone 'Asia/Kolkata')::date + 1)::timestamp at time zone 'Asia/Kolkata');
  end if;
  loop
    v_code := substr(translate(upper(encode(extensions.gen_random_bytes(9), 'base64')), '+/=0O1IL', ''), 1, 8);
    exit when length(v_code) = 8 and not exists (select 1 from crm.visitor_pass where short_code = v_code and stopped_at is null and deleted_at is null);
  end loop;
  insert into crm.visitor_pass (centre_id, admission_id, person_id, kind, name, mobile, relation, token_hash, short_code, expires_at, created_by)
  values (d.centre_id, d.id, d.person_id, p_kind, btrim(p_name), v_mob, nullif(btrim(coalesce(p_relation, '')), ''),
    encode(extensions.digest(v_token, 'sha256'), 'hex'), v_code, v_exp, crm_private.current_staff_id()) returning id into v_id;
  perform crm_private.write_event('visitor.pass.issued', d.centre_id, 'admission', d.id, jsonb_build_object('visitor_pass_id', v_id, 'kind', p_kind),
    d.person_id, (select health1_id from crm.person where id = d.person_id));
  return jsonb_build_object('token', v_token, 'code', v_code, 'pass_id', v_id);
end $$;

create or replace function crm_private.visit_pass_stop(p_pass uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v crm.visitor_pass;
begin
  select * into v from crm.visitor_pass where id = p_pass and deleted_at is null;
  if v.id is null then raise exception 'Pass not found' using errcode = 'check_violation'; end if;
  if not (crm_private.family_can(v.centre_id) or crm_private.can('visitor.scan', v.centre_id)) then raise exception 'You are not allowed to stop passes here' using errcode = 'insufficient_privilege'; end if;
  update crm.visitor_pass set stopped_at = coalesce(stopped_at, now()), stopped_by = coalesce(stopped_by, crm_private.current_staff_id()), inside = false where id = v.id;
  perform crm_private.write_event('visitor.pass.stopped', v.centre_id, 'admission', v.admission_id, jsonb_build_object('visitor_pass_id', v.id), v.person_id, (select health1_id from crm.person where id = v.person_id));
end $$;

-- The gate: a scanned link, token or pass code, going in or out.
create or replace function crm_private.visit_scan(p_code text, p_direction text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare raw text := btrim(coalesce(p_code, '')); v crm.visitor_pass; d crm.admission; vh crm.visiting_hours; v_res text; n int;
  v_ward text; v_bed text; v_staff uuid := crm_private.current_staff_id();
begin
  if p_direction not in ('in', 'out') then raise exception 'Pick in or out' using errcode = 'check_violation'; end if;
  raw := regexp_replace(raw, '^.*/g/', '');
  select * into v from crm.visitor_pass where deleted_at is null and (token_hash = encode(extensions.digest(raw, 'sha256'), 'hex') or short_code = upper(raw))
    order by (stopped_at is not null), created_at desc limit 1;
  if v.id is null then return jsonb_build_object('result', 'not_found'); end if;
  if not crm_private.can('visitor.scan', v.centre_id) then raise exception 'You are not allowed to scan passes here' using errcode = 'insufficient_privilege'; end if;
  select * into d from crm.admission where id = v.admission_id;
  select w.name, b.code into v_ward, v_bed from crm.bed b join crm.ward w on w.id = b.ward_id where b.id = d.current_bed_id;
  vh := crm_private.visit_hours_for(d.id);
  if p_direction = 'out' then
    v_res := 'out';
    update crm.visitor_pass set inside = false, last_out_at = now() where id = v.id;
  elsif v.stopped_at is not null then v_res := 'stopped';
  elsif d.status not in ('arrived', 'admitted') then v_res := 'gone_home';
  elsif v.expires_at < now() then v_res := 'ended';
  elsif v.kind = 'visitor' and vh.id is not null and not crm_private.visit_in_slot(vh.slots, now()) then v_res := 'outside_hours';
  else
    select count(*) into n from crm.visitor_pass where admission_id = d.id and kind = 'visitor' and inside and id <> v.id and deleted_at is null;
    if v.kind = 'visitor' and vh.id is not null and n >= vh.max_visitors then v_res := 'full';
    else v_res := 'ok'; update crm.visitor_pass set inside = true, last_in_at = now() where id = v.id; end if;
  end if;
  insert into crm.visitor_scan (centre_id, pass_id, direction, result, scanned_by) values (v.centre_id, v.id, p_direction, v_res, v_staff);
  return jsonb_build_object('result', v_res, 'name', v.name, 'kind', v.kind, 'relation', v.relation,
    'patient', split_part((select full_name from crm.person where id = v.person_id), ' ', 1), 'ward', v_ward, 'bed', v_bed,
    'slots', vh.slots, 'max_visitors', vh.max_visitors, 'admission_id', d.id);
end $$;

-- The visitor's own page: no names beyond the patient's first name, the ward and bed, hours, and whether the pass works.
create or replace function crm_private.visit_pass_page(p_token text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v crm.visitor_pass; d crm.admission; vh crm.visiting_hours; v_ward text; v_bed text; v_centre text;
begin
  select * into v from crm.visitor_pass where token_hash = encode(extensions.digest(coalesce(p_token, ''), 'sha256'), 'hex') and deleted_at is null;
  if v.id is null then return null; end if;
  select * into d from crm.admission where id = v.admission_id;
  select w.name, b.code into v_ward, v_bed from crm.bed b join crm.ward w on w.id = b.ward_id where b.id = d.current_bed_id;
  select name into v_centre from crm.centre where id = v.centre_id;
  vh := crm_private.visit_hours_for(d.id);
  return jsonb_build_object('name', v.name, 'kind', v.kind, 'code', v.short_code, 'patient', split_part((select full_name from crm.person where id = v.person_id), ' ', 1),
    'ward', v_ward, 'bed', v_bed, 'centre', v_centre, 'slots', vh.slots, 'max_visitors', vh.max_visitors, 'expires_at', v.expires_at,
    'works', v.stopped_at is null and v.expires_at > now() and d.status in ('arrived', 'admitted'));
end $$;

create or replace function crm.visit_pass_issue(p_admission uuid, p_kind text, p_name text, p_mobile text, p_relation text) returns jsonb language sql set search_path = '' as $$ select crm_private.visit_pass_issue(p_admission, p_kind, p_name, p_mobile, p_relation) $$;
create or replace function crm.visit_pass_stop(p_pass uuid) returns void language sql set search_path = '' as $$ select crm_private.visit_pass_stop(p_pass) $$;
create or replace function crm.visit_scan(p_code text, p_direction text) returns jsonb language sql set search_path = '' as $$ select crm_private.visit_scan(p_code, p_direction) $$;
create or replace function crm.api_visitor_pass(p_token text) returns jsonb language sql stable set search_path = '' as $$ select crm_private.visit_pass_page(p_token) $$;
revoke execute on function crm_private.visit_hours_for(uuid), crm_private.visit_in_slot(text, timestamptz), crm_private.visit_pass_issue(uuid, text, text, text, text),
  crm_private.visit_pass_stop(uuid), crm_private.visit_scan(text, text), crm_private.visit_pass_page(text),
  crm.visit_pass_issue(uuid, text, text, text, text), crm.visit_pass_stop(uuid), crm.visit_scan(text, text), crm.api_visitor_pass(text) from public, anon;
grant execute on function crm_private.visit_pass_issue(uuid, text, text, text, text), crm_private.visit_pass_stop(uuid), crm_private.visit_scan(text, text),
  crm_private.visit_in_slot(text, timestamptz), crm.visit_pass_issue(uuid, text, text, text, text), crm.visit_pass_stop(uuid), crm.visit_scan(text, text) to authenticated, service_role;
grant execute on function crm_private.visit_pass_page(text), crm.api_visitor_pass(text) to anon, authenticated, service_role;
