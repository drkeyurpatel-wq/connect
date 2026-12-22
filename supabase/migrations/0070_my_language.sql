-- Lets a signed-in staff member pick the language of their own screens (English, Gujarati or Hindi). Touches nothing in public.
-- The words themselves are rows in crm.translation; the starting set is in supabase/seed/translations.tsv and translations.sql.
-- Rollback: drop the two functions below.

create function crm_private.my_language_set(p_lang text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_me uuid := crm_private.current_staff_id();
begin
  if v_me is null then raise exception 'Sign in first' using errcode = 'insufficient_privilege'; end if;
  if p_lang not in ('en', 'gu', 'hi') then raise exception 'Pick English, Gujarati or Hindi' using errcode = 'check_violation'; end if;
  update crm.staff set preferred_language = p_lang where id = v_me and preferred_language is distinct from p_lang;
end $$;
create function crm.my_language_set(p_lang text) returns void language sql set search_path = '' as $$ select crm_private.my_language_set(p_lang) $$;
revoke execute on function crm_private.my_language_set(text), crm.my_language_set(text) from public, anon;
grant execute on function crm_private.my_language_set(text), crm.my_language_set(text) to authenticated, service_role;
