-- 0205: a paper that is set back has its work.
-- A paper of the checklist can be set back: by the desk that ticked it by mistake, or by the app when the fact behind it is gone (the bed was given to somebody else, the request to the insurer was taken back). The piece of work behind it is opened again. A paper that had been written down as done at once had none, so it stood open on the case and on nobody's list. It gets one now, for the desk that owns the paper.
-- Safe to run twice; run it again after the files of checklist_item_set (0035, 0037, 0082) and papers_auto (0132 and later). Rollback: run those files again.
create or replace function crm_private.paper_work(p_item uuid)
returns uuid language plpgsql security definer set search_path to ''
as $$
declare ci crm.checklist_item; c crm.admission_case; v_type uuid; v_task uuid; v_due timestamptz;
begin
  select * into ci from crm.checklist_item where id = p_item and deleted_at is null;
  if ci.id is null or ci.status not in ('pending', 'blocked') or ci.task_id is not null then return ci.task_id; end if;
  select k.* into c from crm.checklist_instance n join crm.admission_case k on k.id = n.admission_case_id where n.id = ci.checklist_instance_id;
  select tt.id into v_type from crm.task_type tt where tt.code = 'CHECKLIST_ITEM' and tt.active and tt.deleted_at is null;
  if v_type is null then return null; end if;
  v_due := greatest(ci.due_at, now() + interval '2 hours');
  v_task := crm_private.create_task(v_type, ci.centre_id, c.person_id, null, 'checklist_item', ci.id, null, null);
  update crm.task set title = ci.name, owner_role_id = ci.owner_role_id, due_at = v_due, warn_at = v_due - interval '1 hour',
    owner_staff_id = case when ci.owner_role_id = (select r.id from crm.role r where r.code = 'counsellor') then c.counsellor_staff_id end where id = v_task;
  update crm.checklist_item set task_id = v_task where id = ci.id;
  return v_task;
end $$;
comment on function crm_private.paper_work(uuid) is 'The piece of work behind an open paper of the checklist. Makes one when there is none.';
revoke execute on function crm_private.paper_work(uuid) from public, anon, authenticated;

select crm_private.put_in('crm_private.checklist_item_set(uuid,text,text)', 'paper_work', array[
  $a$in_time = null, cancel_reason = null where id = ci.task_id;$a$, $b$in_time = null, cancel_reason = null where id = ci.task_id;
    if ci.task_id is null then perform crm_private.paper_work(ci.id); end if;$b$]);
select crm_private.put_in('crm_private.papers_auto(uuid)', 'paper_work', array[
  $a$      where id = it.task_id and status <> 'open';$a$, $b$      where id = it.task_id and status <> 'open';
      if it.task_id is null then perform crm_private.paper_work(it.id); end if;$b$]);

-- The papers that stand open without work today.
select crm_private.paper_work(ci.id) from crm.checklist_item ci join crm.checklist_instance n on n.id = ci.checklist_instance_id and n.deleted_at is null join crm.admission_case c on c.id = n.admission_case_id and c.deleted_at is null and c.closed_at is null and c.lost_reason_id is null
where ci.task_id is null and ci.status in ('pending', 'blocked') and ci.deleted_at is null;
