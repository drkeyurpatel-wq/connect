-- 0174: everybody who is signed in reads the names of colleagues.
--   Only managers may open the staff list. Until now that also hid the names on the lists: for the call centre, the front desk, the wards and every other
--   desk a chat, an enquiry, a grievance or a home-care request that somebody had already taken showed "Nobody yet", and the head of the call centre
--   could give a chat to nobody but himself.
--   * The name alone is given, never a mobile number, a role or a sign-in.
--   * A chat can be given only to somebody who may answer chats at that hospital; the list of these people comes with the number of chats each has open.
-- The fourteen views keep their columns, their order and the rights of the reader. Touches nothing in public.
-- Rollback: run the views again with s.full_name in place of the coalesce (0008 to 0102 hold them); revoke execute on crm.staff_names(uuid[]), crm.chat_people(uuid).

create or replace function crm_private.staff_name(p uuid) returns text language sql stable security definer set search_path = '' as $$
  select s.full_name from crm.staff s where s.id = p and crm_private.current_staff_id() is not null
$$;
create or replace function crm_private.staff_names(p uuid[]) returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_object_agg(s.id, s.full_name), '{}'::jsonb) from crm.staff s where s.id = any (p[1:1000]) and crm_private.current_staff_id() is not null
$$;
create or replace function crm.staff_names(p uuid[]) returns jsonb language sql stable security invoker set search_path = '' as $$ select crm_private.staff_names(p) $$;
revoke execute on function crm_private.staff_name(uuid), crm_private.staff_names(uuid[]), crm.staff_names(uuid[]) from public, anon;
grant execute on function crm_private.staff_name(uuid), crm_private.staff_names(uuid[]), crm.staff_names(uuid[]) to authenticated, service_role;

-- Each view: the name of a colleague comes from the look-up when the reader may not open the staff list.
do $do$
declare v_name text; v text; m text[]; w text; n int;
begin
  foreach v_name in array array['admission_case_live', 'call_live', 'call_score_live', 'checklist_item_live', 'consultant_launch_live', 'conversation_live', 'corporate_live', 'grievance_live', 'home_care_live', 'lead_live', 'outcome_score_live', 'referrer_live', 'review_live', 'second_opinion_live'] loop
    v := pg_get_viewdef(('crm.' || v_name)::regclass);
    if position('crm_private.staff_name(' in v) > 0 then continue; end if;
    w := v; n := 0;
    for m in select regexp_matches(v, 'JOIN crm\.staff (\w+) ON \(\((\w+)\.id = (\w+\.\w+)\)\)', 'g') loop
      if m[1] <> m[2] or position(m[1] || '.full_name AS ' in w) = 0 then raise exception 'crm.% is not what this migration expects', v_name; end if;
      w := replace(w, m[1] || '.full_name AS ', 'COALESCE(' || m[1] || '.full_name, crm_private.staff_name(' || m[3] || ')) AS '); n := n + 1;
    end loop;
    if n = 0 then raise exception 'crm.% has no colleague''s name', v_name; end if;
    execute 'create or replace view crm.' || v_name || ' with (security_invoker = true) as ' || w;
  end loop;
end $do$;

-- Who may answer chats at this hospital, for whoever gives them out.
create or replace function crm_private.chat_people(p_centre uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not crm_private.can('lead.assign', p_centre) or not crm_private.can('inbox.reply', p_centre) then return '[]'::jsonb; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'name', x.full_name, 'desk', x.desk, 'chats', x.chats) order by x.full_name) from (
    select s.id, s.full_name, min(r.name) as desk, (select count(*) from crm.conversation c where c.assigned_staff_id = s.id and c.status = 'open' and c.deleted_at is null) as chats
    from crm.staff s join crm.staff_role sr on sr.staff_id = s.id and sr.active and sr.deleted_at is null and (sr.centre_id = p_centre or sr.centre_id is null) join crm.role r on r.id = sr.role_id and r.active and r.deleted_at is null
      join crm.role_permission rp on rp.role_id = r.id and rp.deleted_at is null join crm.permission p on p.id = rp.permission_id and p.deleted_at is null and p.code = 'inbox.reply'
    where s.active and s.deleted_at is null group by s.id) x), '[]'::jsonb);
end $$;
create or replace function crm.chat_people(p_centre uuid) returns jsonb language sql stable security invoker set search_path = '' as $$ select crm_private.chat_people(p_centre) $$;
revoke execute on function crm_private.chat_people(uuid), crm.chat_people(uuid) from public, anon;
grant execute on function crm_private.chat_people(uuid), crm.chat_people(uuid) to authenticated, service_role;

select crm_private.put_in('crm_private.conversation_assign(uuid,uuid)', 'inbox.reply', array[
  E'    raise exception ''That staff member is not active'';\n  end if;\n',
  E'    raise exception ''That staff member is not active'';\n  end if;\n  if p_staff is not null and not exists (select 1 from crm.staff_role sr join crm.role_permission rp on rp.role_id = sr.role_id and rp.deleted_at is null join crm.permission p on p.id = rp.permission_id and p.deleted_at is null and p.code = ''inbox.reply''\n      where sr.staff_id = p_staff and sr.active and sr.deleted_at is null and (sr.centre_id = v.centre_id or sr.centre_id is null)) then\n    raise exception ''This person does not answer chats at that hospital. Pick somebody else.'' using errcode = ''check_violation'';\n  end if;\n']);
