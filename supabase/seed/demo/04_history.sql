-- Demo history for Health1 Shilaj: 90 days before today of enquiries, appointments, OPD visits, admissions advised,
-- admissions, theatre cases and discharges, so the dashboards' charts have a shape. Written directly in each row's final
-- state (no tasks, no events, no follow-up plans). Every row is created_by the demo staff record (mobile +919000000090),
-- so 99_remove.sql soft-deletes it with the rest of the demo data. Uses Health1 IDs from the normal sequence.
-- Run once; running again adds another 90 days of the same kind.
do $$
declare
  v_demo uuid := (select id from crm.staff where mobile = '+919000000090');
  v_centre uuid := 'a7a61b81-4fb0-433b-a3d9-7b892ef5a5ea';
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v_jd uuid := (select id from crm.journey_definition where subject_type = 'lead' and deleted_at is null limit 1);
  v_appt_new uuid := (select id from crm.appointment_type where code = 'NEW');
  v_appt_fu uuid := (select id from crm.appointment_type where code = 'FOLLOW_UP');
  cons uuid[]; cons_spec uuid[]; cons_name text[]; theatres uuid[];
  first_m text[] := array['Rajesh','Mahesh','Jignesh','Bhavesh','Kalpesh','Hitesh','Nilesh','Paresh','Dinesh','Ketan','Amit','Sanjay','Vipul','Hardik','Chirag','Mehul','Ramesh','Suresh','Harshad','Pankaj'];
  first_f text[] := array['Hetal','Nisha','Kinjal','Bhavna','Rekha','Daxa','Komal','Jagruti','Pooja','Priya','Sonal','Falguni','Mittal','Geeta','Hema','Asha','Varsha','Jyoti','Minal','Shilpa'];
  last_n text[] := array['Patel','Shah','Desai','Mehta','Joshi','Trivedi','Parmar','Chauhan','Solanki','Rathod','Prajapati','Bhatt','Pandya','Vyas','Thakkar','Modi','Dave','Panchal','Makwana','Gohil'];
  areas text[] := array['Bopal','Shilaj','Thaltej','Satellite','Vastrapur','Prahlad Nagar','South Bopal','Ghuma','Sola','Gota','Science City','Bodakdev'];
  procs text[][] := array[['Total knee replacement','Total hip replacement'],['Caesarean section','Laparoscopic hysterectomy'],['Coronary angiography','Angioplasty'],['Laparoscopic cholecystectomy','Hernia repair'],['Lumbar discectomy','EEG and observation']];
  d date; i int; n int; r float; hh int; v_p uuid; v_l uuid; v_a uuid; v_v uuid; v_k uuid; v_ad uuid; v_ci int;
  t_lead timestamptz; t_slot timestamptz; t_adv timestamptz; t_adm timestamptz; t_dis timestamptz; t_ot timestamptz;
  v_src text; v_payer text; v_outcome text; g text; nm text; tok int; v_stay int; v_dur int;
  persons uuid[] := '{}'; tk int := 5000;
