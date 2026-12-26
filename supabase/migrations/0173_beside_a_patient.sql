-- 0173: what is open for a patient, beside a chat and beside a loyalty card.
--   Whoever answers a WhatsApp message or a question at the desk needs to know what this patient is waiting for, without opening another page:
--   how to reach the patient, whether the patient is in the house, the next step of the reader's own desk, and everything else that is open.
--   The words about a step are given only to desks that work at that place of the patient line; the others read that it is open and who has it.
--   A doctor gets only his own patients. Each look is written to the audit log.
-- Touches nothing in public.
-- Rollback: revoke execute on crm.patient_aside(uuid, uuid).

create or replace function crm_private.patient_aside(p_person uuid, p_centre uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_me uuid := crm_private.current_staff_id(); pe crm.person;
begin
  if v_me is null or p_person is null or not crm_private.can_any('person.view') or not crm_private.is_own_patient(p_person) then return null; end if;
  select * into pe from crm.person where id = p_person and deleted_at is null;
  if pe.id is null then return null; end if;
  perform crm_private.log_list('patient_aside', array[pe.id], p_centre);
  return jsonb_build_object(
    'person', jsonb_build_object('id', pe.id, 'name', pe.full_name, 'h1', pe.health1_id, 'age', crm_private.age_of(pe.date_of_birth), 'sex', pe.gender, 'lang', pe.preferred_language, 'city', coalesce(pe.area, pe.city),
      'phones', case when crm_private.can('contact.view', p_centre) then crm_private.mobiles_of(pe.id) else '[]'::jsonb end, 'here', crm_private.here_of(pe.id, p_centre), 'card', crm_private.card_tier(pe.id), 'died_on', pe.died_on),
    'step', (select 'task:' || x.id from crm.task x where x.person_id = pe.id and x.centre_id = p_centre and x.status = 'open' and x.deleted_at is null
        and (x.owner_staff_id = v_me or (x.owner_staff_id is null and crm_private.has_role(x.owner_role_id, x.centre_id))) order by x.due_at, x.id limit 1),
    'open', coalesce((select jsonb_agg(z.j order by z.late desc, z.due_at nulls last, z.id) from (
        select l.id, l.due_at, (l.nobody or l.late_from < now()) is true as late,
          jsonb_build_object('kind', l.kind, 'sid', l.subject_id, 'stop', l.stop, 'stage', l.stage, 'what', case when m.may then l.what end, 'doctor', l.doctor, 'due', l.due_at, 'late', (l.nobody or l.late_from < now()) is true, 'desk', r.name,
            'staff', st.full_name, 'plan_on', l.plan_on, 'at', l.at, 'token', case when l.kind = 'opd' then (select v.token_no from crm.opd_visit v where v.id = l.subject_id) end, 'may', m.may) as j
        from crm.line_row l left join crm.role r on r.id = l.desk_id left join crm.staff st on st.id = l.staff_id
          cross join lateral (select exists (select 1 from crm_private.my_stops(l.centre_id) s where s.stop = l.stop) as may) m
        where l.person_id = pe.id and l.open order by late desc, l.due_at nulls last, l.id limit 10) z), '[]'::jsonb));
end $$;

create or replace function crm.patient_aside(p_person uuid, p_centre uuid) returns jsonb language sql security invoker set search_path = '' as $$ select crm_private.patient_aside(p_person, p_centre) $$;
revoke execute on function crm_private.patient_aside(uuid, uuid), crm.patient_aside(uuid, uuid) from public, anon;
grant execute on function crm_private.patient_aside(uuid, uuid), crm.patient_aside(uuid, uuid) to authenticated, service_role;
