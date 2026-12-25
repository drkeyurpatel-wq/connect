-- Before running: set demo.pin to the demo PIN for this session, e.g. select set_config('demo.pin', '<six digits>', false);
-- The PIN is never written in the repository.
-- Demo data for Health1 Shilaj, part 1: the demo-data staff record that owns every demo row, demo logins, wards, beds,
-- theatres and doctors. Every row is created by the staff record "Health1 Demo Data" (mobile +919000000090), so
-- supabase/seed/demo/99_remove.sql can soft-delete all of it. Names of doctors end in "(demo)"; patients are made up.
do $$
declare v_shilaj uuid := 'a7a61b81-4fb0-433b-a3d9-7b892ef5a5ea'; v_demo uuid; v_tok text; r record; v_w uuid; i int; v_cons uuid; v_doc_staff uuid;
begin
  if exists (select 1 from crm.staff where mobile = '+919000000090') then raise exception 'Demo data already exists'; end if;
  insert into crm.staff (centre_id, full_name, mobile, active) values (v_shilaj, 'Health1 Demo Data', '+919000000090', true) returning id into v_demo;
  insert into crm.staff_role (staff_id, role_id, centre_id, active, created_by)
  select v_demo, r2.id, v_shilaj, true, v_demo from crm.role r2
  where r2.code in ('cmd', 'unit_head', 'front_desk', 'counsellor', 'admission_desk', 'room_coordinator', 'nursing_incharge', 'patient_coordinator',
                    'ot_coordinator', 'diagnostics_desk', 'billing', 'followup_desk', 'cashless_desk', 'call_centre_agent', 'marketing_head', 'medical_director');
  -- demo logins (PIN from the demo.pin setting), staff rows owned by the demo-data record
  for r in select * from (values ('Demo Front Desk', '+919000000091', 'front_desk'), ('Demo Unit Head', '+919000000093', 'unit_head'),
                                  ('Demo CMD', '+919000000094', 'cmd'), ('Dr Arjun Mehta (demo)', '+919000000092', 'consultant')) x(name, mobile, role) loop
    insert into crm.staff (centre_id, full_name, mobile, active, created_by) values (v_shilaj, r.name, r.mobile, true, v_demo) returning id into v_w;
    insert into crm.staff_role (staff_id, role_id, centre_id, active, created_by) select v_w, id, v_shilaj, true, v_demo from crm.role where code = r.role;
    v_tok := crm_private.issue_pin_link(v_w);
    perform crm_private.staff_set_pin(v_tok, current_setting('demo.pin'));
    if r.role = 'consultant' then v_doc_staff := v_w; end if;
  end loop;
  v_tok := crm_private.issue_pin_link(v_demo); perform crm_private.staff_set_pin(v_tok, current_setting('demo.pin')); perform crm_private.staff_sign_in('+919000000090', current_setting('demo.pin'));

  -- wards and beds
  for r in select * from (values ('GW', 'General Ward', 'ward', 'General', 10, 1), ('TS', 'Twin Sharing', 'ward', 'Twin sharing', 6, 2),
                                  ('PR', 'Private Rooms', 'ward', 'Private', 6, 3), ('ICU', 'ICU', 'icu', 'ICU', 6, 4)) x(code, name, kind, room, n, ord) loop
    insert into crm.ward (centre_id, code, name, floor, kind, active, display_order, created_by) values (v_shilaj, r.code, r.name, r.ord::text, r.kind, true, r.ord, v_demo) returning id into v_w;
    for i in 1..r.n loop
      insert into crm.bed (centre_id, ward_id, code, room_type, active, display_order, status, created_by)
      values (v_shilaj, v_w, r.code || '-' || lpad(i::text, 2, '0'), r.room, true, i, 'ready', v_demo);
    end loop;
  end loop;
  insert into crm.theatre (centre_id, code, name, kind, active, display_order, created_by) values
    (v_shilaj, 'OT1', 'Theatre 1', 'ot', true, 1, v_demo), (v_shilaj, 'OT2', 'Theatre 2', 'ot', true, 2, v_demo), (v_shilaj, 'CATH', 'Cath Lab', 'cath_lab', true, 3, v_demo);

  -- doctors
  for r in select * from (values ('Dr Arjun Mehta (demo)', 'joint_replacement', 1), ('Dr Neha Shah (demo)', 'cardiology', 2), ('Dr Rakesh Patel (demo)', 'general_surgery', 3),
                                  ('Dr Kavita Desai (demo)', 'gynecology', 4), ('Dr Sameer Joshi (demo)', 'neurology', 5)) x(name, spec, ord) loop
    insert into crm.consultant (centre_id, staff_id, speciality_id, full_name, registration_no, is_visiting, active, display_order, created_by)
    values (v_shilaj, case when r.ord = 1 then v_doc_staff end, (select id from crm.speciality where code = r.spec), r.name, 'DEMO-' || r.ord, false, true, r.ord, v_demo)
    returning id into v_cons;
    insert into crm.consultant_centre (centre_id, consultant_id, active, created_by) values (v_shilaj, v_cons, true, v_demo);
  end loop;
end $$;

-- OPD hours of the demo doctors: every day, 8 am to 9 pm, so that a demo works at any time.
insert into crm.consultant_session (centre_id, consultant_id, weekday, start_time, end_time, slot_minutes, capacity_per_slot, created_by)
select k.centre_id, k.id, d.d, time '08:00', time '21:00', 15, 2, k.created_by
from crm.consultant k cross join generate_series(0, 6) d(d)
where k.full_name like '%(demo)' and k.deleted_at is null and k.created_by = (select id from crm.staff where mobile = '+919000000090')
  and not exists (select 1 from crm.consultant_session s where s.consultant_id = k.id and s.deleted_at is null);
