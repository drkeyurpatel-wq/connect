-- 0200: what an enquiry is about when the patient wrote nothing
-- Somebody who taps an advertisement and fills in the form of its page often leaves only a name and a number. The call centre then read "Social media
-- message or comment" where it should read what the patient answered to. Now the title of the page stands there, or the name of the campaign, and the chart
-- says which advertisement brought the patient. An enquiry with words of its own or with a speciality reads as before.
-- Can run twice. Runs again after any file that writes task_detail (0111), chart or chart_log (0132), behind (0163), leak_items (0158), leads_board (0120) or
-- the view open_item (0182). Rollback: put the older texts back into these functions and into the view; lead_brought_by then stands unused.
create or replace function crm_private.lead_brought_by(p_lead uuid) returns text language sql stable security definer set search_path to '' as $$
  select left(coalesce((select nullif(btrim(g.title), '') from crm.touch t join crm.landing_page g on g.slug = substring(t.landing_page_url from '/p/([a-z0-9-]+)') and g.deleted_at is null
                          where t.lead_id = l.id and t.deleted_at is null order by t.occurred_at limit 1), c.name), 80)
  from crm.lead l left join crm.campaign c on c.id = l.campaign_id where l.id = p_lead
$$;
comment on function crm_private.lead_brought_by(uuid) is 'The page or the campaign an enquiry came from, in words for the staff.';
revoke execute on function crm_private.lead_brought_by(uuid) from public, anon, authenticated;

do $do$
declare v text := pg_get_viewdef('crm_private.open_item'::regclass); a text := 'COALESCE("left"(NULLIF(btrim(l.concern_text), ''''::text), 80), sp.name) AS what'; begin
  if position('lead_brought_by' in v) > 0 then return; end if;
  if (length(v) - length(replace(v, a, ''))) / length(a) <> 1 then raise exception 'crm_private.open_item is not what this migration expects (enquiry)'; end if;
  execute 'create or replace view crm_private.open_item as ' || replace(v, a, 'COALESCE("left"(NULLIF(btrim(l.concern_text), ''''::text), 80), sp.name, crm_private.lead_brought_by(l.id)) AS what');
end $do$;

do $do$
declare r record; begin
  for r in select p.oid::regprocedure::text as sig, p.proname from pg_proc p where p.pronamespace = 'crm_private'::regnamespace and p.proname in ('task_detail', 'chart_log', 'chart', 'behind', 'leak_items', 'leads_board') loop
    perform crm_private.put_in(r.sig, case r.proname when 'chart' then 'brought by an advertisement' else 'lead_brought_by' end, case r.proname
      when 'task_detail' then array['case when l.concern_text is null then sp.name end, so.name)', 'case when l.concern_text is null then coalesce(sp.name, crm_private.lead_brought_by(l.id)) end, so.name)']
      when 'chart_log' then array[$a$'calls' as part, s.name as what, nullif(l.concern_text, '') as note,$a$,
        $b$'calls' as part, coalesce(ca.name, s.name) as what, coalesce(nullif(l.concern_text, ''), nullif(crm_private.lead_brought_by(l.id), ca.name)) as note,$b$,
        'from crm.lead l left join crm.source s on s.id = l.source_id where l.centre_id = any (v_lead)', 'from crm.lead l left join crm.source s on s.id = l.source_id left join crm.campaign ca on ca.id = l.campaign_id where l.centre_id = any (v_lead)']
      when 'chart' then array[$a$'source', (select s.name from crm.lead l join crm.source s on s.id = l.source_id where$a$,
        $b$'source', (select /* brought by an advertisement */ coalesce(ca.name, s.name) from crm.lead l join crm.source s on s.id = l.source_id left join crm.campaign ca on ca.id = l.campaign_id where$b$]
      when 'behind' then array['l.created_at as at, coalesce(l.concern_text, sp.name) as what,', 'l.created_at as at, coalesce(l.concern_text, sp.name, crm_private.lead_brought_by(l.id)) as what,']
      when 'leak_items' then array[$a$'lead', coalesce(left(nullif(btrim(l.concern_text), ''), 80), sp.name),$a$, $b$'lead', coalesce(left(nullif(btrim(l.concern_text), ''), 80), sp.name, crm_private.lead_brought_by(l.id)),$b$]
      else array[$a$'concern', r.concern_text,$a$, $b$'concern', coalesce(r.concern_text, case when r.speciality_id is null then crm_private.lead_brought_by(r.id) end),$b$] end);
  end loop;
end $do$;

-- Enquiries that are open now read it at once.
select crm_private.line_refresh_people(array(select distinct l.person_id from crm.lead l where l.closed_at is null and l.deleted_at is null and l.speciality_id is null and nullif(btrim(l.concern_text), '') is null));
