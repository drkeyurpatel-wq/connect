-- A campaign's short link and QR code open its landing page when the campaign has a live one. The page counts the visit, so the short link does not count it twice.
-- Touches nothing in public. Rollback: re-create crm_private.api_campaign_click as in 0048.
create or replace function crm_private.api_campaign_click(p_code text, p_device text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare c crm.campaign; v_slug text;
begin
  select * into c from crm.campaign where short_code = lower(coalesce(p_code, '')) and active and deleted_at is null;
  if c.id is null then return null; end if;
  select slug into v_slug from crm.landing_page where campaign_id = c.id and status = 'published' and deleted_at is null limit 1;
  if v_slug is null then
    insert into crm.campaign_click (campaign_id, device) values (c.id, left(p_device, 20));
  end if;
  return jsonb_build_object('campaign_code', c.code, 'name', c.name, 'target_url', c.target_url, 'page_slug', v_slug);
end $$;
