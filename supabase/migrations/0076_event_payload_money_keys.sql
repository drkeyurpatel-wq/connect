-- Correct 0075: "total", "from_total" and "to_total" in the event log are call-score points, not money, so they stay visible.
-- Money keys left out for viewers without financial.view are now: any key ending in _paise, and change_percent (estimate change).
-- Rollback: re-run section 2 of 0075.
create or replace function crm_private.event_payload_for_viewer(p_payload jsonb, p_centre uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select case
    when p_payload is null then '{}'::jsonb
    when crm_private.can('financial.view', p_centre) then p_payload
    else coalesce((select jsonb_object_agg(k, v) from jsonb_each(p_payload) as e(k, v)
                   where k not like '%\_paise' escape '\' and k <> 'change_percent'), '{}'::jsonb)
  end
$$;
