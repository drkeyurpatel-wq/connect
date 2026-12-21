-- Close the event log (the open item in docs/SECURITY_REVIEW.md). Touches nothing in public.
-- Before: any staff member of a centre could read every event of that centre through the database API, money amounts in the payload included,
-- and a consultant-only login could read events of other doctors' patients.
-- After: screens read the timeline through crm.timeline(), which applies the centre rule, the consultant's own-patients rule and leaves money
-- keys out for anyone without financial.view at the event's centre. Reading the raw table needs audit.view at the event's centre.
-- crm.lead_stage_history (stage codes only) is served through a checked function so it keeps working for lead staff.
-- Rollback: alter policy event_read (and each event_YYYY_MM_read) back to using (crm_private.sees_centre(centre_id)); restore
-- crm_private.ensure_event_partition from 0004; restore the view crm.lead_stage_history as a plain select on crm.event joined to
-- crm.journey_instance (definition in 0020); remove function crm.timeline, crm_private.timeline_rows, crm_private.lead_stage_history_rows,
-- crm_private.is_own_patient, crm_private.event_payload_for_viewer.

-- 1. Is this person one of the signed-in consultant's own patients? True for anyone who is not limited to their own patients.
create or replace function crm_private.is_own_patient(p_person uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select case
    when (select crm_private.own_consultant_id()) is null then true
    when p_person is null then false
    else exists (select 1 from crm.appointment a where a.person_id = p_person and a.consultant_id = crm_private.own_consultant_id() and a.deleted_at is null)
      or exists (select 1 from crm.opd_visit v where v.person_id = p_person and v.consultant_id = crm_private.own_consultant_id() and v.deleted_at is null)
      or exists (select 1 from crm.admission_case c where c.person_id = p_person and c.consultant_id = crm_private.own_consultant_id() and c.deleted_at is null)
      or exists (select 1 from crm.admission ad where ad.person_id = p_person and ad.consultant_id = crm_private.own_consultant_id() and ad.deleted_at is null)
  end
$$;
revoke execute on function crm_private.is_own_patient(uuid) from public, anon;
grant execute on function crm_private.is_own_patient(uuid) to authenticated, service_role;

-- 2. The payload as this viewer may see it: money keys (any key ending in _paise, and the estimate totals and discount percent; corrected in 0076) are left out
--    for someone without financial.view at the event's centre.
create or replace function crm_private.event_payload_for_viewer(p_payload jsonb, p_centre uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select case
    when p_payload is null then '{}'::jsonb
    when crm_private.can('financial.view', p_centre) then p_payload
    else coalesce((select jsonb_object_agg(k, v) from jsonb_each(p_payload) as e(k, v)
                   where k not like '%\_paise' escape '\' and k not in ('total', 'from_total', 'to_total', 'change_percent')), '{}'::jsonb)
  end
$$;
revoke execute on function crm_private.event_payload_for_viewer(jsonb, uuid) from public, anon;
grant execute on function crm_private.event_payload_for_viewer(jsonb, uuid) to authenticated, service_role;

-- 3. The checked timeline. Give a person, or a subject (type and id), or both. Newest first, at most 200 rows.
create or replace function crm_private.timeline_rows(p_person uuid, p_subject_type text, p_subject_id uuid, p_limit int)
returns table (id uuid, name text, occurred_at timestamptz, payload jsonb, is_override boolean, override_reason text)
language plpgsql stable security definer set search_path = '' as $$
begin
  if crm_private.current_staff_id() is null then
    raise exception 'Sign in first' using errcode = 'insufficient_privilege';
  end if;
  if p_person is null and (p_subject_type is null or p_subject_id is null) then
    raise exception 'Give a person or a subject' using errcode = '22023';
  end if;
  return query
    select e.id, e.name, e.occurred_at, crm_private.event_payload_for_viewer(e.payload, e.centre_id), e.is_override, e.override_reason
    from crm.event e
    where (p_person is null or e.person_id = p_person)
      and (p_subject_type is null or e.subject_type = p_subject_type)
      and (p_subject_id is null or e.subject_id = p_subject_id)
      and crm_private.sees_centre(e.centre_id)
      and crm_private.is_own_patient(e.person_id)
    order by e.occurred_at desc
    limit least(greatest(coalesce(p_limit, 100), 1), 200);
end $$;
revoke execute on function crm_private.timeline_rows(uuid, text, uuid, int) from public, anon;
grant execute on function crm_private.timeline_rows(uuid, text, uuid, int) to authenticated, service_role;

create or replace function crm.timeline(p_person uuid default null, p_subject_type text default null, p_subject_id uuid default null, p_limit int default 100)
returns table (id uuid, name text, occurred_at timestamptz, payload jsonb, is_override boolean, override_reason text)
language sql stable set search_path = '' as $$
  select * from crm_private.timeline_rows(p_person, p_subject_type, p_subject_id, p_limit)
$$;
comment on function crm.timeline(uuid, text, uuid, int) is 'Timeline of a person or a subject, as the signed-in staff member may see it: their centres, their own patients if they are a consultant, and no money amounts without financial.view.';
revoke execute on function crm.timeline(uuid, text, uuid, int) from public, anon;
grant execute on function crm.timeline(uuid, text, uuid, int) to authenticated, service_role;

-- 4. Lead stage history keeps working through a checked function (stage codes only, no payload).
create or replace function crm_private.lead_stage_history_rows()
returns table (id uuid, lead_id uuid, centre_id uuid, occurred_at timestamptz, from_stage_code text, to_stage_code text, is_override boolean, override_reason text, actor_id uuid)
language sql stable security definer set search_path = '' as $$
  select e.id, ji.subject_id, e.centre_id, e.occurred_at, e.payload ->> 'from_stage_code', e.payload ->> 'to_stage_code', e.is_override, e.override_reason, e.actor_id
  from crm.event e
  join crm.journey_instance ji on ji.id = e.subject_id and ji.subject_type = 'lead'
  where e.subject_type = 'journey_instance'
    and e.name = any (array['journey.stage.changed', 'journey.stage.overridden'])
    and crm_private.sees_centre(e.centre_id)
$$;
revoke execute on function crm_private.lead_stage_history_rows() from public, anon;
grant execute on function crm_private.lead_stage_history_rows() to authenticated, service_role;

create or replace view crm.lead_stage_history with (security_invoker = true) as
  select r.id, r.lead_id, r.centre_id, r.occurred_at, r.from_stage_code, r.to_stage_code, r.is_override, r.override_reason, r.actor_id
  from crm_private.lead_stage_history_rows() r;

-- 5. The raw table: only for audit.view holders at the event's centre. Existing partitions are altered in place.
alter policy event_read on crm.event using (crm_private.can('audit.view', centre_id));
do $$
declare r record;
begin
  for r in select c.relname from pg_inherits i join pg_class c on c.oid = i.inhrelid where i.inhparent = 'crm.event'::regclass loop
    if exists (select 1 from pg_policy p where p.polrelid = ('crm.' || r.relname)::regclass and p.polname = r.relname || '_read') then
      execute format('alter policy %I on crm.%I using (crm_private.can(%L, centre_id))', r.relname || '_read', r.relname, 'audit.view');
    end if;
  end loop;
end $$;

-- 6. New monthly partitions get the same rule.
create or replace function crm_private.ensure_event_partition(p_month date)
returns void language plpgsql security definer set search_path = '' as $function$
declare
  v_from date := date_trunc('month', p_month)::date;
  v_to date := (date_trunc('month', p_month) + interval '1 month')::date;
  v_name text := 'event_' || to_char(v_from, 'YYYY_MM');
begin
  if to_regclass('crm.' || v_name) is not null then
    return;
  end if;
  execute format('create table crm.%I partition of crm.event for values from (%L) to (%L)', v_name, v_from, v_to);
  execute format('alter table crm.%I enable row level security', v_name);
  execute format('revoke insert, update, delete on crm.%I from authenticated', v_name);
  execute format('create policy %I on crm.%I for select to authenticated using (crm_private.can(%L, centre_id))',
                 v_name || '_read', v_name, 'audit.view');
end $function$;
