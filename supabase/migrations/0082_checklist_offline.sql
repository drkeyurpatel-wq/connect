-- Applied as two migrations on the live database: 0082_checklist_offline and 0082b_checklist_offline_permission_first (permission check first).
-- Pre-admission checklist ticks saved on a phone with no network are sent later, like bedside rounds (0071). A tick carries the time
-- it was made on the phone; if someone changed the same item on the server after that time, the newer change stands and the phone's
-- tick is dropped with a plain message. Sending the same tick twice changes nothing. Touches nothing in public.
-- Rollback: revoke execute on and remove crm.checklist_item_set_offline and crm_private.checklist_item_set_offline.
create or replace function crm_private.checklist_item_set_offline(p_item uuid, p_status text, p_note text, p_changed_at timestamptz)
returns text language plpgsql security definer set search_path = '' as $$
declare ci crm.checklist_item; v_at timestamptz := p_changed_at;
begin
  select * into ci from crm.checklist_item where id = p_item and deleted_at is null;
  if ci.id is null then raise exception 'Item not found'; end if;
  if not crm_private.can('checklist.work', ci.centre_id) then
    raise exception 'You are not allowed to change checklist items at this centre' using errcode = 'insufficient_privilege';
  end if;
  -- The phone's time is trusted only within the last two days and never in the future.
  if v_at is null or v_at > now() or v_at < now() - interval '48 hours' then v_at := now(); end if;
  if ci.status = p_status then return 'saved'; end if;
  if ci.updated_at > v_at then return 'newer'; end if;
  perform crm_private.checklist_item_set(p_item, p_status, p_note);
  return 'saved';
end $$;
create or replace function crm.checklist_item_set_offline(p_item uuid, p_status text, p_note text, p_changed_at timestamptz)
returns text language sql set search_path = '' as $$ select crm_private.checklist_item_set_offline(p_item, p_status, p_note, p_changed_at) $$;
revoke execute on function crm_private.checklist_item_set_offline(uuid, text, text, timestamptz), crm.checklist_item_set_offline(uuid, text, text, timestamptz) from public, anon;
grant execute on function crm_private.checklist_item_set_offline(uuid, text, text, timestamptz), crm.checklist_item_set_offline(uuid, text, text, timestamptz) to authenticated, service_role;
