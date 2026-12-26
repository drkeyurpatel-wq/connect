-- 0125: the theatre desk says whether an implant is needed, so "not needed" and "nobody asked" are no longer the same.
-- Rollback: put back ot_book, ot_details and paper_fact from 0123 and 0124, and the view without its last column; the column can stay.

-- Is an implant needed? Until now "not needed" and "nobody asked" looked the same.
alter table crm.ot_booking add column if not exists implant_needed boolean;
comment on column crm.ot_booking.implant_needed is 'false: the theatre desk said it is not needed. null: nobody has said yet.';
update crm.ot_booking set implant_needed = true where implant_ready is not null and implant_needed is null;

do $$
declare v_def text; v_new text;
begin
  v_def := pg_get_functiondef('crm_private.ot_book'::regproc);
  v_new := replace(v_def, 'equipment, implant_ready, is_emergency, is_training, created_by)', 'equipment, implant_ready, implant_needed, is_emergency, is_training, created_by)');
  v_new := replace(v_new, '(p ->> ''implant_ready'')::boolean, v_emerg, v_training', '(p ->> ''implant_ready'')::boolean, coalesce((p ->> ''implant_needed'')::boolean, case when p ? ''implant_ready'' then true end), v_emerg, v_training');
  if v_new not like '%implant_ready, implant_needed, is_emergency%' or v_new not like '%''implant_needed'')::boolean%' then raise exception 'ot_book is not what this migration expects'; end if;
  execute v_new;
  v_def := pg_get_functiondef('crm_private.ot_details'::regproc);
  v_new := replace(v_def, 'implant_ready = nullif(p ->> ''implant_ready'', '''')::boolean where id = b.id;', 'implant_ready = nullif(p ->> ''implant_ready'', '''')::boolean, implant_needed = nullif(p ->> ''implant_needed'', '''')::boolean where id = b.id;');
  if v_new = v_def then raise exception 'ot_details is not what this migration expects'; end if;
  execute v_new;
  v_def := pg_get_functiondef('crm_private.paper_fact'::regproc);
  v_new := replace(v_def, 'return case when o.implant_ready then ''Marked ready on the theatre list'' end;', 'return case when o.implant_needed = false then ''Not needed for this operation'' when o.implant_ready then ''Marked ready on the theatre list'' end;');
  if v_new = v_def then raise exception 'paper_fact is not what this migration expects'; end if;
  execute v_new;
end $$;

create or replace view crm.ot_board_live with (security_invoker = true) as
 select b.id, b.centre_id, b.theatre_id, t.name as theatre_name, t.kind as theatre_kind, t.display_order as theatre_order, b.person_id, p.full_name, p.health1_id, b.admission_id, b.admission_case_id, b.consultant_id, co.full_name as consultant_name, b.anaesthetist, b.procedure_text,
    b.slot_start, b.slot_end, b.duration_minutes, (b.slot_start at time zone 'Asia/Kolkata')::date as slot_date, b.equipment, b.implant_ready, b.is_emergency, b.status, b.sent_for_at, b.in_at, b.anaesthesia_at, b.started_at, b.ended_at, b.out_at, b.out_to,
    dr.name as delay_reason_name, cr.name as cancel_reason_name, b.is_training, bd.code as bed_code, cs.readiness_percent, cs.items_total, cs.items_ok,
    b.status = any (array['booked'::text, 'sent_for'::text]) and now() > (b.slot_start + interval '15 minutes') as is_late,
    case when b.in_at is not null then greatest(0, (extract(epoch from b.in_at - b.slot_start) / 60)::integer) end as late_minutes, b.implant_needed
   from crm.ot_booking b join crm.theatre t on t.id = b.theatre_id join crm.person p on p.id = b.person_id join crm.consultant co on co.id = b.consultant_id left join crm.ot_reason dr on dr.id = b.delay_reason_id left join crm.ot_reason cr on cr.id = b.cancel_reason_id
     left join crm.admission a on a.id = b.admission_id left join crm.bed bd on bd.id = a.current_bed_id left join crm.checklist_summary cs on cs.admission_case_id = b.admission_case_id
  where b.deleted_at is null;
