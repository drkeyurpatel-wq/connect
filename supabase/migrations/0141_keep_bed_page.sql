-- 0141: the screen that keeps a bed for a patient who is coming in, for everyone who may keep a bed.
-- Before this the screen read the surgery patient's record, which only the surgery desks may open, so the room coordinator and the
-- ward could not open it although keeping a bed is their work. This call gives what is needed to pick a bed and nothing about costs.
-- Rollback: revoke execute on crm.bed_keep_page(uuid); the screen then says that the page is not here.

create or replace function crm_private.bed_keep_page(p_case uuid)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare k record; v jsonb;
begin
  select c.id, c.centre_id, c.person_id, c.planned_admission_on, c.room_type, c.closed_at, p.full_name, p.health1_id, p.is_training,
         coalesce(pr.name, c.procedure_text) as what, co.full_name as doctor
    into k
    from crm.admission_case c join crm.person p on p.id = c.person_id and p.deleted_at is null
    left join crm.procedure pr on pr.id = c.procedure_id left join crm.consultant co on co.id = c.consultant_id
   where c.id = p_case and c.deleted_at is null;
  if k.id is null or not crm_private.can_for('bed.manage', k.centre_id, k.person_id) then return null; end if;
  perform crm_private.log_list('bed_keep', array[k.person_id], k.centre_id);
  select jsonb_build_object('id', k.id, 'person', k.person_id, 'name', k.full_name, 'h1', k.health1_id, 'practice', k.is_training, 'what', k.what, 'doctor', k.doctor,
      'planned', k.planned_admission_on, 'room', k.room_type, 'closed', k.closed_at is not null,
      'kept', (select jsonb_build_object('id', b.id, 'code', b.code, 'ward', w.name) from crm.bed b join crm.ward w on w.id = b.ward_id where b.reserved_case_id = k.id and b.status = 'reserved' and b.active and b.deleted_at is null limit 1),
      'beds', coalesce((select jsonb_agg(jsonb_build_object('id', b.id, 'code', b.code, 'ward', w.name, 'room', b.room_type) order by (lower(b.room_type) = lower(coalesce(k.room_type, ''))) desc, w.display_order, b.code)
                 from crm.bed b join crm.ward w on w.id = b.ward_id where b.centre_id = k.centre_id and b.status = 'ready' and b.active and b.deleted_at is null and w.active and w.deleted_at is null), '[]'::jsonb))
    into v;
  return v;
end $$;

create or replace function crm.bed_keep_page(p_case uuid) returns jsonb language sql volatile security invoker set search_path = '' as $$ select crm_private.bed_keep_page(p_case) $$;

revoke execute on function crm_private.bed_keep_page(uuid), crm.bed_keep_page(uuid) from public, anon;
grant execute on function crm_private.bed_keep_page(uuid), crm.bed_keep_page(uuid) to authenticated, service_role;
