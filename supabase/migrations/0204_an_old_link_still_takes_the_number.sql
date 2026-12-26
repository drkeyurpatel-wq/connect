-- 0204: an old link still takes the number.
-- Somebody who taps an advertisement whose page was taken down, or scans a code that is not known, was told that the page is not here, with a button to the staff's sign-in, or that the link is not complete. That is a patient lost at the very first step.
-- Such an address shows the enquiry form now, and the enquiry goes to the call centre like any other: with the campaign when the page was live once, otherwise without one, as "Landing page", with the address that was opened. At most 30 a minute, as for a campaign.
-- Safe to run twice; run it again after the file of api_enquiry and api_enquiry_form (0166). Rollback: run that file again.
create index if not exists touch_recent_idx on crm.touch (occurred_at desc);

create or replace function crm_private.api_enquiry_form(p_code text)
returns jsonb language sql stable security definer set search_path to ''
as $$
  select jsonb_build_object('known', c.id is not null, 'centres', case when c.centre_id is null then (select jsonb_agg(jsonb_build_object('id', ce.id, 'name', regexp_replace(ce.name, '^Health1 ', ''), 'city', ce.city, 'gu', ce.name_gu, 'hi', ce.name_hi) order by ce.display_order, ce.name) from crm.centre ce where ce.active and ce.deleted_at is null) end)
  from (select 1) o left join crm.campaign c on c.short_code = lower(coalesce(p_code, '')) and c.deleted_at is null
  limit 1
$$;

select crm_private.put_in('crm_private.api_enquiry(jsonb)', 'An old link', array[
  $a$  if c.id is null then return jsonb_build_object('ok', false, 'error', 'link'); end if;$a$,
  $b$  -- An old link: the page was live once and is taken down, or the code is not known. The number is taken all the same.
  if c.id is null then select k.* into c from crm.landing_page lp join crm.campaign k on k.id = lp.campaign_id and k.deleted_at is null where lp.slug = lower(substring(p ->> 'page' from '^/p/([A-Za-z0-9-]{3,60})$')) and lp.published_at is not null and lp.deleted_at is null limit 1; end if;$b$,
  $a$from crm.touch t where t.campaign_id = c.id and t.occurred_at > now() - interval '1 minute';$a$,
  $b$from crm.touch t where t.occurred_at > now() - interval '1 minute' and t.campaign_id is not distinct from c.id and (c.id is not null or t.utm_source = 'link');$b$,
  $a$'source_code', (select s.code from crm.source s where s.id = c.source_id),$a$,
  $b$'source_code', coalesce((select s.code from crm.source s where s.id = c.source_id), 'LANDING_PAGE'),$b$]);
