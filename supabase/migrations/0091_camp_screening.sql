-- Camp screening: at a health camp (a campaign of kind "camp"), staff record each person screened: BP, sugar, weight and height
-- (BMI worked out), oxygen, the main complaint and whether a doctor should see them. Flags are worked out the same way for
-- everyone (BP from 140/90, sugar from 200 random or 126 fasting, BMI from 30, oxygen below 94). The person is matched to an
-- existing record or a new one is made. Anyone flagged or sent to a doctor becomes an enquiry tied to the camp, so the call
-- centre follows them up as usual and the camp's numbers show who came to OPD and who was admitted.
-- Touches nothing in public.
-- Rollback: revoke execute on and remove crm.camp_screen_add, crm.camp_summary and their crm_private twins; remove view
-- crm.camp_screening_live and table crm.camp_screening; remove permission camp.screen.

insert into crm.permission (code, name, permission_group, display_order) values ('camp.screen', 'Screen people at health camps', 'general', 90)
on conflict (code) do nothing;
insert into crm.role_permission (role_id, permission_id)
select r.id, p.id from crm.role r, crm.permission p
where p.code = 'camp.screen' and r.code in ('front_desk', 'marketing_head', 'patient_coordinator', 'call_centre_agent', 'call_centre_head', 'unit_head', 'cmd', 'nursing_incharge')
  and not exists (select 1 from crm.role_permission x where x.role_id = r.id and x.permission_id = p.id);

