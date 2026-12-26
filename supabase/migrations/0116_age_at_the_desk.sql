-- Age at the desk. Touches nothing in public.
-- Rollback: put back the five changed functions (create or replace) and stop using person_basics; the column can stay.
-- Patients know their age, not always their date of birth. The desk types the age; the date of birth is then only an estimate and is never used to tell two people apart.
alter table crm.person add column if not exists dob_estimated boolean not null default false;
comment on column crm.person.dob_estimated is 'True when only the age was told: the date of birth is then the middle of that year of life, good for showing an age and for nothing else.';

create or replace function crm_private.person_basics(p_person uuid, p_age int, p_gender text)
returns void language plpgsql security definer set search_path = '' as $$
declare o crm.person; v_dob date; v_gender text := nullif(p_gender, '');
begin
  select * into o from crm.person where id = p_person and deleted_at is null for update;
  if o.id is null then raise exception 'Patient not found'; end if;
  if not (crm_private.can('person.edit', o.centre_id) or crm_private.can_any('person.edit') or crm_private.can_any('opd.manage')) then
    raise exception 'You are not allowed to change patient records' using errcode = 'insufficient_privilege';
  end if;
  if p_age is not null and (p_age < 0 or p_age > 120) then raise exception 'Check the age' using errcode = 'check_violation'; end if;
  if v_gender is not null and v_gender not in ('male', 'female', 'other') then raise exception 'Pick man, woman or other' using errcode = 'check_violation'; end if;
  -- What is already known is kept: only gaps, and earlier estimates, are filled.
  v_dob := case when p_age is not null and (o.date_of_birth is null or o.dob_estimated) then crm_private.today_ist() - make_interval(years => p_age, days => 182) else o.date_of_birth end;
  if v_dob is not distinct from o.date_of_birth and (v_gender is null or o.gender is not null) then return; end if;
  update crm.person set date_of_birth = v_dob, dob_estimated = case when v_dob is distinct from date_of_birth then true else dob_estimated end, gender = coalesce(gender, v_gender) where id = o.id;
  perform crm_private.write_event('person.updated', o.centre_id, 'person', o.id,
    jsonb_build_object('fields_changed', to_jsonb(array_remove(array[case when v_dob is distinct from o.date_of_birth then 'age' end, case when o.gender is null and v_gender is not null then 'gender' end], null))), o.id, o.health1_id);
end $$;
create or replace function crm.person_basics(p_person uuid, p_age int, p_gender text) returns void language sql set search_path = '' as $$ select crm_private.person_basics(p_person, p_age, p_gender) $$;
revoke execute on function crm.person_basics(uuid, int, text), crm_private.person_basics(uuid, int, text) from public, anon;
grant execute on function crm.person_basics(uuid, int, text), crm_private.person_basics(uuid, int, text) to authenticated, service_role;

do $$ declare v text; r record; begin
  for r in select * from (values
    ('crm.person_find_matches(text, text, date)', '(p_date_of_birth is not null and p.date_of_birth = p_date_of_birth) as same_dob', '(p_date_of_birth is not null and p.date_of_birth = p_date_of_birth and not p.dob_estimated) as same_dob'),
    ('crm.person_find_matches(text, text, date)', 'p.date_of_birth is not null and p.date_of_birth <> p_date_of_birth) as other_dob', 'p.date_of_birth is not null and p.date_of_birth <> p_date_of_birth and not p.dob_estimated) as other_dob'),
    ('crm.person_possible_duplicates(uuid)', 'p.full_name, p.date_of_birth) m', 'p.full_name, case when not p.dob_estimated then p.date_of_birth end) m'),
    ('crm_private.person_update(uuid, jsonb)', 'set full_name = v_name, date_of_birth = v_dob,', 'set full_name = v_name, date_of_birth = v_dob, dob_estimated = dob_estimated and date_of_birth is not distinct from v_dob,'),
    ('crm_private.opd_walk_in(jsonb)', 'v_id := crm_private.opd_new_visit(', 'if nullif(p ->> ''age'', '''') is not null or nullif(p ->> ''gender'', '''') is not null then perform crm_private.person_basics(v_person, nullif(p ->> ''age'', '''')::int, p ->> ''gender''); end if;
  v_id := crm_private.opd_new_visit(')) as x(f, a, b) loop
    v := pg_get_functiondef(r.f::regprocedure);
    if position(r.a in v) = 0 then raise exception '% has changed: %', r.f, r.a; end if;
    execute replace(v, r.a, r.b);
  end loop;
end $$;