begin
  if v_demo is null then raise exception 'Run 01_people_and_places.sql first'; end if;
  perform setseed(0.4242);
  select array_agg(c.id order by c.full_name), array_agg(c.speciality_id order by c.full_name), array_agg(c.full_name order by c.full_name)
    into cons, cons_spec, cons_name from crm.consultant c where c.centre_id = v_centre and c.deleted_at is null and c.full_name like '%(demo)';
  select array_agg(id order by code) into theatres from crm.theatre where centre_id = v_centre and deleted_at is null;
  -- cons is ordered by name: Arjun (joints), Kavita (OBGY), Neha (cardiology), Rakesh (surgery), Sameer (neurology)

  for d in select generate_series(v_today - 90, v_today - 1, interval '1 day')::date loop
    n := case extract(isodow from d) when 7 then 3 + floor(random() * 3)::int else 6 + floor(random() * 5)::int end;
    tok := 0;
    for i in 1 .. n loop
      -- The person and the enquiry.
      g := case when random() < 0.5 then 'male' else 'female' end;
      nm := (case when g = 'male' then first_m[1 + floor(random() * 20)::int] else first_f[1 + floor(random() * 20)::int] end) || ' ' || last_n[1 + floor(random() * 20)::int];
      hh := 8 + floor(random() * 13)::int;
      t_lead := (d::timestamp + make_interval(hours => hh, mins => floor(random() * 60)::int)) at time zone 'Asia/Kolkata';
      insert into crm.person (centre_id, health1_id, full_name, name_normalised, gender, date_of_birth, city, area, preferred_language, mobile_masked, created_at, created_by)
      values (v_centre, 'H1-' || lpad(nextval('crm.health1_id_seq')::text, 8, '0'), nm, lower(nm), g, (v_today - (20 + floor(random() * 55)::int) * 365 - floor(random() * 300)::int),
        'Ahmedabad', areas[1 + floor(random() * 12)::int], (array['gu','gu','gu','en','hi'])[1 + floor(random() * 5)::int], 'XXXXXX' || lpad(floor(random() * 10000)::text, 4, '0'), t_lead, v_demo)
      returning id into v_p;
      persons := array_append(persons, v_p);
      v_ci := 1 + floor(random() * 5)::int;
      r := random();
      v_src := case when r < 0.30 then 'META_LEAD_FORM' when r < 0.45 then 'GOOGLE_LEAD_FORM' when r < 0.60 then 'WEBSITE' when r < 0.75 then 'INBOUND_CALL'
                    when r < 0.85 then 'WHATSAPP' when r < 0.92 then 'REFERRER' when r < 0.97 then 'WALK_IN' else 'CAMP' end;
      v_payer := (array['cash','cash','insurance','insurance','insurance','pmjay','pmjay','corporate'])[1 + floor(random() * 8)::int];
      insert into crm.lead (centre_id, person_id, source_id, speciality_id, concern_type, payer_type, preferred_language, city, owner_staff_id, score, attempts,
        first_response_at, contacted_at, created_at, created_by)
      values (v_centre, v_p, (select id from crm.source where code = v_src), cons_spec[v_ci], case when v_ci in (2, 3) and random() < 0.5 then 'medical' else 'surgical' end, v_payer, 'gu', 'Ahmedabad', v_demo,
        40 + floor(random() * 55)::int, 1, t_lead + make_interval(mins => 2 + floor(random() * 40)::int), t_lead + make_interval(mins => 5 + floor(random() * 60)::int), t_lead, v_demo)
      returning id into v_l;

      if random() < 0.35 then
        -- Lost at the enquiry stage.
        update crm.lead set closed_at = t_lead + interval '2 days', lost_reason_id = (select id from crm.lost_reason where code = any (array['PRICE','WENT_ELSEWHERE','NOT_REACHABLE','NOT_RELEVANT','OUTSIDE_AREA','DEFERRED']) order by random() limit 1)
        where id = v_l;
        insert into crm.journey_instance (centre_id, journey_definition_id, person_id, subject_type, subject_id, stage_id, stage_entered_at, started_at, ended_at, end_code, created_at, created_by)
        values (v_centre, v_jd, v_p, 'lead', v_l, (select id from crm.stage where journey_definition_id = v_jd and code = 'CLOSED'), t_lead + interval '2 days', t_lead, t_lead + interval '2 days', 'lost', t_lead, v_demo);
        continue;
      end if;

      -- Appointment one to four days later, never today or after.
      t_slot := ((least(d + 1 + floor(random() * 4)::int, v_today - 1))::timestamp + make_interval(hours => 10 + floor(random() * 7)::int, mins => (array[0,15,30,45])[1 + floor(random() * 4)::int])) at time zone 'Asia/Kolkata';
      if t_slot < t_lead then t_slot := t_lead + interval '3 hours'; end if;
      insert into crm.appointment (centre_id, person_id, lead_id, consultant_id, speciality_id, appointment_type_id, slot_start, slot_end, status, booked_via, created_at, created_by)
      values (v_centre, v_p, v_l, cons[v_ci], cons_spec[v_ci], v_appt_new, t_slot, t_slot + interval '15 minutes', case when random() < 0.86 then 'completed' else 'no_show' end, 'staff', t_lead + interval '20 minutes', v_demo)
      returning id into v_a;
      if (select status from crm.appointment where id = v_a) = 'no_show' then
        update crm.lead set closed_at = t_slot + interval '1 day', lost_reason_id = (select id from crm.lost_reason where code = 'NOT_REACHABLE') where id = v_l;
        insert into crm.journey_instance (centre_id, journey_definition_id, person_id, subject_type, subject_id, stage_id, stage_entered_at, started_at, ended_at, end_code, created_at, created_by)
        values (v_centre, v_jd, v_p, 'lead', v_l, (select id from crm.stage where journey_definition_id = v_jd and code = 'CLOSED'), t_slot + interval '1 day', t_lead, t_slot + interval '1 day', 'lost', t_lead, v_demo);
        continue;
      end if;

      -- The OPD visit and its outcome.
      r := random();
      v_outcome := case when r < 0.21 then 'ADMISSION_ADVISED' when r < 0.46 then 'INVESTIGATIONS' when r < 0.80 then 'MEDICINES' else 'FOLLOW_UP' end;
      tk := tk + 1;
      insert into crm.opd_visit (centre_id, person_id, appointment_id, lead_id, consultant_id, speciality_id, visit_date, token_no, status, arrived_at, vitals_at, called_at, consult_ended_at, left_at,
        outcome_id, outcome_by, outcome_at, created_at, created_by)
      values (v_centre, v_p, v_a, v_l, cons[v_ci], cons_spec[v_ci], (t_slot at time zone 'Asia/Kolkata')::date, tk, 'left', t_slot - interval '10 minutes', t_slot, t_slot + interval '20 minutes', t_slot + interval '35 minutes',
        t_slot + interval '50 minutes', (select id from crm.visit_outcome where code = v_outcome), v_demo, t_slot + interval '35 minutes', t_slot - interval '10 minutes', v_demo)
      returning id into v_v;
      update crm.lead set closed_at = t_slot + interval '35 minutes' where id = v_l;

      if v_outcome <> 'ADMISSION_ADVISED' then
        insert into crm.journey_instance (centre_id, journey_definition_id, person_id, subject_type, subject_id, stage_id, stage_entered_at, started_at, ended_at, end_code, created_at, created_by)
        values (v_centre, v_jd, v_p, 'lead', v_l, (select id from crm.stage where journey_definition_id = v_jd and code = 'VISIT_DONE'), t_slot, t_lead, t_slot + interval '35 minutes', 'converted', t_lead, v_demo);
        continue;
      end if;

      -- Admission advised: seven in ten are admitted.
      t_adv := t_slot + interval '35 minutes';
      t_adm := (((t_adv at time zone 'Asia/Kolkata')::date + 1 + floor(random() * 4)::int)::timestamp + interval '9 hours') at time zone 'Asia/Kolkata';
      v_stay := 2 + floor(random() * 5)::int;
      t_dis := t_adm + make_interval(days => v_stay, hours => 4);
      if random() < 0.7 and t_dis < (v_today::timestamp at time zone 'Asia/Kolkata') then
        insert into crm.admission_case (centre_id, person_id, opd_visit_id, lead_id, consultant_id, speciality_id, procedure_text, urgency, expected_stay_days, room_type, payer_type, decision,
          planned_admission_on, estimate_amount_paise, advised_at, closed_at, created_at, created_by)
        values (v_centre, v_p, v_v, v_l, cons[v_ci], cons_spec[v_ci], procs[v_ci][1 + floor(random() * 2)::int], 'planned', v_stay, (array['general','twin','private'])[1 + floor(random() * 3)::int], v_payer, 'date_given',
          (t_adm at time zone 'Asia/Kolkata')::date, (60000 + floor(random() * 240000)::int) * 100, t_adv, t_adm, t_adv, v_demo)
        returning id into v_k;
        insert into crm.admission (centre_id, person_id, admission_case_id, consultant_id, speciality_id, admission_type, payer_type, status, arrived_at, admitted_at, ward_accepted_at, expected_discharge_on, discharged_at, created_at, created_by)
        values (v_centre, v_p, v_k, cons[v_ci], cons_spec[v_ci], 'planned', v_payer, 'discharged', t_adm - interval '30 minutes', t_adm, t_adm + interval '40 minutes', (t_dis at time zone 'Asia/Kolkata')::date, t_dis, t_adm - interval '30 minutes', v_demo)
        returning id into v_ad;
        if v_ci <> 5 or random() < 0.3 then
          v_dur := (array[60, 90, 120, 150, 180])[1 + floor(random() * 5)::int];
          t_ot := t_adm + make_interval(days => 1, hours => floor(random() * 5)::int);
          insert into crm.ot_booking (centre_id, theatre_id, person_id, admission_id, admission_case_id, consultant_id, procedure_text, slot_start, duration_minutes, slot_end, status,
            in_at, started_at, ended_at, out_at, out_to, created_at, created_by)
          values (v_centre, theatres[case when v_ci = 3 then 1 else 2 + floor(random() * 2)::int end], v_p, v_ad, v_k, cons[v_ci], (select procedure_text from crm.admission_case where id = v_k),
            t_ot, v_dur, t_ot + make_interval(mins => v_dur), 'out', t_ot + interval '5 minutes', t_ot + interval '25 minutes', t_ot + make_interval(mins => v_dur), t_ot + make_interval(mins => v_dur + 20), 'ward', t_adm, v_demo);
        end if;
        insert into crm.journey_instance (centre_id, journey_definition_id, person_id, subject_type, subject_id, stage_id, stage_entered_at, started_at, ended_at, end_code, created_at, created_by)
        values (v_centre, v_jd, v_p, 'lead', v_l, (select id from crm.stage where journey_definition_id = v_jd and code = 'ADMITTED'), t_adm, t_lead, t_adm, 'converted', t_lead, v_demo);
      else
        insert into crm.admission_case (centre_id, person_id, opd_visit_id, lead_id, consultant_id, speciality_id, procedure_text, urgency, payer_type, decision, estimate_amount_paise, advised_at, closed_at,
          lost_reason_id, created_at, created_by)
        values (v_centre, v_p, v_v, v_l, cons[v_ci], cons_spec[v_ci], procs[v_ci][1 + floor(random() * 2)::int], 'planned', v_payer, 'declined', (60000 + floor(random() * 240000)::int) * 100, t_adv,
          least(t_adv + interval '4 days', now() - interval '1 hour'),
          (select id from crm.lost_reason where code = any (array['CASE_COST','CASE_OTHER_HOSPITAL','CASE_SECOND_OPINION','CASE_INSURANCE','CASE_FAMILY']) order by random() limit 1), t_adv, v_demo);
        insert into crm.journey_instance (centre_id, journey_definition_id, person_id, subject_type, subject_id, stage_id, stage_entered_at, started_at, ended_at, end_code, created_at, created_by)
        values (v_centre, v_jd, v_p, 'lead', v_l, (select id from crm.stage where journey_definition_id = v_jd and code = 'ADMISSION_ADVISED'), t_adv, t_lead, t_adv, 'lost', t_lead, v_demo);
      end if;
    end loop;

    -- Follow-up and walk-in OPD visits from earlier patients.
    if array_length(persons, 1) > 20 and extract(isodow from d) <> 7 then
      for i in 1 .. 2 + floor(random() * 4)::int loop
        v_p := persons[1 + floor(random() * (array_length(persons, 1) - 1))::int];
        v_ci := 1 + floor(random() * 5)::int;
        t_slot := ((d)::timestamp + make_interval(hours => 10 + floor(random() * 7)::int, mins => floor(random() * 60)::int)) at time zone 'Asia/Kolkata';
        tk := tk + 1;
        insert into crm.opd_visit (centre_id, person_id, consultant_id, speciality_id, visit_date, token_no, is_walk_in, status, arrived_at, consult_ended_at, left_at, outcome_id, outcome_by, outcome_at, created_at, created_by)
        values (v_centre, v_p, cons[v_ci], cons_spec[v_ci], d, tk, true, 'left', t_slot, t_slot + interval '25 minutes', t_slot + interval '40 minutes',
          (select id from crm.visit_outcome where code = any (array['MEDICINES','FOLLOW_UP','INVESTIGATIONS']) order by random() limit 1), v_demo, t_slot + interval '25 minutes', t_slot, v_demo);
      end loop;
    end if;
  end loop;