create table crm.camp_screening (
  id uuid primary key default gen_random_uuid(),
  centre_id uuid not null references crm.centre (id),
  campaign_id uuid not null references crm.campaign (id),
  person_id uuid not null references crm.person (id),
  lead_id uuid references crm.lead (id),
  age_years int check (age_years between 0 and 120),
  gender text check (gender in ('male', 'female', 'other')),
  bp_systolic int check (bp_systolic between 50 and 300),
  bp_diastolic int check (bp_diastolic between 30 and 200),
  sugar_mg_dl int check (sugar_mg_dl between 20 and 900),
  sugar_kind text check (sugar_kind in ('random', 'fasting')),
  weight_kg numeric(5,1) check (weight_kg between 2 and 300),
  height_cm numeric(5,1) check (height_cm between 40 and 250),
  bmi numeric(4,1),
  spo2 int check (spo2 between 50 and 100),
  complaint text,
  refer_speciality_id uuid references crm.speciality (id),
  flags text[] not null default '{}',
  needs_doctor boolean not null default false,
  screened_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  created_by uuid references crm.staff (id),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
comment on table crm.camp_screening is 'One person screened at a health camp, with the readings taken and what was found.';
create index camp_screening_campaign_idx on crm.camp_screening (campaign_id, screened_at desc);
create index camp_screening_person_idx on crm.camp_screening (person_id);
create trigger camp_screening_touch before update on crm.camp_screening for each row execute function crm_private.touch_updated_at();
alter table crm.camp_screening enable row level security;
create policy camp_screening_read on crm.camp_screening for select to authenticated
  using (crm_private.can('camp.screen', centre_id) or crm_private.can('marketing.view', centre_id));
create policy camp_screening_own_scope on crm.camp_screening as restrictive for select to authenticated
  using ((select crm_private.own_consultant_id()) is null or person_id in (select crm_private.own_patient_ids()));
revoke insert, update, delete on crm.camp_screening from authenticated;
grant select on crm.camp_screening to authenticated;
select crm_private.attach_audit();

create or replace view crm.camp_screening_live with (security_invoker = true) as
  select s.id, s.centre_id, s.campaign_id, s.person_id, p.full_name, p.health1_id, p.mobile_masked, s.lead_id, s.age_years, s.gender,
    s.bp_systolic, s.bp_diastolic, s.sugar_mg_dl, s.sugar_kind, s.weight_kg, s.height_cm, s.bmi, s.spo2, s.complaint,
    s.refer_speciality_id, sp.name as refer_speciality_name, s.flags, s.needs_doctor, s.screened_at,
    exists (select 1 from crm.opd_visit v where v.person_id = s.person_id and v.deleted_at is null and v.arrived_at >= s.screened_at) as came_to_opd,
    exists (select 1 from crm.admission a where a.person_id = s.person_id and a.deleted_at is null and a.created_at >= s.screened_at) as admitted
  from crm.camp_screening s
  join crm.person p on p.id = s.person_id
  left join crm.speciality sp on sp.id = s.refer_speciality_id
  where s.deleted_at is null;
grant select on crm.camp_screening_live to authenticated;

-- The flags, the same for everyone. Kept in one place so the screen and the numbers agree.
create or replace function crm_private.camp_flags(p_sys int, p_dia int, p_sugar int, p_sugar_kind text, p_bmi numeric, p_spo2 int) returns text[]
language sql immutable set search_path = '' as $$
  select array_remove(array[
    case when p_sys >= 140 or p_dia >= 90 then 'high_bp' end,
    case when (p_sugar_kind = 'fasting' and p_sugar >= 126) or (coalesce(p_sugar_kind, 'random') = 'random' and p_sugar >= 200) then 'high_sugar' end,
    case when p_bmi >= 30 then 'obesity' end,
    case when p_spo2 < 94 then 'low_oxygen' end
  ], null)
$$;

create or replace function crm_private.camp_screen_add(p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare c crm.campaign; v_mobile text := crm_private.normalise_mobile(p ->> 'mobile'); v_name text := btrim(coalesce(p ->> 'full_name', ''));
  v_person uuid; v_lead uuid; j jsonb; v_bmi numeric; v_flags text[]; v_needs boolean; v_spec uuid := nullif(p ->> 'refer_speciality_id', '')::uuid;
  v_w numeric := nullif(p ->> 'weight_kg', '')::numeric; v_h numeric := nullif(p ->> 'height_cm', '')::numeric; v_id uuid; v_new boolean := false;
  v_sys int := nullif(p ->> 'bp_systolic', '')::int; v_dia int := nullif(p ->> 'bp_diastolic', '')::int; v_sugar int := nullif(p ->> 'sugar_mg_dl', '')::int;
  v_kind text := nullif(p ->> 'sugar_kind', ''); v_spo2 int := nullif(p ->> 'spo2', '')::int; v_complaint text := left(nullif(btrim(coalesce(p ->> 'complaint', '')), ''), 300);
begin
  select * into c from crm.campaign where id = nullif(p ->> 'campaign_id', '')::uuid and deleted_at is null;
  if c.id is null or c.kind <> 'camp' then raise exception 'Camp not found' using errcode = 'check_violation'; end if;
  if not crm_private.can('camp.screen', c.centre_id) then raise exception 'You are not allowed to screen at this camp' using errcode = 'insufficient_privilege'; end if;
  if char_length(v_name) < 2 then raise exception 'Write the person''s name' using errcode = 'check_violation'; end if;
  if v_mobile is null then raise exception 'Enter a 10-digit mobile number' using errcode = 'check_violation'; end if;
  if (v_sys is null) <> (v_dia is null) then raise exception 'Enter both BP numbers, for example 130 and 85' using errcode = 'check_violation'; end if;
  if v_sys is not null and v_sys <= v_dia then raise exception 'The first BP number is the higher one' using errcode = 'check_violation'; end if;
  if v_sugar is not null and v_kind is null then v_kind := 'random'; end if;
  if v_w is not null and v_h is not null then v_bmi := round(v_w / ((v_h / 100) ^ 2), 1); end if;
  v_flags := crm_private.camp_flags(v_sys, v_dia, v_sugar, v_kind, v_bmi, v_spo2);
  v_needs := cardinality(v_flags) > 0 or v_spec is not null;

  -- The person: an existing record with this mobile and name, or a new one.
  select m.person_id into v_person from crm.person_find_matches(v_mobile, v_name, null) m where m.strength = 'same_person' order by m.score desc limit 1;
  if v_needs then
    j := crm_private.lead_add(jsonb_build_object('full_name', v_name, 'mobile', v_mobile, 'centre_id', c.centre_id, 'source_code', 'CAMP',
      'speciality_id', v_spec, 'concern', coalesce(v_complaint, 'Found at camp: ' || array_to_string(v_flags, ', ')),
      'concern_type', 'medical', 'kind', 'manual', 'entry_point', 'camp:' || c.code, 'gender', nullif(p ->> 'gender', '')));
    v_lead := (j ->> 'lead_id')::uuid;
    update crm.lead set campaign_id = c.id where id = v_lead and campaign_id is null;
    select person_id into v_person from crm.lead where id = v_lead;
  elsif v_person is null then
    j := crm.person_create(c.centre_id, v_name, v_mobile, null, nullif(p ->> 'gender', ''), nullif(btrim(coalesce(p ->> 'city', '')), ''), 'en', null, 'camp:' || c.code, true, false);
    v_person := coalesce((j ->> 'person_id')::uuid, (j -> 'person' ->> 'id')::uuid);
    v_new := true;
  end if;
  if v_person is null then raise exception 'The person could not be recorded' using errcode = 'check_violation'; end if;

  insert into crm.camp_screening (centre_id, campaign_id, person_id, lead_id, age_years, gender, bp_systolic, bp_diastolic, sugar_mg_dl, sugar_kind,
    weight_kg, height_cm, bmi, spo2, complaint, refer_speciality_id, flags, needs_doctor, created_by)
  values (c.centre_id, c.id, v_person, v_lead, nullif(p ->> 'age_years', '')::int, nullif(p ->> 'gender', ''), v_sys, v_dia, v_sugar, v_kind,
    v_w, v_h, v_bmi, v_spo2, v_complaint, v_spec, v_flags, v_needs, crm_private.current_staff_id())
  returning id into v_id;
  perform crm_private.write_event('camp.screened', c.centre_id, 'camp_screening', v_id,
    jsonb_build_object('camp_screening_id', v_id, 'campaign_id', c.id, 'flags', to_jsonb(v_flags), 'needs_doctor', v_needs, 'lead_id', v_lead),
    v_person, (select health1_id from crm.person where id = v_person));
  return jsonb_build_object('screening_id', v_id, 'person_id', v_person, 'lead_id', v_lead, 'flags', to_jsonb(v_flags), 'bmi', v_bmi, 'needs_doctor', v_needs,
    'health1_id', (select health1_id from crm.person where id = v_person));
end $$;

-- One camp's numbers: screened, flagged by kind, sent to a doctor, came to OPD, admitted.
create or replace function crm.camp_summary(p_campaign uuid) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'screened', count(*), 'needs_doctor', count(*) filter (where needs_doctor),
    'high_bp', count(*) filter (where 'high_bp' = any (flags)), 'high_sugar', count(*) filter (where 'high_sugar' = any (flags)),
    'obesity', count(*) filter (where 'obesity' = any (flags)), 'low_oxygen', count(*) filter (where 'low_oxygen' = any (flags)),
    'referred', count(*) filter (where refer_speciality_id is not null),
    'came_to_opd', count(*) filter (where came_to_opd), 'admitted', count(*) filter (where admitted))
  from crm.camp_screening_live where campaign_id = p_campaign
$$;

create or replace function crm.camp_screen_add(p jsonb) returns jsonb language sql set search_path = '' as $$ select crm_private.camp_screen_add(p) $$;

revoke execute on function crm_private.camp_flags(int, int, int, text, numeric, int), crm_private.camp_screen_add(jsonb), crm.camp_screen_add(jsonb), crm.camp_summary(uuid) from public, anon;
grant execute on function crm_private.camp_flags(int, int, int, text, numeric, int), crm_private.camp_screen_add(jsonb), crm.camp_screen_add(jsonb), crm.camp_summary(uuid) to authenticated, service_role;
