-- A patient with an appointment today who is checked in as "without appointment" keeps that appointment: it is not left behind as "did not come".
-- Touches nothing in public. Rollback: put back opd_walk_in from 0116 (create or replace).
do $$ declare v text; a text := 'v_id := crm_private.opd_new_visit(v_centre, v_person, null, v_lead, nullif(p ->> ''consultant_id'', '''')::uuid, true, v_reason);'; begin
  v := pg_get_functiondef('crm_private.opd_walk_in(jsonb)'::regprocedure);
  if position(a in v) = 0 then raise exception 'opd_walk_in has changed'; end if;
  execute replace(v, a, 'select crm_private.opd_check_in(x.id) into v_id from (select ap.id from crm.appointment ap where ap.person_id = v_person and ap.centre_id = v_centre and ap.consultant_id = nullif(p ->> ''consultant_id'', '''')::uuid and ap.status = ''booked'' and ap.deleted_at is null
    and (ap.slot_start at time zone ''Asia/Kolkata'')::date = crm_private.today_ist() order by ap.slot_start limit 1) x;
  if v_id is null then ' || a || ' end if;');
end $$;
