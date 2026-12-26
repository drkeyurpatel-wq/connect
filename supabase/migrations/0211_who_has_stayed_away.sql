-- 0211: patients who stay away.
-- 1. A fault: since 0155 nobody is called after a death, so for a patient who has died the recall of the morning made no row, and the line after it failed: the whole job stopped. One death was enough that no patient was called back for up to 30 days. Now the dead are left out, and what fails for one patient does not stop the others.
-- 2. A new kind of rule: the patient's own rhythm. Somebody who usually comes every four weeks and has not come for eight is lost long before the general "not seen for six months". crm.recall_rule.times says how many times the usual time has to pass; days_after is then the least number of days.
-- 3. The most exact rule counts: a rule for one speciality takes the place of the general one. Nobody gets two such calls within four months, and nobody who has an operation, a visit, a session or a health check open.
-- 4. Usual times between visits for five specialities are in the list as drafts and switched off: the Medical Director decides on them.
-- Safe to run twice. Run it again after the files that write recall_generate (0069, 0110). Rollback: switch the rule off in Settings; run the older file of the function.

alter table crm.recall_rule add column if not exists times numeric check (times is null or times between 1 and 6);
comment on column crm.recall_rule.times is 'Counted by the patient''s own usual time between visits: so many times of it have passed. Empty: days_after counts for everybody.';

create or replace function crm_private.recall_generate()
returns integer language plpgsql security definer set search_path to ''
as $$
declare ru record; m record; v_today date := crm_private.today_ist(); v_n int := 0; v_id uuid;
begin
  for ru in select r.* from crm.recall_rule r where r.active and r.deleted_at is null order by (r.times is null), (r.speciality_id is null), r.display_order loop
    for m in
      select a.centre_id, a.person_id, a.id as basis_ref, a.id as admission_id, a.consultant_id, ((dc.left_at at time zone 'Asia/Kolkata')::date + ru.days_after) as due_on, a.is_training, null::text as note
      from crm.admission a join crm.discharge_case dc on dc.admission_id = a.id and dc.status = 'left' and dc.discharge_type in ('routine', 'against_advice')
      where ru.basis = 'discharge' and ru.times is null and a.deleted_at is null and (ru.speciality_id is null or a.speciality_id = ru.speciality_id)
        and (ru.speciality_id is not null or not exists (select 1 from crm.recall_rule s where s.active and s.deleted_at is null and s.basis = ru.basis and s.times is null and s.speciality_id = a.speciality_id))
        and (dc.left_at at time zone 'Asia/Kolkata')::date + ru.days_after between v_today - 30 and v_today
        and not exists (select 1 from crm.admission a2 where a2.person_id = a.person_id and a2.deleted_at is null and a2.admitted_at > dc.left_at)
      union all
      select v.centre_id, v.person_id, v.id, null::uuid, v.consultant_id, (v.visit_date + ru.days_after), v.is_training, null
      from crm.opd_visit v
      where ru.basis = 'opd_visit' and ru.times is null and v.deleted_at is null and v.status = 'left' and (ru.speciality_id is null or v.speciality_id = ru.speciality_id)
        and (ru.speciality_id is not null or not exists (select 1 from crm.recall_rule s where s.active and s.deleted_at is null and s.basis = ru.basis and s.times is null and s.speciality_id = v.speciality_id))
        and v.visit_date + ru.days_after between v_today - 30 and v_today
        and not exists (select 1 from crm.opd_visit v2 where v2.person_id = v.person_id and v2.deleted_at is null and v2.visit_date > v.visit_date)
        and not exists (select 1 from crm.admission a3 where a3.person_id = v.person_id and a3.deleted_at is null and a3.arrived_at > v.arrived_at)
      union all
      -- The own rhythm: three days or more with a visit within thirteen months, and the usual time between two of them.
      select w.centre_id, w.person_id, w.id, null::uuid, w.consultant_id, v_today, w.is_training,
        'Usually comes every ' || case when u.usual >= 45 then round(u.usual / 30.4) || ' months' when u.usual >= 14 then round(u.usual / 7) || ' weeks' else round(u.usual) || ' days' end || ', last seen on ' || to_char(w.visit_date, 'FMDD Mon') || '.'
      from (select x.*, row_number() over (partition by x.person_id order by x.visit_date desc, x.arrived_at desc) as back from crm.opd_visit x where ru.times is not null and x.status = 'left' and x.deleted_at is null and x.visit_date > v_today - 400) w
      join (select g.person_id, percentile_cont(0.5) within group (order by g.gap) as usual from (select y.person_id, y.visit_date - lag(y.visit_date) over (partition by y.person_id order by y.visit_date) as gap from (select distinct z.person_id, z.visit_date from crm.opd_visit z where ru.times is not null and z.status = 'left' and z.deleted_at is null and z.visit_date > v_today - 400) y) g
            where g.gap is not null group by g.person_id having count(*) >= 2) u on u.person_id = w.person_id
      where w.back = 1 and u.usual between 7 and 130 and (ru.speciality_id is null or w.speciality_id = ru.speciality_id)
        and v_today - w.visit_date > greatest(ru.days_after, ru.times * u.usual) and v_today - w.visit_date <= greatest(ru.days_after, ru.times * u.usual) + 45
        and not exists (select 1 from crm.admission a4 where a4.person_id = w.person_id and a4.deleted_at is null and a4.arrived_at > w.arrived_at)
    loop
      continue when not exists (select 1 from crm.person p where p.id = m.person_id and p.deleted_at is null and p.merged_into_id is null and p.died_on is null);
      -- Asked before for the same visit or stay, or called back by another rule not long ago.
      continue when exists (select 1 from crm.followup_task f where f.person_id = m.person_id and f.step_code like 'RECALL:%' and (f.basis_ref = m.basis_ref and f.step_code = 'RECALL:' || ru.code or f.created_at > now() - interval '120 days'));
      -- Somebody is in touch with this patient already.
      continue when exists (select 1 from crm.appointment x where x.person_id = m.person_id and x.deleted_at is null and x.status = 'booked' and x.slot_start > now())
        or exists (select 1 from crm.admission_case x where x.person_id = m.person_id and x.deleted_at is null and x.closed_at is null)
        or exists (select 1 from crm.admission x where x.person_id = m.person_id and x.deleted_at is null and x.status in ('arrived', 'admitted'))
        or exists (select 1 from crm.followup_task x where x.person_id = m.person_id and x.deleted_at is null and x.status = 'due' and x.kind = 'visit')
        or exists (select 1 from crm.daycare_session x where x.person_id = m.person_id and x.deleted_at is null and x.status = 'booked' and x.starts_at > now())
        or exists (select 1 from crm.health_check x where x.person_id = m.person_id and x.deleted_at is null and x.status = 'booked');
      begin
        insert into crm.followup_task (centre_id, person_id, admission_id, consultant_id, step_code, title, kind, day_offset, owner_role_id, due_on, basis_ref, is_training, note)
        values (m.centre_id, m.person_id, m.admission_id, m.consultant_id, 'RECALL:' || ru.code, ru.name, 'visit', ru.days_after, ru.owner_role_id, m.due_on, m.basis_ref, m.is_training, m.note)
        returning id into v_id;
        if v_id is not null then
          perform crm_private.write_event('recall.due', m.centre_id, 'followup', v_id, jsonb_build_object('recall_item_id', v_id, 'rule_id', ru.id), m.person_id, (select health1_id from crm.person where id = m.person_id), null, null, null, 'engine', 'engine');
          v_n := v_n + 1;
        end if;
      exception when others then raise warning 'recall of % by rule %: %', m.person_id, ru.code, sqlerrm;
      end;
    end loop;
  end loop;
  if v_n > 0 then perform crm_private.followup_release(); end if;
  return v_n;
