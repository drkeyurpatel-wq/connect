-- Phase 0, slice 1: crm schema, master tables, access helpers, row-level security.
-- Touches nothing in public.
-- Rollback: drop schema crm cascade; drop schema crm_private cascade;

create schema if not exists crm;
create schema if not exists crm_private;

revoke all on schema crm from public, anon;
revoke all on schema crm_private from public, anon;
grant usage on schema crm to authenticated, service_role;
grant usage on schema crm_private to authenticated, service_role;

alter default privileges in schema crm grant select, insert, update on tables to authenticated;
alter default privileges in schema crm grant all on tables to service_role;

create function crm_private.touch_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end $$;

-- ---------------------------------------------------------------- tables

create table crm.centre (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code = upper(code)),
  name text not null,
  city text not null,
  kind text not null default 'hospital' check (kind in ('hospital', 'wellness_clinic')),
  hmis_centre_id text,
  active boolean not null default true,
  display_order int not null default 0,
  created_at timestamptz not null default now(),
  created_by uuid,
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create table crm.staff (
  id uuid primary key default gen_random_uuid(),
  centre_id uuid not null references crm.centre (id),
  auth_user_id uuid unique references auth.users (id) on delete set null,
  hrms_employee_id text unique,
  full_name text not null,
  mobile text not null unique check (mobile ~ '^\+[1-9][0-9]{7,14}$'),
  email text,
  preferred_language text not null default 'en' check (preferred_language in ('en', 'gu', 'hi')),
  active boolean not null default true,
  exited_at timestamptz,
  last_synced_at timestamptz,
  created_at timestamptz not null default now(),
  created_by uuid references crm.staff (id),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
comment on column crm.staff.centre_id is 'Home centre. Access to other centres comes from crm.staff_role.';

alter table crm.centre add constraint centre_created_by_fkey foreign key (created_by) references crm.staff (id);

create table crm.speciality (
  id uuid primary key default gen_random_uuid(),
  centre_id uuid references crm.centre (id),
  code text not null unique,
  name text not null,
  active boolean not null default true,
  display_order int not null default 0,
  created_at timestamptz not null default now(),
  created_by uuid references crm.staff (id),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
comment on column crm.speciality.centre_id is 'Empty means the row applies to every centre.';

create table crm.team (
  id uuid primary key default gen_random_uuid(),
  centre_id uuid not null references crm.centre (id),
  code text not null,
  name text not null,
  active boolean not null default true,
  display_order int not null default 0,
  created_at timestamptz not null default now(),
  created_by uuid references crm.staff (id),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  unique (centre_id, code)
);

create table crm.team_speciality (
  id uuid primary key default gen_random_uuid(),
  centre_id uuid not null references crm.centre (id),
  team_id uuid not null references crm.team (id),
  speciality_id uuid not null references crm.speciality (id),
  created_at timestamptz not null default now(),
  created_by uuid references crm.staff (id),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  unique (centre_id, speciality_id)
);
comment on table crm.team_speciality is 'A speciality belongs to one team per centre, so the teams add up to the centre.';

create table crm.ward (
  id uuid primary key default gen_random_uuid(),
  centre_id uuid not null references crm.centre (id),
  code text not null,
  name text not null,
  floor text,
  kind text not null default 'ward' check (kind in ('ward', 'icu', 'day_care', 'emergency')),
  active boolean not null default true,
  display_order int not null default 0,
  created_at timestamptz not null default now(),
  created_by uuid references crm.staff (id),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  unique (centre_id, code)
);

create table crm.bed (
  id uuid primary key default gen_random_uuid(),
  centre_id uuid not null references crm.centre (id),
  ward_id uuid not null references crm.ward (id),
  code text not null,
  room_type text not null,
  active boolean not null default true,
  display_order int not null default 0,
  created_at timestamptz not null default now(),
  created_by uuid references crm.staff (id),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  unique (centre_id, code)
);

create table crm.theatre (
  id uuid primary key default gen_random_uuid(),
  centre_id uuid not null references crm.centre (id),
  code text not null,
  name text not null,
  kind text not null default 'ot' check (kind in ('ot', 'cath_lab')),
  active boolean not null default true,
  display_order int not null default 0,
  created_at timestamptz not null default now(),
  created_by uuid references crm.staff (id),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  unique (centre_id, code)
);

create table crm.role (
  id uuid primary key default gen_random_uuid(),
  centre_id uuid references crm.centre (id),
  code text not null unique,
  name text not null,
  scope text not null check (scope in ('group', 'centre', 'team', 'own')),
  active boolean not null default true,
  display_order int not null default 0,
  created_at timestamptz not null default now(),
  created_by uuid references crm.staff (id),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
comment on column crm.role.scope is 'How far the role sees: whole group, one centre, one team, or own patients only.';

create table crm.permission (
  id uuid primary key default gen_random_uuid(),
  centre_id uuid references crm.centre (id),
  code text not null unique,
  name text not null,
  permission_group text not null check (permission_group in ('general', 'financial', 'clinical', 'contact', 'admin')),
  display_order int not null default 0,
  created_at timestamptz not null default now(),
  created_by uuid references crm.staff (id),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create table crm.role_permission (
  id uuid primary key default gen_random_uuid(),
  centre_id uuid references crm.centre (id),
  role_id uuid not null references crm.role (id),
  permission_id uuid not null references crm.permission (id),
  created_at timestamptz not null default now(),
  created_by uuid references crm.staff (id),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  unique (role_id, permission_id)
);

create table crm.staff_role (
  id uuid primary key default gen_random_uuid(),
  staff_id uuid not null references crm.staff (id),
  role_id uuid not null references crm.role (id),
  centre_id uuid references crm.centre (id),
  team_id uuid references crm.team (id),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  created_by uuid references crm.staff (id),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  unique nulls not distinct (staff_id, role_id, centre_id, team_id)
);
comment on column crm.staff_role.centre_id is 'Empty means the role is held for every centre (group roles).';

create table crm.consultant (
  id uuid primary key default gen_random_uuid(),
  centre_id uuid not null references crm.centre (id),
  staff_id uuid unique references crm.staff (id),
  speciality_id uuid not null references crm.speciality (id),
  full_name text not null,
  registration_no text,
  is_visiting boolean not null default false,
  active boolean not null default true,
  display_order int not null default 0,
  created_at timestamptz not null default now(),
  created_by uuid references crm.staff (id),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
comment on column crm.consultant.centre_id is 'Main centre. Every centre the consultant works at is in crm.consultant_centre.';

create table crm.consultant_centre (
  id uuid primary key default gen_random_uuid(),
  centre_id uuid not null references crm.centre (id),
  consultant_id uuid not null references crm.consultant (id),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  created_by uuid references crm.staff (id),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  unique (centre_id, consultant_id)
);

create table crm.payer (
  id uuid primary key default gen_random_uuid(),
  centre_id uuid references crm.centre (id),
  code text not null unique,
  name text not null,
  payer_type text not null check (payer_type in ('cash', 'insurance', 'corporate', 'pmjay', 'other_scheme')),
  active boolean not null default true,
  display_order int not null default 0,
  created_at timestamptz not null default now(),
  created_by uuid references crm.staff (id),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

-- indexes on foreign keys that the unique constraints do not already lead with
create index staff_centre_idx on crm.staff (centre_id);
create index team_speciality_team_idx on crm.team_speciality (team_id);
create index team_speciality_speciality_idx on crm.team_speciality (speciality_id);
create index bed_ward_idx on crm.bed (ward_id);
create index role_permission_permission_idx on crm.role_permission (permission_id);
create index staff_role_role_idx on crm.staff_role (role_id);
create index staff_role_centre_idx on crm.staff_role (centre_id);
create index staff_role_team_idx on crm.staff_role (team_id);
create index consultant_centre_idx on crm.consultant (centre_id);
create index consultant_speciality_idx on crm.consultant (speciality_id);
create index consultant_centre_consultant_idx on crm.consultant_centre (consultant_id);

-- ---------------------------------------------------------------- access helpers
-- Kept in crm_private so they are not callable through the API.

create function crm_private.current_staff_id() returns uuid
language sql stable security definer set search_path = '' as $$
  select s.id from crm.staff s
  where s.auth_user_id = (select auth.uid()) and s.active and s.deleted_at is null
$$;

create function crm_private.sees_centre(p_centre uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from crm.staff_role sr
    where sr.staff_id = crm_private.current_staff_id()
      and sr.active and sr.deleted_at is null
      and (sr.centre_id is null or sr.centre_id = p_centre)
  )
$$;

-- p_centre empty means a group-wide row, which only a group-wide role may change.
create function crm_private.can(p_permission text, p_centre uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
    from crm.staff_role sr
    join crm.role r on r.id = sr.role_id and r.active and r.deleted_at is null
    join crm.role_permission rp on rp.role_id = r.id and rp.deleted_at is null
    join crm.permission p on p.id = rp.permission_id and p.deleted_at is null
    where sr.staff_id = crm_private.current_staff_id()
      and sr.active and sr.deleted_at is null
      and p.code = p_permission
      and (sr.centre_id is null or sr.centre_id = p_centre)
  )
$$;

revoke execute on all functions in schema crm_private from public, anon;
grant execute on function crm_private.current_staff_id(), crm_private.sees_centre(uuid), crm_private.can(text, uuid)
  to authenticated, service_role;

-- ---------------------------------------------------------------- triggers, row-level security

do $$
declare t text;
begin
  foreach t in array array['centre','staff','speciality','team','team_speciality','ward','bed','theatre',
                           'role','permission','role_permission','staff_role','consultant','consultant_centre','payer'] loop
    execute format('create trigger %I before update on crm.%I for each row execute function crm_private.touch_updated_at()',
                   t || '_touch', t);
    execute format('alter table crm.%I enable row level security', t);
    execute format('grant select, insert, update on crm.%I to authenticated', t);
    execute format('grant all on crm.%I to service_role', t);
  end loop;

  -- lists every signed-in staff member may read (they fill the filter bar and pickers)
  foreach t in array array['speciality','role','permission','role_permission','payer'] loop
    execute format('create policy %I on crm.%I for select to authenticated using ((select crm_private.current_staff_id()) is not null)',
                   t || '_read', t);
  end loop;

  -- lists that belong to a centre: read by staff who work at that centre
  foreach t in array array['team','team_speciality','ward','bed','theatre','consultant','consultant_centre'] loop
    execute format('create policy %I on crm.%I for select to authenticated using (crm_private.sees_centre(centre_id))',
                   t || '_read', t);
  end loop;

  -- every master list: added and changed only with the "manage lists" permission for that centre
  foreach t in array array['speciality','role','permission','role_permission','payer',
                           'team','team_speciality','ward','bed','theatre','consultant','consultant_centre'] loop
    execute format('create policy %I on crm.%I for insert to authenticated with check (crm_private.can(''masters.manage'', centre_id))',
                   t || '_add', t);
    execute format('create policy %I on crm.%I for update to authenticated using (crm_private.can(''masters.manage'', centre_id)) with check (crm_private.can(''masters.manage'', centre_id))',
                   t || '_change', t);
  end loop;
end $$;

create policy centre_read on crm.centre for select to authenticated using (crm_private.sees_centre(id));
create policy centre_add on crm.centre for insert to authenticated with check (crm_private.can('masters.manage', null));
create policy centre_change on crm.centre for update to authenticated
  using (crm_private.can('masters.manage', id)) with check (crm_private.can('masters.manage', id));

create policy staff_read on crm.staff for select to authenticated
  using (id = (select crm_private.current_staff_id()) or crm_private.can('staff.view', centre_id));
create policy staff_add on crm.staff for insert to authenticated with check (crm_private.can('staff.manage', centre_id));
create policy staff_change on crm.staff for update to authenticated
  using (crm_private.can('staff.manage', centre_id)) with check (crm_private.can('staff.manage', centre_id));

create policy staff_role_read on crm.staff_role for select to authenticated
  using (staff_id = (select crm_private.current_staff_id()) or crm_private.can('staff.view', centre_id));
create policy staff_role_add on crm.staff_role for insert to authenticated with check (crm_private.can('staff.manage', centre_id));
create policy staff_role_change on crm.staff_role for update to authenticated
  using (crm_private.can('staff.manage', centre_id)) with check (crm_private.can('staff.manage', centre_id));

-- Rows are never deleted: there is no delete grant and no delete policy. Use deleted_at.
