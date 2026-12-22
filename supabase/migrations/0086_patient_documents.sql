-- Patient documents: reports, discharge summaries, bills, prescriptions and letters kept on the patient's record, and a signed link
-- the patient opens without signing in to see and download the ones marked "share with the patient". Every opening, by staff or
-- patient, is written to the audit log. Files live in the private bucket patient-documents under <centre id>/<person id>/<file>.
-- Touches nothing in public; adds one private bucket and two access rules on storage.objects for that bucket only.
-- Rollback: revoke execute on and remove the document_* and api_document_* functions in crm and crm_private; remove tables
-- crm.document_link and crm.patient_document; remove policies patient_documents_add and patient_documents_read on storage.objects;
-- remove the role_permission rows for documents.view and documents.manage, then the two permissions (all in a migration the owner approves).

insert into crm.permission (code, name, permission_group, display_order) values
  ('documents.view', 'See patient documents', 'clinical', 71),
  ('documents.manage', 'Add patient documents and share them with the patient', 'clinical', 72)
on conflict (code) do nothing;
insert into crm.role_permission (role_id, permission_id)
select r.id, p.id from crm.role r, crm.permission p
where ((p.code = 'documents.view' and r.code in ('front_desk', 'counsellor', 'cashless_desk', 'billing', 'nursing_incharge', 'patient_coordinator', 'admission_desk', 'followup_desk', 'unit_head', 'cmd', 'medical_director', 'consultant', 'app_admin'))
    or (p.code = 'documents.manage' and r.code in ('front_desk', 'billing', 'nursing_incharge', 'patient_coordinator', 'admission_desk', 'followup_desk', 'cashless_desk', 'unit_head', 'cmd', 'app_admin')))
  and not exists (select 1 from crm.role_permission x where x.role_id = r.id and x.permission_id = p.id);

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('patient-documents', 'patient-documents', false, 20971520, array['application/pdf', 'image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

create table crm.patient_document (
  id uuid primary key default gen_random_uuid(),
  centre_id uuid not null references crm.centre (id),
  person_id uuid not null references crm.person (id),
  admission_id uuid references crm.admission (id),
  kind text not null check (kind in ('report', 'discharge_summary', 'bill', 'prescription', 'letter', 'other')),
  title text not null check (char_length(title) between 2 and 160),
  file_path text not null unique,
  mime_type text,
  size_bytes bigint,
  shared boolean not null default true,
  created_at timestamptz not null default now(),
  created_by uuid references crm.staff (id),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
comment on table crm.patient_document is 'A file on the patient''s record. "shared" means the patient sees it on their documents link.';
comment on column crm.patient_document.shared is 'Shown to the patient on their documents link. Switch off for papers meant only for staff.';
create index patient_document_person_idx on crm.patient_document (person_id, created_at desc);
create trigger patient_document_touch before update on crm.patient_document for each row execute function crm_private.touch_updated_at();
alter table crm.patient_document enable row level security;
create policy patient_document_read on crm.patient_document for select to authenticated using (crm_private.can('documents.view', centre_id));
create policy patient_document_own_scope on crm.patient_document as restrictive for select to authenticated
  using ((select crm_private.own_consultant_id()) is null or person_id in (select crm_private.own_patient_ids()));
revoke insert, update, delete on crm.patient_document from authenticated;
grant select on crm.patient_document to authenticated;

create table crm.document_link (
  id uuid primary key default gen_random_uuid(),
  centre_id uuid not null references crm.centre (id),
  person_id uuid not null references crm.person (id),
  token_hash text not null unique,
  expires_at timestamptz not null,
  revoked_at timestamptz,
  last_used_at timestamptz,
  uses int not null default 0,
  created_at timestamptz not null default now(),
  created_by uuid references crm.staff (id),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
comment on table crm.document_link is 'A signed link a patient opens without signing in to see their shared documents. Only a scrambled form of the link is stored.';
create index document_link_person_idx on crm.document_link (person_id);
create trigger document_link_touch before update on crm.document_link for each row execute function crm_private.touch_updated_at();
alter table crm.document_link enable row level security;
create policy document_link_read on crm.document_link for select to authenticated using (crm_private.can('documents.view', centre_id));
revoke insert, update, delete on crm.document_link from authenticated;
revoke select on crm.document_link from authenticated;
grant select (id, centre_id, person_id, expires_at, revoked_at, last_used_at, uses, created_at, created_by) on crm.document_link to authenticated;
select crm_private.attach_audit();

-- Storage: a file may be added only by someone who may add documents at that centre, for a patient of that centre's records;
-- a file may be read only through a document row the reader may see.
create or replace function crm_private.document_path_parts(p_name text, out centre_id uuid, out person_id uuid)
language sql immutable set search_path = '' as $$
  select case when p_name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[A-Za-z0-9._-]{1,140}$' then split_part(p_name, '/', 1)::uuid end,
         case when p_name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[A-Za-z0-9._-]{1,140}$' then split_part(p_name, '/', 2)::uuid end
$$;
create or replace function crm_private.document_path_ok(p_name text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from crm_private.document_path_parts(p_name) x join crm.person p on p.id = x.person_id and p.deleted_at is null
                 where crm_private.can('documents.manage', x.centre_id))
$$;
create or replace function crm_private.document_readable(p_name text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from crm.patient_document d where d.file_path = p_name and d.deleted_at is null
                 and crm_private.can('documents.view', d.centre_id) and crm_private.is_own_patient(d.person_id))
$$;
create policy patient_documents_add on storage.objects for insert to authenticated
  with check (bucket_id = 'patient-documents' and crm_private.document_path_ok(name));
create policy patient_documents_read on storage.objects for select to authenticated
  using (bucket_id = 'patient-documents' and crm_private.document_readable(name));

-- Staff: add a document after its file is uploaded; switch sharing; remove (soft); open (logged).
create or replace function crm_private.document_add(p jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare x record; v_id uuid; v_h1 text; v_kind text := coalesce(p ->> 'kind', 'other'); v_title text := btrim(coalesce(p ->> 'title', ''));
  v_path text := p ->> 'file_path'; v_adm uuid := nullif(p ->> 'admission_id', '')::uuid; o record;
begin
  select * into x from crm_private.document_path_parts(v_path);
  if x.person_id is null then raise exception 'The file is not in a known place' using errcode = 'check_violation'; end if;
  if not crm_private.can('documents.manage', x.centre_id) then raise exception 'You are not allowed to add documents at this centre' using errcode = 'insufficient_privilege'; end if;
  if v_kind not in ('report', 'discharge_summary', 'bill', 'prescription', 'letter', 'other') then raise exception 'Pick what kind of document this is' using errcode = 'check_violation'; end if;
  if char_length(v_title) < 2 then raise exception 'Give the document a name' using errcode = 'check_violation'; end if;
  select metadata ->> 'mimetype' as mime, (metadata ->> 'size')::bigint as size into o from storage.objects where bucket_id = 'patient-documents' and name = v_path;
  if not found then raise exception 'The file did not arrive. Upload it again.' using errcode = 'check_violation'; end if;
  if v_adm is not null and not exists (select 1 from crm.admission a where a.id = v_adm and a.person_id = x.person_id) then v_adm := null; end if;
  insert into crm.patient_document (centre_id, person_id, admission_id, kind, title, file_path, mime_type, size_bytes, shared, created_by)
  values (x.centre_id, x.person_id, v_adm, v_kind, left(v_title, 160), v_path, o.mime, o.size, coalesce((p ->> 'shared')::boolean, true), crm_private.current_staff_id())
  returning id into v_id;
  select health1_id into v_h1 from crm.person where id = x.person_id;
  perform crm_private.write_event('document.added', x.centre_id, 'patient_document', v_id, jsonb_build_object('document_id', v_id, 'kind', v_kind, 'shared', coalesce((p ->> 'shared')::boolean, true)), x.person_id, v_h1);
  return v_id;
end $$;

create or replace function crm_private.document_update(p_id uuid, p_action text) returns void
language plpgsql security definer set search_path = '' as $$
declare d crm.patient_document; v_h1 text;
begin
  select * into d from crm.patient_document where id = p_id and deleted_at is null for update;
  if d.id is null then raise exception 'Document not found'; end if;
  if not crm_private.can('documents.manage', d.centre_id) then raise exception 'You are not allowed to change documents at this centre' using errcode = 'insufficient_privilege'; end if;
  if p_action = 'share' then update crm.patient_document set shared = true where id = d.id;
  elsif p_action = 'unshare' then update crm.patient_document set shared = false where id = d.id;
  elsif p_action = 'remove' then update crm.patient_document set deleted_at = now() where id = d.id;
  else raise exception 'Unknown step' using errcode = 'check_violation'; end if;
  select health1_id into v_h1 from crm.person where id = d.person_id;
  perform crm_private.write_event('document.' || case p_action when 'remove' then 'removed' when 'share' then 'shared' else 'unshared' end, d.centre_id, 'patient_document', d.id,
    jsonb_build_object('document_id', d.id, 'kind', d.kind), d.person_id, v_h1);
end $$;

create or replace function crm_private.document_open(p_id uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare d crm.patient_document;
begin
  select * into d from crm.patient_document where id = p_id and deleted_at is null;
  if d.id is null or not crm_private.can('documents.view', d.centre_id) or not crm_private.is_own_patient(d.person_id) then
    raise exception 'Document not found' using errcode = 'insufficient_privilege';
  end if;
  insert into crm.audit_log (centre_id, actor_staff_id, actor_auth_uid, action, table_name, row_id, person_id, diff)
  values (d.centre_id, crm_private.current_staff_id(), auth.uid(), 'read', 'patient_document', d.id, d.person_id, jsonb_build_object('opened', true));
  return d.file_path;
end $$;

-- Staff: make the patient's documents link (the old one stops), or stop it.
create or replace function crm_private.document_link_issue(p_person uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare pe crm.person; v_token text := encode(extensions.gen_random_bytes(18), 'hex'); v_centre uuid; v_id uuid;
begin
  select * into pe from crm.person where id = p_person and deleted_at is null and merged_into_id is null;
  if pe.id is null then raise exception 'Patient not found'; end if;
  v_centre := coalesce(pe.centre_id, (select d.centre_id from crm.patient_document d where d.person_id = pe.id and d.deleted_at is null order by d.created_at desc limit 1));
  if v_centre is null or not crm_private.can('documents.manage', v_centre) then raise exception 'You are not allowed to share documents for this patient' using errcode = 'insufficient_privilege'; end if;
  update crm.document_link set revoked_at = now() where person_id = pe.id and revoked_at is null and deleted_at is null;
  insert into crm.document_link (centre_id, person_id, token_hash, expires_at, created_by)
  values (v_centre, pe.id, encode(extensions.digest(v_token, 'sha256'), 'hex'), now() + interval '30 days', crm_private.current_staff_id()) returning id into v_id;
  perform crm_private.write_event('document.link.issued', v_centre, 'person', pe.id, jsonb_build_object('document_link_id', v_id), pe.id, pe.health1_id);
  return v_token;
end $$;

create or replace function crm_private.document_link_revoke(p_person uuid) returns int
language plpgsql security definer set search_path = '' as $$
declare n int; v_centre uuid;
begin
  select centre_id into v_centre from crm.document_link where person_id = p_person and revoked_at is null and deleted_at is null limit 1;
  if v_centre is null then return 0; end if;
  if not crm_private.can('documents.manage', v_centre) then raise exception 'You are not allowed to change this link' using errcode = 'insufficient_privilege'; end if;
  update crm.document_link set revoked_at = now() where person_id = p_person and revoked_at is null and deleted_at is null;
  get diagnostics n = row_count;
  perform crm_private.write_event('document.link.revoked', v_centre, 'person', p_person, '{}'::jsonb, p_person, (select health1_id from crm.person where id = p_person));
  return n;
end $$;

create or replace function crm_private.document_link_open(p_token text) returns crm.document_link
language plpgsql security definer set search_path = '' as $$
declare l crm.document_link;
begin
  if coalesce(p_token, '') !~ '^[0-9a-f]{36}$' then return null; end if;
  select * into l from crm.document_link where token_hash = encode(extensions.digest(p_token, 'sha256'), 'hex') and revoked_at is null and deleted_at is null and expires_at > now();
  return l;
end $$;

-- Patient: the list of shared documents (first name only; no clinical detail beyond each document's own name), and one document's place.
create or replace function crm_private.api_document_list(p_token text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare l crm.document_link := crm_private.document_link_open(p_token); pe crm.person;
begin
  if l.id is null then return null; end if;
  update crm.document_link set uses = uses + 1, last_used_at = now() where id = l.id;
  select * into pe from crm.person where id = l.person_id;
  return jsonb_build_object('name', split_part(btrim(pe.full_name), ' ', 1), 'language', pe.preferred_language,
    'centre', (select name from crm.centre where id = l.centre_id), 'expires_at', l.expires_at,
    'documents', coalesce((select jsonb_agg(jsonb_build_object('id', d.id, 'title', d.title, 'kind', d.kind, 'added_at', d.created_at, 'mime', d.mime_type) order by d.created_at desc)
      from crm.patient_document d where d.person_id = l.person_id and d.shared and d.deleted_at is null), '[]'::jsonb));
end $$;

create or replace function crm_private.api_document_fetch(p_token text, p_document uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare l crm.document_link := crm_private.document_link_open(p_token); d crm.patient_document;
begin
  if l.id is null then return null; end if;
  select * into d from crm.patient_document where id = p_document and person_id = l.person_id and shared and deleted_at is null;
  if d.id is null then return null; end if;
  insert into crm.audit_log (centre_id, actor_staff_id, actor_auth_uid, action, table_name, row_id, person_id, diff)
  values (d.centre_id, null, null, 'read', 'patient_document', d.id, d.person_id, jsonb_build_object('opened_by', 'patient_link', 'document_link_id', l.id));
  perform crm_private.write_event('document.viewed', d.centre_id, 'patient_document', d.id, jsonb_build_object('document_id', d.id, 'by', 'patient'),
    d.person_id, (select health1_id from crm.person where id = d.person_id), null, null, null, 'patient_link', 'patient');
  return d.file_path;
end $$;

create or replace function crm.document_add(p jsonb) returns uuid language sql set search_path = '' as $$ select crm_private.document_add(p) $$;
create or replace function crm.document_update(p_id uuid, p_action text) returns void language sql set search_path = '' as $$ select crm_private.document_update(p_id, p_action) $$;
create or replace function crm.document_open(p_id uuid) returns text language sql set search_path = '' as $$ select crm_private.document_open(p_id) $$;
create or replace function crm.document_link_issue(p_person uuid) returns text language sql set search_path = '' as $$ select crm_private.document_link_issue(p_person) $$;
create or replace function crm.document_link_revoke(p_person uuid) returns int language sql set search_path = '' as $$ select crm_private.document_link_revoke(p_person) $$;
create or replace function crm.api_document_list(p_token text) returns jsonb language sql set search_path = '' as $$ select crm_private.api_document_list(p_token) $$;
create or replace function crm.api_document_fetch(p_token text, p_document uuid) returns text language sql set search_path = '' as $$ select crm_private.api_document_fetch(p_token, p_document) $$;

revoke execute on function crm_private.document_path_parts(text), crm_private.document_path_ok(text), crm_private.document_readable(text),
  crm_private.document_add(jsonb), crm_private.document_update(uuid, text), crm_private.document_open(uuid), crm_private.document_link_issue(uuid),
  crm_private.document_link_revoke(uuid), crm_private.document_link_open(text), crm_private.api_document_list(text), crm_private.api_document_fetch(text, uuid),
  crm.document_add(jsonb), crm.document_update(uuid, text), crm.document_open(uuid), crm.document_link_issue(uuid), crm.document_link_revoke(uuid),
  crm.api_document_list(text), crm.api_document_fetch(text, uuid) from public, anon;
grant execute on function crm_private.document_path_parts(text), crm_private.document_path_ok(text), crm_private.document_readable(text),
  crm_private.document_add(jsonb), crm_private.document_update(uuid, text), crm_private.document_open(uuid), crm_private.document_link_issue(uuid),
  crm_private.document_link_revoke(uuid), crm.document_add(jsonb), crm.document_update(uuid, text), crm.document_open(uuid),
  crm.document_link_issue(uuid), crm.document_link_revoke(uuid) to authenticated, service_role;
grant execute on function crm_private.api_document_list(text), crm_private.api_document_fetch(text, uuid), crm.api_document_list(text), crm.api_document_fetch(text, uuid)
  to anon, authenticated, service_role;