end $$;
revoke execute on function crm_private.recall_generate() from public, anon, authenticated;

insert into crm.recall_rule (code, name, basis, days_after, times, speciality_id, owner_role_id, active, display_order)
select x.code, x.name, 'opd_visit', x.days, x.times, (select s.id from crm.speciality s where s.code = x.spec and s.deleted_at is null), (select r.id from crm.role r where r.code = 'followup_desk'), x.on_now, x.ord
from (values
  ('REGULAR_AWAY', 'Comes regularly and has stayed away for twice the usual time', 45, 2::numeric, null::text, true, 5),
  ('HEART_90', 'Heart patient, not seen for 3 months: invite for a review', 90, null, 'cardiology', false, 11),
  ('CANCER_30', 'Cancer patient, not seen for a month: invite for a review', 30, null, 'oncology', false, 12),
  ('BONES_120', 'Bone and joint patient, not seen for 4 months: invite for a review', 120, null, 'orthopedics', false, 13),
  ('SUGAR_90', 'Diabetes or thyroid patient, not seen for 3 months: invite for a review', 90, null, 'endocrinology', false, 14),
  ('SKIN_365', 'Skin patient, not seen for a year: invite for a review', 365, null, 'dermatology', false, 15)
) x (code, name, days, times, spec, on_now, ord)
where not exists (select 1 from crm.recall_rule r where r.code = x.code) and (x.spec is null or exists (select 1 from crm.speciality s where s.code = x.spec and s.deleted_at is null));

insert into crm.kb_article (kind, desk, situation, title, body, task_codes, display_order)
select 'script', (select a.desk from crm.kb_article a where 'FOLLOWUP:visit' = any (a.task_codes) and a.deleted_at is null order by a.display_order limit 1), 'A patient who used to come and has stayed away', 'Inviting a patient back who has stayed away', E'Say: "Namaste, I am <your name> from Health1 Hospital. Dr <doctor''s name> asked us to see how you are. You were with us last on <day>."\nListen first. Ask how the patient is, and whether the medicines are still being taken.\nIf the patient is well and still under treatment: offer two days for a check-up.\nIf something is worse: offer the earliest time, or the emergency if it cannot wait.\nIf they go to another hospital now: thank them, wish them well, and record the reason. Do not argue.\nIf it is too far or too costly: offer a video visit.', array['FOLLOWUP:RECALL:REGULAR_AWAY', 'FOLLOWUP:RECALL:OPD_NOT_SEEN_180', 'FOLLOWUP:RECALL:POST_STAY_YEARLY', 'FOLLOWUP:RECALL:HEART_90', 'FOLLOWUP:RECALL:CANCER_30', 'FOLLOWUP:RECALL:BONES_120', 'FOLLOWUP:RECALL:SUGAR_90', 'FOLLOWUP:RECALL:SKIN_365'], 22
where not exists (select 1 from crm.kb_article a where 'FOLLOWUP:RECALL:REGULAR_AWAY' = any (a.task_codes) and a.deleted_at is null);
