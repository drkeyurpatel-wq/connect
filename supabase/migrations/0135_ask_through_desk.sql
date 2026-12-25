-- 0135: a question for a doctor who does not use the app yet goes to the desk beside the doctor, with the doctor's name on it.
-- Before, the person was told to pick another desk. In bed: the nursing in-charge. Otherwise: the OPD desk.
-- Rollback: run crm_private.desk_ask_new again from 0110_closed_loops.sql.
create or replace function crm_private.desk_ask_new(p_person uuid, p_centre uuid, p_to_role uuid, p_question text, p_from_role uuid default null, p_to_doctor boolean default false)
returns uuid language plpgsql security definer set search_path = '' as $function$
declare v_id uuid; v_q text := left(nullif(btrim(coalesce(p_question, '')), ''), 500); v_me uuid := crm_private.current_staff_id(); r crm.role; v_from text; v_staff uuid; v_h1 text; v_doctor text; v_in_bed boolean;
begin
  if v_me is null or not crm_private.can('person.view', p_centre) or not crm_private.is_own_patient(p_person) then
    raise exception 'You are not allowed to ask about this patient' using errcode = 'insufficient_privilege';
  end if;
  if v_q is null or char_length(v_q) < 3 then raise exception 'Write what you want to ask' using errcode = 'check_violation'; end if;
  if coalesce(p_to_doctor, false) then
    with x as (
      select a.consultant_id c, a.created_at t, a.status = 'admitted' as bed from crm.admission a where a.person_id = p_person and a.deleted_at is null
      union all select v.consultant_id, v.created_at, false from crm.opd_visit v where v.person_id = p_person and v.deleted_at is null
      union all select k.consultant_id, k.created_at, false from crm.admission_case k where k.person_id = p_person and k.deleted_at is null)
    select (select crm_private.consultant_login(x.c) from x where crm_private.consultant_login(x.c) is not null order by x.t desc limit 1),
           (select d.full_name from x join crm.consultant d on d.id = x.c order by x.t desc limit 1), coalesce((select bool_or(x.bed) from x), false)
      into v_staff, v_doctor, v_in_bed;
    if v_staff is null and v_doctor is null then raise exception 'This patient has no doctor yet. Pick a desk to ask.' using errcode = 'check_violation'; end if;
    if v_staff is null then v_q := left('For ' || v_doctor || ': ' || v_q, 500); end if;
    select * into r from crm.role where code = case when v_staff is not null then 'consultant' when v_in_bed then 'nursing_incharge' else 'front_desk' end;
  else
    select * into r from crm.role where id = p_to_role and active and deleted_at is null;
    if r.id is null then raise exception 'Pick the desk to ask' using errcode = 'check_violation'; end if;
  end if;
  select health1_id into v_h1 from crm.person where id = p_person and deleted_at is null;
  if v_h1 is null then raise exception 'Patient not found' using errcode = 'check_violation'; end if;
  insert into crm.desk_ask (centre_id, person_id, from_staff_id, from_role_id, to_role_id, to_staff_id, question, created_by)
  values (p_centre, p_person, v_me, p_from_role, r.id, v_staff, v_q, v_me) returning id into v_id;
  select coalesce((select name from crm.role where id = p_from_role), (select full_name from crm.staff where id = v_me)) into v_from;
  perform crm_private.new_task('DESK_ASK', p_centre, p_person, 'desk_ask', v_id, v_from || ' asks: ' || left(v_q, 140), r.id, v_staff);
  perform crm_private.write_event('desk.asked', p_centre, 'desk_ask', v_id, jsonb_build_object('desk_ask_id', v_id, 'to_role_id', r.id), p_person, v_h1);
  return v_id;
end $function$;
