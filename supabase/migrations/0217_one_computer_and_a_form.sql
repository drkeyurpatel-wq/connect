-- 0217: one computer cannot close a form for everybody.
-- Until now a page took 30 enquiries a minute from all its visitors together. A script that sent 30 a minute kept every patient of an advertisement out, and filled the list of the call centre with names that do not exist.
-- Now the requests of one address count for that address: 30 in ten minutes and 200 in a day. A health camp or a waiting room behind one line stays below that. The server they come through counts too (300 and 2,000), because whoever calls the database past the app can make up an address. A page takes 120 a minute altogether.
-- The same for the registration to an event. A patient who is refused reads the telephone numbers of the hospitals.
-- The app says the address of the visitor in the header x-h1-from. A call without it, as the version before sends it, counts only for the server it comes through.
-- crm_private.asked_lately has one line for each address and form, with a number and since when. It does not say who asked for what.
-- Safe to run twice. Run it again after 0194 (asked_from), 0204 (api_enquiry) or the files that write api_public_programme_register. Rollback: run those files again.

create table if not exists crm_private.asked_lately (what text not null, who text not null, since timestamptz not null default now(), n int not null default 0, primary key (what, who));
comment on table crm_private.asked_lately is 'How often an address has asked for something lately. Only counted, never joined with a person.';
alter table crm_private.asked_lately enable row level security;
revoke all on crm_private.asked_lately from public, anon, authenticated;
do $$ begin
  if not exists (select 1 from pg_policy where polrelid = 'crm_private.asked_lately'::regclass and polname = 'asked_lately_none') then
    create policy asked_lately_none on crm_private.asked_lately for select to authenticated using (false);
  end if;
end $$;

-- What an address counts as: itself, or the block of 64 for the long ones, which is one home or one office.
create or replace function crm_private.address_key(p text) returns text language plpgsql immutable set search_path to '' as $$
declare v inet;
begin
  begin v := nullif(btrim(p), '')::inet; exception when others then return null; end;
  return case when v is null then null when family(v) = 6 then text(network(set_masklen(v, 64))) else host(v) end;
end $$;
revoke execute on function crm_private.address_key(text) from public, anon, authenticated;

select crm_private.put_in('crm_private.asked_from(jsonb)', 'x-h1-from', array[
  $a$v_said := nullif(trim(p_from ->> 'ip'), '')::inet;$a$, $b$v_said := coalesce(nullif(trim(p_from ->> 'ip'), ''), nullif(trim(h ->> 'x-h1-from'), ''))::inet;$b$]);

create or replace function crm_private.too_often(p_what text) returns boolean language plpgsql security definer set search_path to '' as $$
declare h jsonb; v_said text; v_via text; k record; v_n int; v_over boolean := false;
begin
  begin h := nullif(current_setting('request.headers', true), '')::jsonb; exception when others then h := null; end;
  v_said := crm_private.address_key(h ->> 'x-h1-from'); v_via := crm_private.address_key(coalesce(h ->> 'cf-connecting-ip', split_part(h ->> 'x-forwarded-for', ',', 1)));
  for k in select x.* from (values (' 10m', v_said, interval '10 minutes', 30), (' day', v_said, interval '1 day', 200), (' 10m via', v_via, interval '10 minutes', 300), (' day via', v_via, interval '1 day', 2000)) x(span_name, who, span, most) where x.who is not null loop
    insert into crm_private.asked_lately as a (what, who, since, n) values (p_what || k.span_name, k.who, now(), 1)
    on conflict (what, who) do update set n = case when a.since < now() - k.span then 1 else a.n + 1 end, since = case when a.since < now() - k.span then now() else a.since end
    returning a.n into v_n;
    v_over := v_over or v_n > k.most;
  end loop;
  return v_over;
end $$;
comment on function crm_private.too_often(text) is 'Counts one more request of this address for a public form, and says whether it is one too many.';
revoke execute on function crm_private.too_often(text) from public, anon, authenticated;

select crm_private.put_in('crm_private.api_enquiry(jsonb)', 'too_often', array[
  $a$if v_recent >= 30 then return$a$, $b$if v_recent >= 120 or crm_private.too_often('enquiry') then return$b$]);
do $$ declare v text := (select p.oid::regprocedure::text from pg_proc p where p.pronamespace = 'crm_private'::regnamespace and p.proname = 'api_public_programme_register'); begin
  perform crm_private.put_in(v, 'too_often', array[$a$if v_recent >= 30 then return$a$, $b$if v_recent >= 120 or crm_private.too_often('programme') then return$b$]);
end $$;
notify pgrst, 'reload schema';
