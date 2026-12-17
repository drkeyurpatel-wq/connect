-- Removes every MedHackathon object from the database. Stops if either table holds rows.
do $$
declare r record;
begin
  if to_regclass('public.medhack_registrations') is not null
     and (select count(*) from public.medhack_registrations) > 0 then
    raise exception 'medhack_registrations holds rows; stopping';
  end if;
  if to_regclass('public.mh_applications') is not null
     and (select count(*) from public.mh_applications) > 0 then
    raise exception 'mh_applications holds rows; stopping';
  end if;
  for r in select p.oid::regprocedure as sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public'
             and p.proname in ('mh_list_applications','mh_set_status','mh_submit_application') loop
    execute 'drop function ' || r.sig;
  end loop;
end $$;
drop table if exists public.medhack_registrations;
drop table if exists public.mh_applications;
drop table if exists public.mh_admin_config;