end $$;

-- Emergency and direct admissions (about one a day) for patients already in the history, with theatre for half of them.
do $$
declare
  v_demo uuid := (select id from crm.staff where mobile = '+919000000090');
  v_centre uuid := 'a7a61b81-4fb0-433b-a3d9-7b892ef5a5ea';
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  cons uuid[]; cons_spec uuid[]; theatres uuid[]; d date; v_p uuid; v_ci int; v_ad uuid; t_adm timestamptz; t_dis timestamptz; t_ot timestamptz; v_dur int; v_payer text;
  procs text[] := array['Fracture fixation','Emergency caesarean section','Primary angioplasty','Emergency appendicectomy','Head injury observation'];
begin
  perform setseed(0.777);
  select array_agg(c.id order by c.full_name), array_agg(c.speciality_id order by c.full_name) into cons, cons_spec
  from crm.consultant c where c.centre_id = v_centre and c.deleted_at is null and c.full_name like '%(demo)';
  select array_agg(id order by code) into theatres from crm.theatre where centre_id = v_centre and deleted_at is null;
  for d in select generate_series(v_today - 89, v_today - 3, interval '1 day')::date loop
    continue when random() > 0.85;
    select id into v_p from crm.person where created_by = v_demo and centre_id = v_centre and deleted_at is null and created_at < d::timestamp order by random() limit 1;
    continue when v_p is null;
    v_ci := 1 + floor(random() * 5)::int;
    v_payer := (array['cash','insurance','insurance','pmjay','pmjay','corporate'])[1 + floor(random() * 6)::int];
    t_adm := (d::timestamp + make_interval(hours => floor(random() * 24)::int)) at time zone 'Asia/Kolkata';
    t_dis := t_adm + make_interval(days => 1 + floor(random() * 6)::int, hours => 6);
    continue when t_dis >= (v_today::timestamp at time zone 'Asia/Kolkata');
    insert into crm.admission (centre_id, person_id, consultant_id, speciality_id, admission_type, payer_type, status, arrived_at, admitted_at, ward_accepted_at, expected_discharge_on, discharged_at, created_at, created_by)
    values (v_centre, v_p, cons[v_ci], cons_spec[v_ci], case when random() < 0.7 then 'emergency' else 'direct' end, v_payer, 'discharged', t_adm - interval '40 minutes', t_adm, t_adm + interval '30 minutes',
      (t_dis at time zone 'Asia/Kolkata')::date, t_dis, t_adm - interval '40 minutes', v_demo) returning id into v_ad;
    if random() < 0.5 then
      v_dur := (array[45, 60, 90, 120])[1 + floor(random() * 4)::int];
      t_ot := t_adm + interval '3 hours';
      insert into crm.ot_booking (centre_id, theatre_id, person_id, admission_id, consultant_id, procedure_text, slot_start, duration_minutes, slot_end, status, is_emergency,
        in_at, started_at, ended_at, out_at, out_to, created_at, created_by)
      values (v_centre, theatres[case when v_ci = 3 then 1 else 2 + floor(random() * 2)::int end], v_p, v_ad, cons[v_ci], procs[v_ci], t_ot, v_dur, t_ot + make_interval(mins => v_dur), 'out', true,
        t_ot + interval '5 minutes', t_ot + interval '20 minutes', t_ot + make_interval(mins => v_dur), t_ot + make_interval(mins => v_dur + 20), 'ward', t_adm, v_demo);
    end if;
  end loop;
end $$;

-- Every patient who leaves gets a going-home record (crm.discharge_case); the reports count from it. The same for the made-up stays above.
insert into crm.discharge_case (centre_id, admission_id, person_id, discharge_type, payer_group, status, planned_on, fit_at, left_at, target_minutes, created_at, created_by)
select a.centre_id, a.id, a.person_id, 'routine', case when a.payer_type = 'cash' then 'cash' else 'cashless' end, 'left', (a.discharged_at at time zone 'Asia/Kolkata')::date,
  greatest(a.admitted_at, a.discharged_at - make_interval(mins => (case when a.payer_type = 'cash' then 70 else 130 end) + abs(hashtext(a.id::text)) % 140)), a.discharged_at, case when a.payer_type = 'cash' then 120 else 240 end,
  greatest(a.admitted_at, a.discharged_at - interval '20 hours'), a.created_by
from crm.admission a join crm.staff s on s.id = a.created_by and s.mobile = '+919000000090'
where a.discharged_at is not null and a.status = 'discharged' and a.deleted_at is null and not exists (select 1 from crm.discharge_case x where x.admission_id = a.id);
