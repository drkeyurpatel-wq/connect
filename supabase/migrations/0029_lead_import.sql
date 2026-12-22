-- Phase 1, slice 8: bulk upload of leads from a spreadsheet, including a LeadSquared export.
-- Touches nothing in public.
-- Rollback: drop function crm.lead_import(uuid, jsonb), crm.lead_import_start(jsonb), crm_private.lead_import(uuid, jsonb),
--   crm_private.lead_import_start(jsonb); drop table crm.import_batch; remove permission lead.import.

create table crm.import_batch (
  id uuid primary key default gen_random_uuid(),
  centre_id uuid references crm.centre (id),
  kind text not null default 'lead' check (kind in ('lead')),
  file_name text not null,
  file_hash text not null,
  source_id uuid not null references crm.source (id),
  is_old_data boolean not null default false,
  is_training boolean not null default false,
  rows_total int not null default 0,
  rows_new int not null default 0,
  rows_repeat int not null default 0,
  rows_seen_before int not null default 0,
  rows_refused int not null default 0,
  problems jsonb not null default '[]'::jsonb,
  finished_at timestamptz,
  created_at timestamptz not null default now(),
  created_by uuid references crm.staff (id),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
comment on table crm.import_batch is 'One uploaded file of leads. problems holds row numbers and reasons only, never names or numbers.';
create trigger import_batch_touch before update on crm.import_batch for each row execute function crm_private.touch_updated_at();
alter table crm.import_batch enable row level security;
revoke insert, update, delete on crm.import_batch from authenticated;
create index import_batch_centre_idx on crm.import_batch (centre_id, created_at desc);
select crm_private.attach_audit();

insert into crm.permission (code, name, permission_group, display_order)
values ('lead.import', 'Upload a file of leads', 'general', 17)
on conflict (code) do nothing;
insert into crm.role_permission (role_id, permission_id)
select r.id, p.id from crm.role r, crm.permission p
where p.code = 'lead.import' and r.code in ('cmd', 'unit_head', 'marketing_head', 'call_centre_head', 'app_admin')
  and not exists (select 1 from crm.role_permission x where x.role_id = r.id and x.permission_id = p.id);
create policy import_batch_read on crm.import_batch for select to authenticated using (crm_private.can('lead.import', centre_id));

-- Starts an upload. p: centre_id, file_name, file_hash, source_code, is_old_data, is_training, rows_total.
create function crm_private.lead_import_start(p jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_centre uuid := nullif(p ->> 'centre_id', '')::uuid; v_source uuid; v_id uuid;
begin
  if v_centre is null or not crm_private.can('lead.import', v_centre) then
    raise exception 'You are not allowed to upload leads for this centre' using errcode = 'insufficient_privilege';
  end if;
  select id into v_source from crm.source where code = upper(coalesce(p ->> 'source_code', '')) and active and deleted_at is null;
  if v_source is null then
    raise exception 'Pick where these leads came from' using errcode = 'check_violation';
  end if;
  if coalesce((p ->> 'rows_total')::int, 0) not between 1 and 5000 then
    raise exception 'A file can hold up to 5,000 leads' using errcode = 'check_violation';
  end if;
  insert into crm.import_batch (centre_id, file_name, file_hash, source_id, is_old_data, is_training, rows_total, created_by)
  values (v_centre, left(coalesce(nullif(btrim(p ->> 'file_name'), ''), 'upload'), 200), left(p ->> 'file_hash', 64), v_source,
          coalesce((p ->> 'is_old_data')::boolean, false), coalesce((p ->> 'is_training')::boolean, false), (p ->> 'rows_total')::int,
          crm_private.current_staff_id())
  returning id into v_id;
  return v_id;
end $$;

-- Takes one chunk of rows of an upload. Each row: row_no, full_name, mobile, and optional city, centre, speciality,
-- concern, source_text, created_on, stage_text, owner_text. A bad row is counted and noted; the rest carry on.
-- The same file uploaded again makes nothing new.
create function crm_private.lead_import(p_batch uuid, p_rows jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare b crm.import_batch; r jsonb; v_res jsonb; v_src text; v_centre uuid; v_spec uuid; v_made timestamptz; v_lead uuid; t record;
  n_new int := 0; n_rep int := 0; n_seen int := 0; n_bad int := 0; v_problems jsonb := '[]'::jsonb;
begin
  select * into b from crm.import_batch where id = p_batch and deleted_at is null for update;
  if b.id is null or not crm_private.can('lead.import', b.centre_id) or b.created_by is distinct from crm_private.current_staff_id() then
    raise exception 'Upload not found' using errcode = 'insufficient_privilege';
  end if;
  if b.finished_at is not null then
    raise exception 'This upload is already finished';
  end if;
  if jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) > 500 then
    raise exception 'Too many rows in one go';
  end if;
  select code into v_src from crm.source where id = b.source_id;
  for r in select * from jsonb_array_elements(p_rows) loop
    begin
      v_centre := coalesce((select c.id from crm.centre c where c.deleted_at is null and c.active and nullif(btrim(r ->> 'centre'), '') is not null
        and (c.code = upper(regexp_replace(r ->> 'centre', '[^A-Za-z]', '', 'g')) or c.name ilike '%' || btrim(r ->> 'centre') || '%' or c.city ilike btrim(r ->> 'centre'))
        order by c.display_order limit 1), b.centre_id);
      if not crm_private.can('lead.import', v_centre) then
        v_centre := b.centre_id;
      end if;
      v_spec := (select s.id from crm.speciality s where s.deleted_at is null and s.active and nullif(btrim(r ->> 'speciality'), '') is not null
        and (s.name ilike btrim(r ->> 'speciality') or s.code = lower(regexp_replace(btrim(r ->> 'speciality'), '\s+', '_', 'g')) or s.name ilike btrim(r ->> 'speciality') || '%')
        order by (s.name ilike btrim(r ->> 'speciality')) desc, s.name limit 1);
      v_res := crm_private.lead_intake(jsonb_strip_nulls(jsonb_build_object(
        'full_name', r ->> 'full_name', 'mobile', r ->> 'mobile', 'centre_id', v_centre, 'speciality_id', v_spec,
        'source_code', v_src, 'kind', 'import', 'city', r ->> 'city', 'concern', left(r ->> 'concern', 300),
        'utm_source', left(r ->> 'source_text', 120), 'entry_point', 'lead:import', 'is_training', b.is_training,
        'idempotency_key', 'import:' || b.file_hash || ':' || (r ->> 'row_no'),
        'raw', jsonb_strip_nulls(jsonb_build_object('import_batch_id', b.id, 'row_no', r ->> 'row_no', 'original_source', r ->> 'source_text',
          'original_stage', r ->> 'stage_text', 'original_owner', r ->> 'owner_text', 'original_created_on', r ->> 'created_on')))));
      v_lead := (v_res ->> 'lead_id')::uuid;
      if v_res ? 'already_received' then
        n_seen := n_seen + 1;
      elsif (v_res ->> 'is_repeat_enquiry')::boolean then
        n_rep := n_rep + 1;
      else
        n_new := n_new + 1;
        if b.is_old_data then
          -- Old leads keep their own date and do not start the 5-minute call clock.
          begin v_made := nullif(btrim(r ->> 'created_on'), '')::timestamptz; exception when others then v_made := null; end;
          if v_made is not null and v_made < now() then
            update crm.lead set created_at = v_made where id = v_lead;
          end if;
          for t in select k.id from crm.task k where k.subject_type = 'lead' and k.subject_id = v_lead and k.status = 'open' loop
            perform crm_private.finish_task(t.id, 'cancelled', 'Old lead from an upload', 'engine', null, null);
          end loop;
        end if;
      end if;
    exception when others then
      n_bad := n_bad + 1;
      if jsonb_array_length(v_problems) < 100 then
        v_problems := v_problems || jsonb_build_object('row', r ->> 'row_no', 'why', left(sqlerrm, 120));
      end if;
    end;
  end loop;
  update crm.import_batch set rows_new = rows_new + n_new, rows_repeat = rows_repeat + n_rep, rows_seen_before = rows_seen_before + n_seen,
    rows_refused = rows_refused + n_bad,
    problems = case when jsonb_array_length(problems) < 100 then problems || v_problems else problems end,
    finished_at = case when rows_new + rows_repeat + rows_seen_before + rows_refused + n_new + n_rep + n_seen + n_bad >= rows_total then now() end
  where id = b.id;
  return jsonb_build_object('new', n_new, 'repeat', n_rep, 'seen_before', n_seen, 'refused', n_bad);
end $$;

create function crm.lead_import_start(p jsonb) returns uuid
language sql set search_path = '' as $$ select crm_private.lead_import_start(p) $$;
create function crm.lead_import(p_batch uuid, p_rows jsonb) returns jsonb
language sql set search_path = '' as $$ select crm_private.lead_import(p_batch, p_rows) $$;

revoke execute on function crm_private.lead_import_start(jsonb), crm_private.lead_import(uuid, jsonb), crm.lead_import_start(jsonb), crm.lead_import(uuid, jsonb) from public, anon;
grant execute on function crm_private.lead_import_start(jsonb), crm_private.lead_import(uuid, jsonb), crm.lead_import_start(jsonb), crm.lead_import(uuid, jsonb) to authenticated, service_role;
