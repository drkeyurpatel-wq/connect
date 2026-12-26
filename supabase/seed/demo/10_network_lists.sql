-- Demo data at network scale, part 10: everything beside the main line. Day-care chairs with chemotherapy, dialysis and infusions; health checks; doctors who
-- have just joined; loyalty cards; referring doctors and companies; WhatsApp; package prices; grievances, reviews and feedback; visitor passes; health camps;
-- care at home and second opinions. Uses the made-up patients of 06 to 08. Every row is created_by the demo staff record, so 99_remove.sql takes it away with
-- the rest. Can be run again: what exists stays, only what is missing is added.

-- 0. The made-up patients and the made-up staff, in an order of their own, so that every list gets different people.
create or replace function crm_private.demo_list_people() returns table (id uuid, centre_id uuid, full_name text, gender text, n bigint) language sql stable set search_path = '' as $$
  select p.id, p.centre_id, p.full_name, p.gender, row_number() over (order by md5(p.id::text)) from crm.person p
  where p.created_by = (select s.id from crm.staff s where s.mobile = '+919000000090') and p.deleted_at is null and p.merged_into_id is null and p.died_on is null and not p.is_training
$$;
create or replace function crm_private.demo_list_staff(p_n bigint) returns uuid language sql stable set search_path = '' as $$
  select x.id from (select s.id, row_number() over (order by md5(s.id::text)) - 1 as n, count(*) over () as c from crm.staff s where s.deleted_at is null and s.created_by = (select d.id from crm.staff d where d.mobile = '+919000000090')) x where x.n = p_n % greatest(x.c, 1)
$$;
revoke execute on function crm_private.demo_list_people(), crm_private.demo_list_staff(bigint) from public, anon, authenticated;

-- 1. Companies with a contract, and doctors who send patients.
do $$
declare v_demo uuid := (select id from crm.staff where mobile = '+919000000090'); v_today date := crm_private.today_ist();
begin
  if v_demo is null then raise exception 'Run 01_people_and_places.sql first'; end if;
  if (select count(*) from crm.corporate_account where created_by = v_demo) < 40 then
    insert into crm.corporate_account (centre_id, kind, name, contact_name, employee_count, credit_days, owner_staff_id, created_by)
      select c.id, 'corporate', (array['Sardar Textiles', 'Gujarat Chemicals', 'Vastral Auto Parts', 'Modasa Dairy Union', 'Himmat Ceramics', 'Palan Agro', 'Narmada Pharma', 'Sabar Steel', 'Kankaria Motors', 'Shree Logistics'])[1 + g % 10] || (array['', ' Unit 2', ' Unit 3', ' Offices', ' Plant', ' Depot'])[1 + g / 10] || ' (demo)', 'HR manager', 100 + g * 37, 30, crm_private.demo_list_staff(g), v_demo
      from generate_series(1, 59) g join lateral (select id from crm.centre where deleted_at is null and active order by display_order offset g % 6 limit 1) c on true;
    insert into crm.corporate_contract (centre_id, corporate_account_id, title, starts_on, ends_on, created_by)
      select a.centre_id, a.id, 'Rate contract', v_today - 300, v_today - 15 + ((row_number() over (order by md5(a.id::text))) * 7 % 400)::int, v_demo from crm.corporate_account a where a.created_by = v_demo;
  end if;
  if (select count(*) from crm.referrer where created_by = v_demo) < 300 then
    insert into crm.referrer (centre_id, kind, full_name, clinic_name, speciality_text, area, city, mobile, tier, owner_staff_id, created_at, created_by)
      select p.centre_id, case when p.n % 7 = 0 then 'clinic' when p.n % 11 = 0 then 'hospital' else 'doctor' end, 'Dr ' || split_part(p.full_name, ' ', 1) || ' ' || split_part(q.full_name, ' ', 2) || ' (demo)', (array['Sai Clinic', 'Shree Hospital', 'Care Clinic', 'Aarogya Clinic', 'Navjivan Hospital', 'Family Clinic', 'City Nursing Home'])[1 + p.n % 7],
        (array['General practice', 'Paediatrics', 'Gynaecology', 'Orthopaedics', 'Physician', 'ENT'])[1 + p.n % 6], (array['Bopal', 'Ghuma', 'Thaltej', 'Naroda', 'Nikol', 'Sector 21', 'Bayad', 'Idar', 'Deesa', 'Prantij'])[1 + p.n % 10], null, '+919' || lpad((100000000 + p.n * 7717)::text, 9, '0'),
        (array['A', 'B', 'B', 'C', 'C'])[1 + p.n % 5], crm_private.demo_list_staff(p.n), now() - make_interval(days => (p.n % 600)::int), v_demo
      from crm_private.demo_list_people() p join crm_private.demo_list_people() q on q.n = p.n + 1500 where p.n <= 640;
    insert into crm.referrer_visit (centre_id, referrer_id, visited_by, visited_at, notes, next_visit_on, created_by)
      select r.centre_id, r.id, r.owner_staff_id, now() - make_interval(days => (r.k * 13 % 100)::int, hours => (r.k % 7)::int), (array['Met at the clinic', 'Told about the joint replacement day', 'Asked for the discharge summary of the patient', 'Wants a talk for the doctors of the area'])[1 + r.k % 4], v_today + (r.k * 11 % 60)::int - 12, v_demo
      from (select x.*, row_number() over (order by md5(x.id::text)) as k from crm.referrer x where x.created_by = v_demo and x.tier <> 'C') r;
    insert into crm.referral (centre_id, referrer_id, person_id, referred_on, created_by)
      select r.centre_id, r.id, p.id, v_today - (p.n * 7 % 240)::int, v_demo from crm_private.demo_list_people() p
        join lateral (select x.id, x.centre_id from crm.referrer x where x.created_by = v_demo and x.centre_id = p.centre_id order by md5(x.id::text || (p.n * p.n % 60)::text) limit 1) r on true where p.n between 1 and 2200;
  end if;
end $$;

-- 2. Day-care: chairs, and courses that began before today and go on after it.
do $$
declare v_demo uuid := (select id from crm.staff where mobile = '+919000000090'); v_today date := crm_private.today_ist(); c record; h record; d date; k int; v_from timestamptz; v_min int; v_st text; v_person uuid; v_people uuid[]; v_doc uuid; v_i int := 0; v_series uuid; v_no int; v_of int; v_what text; v_id uuid; v_hours time[] := array['08:00', '10:30', '13:00', '15:30']::time[]; v_seen jsonb := '{}'; v_key text; e int; w int;
begin
  if v_demo is null then raise exception 'Run 01_people_and_places.sql first'; end if;
  for c in select ce.id, ce.name, x.n, x.busy from (values ('SHILAJ', 8, 0.86), ('VASTRAL', 5, 0.8), ('GANDHINAGAR', 5, 0.72), ('HIMMATNAGAR', 4, 0.7), ('MODASA', 3, 0.6), ('PALANPUR', 3, 0.62)) x(code, n, busy) join crm.centre ce on ce.code = x.code loop
    insert into crm.daycare_chair (centre_id, code, name, kind, active, display_order, created_by)
      select c.id, 'DC' || g, case when g % 8 in (0, 1, 2) then 'Chemo chair ' when g % 8 in (3, 4) then 'Dialysis ' when g % 8 = 5 then 'Transfusion chair ' else 'Infusion chair ' end || g,
        case when g % 8 in (0, 1, 2) then 'chemo' when g % 8 in (3, 4) then 'dialysis' when g % 8 = 5 then 'transfusion' else 'infusion' end, true, g, v_demo
      from generate_series(1, c.n) g where not exists (select 1 from crm.daycare_chair y where y.centre_id = c.id and y.code = 'DC' || g);
    if (select count(*) from crm.daycare_session s where s.centre_id = c.id and s.created_by = v_demo) > 50 then continue; end if; -- loaded already
    select array_agg(p.id order by md5(p.id::text || 'chair')) into v_people from crm.person p where p.centre_id = c.id and p.created_by = v_demo and p.deleted_at is null and p.merged_into_id is null and p.died_on is null and not p.is_training and p.date_of_birth < v_today - interval '25 years';
    if coalesce(array_length(v_people, 1), 0) < 50 then continue; end if;
    for h in select ch.* from crm.daycare_chair ch where ch.centre_id = c.id and ch.created_by = v_demo and ch.deleted_at is null and ch.active order by ch.display_order loop
      select co.id into v_doc from crm.consultant co join crm.speciality sp on sp.id = co.speciality_id where co.centre_id = c.id and co.active and co.deleted_at is null
        order by (sp.code = any (case h.kind when 'chemo' then array['oncology', 'surgical_oncology'] when 'dialysis' then array['nephrology'] else array['internal_medicine', 'gastroenterology'] end)) desc, md5(co.id::text) limit 1;
      for d in select x::date from generate_series(v_today - 42, v_today + 24, interval '1 day') x where extract(isodow from x) < 7 loop
        for k in 1 .. 4 loop
          if random() > (c.busy * case when d > v_today + 7 then 0.7 when k = 4 then 0.7 else 1 end) then continue; end if;
          e := (d - date '2026-01-05') + (h.display_order * 35 + k * 21) % 126; -- courses do not all begin in the same week
          -- A course keeps its chair and its hour: chemotherapy every three weeks, dialysis every second day, the rest comes once.
          v_key := h.id || ':' || k || ':' || case h.kind when 'chemo' then (e % 21)::text || ':' || (e / 126)::text when 'dialysis' then ((extract(isodow from d)::int) % 2)::text || ':' || (e / 28)::text else d::text end;
          if v_seen ? v_key then v_series := (v_seen -> v_key ->> 's')::uuid; v_person := (v_seen -> v_key ->> 'p')::uuid; w := (v_seen -> v_key ->> 'i')::int;
          else v_i := v_i + 1; v_series := gen_random_uuid(); v_person := v_people[1 + v_i % array_length(v_people, 1)]; w := v_i; v_seen := v_seen || jsonb_build_object(v_key, jsonb_build_object('s', v_series, 'p', v_person, 'i', v_i)); end if;
          v_of := case h.kind when 'chemo' then 6 when 'dialysis' then 12 else 1 end; v_no := case h.kind when 'chemo' then 1 + (e % 126) / 21 when 'dialysis' then 1 + (e % 28) * 12 / 28 else 1 end;
          v_what := case h.kind when 'chemo' then (array['Chemotherapy, FOLFOX', 'Chemotherapy, paclitaxel', 'Chemotherapy, AC', 'Chemotherapy, gemcitabine'])[1 + w % 4] when 'dialysis' then 'Dialysis' when 'transfusion' then (array['Blood transfusion, 2 units', 'Platelets'])[1 + w % 2] else (array['Iron infusion', 'Zoledronic acid', 'Immunoglobulin', 'Antibiotic, IV'])[1 + w % 4] end;
          v_min := case h.kind when 'infusion' then 75 when 'transfusion' then 120 when 'dialysis' then 135 else 140 end;
          v_from := (d + v_hours[k]) at time zone 'Asia/Kolkata';
          v_st := case when d < v_today then case when random() < 0.055 then 'no_show' when random() < 0.05 then 'cancelled' else 'done' end
                       when d > v_today then 'booked' when v_from + make_interval(mins => v_min) < now() then case when random() < 0.06 then 'no_show' else 'done' end
                       when v_from < now() - interval '20 minutes' then case when random() < 0.12 then 'booked' when random() < 0.12 then 'arrived' else 'in_chair' end when v_from < now() + interval '25 minutes' then 'arrived' else 'booked' end;
          insert into crm.daycare_session (centre_id, chair_id, person_id, consultant_id, series_id, cycle_no, cycles_total, purpose, starts_at, ends_at, status, arrived_at, started_at, ended_at, confirmed_at, note, created_at, created_by)
          values (c.id, h.id, v_person, v_doc, v_series, v_no, v_of, v_what, v_from, v_from + make_interval(mins => v_min), v_st, case when v_st in ('arrived', 'in_chair', 'done') then least(now(), v_from - interval '12 minutes' + random() * interval '20 minutes') end,
            case when v_st in ('in_chair', 'done') then least(now(), v_from + random() * interval '15 minutes') end, case when v_st = 'done' then least(now(), v_from + make_interval(mins => v_min) + random() * interval '12 minutes') end,
            case when d <= v_today + 1 and random() < 0.75 then v_from - interval '22 hours' end, case when v_i % 19 = 0 then 'Needs a wheelchair from the gate' when v_i % 23 = 0 then 'Difficult vein, ask the senior nurse' end, least(now(), v_from - interval '9 days'), v_demo) returning id into v_id;
          if v_st = 'no_show' and d >= v_today - 6 and random() < 0.7 then perform crm_private.new_task('DAYCARE_MISSED', c.id, v_person, 'daycare_session', v_id, 'Missed a day-care session: ' || v_what || case when v_of > 1 then ', ' || v_no || ' of ' || v_of else '' end); end if;
        end loop;
      end loop;
    end loop;
  end loop;
end $$;

-- 3. Health checks: every working day at every hospital, some paid by a company.
do $$
declare v_demo uuid := (select id from crm.staff where mobile = '+919000000090'); v_today date := crm_private.today_ist(); c record; d date; k int; v_n int; v_people uuid[]; v_i int := 0; v_st text; v_from timestamptz; pl crm.health_plan; v_person uuid; v_id uuid; v_corp uuid;
begin
  for c in select ce.id, x.n from (values ('SHILAJ', 14), ('VASTRAL', 7), ('GANDHINAGAR', 8), ('HIMMATNAGAR', 5), ('MODASA', 4), ('PALANPUR', 4)) x(code, n) join crm.centre ce on ce.code = x.code loop
    if (select count(*) from crm.health_check y where y.centre_id = c.id and y.created_by = v_demo) > 40 then continue; end if;
    select array_agg(p.id order by md5(p.id::text || 'check')) into v_people from crm.person p where p.centre_id = c.id and p.created_by = v_demo and p.deleted_at is null and p.merged_into_id is null and p.died_on is null and not p.is_training and p.gender in ('male', 'female') and p.date_of_birth < v_today - interval '25 years';
    if coalesce(array_length(v_people, 1), 0) < 50 then continue; end if;
    for d in select x::date from generate_series(v_today - 45, v_today + 12, interval '1 day') x where extract(isodow from x) < 7 union all select x::date from generate_series(v_today - 339, v_today - 334, interval '1 day') x where extract(isodow from x) < 7 loop
      v_n := greatest(1, round(c.n * (0.6 + random() * 0.7) * case when d > v_today + 5 then 0.4 else 1 end))::int;
      for k in 1 .. v_n loop
        v_i := v_i + 1; v_person := v_people[1 + v_i % array_length(v_people, 1)];
        select y.* into pl from crm.health_plan y join crm.person p on p.id = v_person where y.active and y.deleted_at is null and (y.for_gender = 'any' or y.for_gender = p.gender) and p.date_of_birth < v_today - make_interval(years => y.min_age) order by md5(y.code || v_i) limit 1;
        select a.id into v_corp from crm.corporate_account a where a.centre_id = c.id and a.deleted_at is null and random() < 0.3 order by md5(a.id::text || v_i) limit 1;
        v_from := (d + time '07:30' + make_interval(mins => 15 * (k % 14))) at time zone 'Asia/Kolkata';
        v_st := case when d > v_today then 'booked' when d < v_today - 4 then case when random() < 0.07 then 'no_show' else 'done' end when d < v_today then case when random() < 0.08 then 'no_show' when random() < 0.22 then 'tests_done' when random() < 0.12 then 'reviewed' else 'done' end
                     when now() > v_from + interval '4 hours' then case when random() < 0.5 then 'tests_done' when random() < 0.4 then 'reviewed' else 'done' end when now() > v_from + interval '10 minutes' then case when random() < 0.12 then 'booked' when now() > v_from + interval '150 minutes' and random() < 0.6 then 'tests_done' else 'arrived' end else 'booked' end;
        insert into crm.health_check (centre_id, person_id, plan_id, plan_name, price_paise, corporate_account_id, booked_for, arrive_at, status, confirmed_at, arrived_at, tests_done_at, reviewed_at, done_at, created_at, created_by)
        values (c.id, v_person, pl.id, pl.name, pl.price_paise, v_corp, d, (v_from at time zone 'Asia/Kolkata')::time, v_st, case when d <= v_today + 1 and random() < 0.8 then v_from - interval '20 hours' end,
          case when v_st in ('arrived', 'tests_done', 'reviewed', 'done') then least(now(), v_from + random() * interval '18 minutes') end, case when v_st in ('tests_done', 'reviewed', 'done') then least(now(), v_from + interval '130 minutes' + random() * interval '50 minutes') end,
          case when v_st in ('reviewed', 'done') then least(now(), v_from + interval '5 hours') end, case when v_st = 'done' then least(now(), v_from + interval '27 hours') end, least(now(), v_from - interval '5 days'), v_demo) returning id into v_id;
        if v_st = 'no_show' and d >= v_today - 5 and random() < 0.8 then perform crm_private.new_task('HC_MISSED', c.id, v_person, 'health_check', v_id, 'Did not come for the health check: ' || pl.name); end if;
        if v_st = 'tests_done' then perform crm_private.new_task('HC_REPORT', c.id, v_person, 'health_check', v_id); end if;
        if d < v_today - 334 and v_st = 'done' and random() < 0.35 then perform crm_private.new_task('HC_REPEAT', c.id, v_person, 'health_check', v_id); end if;
      end loop;
    end loop;
  end loop;
end $$;

-- 4. Doctors who joined lately: what has to be done for them, and what is done.
do $$
declare v_demo uuid := (select id from crm.staff where mobile = '+919000000090'); v_today date := crm_private.today_ist(); r record; v_id uuid; s record;
begin
  perform set_config('request.jwt.claims', json_build_object('sub', (select auth_user_id from crm.staff where id = v_demo), 'role', 'authenticated')::text, true);
  for r in select x.id, x.k from (select co.id, row_number() over (order by md5(co.id::text || 'joined')) as k from crm.consultant co where co.created_by = v_demo and co.active and co.deleted_at is null and co.centre_id = (select id from crm.centre where code = 'SHILAJ') and not exists (select 1 from crm.consultant_launch l where l.consultant_id = co.id)) x where x.k <= 4
             and (select count(*) from crm.consultant_launch) < 4 loop
    v_id := crm_private.launch_start(r.id, v_today - (array[4, 19, 47, 88])[r.k], null);
    for s in select st.id from crm.launch_step st where st.launch_id = v_id and st.deleted_at is null and st.due_on < v_today - 2 and random() < 0.85 loop perform crm_private.launch_step_set(s.id, true, null); end loop;
  end loop;
end $$;

-- 5. Loyalty cards, with the bills they were used for.
do $$
declare v_demo uuid := (select id from crm.staff where mobile = '+919000000090'); v_today date := crm_private.today_ist();
begin
  if (select count(*) from crm.loyalty_card where created_by = v_demo) > 100 then return; end if;
  insert into crm.loyalty_card (centre_id, card_no, holder_person_id, tier_id, bought_tier_id, status, starts_on, ends_on, created_by)
    select p.centre_id, 'H1C-9' || lpad(p.n::text, 5, '0'), p.id, t.id, t.id, case when p.n % 9 = 0 then 'expired' else 'active' end, v_today - (p.n * 7 % 340)::int - case when p.n % 9 = 0 then 380 else 0 end, v_today - (p.n * 7 % 340)::int - case when p.n % 9 = 0 then 380 else 0 end + 365, v_demo
    from crm_private.demo_list_people() p join lateral (select y.id from crm.loyalty_tier y where y.deleted_at is null order by y.rank offset (case when p.n % 10 < 6 then 0 when p.n % 10 < 9 then 1 else 2 end) limit 1) t on true
    where p.n <= 1900 and not exists (select 1 from crm.loyalty_card k where k.holder_person_id = p.id);
  insert into crm.loyalty_member (centre_id, card_id, person_id, created_by) select k.centre_id, k.id, k.holder_person_id, v_demo from crm.loyalty_card k where k.created_by = v_demo and not exists (select 1 from crm.loyalty_member m where m.card_id = k.id and m.person_id = k.holder_person_id);
  insert into crm.loyalty_ledger (centre_id, card_id, person_id, kind, area, amount_paise, discount_paise, payable_paise, points_earned, created_at, created_by)
    select k.centre_id, k.id, k.holder_person_id, 'bill', (array['opd', 'diagnostics', 'pharmacy', 'inpatient'])[1 + (abs(hashtext(k.id::text)) + g) % 4], x.a, x.a / 10, x.a - x.a / 10, (x.a / 10000)::int, now() - make_interval(days => (abs(hashtext(k.id::text || g)) % 200)), v_demo
    from crm.loyalty_card k cross join generate_series(1, 2) g cross join lateral (select (400 + abs(hashtext(k.card_no || g)) % 5200)::bigint * 100 as a) x where k.created_by = v_demo and k.card_no like 'H1C-9%';
end $$;

-- 6. WhatsApp, with the last words of each talk.
do $$
declare v_demo uuid := (select id from crm.staff where mobile = '+919000000090');
begin
  if (select count(*) from crm.conversation where created_by = v_demo) > 100 then return; end if;
  insert into crm.conversation (centre_id, person_id, channel, status, assigned_staff_id, last_inbound_at, last_message_at, last_preview, unread_count, created_by)
    select p.centre_id, p.id, 'whatsapp', case when p.n % 3 = 0 then 'closed' else 'open' end, case when p.n % 4 = 0 then null else crm_private.demo_list_staff(p.n) end, x.at, x.at,
      (array['Is the doctor there tomorrow?', 'What will the operation cost?', 'I will come at 11', 'Please send my report', 'Thank you', 'Can I change my appointment to Monday?', 'My father has fever after the operation'])[1 + p.n % 7], case when p.n % 5 = 0 and p.n % 3 <> 0 then 1 + (p.n % 4)::int else 0 end, v_demo
    from crm_private.demo_list_people() p cross join lateral (select now() - make_interval(mins => (p.n * 37 % 26000)::int) as at) x where p.n between 1 and 1300 and not exists (select 1 from crm.conversation v where v.person_id = p.id);
  insert into crm.whatsapp_message (centre_id, conversation_id, person_id, direction, body, status, sent_at, created_at, created_by)
    select c.centre_id, c.id, c.person_id, m.d, m.b, case m.d when 'in' then 'received' else 'read' end, c.last_message_at - m.ago, c.last_message_at - m.ago, v_demo from crm.conversation c
      cross join lateral (values ('in', 'Hello, I was at the hospital last week.', interval '3 hours'), ('out', 'Hello, this is Health1. How can we help you?', interval '170 minutes'), ('in', c.last_preview, interval '0')) m(d, b, ago) where c.created_by = v_demo;
end $$;

-- 7. Package prices for every hospital, kind of room and payer.
do $$
declare v_demo uuid := (select id from crm.staff where mobile = '+919000000090');
begin
  if (select count(*) from crm.tariff_package where created_by = v_demo) > 200 then return; end if;
  insert into crm.procedure (code, name, speciality_id, expected_stay_days, active, created_by)
    select 'DEMO-P' || g, x.name, (select y.id from crm.speciality y where y.code = x.spec and y.deleted_at is null limit 1), x.stay, true, v_demo from (values (1, 'Total knee replacement, one side', 'joint_replacement', 4), (2, 'Total knee replacement, both sides', 'joint_replacement', 6), (3, 'Total hip replacement', 'joint_replacement', 5), (4, 'Knee arthroscopy', 'orthopedics', 1),
      (5, 'Angiography', 'cardiology', 1), (6, 'Angioplasty, one stent', 'cardiology', 2), (7, 'Angioplasty, two stents', 'cardiology', 3), (8, 'Pacemaker', 'cardiology', 3), (9, 'Hernia repair, keyhole', 'general_surgery', 1), (10, 'Gall bladder removal, keyhole', 'general_surgery', 2), (11, 'Appendix removal, keyhole', 'general_surgery', 2), (12, 'Piles operation', 'general_surgery', 1),
      (13, 'Normal delivery', 'gynecology', 2), (14, 'Caesarean section', 'gynecology', 3), (15, 'Hysterectomy, keyhole', 'gynecology', 3), (16, 'Fibroid removal', 'gynecology', 2), (17, 'Kidney stone, ureteroscopy', 'urology', 1), (18, 'Kidney stone, PCNL', 'urology', 3), (19, 'Prostate, TURP', 'urology', 3), (20, 'Spine decompression', 'spine_surgery', 3),
      (21, 'Spine fusion, one level', 'spine_surgery', 5), (22, 'Brain tumour operation', 'neurosurgery', 7), (23, 'Cataract, one eye', 'ophthalmology', 0), (24, 'Tonsils', 'ent', 1), (25, 'Sinus operation, endoscopic', 'ent', 1), (26, 'Thyroid operation', 'surgical_oncology', 2), (27, 'Breast cancer operation', 'surgical_oncology', 3), (28, 'Colon operation', 'gi_surgery', 6)) x(g, name, spec, stay)
    where not exists (select 1 from crm.procedure y where y.code = 'DEMO-P' || x.g);
  insert into crm.tariff_package (centre_id, procedure_id, name, room_type, payer_type, amount_paise, stay_days, inclusions, created_by)
    select c.id, r.id, r.name, k.room, y.pay, round(((22000 + abs(hashtext(r.code)) % 260000) * k.f * y.f * (0.92 + (abs(hashtext(c.id::text)) % 12) / 100.0)) / 500) * 500 * 100, r.expected_stay_days, 'Room, theatre, surgeon, nursing and usual medicines', v_demo
    from crm.procedure r cross join crm.centre c cross join (values ('General', 1.0), ('Twin sharing', 1.22), ('Private', 1.5), ('Deluxe', 1.9)) k(room, f) cross join (values ('cash', 1.0), ('insurance', 1.08), ('pmjay', 0.6)) y(pay, f) where r.created_by = v_demo and r.code like 'DEMO-P%' and c.deleted_at is null and c.active and (y.pay <> 'pmjay' or k.room = 'General');
end $$;

-- 8. Grievances and reviews.
do $$
declare v_demo uuid := (select id from crm.staff where mobile = '+919000000090');
begin
  if (select count(*) from crm.grievance where created_by = v_demo) < 100 then
    insert into crm.grievance (centre_id, ref_no, person_id, channel, category, severity, detail, status, received_at, acknowledged_at, owner_staff_id, target_at, root_cause, corrective_action, resolved_at, complainant_informed, complainant_satisfied, created_by)
      select p.centre_id, 'GRV-D-' || lpad(p.n::text, 5, '0'), p.id, (array['desk', 'phone', 'ward', 'whatsapp', 'feedback'])[1 + p.n % 5], x.kind, x.sev, x.txt, x.st, x.at, case when x.st <> 'open' then x.at + make_interval(hours => 1 + (p.n % 26)::int) end, crm_private.demo_list_staff(p.n), x.at + case x.sev when 'critical' then interval '2 days' when 'major' then interval '7 days' else interval '3 days' end,
        case when x.st in ('resolved', 'closed') then 'Nobody told the family what comes next' end, case when x.st in ('resolved', 'closed') then 'The desk now tells every family at 11 am and 5 pm' end, case when x.st in ('resolved', 'closed') then x.at + make_interval(days => 1 + (p.n % 5)::int) end, x.st in ('resolved', 'closed') and p.n % 4 <> 0, case when x.st in ('resolved', 'closed') then (array['yes', 'yes', 'no', 'not_known'])[1 + p.n % 4] end, v_demo
      from crm_private.demo_list_people() p cross join lateral (select (array['billing', 'waiting', 'nursing', 'cleanliness', 'doctor', 'food', 'behaviour'])[1 + p.n % 7] as kind, case when p.n % 29 = 0 then 'critical' when p.n % 6 = 0 then 'major' else 'minor' end as sev,
          (array['The bill was not explained to us', 'Waited two hours for the doctor', 'The call bell was not answered at night', 'The bathroom was not clean', 'The doctor did not explain the report', 'The food came cold', 'The guard spoke rudely to my mother'])[1 + p.n % 7] as txt,
          now() - make_interval(days => (p.n * 3 % 170)::int, hours => 3) as at, case when p.n * 3 % 170 < 4 then (array['open', 'acknowledged', 'investigating'])[1 + p.n % 3] when p.n * 3 % 170 < 9 then (array['investigating', 'resolved', 'closed'])[1 + p.n % 3] else 'closed' end as st) x where p.n between 2300 and 2720;
  end if;
  if (select count(*) from crm.review where created_by = v_demo) < 100 then
    insert into crm.review (centre_id, consultant_id, platform, rating, reviewer_name, review_text, reviewed_on, replied_at, created_by)
      select p.centre_id, k.id, (array['google', 'google', 'google', 'practo', 'justdial'])[1 + p.n % 5], case when p.n % 9 = 0 then 1 + (p.n % 3)::int else 4 + (p.n % 2)::int end, p.full_name, case when p.n % 9 = 0 then (array['Long wait at the billing desk', 'Parking is a problem', 'Nobody told us when the doctor comes'])[1 + p.n % 3] else (array['Good care and clean rooms', 'The doctor explained everything', 'The staff was very kind'])[1 + p.n % 3] end,
        crm_private.today_ist() - (p.n * 5 % 300)::int, case when p.n % 7 <> 0 then now() - make_interval(days => (p.n * 5 % 300)::int) end, v_demo
      from crm_private.demo_list_people() p join lateral (select y.id from crm.consultant y where y.centre_id = p.centre_id and y.active and y.deleted_at is null order by md5(y.id::text || p.n) limit 1) k on true where p.n between 2800 and 3400;
  end if;
end $$;

-- 9. The gate: attendants and visitors of the patients in bed.
do $$
declare v_demo uuid := (select id from crm.staff where mobile = '+919000000090');
begin
  if (select count(*) from crm.visitor_pass where created_by = v_demo) > 40 then return; end if;
  insert into crm.visitor_pass (centre_id, admission_id, person_id, kind, name, relation, token_hash, short_code, expires_at, inside, last_in_at, created_by)
    select a.centre_id, a.id, a.person_id, case when g = 1 then 'attendant' else 'visitor' end, (array['Ramesh', 'Kavita', 'Nilesh', 'Asha', 'Bharat', 'Hina'])[1 + (abs(hashtext(a.id::text)) + g) % 6] || ' ' || split_part(p.full_name, ' ', 2), (array['Son', 'Wife', 'Brother', 'Daughter'])[1 + (abs(hashtext(a.id::text)) + g) % 4],
      md5(a.id::text || g || 'demo pass') || md5(a.id::text || g), translate(upper(substr(md5(a.id::text || g || 'c'), 1, 8)), '01', 'XY'), now() + interval '5 days', g = 1 or abs(hashtext(a.id::text)) % 3 = 0, now() - make_interval(mins => 20 + abs(hashtext(a.id::text || g)) % 300), v_demo
    from crm.admission a join crm.person p on p.id = a.person_id cross join generate_series(1, 2) g where a.status = 'admitted' and a.deleted_at is null and p.created_by = v_demo;
  insert into crm.visitor_scan (centre_id, pass_id, direction, result, created_at) select v.centre_id, v.id, case when g = 2 then 'out' else 'in' end, case when g = 3 and abs(hashtext(v.id::text)) % 6 = 0 then 'outside_hours' when g = 2 then 'out' else 'ok' end, v.last_in_at - make_interval(mins => (3 - g) * 25)
    from crm.visitor_pass v cross join generate_series(1, 3) g where v.created_by = v_demo;
end $$;

-- 10. Health camps, care at home and second opinions.
do $$
declare v_demo uuid := (select id from crm.staff where mobile = '+919000000090'); v_today date := crm_private.today_ist();
begin
  if (select count(*) from crm.campaign where created_by = v_demo and kind = 'camp') < 20 then
    insert into crm.campaign (centre_id, source_id, code, name, starts_on, active, kind, short_code, created_by)
      select c.id, (select y.id from crm.source y where y.deleted_at is null order by (y.code ilike '%camp%') desc, y.code limit 1), 'DEMO-CAMP-' || g, (array['Knee and joint', 'Heart', 'Women''s health', 'Diabetes', 'Bone density'])[1 + g % 5] || ' camp, ' || (array['Bopal', 'Bayad', 'Idar', 'Deesa', 'Prantij', 'Sector 7'])[1 + g % 6] || ' (demo)', v_today - g * 6, g < 4, 'camp', 'democ' || lpad(g::text, 4, '0'), v_demo
      from generate_series(1, 36) g join lateral (select id from crm.centre where deleted_at is null and active order by display_order offset g % 6 limit 1) c on true where not exists (select 1 from crm.campaign y where y.code = 'DEMO-CAMP-' || g);
    insert into crm.camp_screening (centre_id, campaign_id, person_id, age_years, gender, bp_systolic, bp_diastolic, sugar_mg_dl, sugar_kind, spo2, flags, needs_doctor, screened_at, created_by)
      select k.centre_id, k.id, p.id, 30 + (p.n % 50)::int, coalesce(p.gender, 'female'), 108 + (p.n * 7 % 70)::int, 70 + (p.n * 3 % 40)::int, 90 + (p.n * 11 % 180)::int, 'random', 95 + (p.n % 5)::int, case when p.n * 7 % 70 > 40 then array['high_bp'] when p.n * 11 % 180 > 130 then array['high_sugar'] else '{}'::text[] end, p.n * 7 % 70 > 40 or p.n * 11 % 180 > 130, (k.starts_on + time '10:00') at time zone 'Asia/Kolkata' + make_interval(mins => (p.n % 300)::int), v_demo
      from crm_private.demo_list_people() p join lateral (select x.id, x.centre_id, x.starts_on from crm.campaign x where x.created_by = v_demo and x.code like 'DEMO-CAMP-%' and x.centre_id = p.centre_id order by md5(x.id::text || p.n) limit 1) k on true where p.n between 3500 and 5200;
  end if;
  if (select count(*) from crm.home_care_request where created_by = v_demo) < 30 then
    insert into crm.home_care_request (centre_id, person_id, services, address, contact_mobile, start_on, visits_planned, every_days, status, accepted_at, created_at, created_by)
      select p.centre_id, p.id, case p.n % 3 when 0 then array['nurse', 'dressing'] when 1 then array['physio'] else array['injection'] end, p.n || ', Shanti Nagar, near the temple', '+919' || lpad((200000000 + p.n)::text, 9, '0'), v_today - (p.n % 9)::int, 5, 2, case when p.n % 5 = 0 then 'requested' else 'active' end, case when p.n % 5 <> 0 then now() - make_interval(days => 1 + (p.n % 9)::int) end, now() - make_interval(days => 2 + (p.n % 9)::int), v_demo
      from crm_private.demo_list_people() p where p.n between 5300 and 5460;
    insert into crm.home_care_visit (centre_id, request_id, person_id, visit_no, visit_on, status, done_at) select r.centre_id, r.id, r.person_id, g, r.start_on + (g - 1) * 2, case when r.start_on + (g - 1) * 2 < v_today then 'done' else 'planned' end, case when r.start_on + (g - 1) * 2 < v_today then (r.start_on + (g - 1) * 2 + time '11:00') at time zone 'Asia/Kolkata' end
      from crm.home_care_request r cross join generate_series(1, 5) g where r.created_by = v_demo and r.status = 'active';
  end if;
  if (select count(*) from crm.second_opinion where created_by = v_demo) < 30 then
    insert into crm.second_opinion (centre_id, ref, person_id, speciality_id, consultant_id, source, question, status, opinion, advice, opinion_at, shared_how, shared_at, created_at, created_by)
      select p.centre_id, 'SO-D-' || p.n, p.id, k.speciality_id, case when x.st <> 'received' then k.id end, 'phone', (array['I was told I need an operation. Is there another way?', 'Two doctors say different things about my knee.', 'Is it safe to wait with this operation?'])[1 + p.n % 3], x.st, case when x.st in ('opinion_given', 'shared') then 'The operation is the right way. It can wait four weeks.' end, case when x.st in ('opinion_given', 'shared') then (array['agree', 'surgery_advised', 'more_tests', 'visit_needed'])[1 + p.n % 4] end,
        case when x.st in ('opinion_given', 'shared') then x.at + interval '2 days' end, case when x.st = 'shared' then 'call' end, case when x.st = 'shared' then x.at + interval '3 days' end, x.at, v_demo
      from crm_private.demo_list_people() p join lateral (select y.id, y.speciality_id from crm.consultant y where y.centre_id = p.centre_id and y.active and y.deleted_at is null order by md5(y.id::text || p.n) limit 1) k on true
        cross join lateral (select case when p.n % 40 < 2 then 'received' when p.n % 40 < 5 then 'with_doctor' when p.n % 40 < 7 then 'opinion_given' else 'shared' end as st, now() - make_interval(days => case when p.n % 40 < 7 then (p.n % 4)::int else 5 + (p.n % 60)::int end) as at) x where p.n between 5500 and 5660;
  end if;
  -- Who has the next step of each open request, and what the others wanted after they were told.
  perform crm_private.so_task(case o.status when 'received' then 'SO_ASSIGN' when 'with_doctor' then 'SO_OPINION' else 'SO_SHARE' end, o, case when o.status = 'with_doctor' then (select c.staff_id from crm.consultant c where c.id = o.consultant_id) end)
    from crm.second_opinion o where o.created_by = v_demo and o.status in ('received', 'with_doctor', 'opinion_given') and o.deleted_at is null and not exists (select 1 from crm.task k where k.subject_type = 'second_opinion' and k.subject_id = o.id and k.status = 'open' and k.deleted_at is null);
  update crm.second_opinion o set decision = x.d, decided_at = o.shared_at, decided_by = v_demo, decline_reason_id = case when x.d = 'no' then (select r.id from crm.decline_reason r where r.for_visits and r.active and r.deleted_at is null and r.code <> 'DIED' order by md5(r.code || o.id::text) limit 1) end, decision_note = case x.d when 'thinking' then 'Wants to talk to the family first' end
    from (select id, case when abs(hashtext(id::text)) % 10 < 6 then 'comes' when abs(hashtext(id::text)) % 10 < 9 then 'no' else 'thinking' end as d from crm.second_opinion where created_by = v_demo and status = 'shared' and decision is null and deleted_at is null) x where x.id = o.id;
  perform crm_private.so_ask(o, v_today + 1 + abs(hashtext(o.id::text)) % 3) from crm.second_opinion o where o.created_by = v_demo and o.decision = 'thinking' and o.deleted_at is null and not exists (select 1 from crm.task k where k.subject_type = 'second_opinion' and k.subject_id = o.id and k.status = 'open' and k.deleted_at is null);
end $$;

-- 11. The day of the day-care and of the health checks goes on by itself, like the rest of the practice day: here, in the chair, done.
create or replace function crm_private.demo_clock_lists() returns void language plpgsql set search_path = '' as $fn$
declare v_demo uuid := (select id from crm.staff where mobile = '+919000000090'); v_today date := crm_private.today_ist(); h int := 0;
begin
  update crm.daycare_session s set status = x.st, arrived_at = case when x.st in ('arrived', 'in_chair', 'done') then coalesce(s.arrived_at, s.starts_at - interval '8 minutes' + x.k * interval '20 seconds') end, started_at = case when x.st in ('in_chair', 'done') then coalesce(s.started_at, s.starts_at + x.k * interval '12 seconds') end, ended_at = case when x.st = 'done' then coalesce(s.ended_at, s.ends_at + x.k * interval '8 seconds') end
  from (select y.id, y.k, case when y.k < 5 then case when now() > y.starts_at + interval '70 minutes' then 'no_show' else 'booked' end when now() > y.ends_at + y.k * interval '8 seconds' then 'done' when now() > y.starts_at + y.k * interval '12 seconds' then 'in_chair' when now() > y.starts_at - interval '8 minutes' + y.k * interval '20 seconds' then 'arrived' else 'booked' end as st
        from (select z.*, abs(hashtext(z.id::text)) % 100 as k from crm.daycare_session z where z.created_by = v_demo and z.deleted_at is null and z.status in ('booked', 'arrived', 'in_chair') and (z.starts_at at time zone 'Asia/Kolkata')::date = v_today) y) x
  where x.id = s.id and x.st <> s.status and (case x.st when 'arrived' then 1 when 'in_chair' then 2 when 'done' then 3 when 'no_show' then 1 else 0 end) > (case s.status when 'arrived' then 1 when 'in_chair' then 2 else 0 end); -- only forward: a step somebody pressed in a demonstration is not taken back
  update crm.health_check c set status = x.st, arrived_at = case when x.st in ('arrived', 'tests_done', 'reviewed', 'done') then coalesce(c.arrived_at, x.at + x.k * interval '10 seconds') end, tests_done_at = case when x.st in ('tests_done', 'reviewed', 'done') then coalesce(c.tests_done_at, x.at + interval '130 minutes' + x.k * interval '30 seconds') end, reviewed_at = case when x.st in ('reviewed', 'done') then coalesce(c.reviewed_at, x.at + interval '5 hours') end
  from (select y.id, y.k, y.at, case when y.k < 6 then case when now() > y.at + interval '3 hours' then 'no_show' else 'booked' end when now() > y.at + interval '5 hours' and y.k < 45 then 'reviewed' when now() > y.at + interval '130 minutes' + y.k * interval '30 seconds' then 'tests_done' when now() > y.at + y.k * interval '10 seconds' then 'arrived' else 'booked' end as st
        from (select z.*, (z.booked_for + z.arrive_at) at time zone 'Asia/Kolkata' as at, abs(hashtext(z.id::text)) % 100 as k from crm.health_check z where z.created_by = v_demo and z.deleted_at is null and z.status in ('booked', 'arrived', 'tests_done') and z.booked_for = v_today) y) x
  where x.id = c.id and x.st <> c.status and (case x.st when 'arrived' then 1 when 'tests_done' then 2 when 'reviewed' then 3 when 'done' then 4 when 'no_show' then 1 else 0 end) > (case c.status when 'arrived' then 1 when 'tests_done' then 2 else 0 end);
  -- The desks' own steps close the call of the day before; here the clock moves the session, so it closes the call too.
  perform crm_private.finish_task(k.id, 'done', 'The patient is here', 'screen', null, null) from crm.task k join crm.task_type tt on tt.id = k.task_type_id and tt.code in ('DAYCARE_CONFIRM', 'HC_CONFIRM')
    where k.status = 'open' and k.deleted_at is null and ((k.subject_type = 'daycare_session' and exists (select 1 from crm.daycare_session s where s.id = k.subject_id and s.status <> 'booked')) or (k.subject_type = 'health_check' and exists (select 1 from crm.health_check c where c.id = k.subject_id and c.status <> 'booked')));
end $fn$;
revoke execute on function crm_private.demo_clock_lists() from public, anon, authenticated;
select crm_private.demo_clock_lists();
select crm_private.line_refresh(null);
analyze;

-- 11. What every desk has finished in the last four weeks, for the scoreboard and the report on work in time. (The call centre's calls come from file 06.)
do $$
declare v_demo uuid := (select id from crm.staff where mobile = '+919000000090');
begin
  if (select count(*) from crm.task where created_by = v_demo and note = 'Practice work') > 500 then return; end if;
  insert into crm.task (centre_id, task_type_id, title, owner_role_id, owner_staff_id, sla_policy_id, started_at, due_at, status, completed_at, completed_by, in_time, note, created_by, created_at)
    select w.centre_id, tt.id, tt.name, w.role_id, w.staff_id, tt.sla_policy_id, z.at, z.at + z.goal, 'done', z.at + z.took, w.staff_id, z.took <= z.goal, 'Practice work', v_demo, z.at
      from (select distinct on (sr.staff_id) sr.staff_id, sr.role_id, sr.centre_id, abs(hashtext(sr.staff_id::text)) as h from crm.staff_role sr join crm.role r on r.id = sr.role_id join crm.staff s on s.id = sr.staff_id
             where sr.active and sr.deleted_at is null and sr.centre_id is not null and s.active and s.deleted_at is null and s.id <> v_demo and r.code not in ('call_centre_agent', 'call_centre_head', 'app_admin', 'security') order by sr.staff_id, sr.created_at) w
     cross join generate_series(1, 28) d cross join generate_series(1, 7) g
      join lateral (select y.id, y.name, y.sla_policy_id from crm.task_type y where y.owner_role_id = w.role_id and y.active order by md5(y.id::text || w.staff_id::text || d || g) limit 1) tt on true
      left join crm.sla_policy po on po.id = tt.sla_policy_id
     cross join lateral (select (crm_private.today_ist() - d + time '09:15')::timestamp at time zone 'Asia/Kolkata' + make_interval(mins => (abs(hashtext(w.staff_id::text || d || g)) % 430)) as at,
        make_interval(mins => least(coalesce(po.target_minutes, 240), 1440)) as goal, make_interval(mins => greatest(2, (least(coalesce(po.target_minutes, 240), 1440) * (0.1 + (abs(hashtext(g || w.staff_id::text || d)) % 100) / 100.0 * (0.9 + (w.h % 60) / 100.0)))::int)) as took) z
     where extract(isodow from crm_private.today_ist() - d) <> 7 and abs(hashtext(d || w.staff_id::text || g)) % 7 >= 2 + w.h % 3 and z.at + z.took < now();
end $$;

-- 12. The telephone: calls that came in, some missed and called back, a few of today that nobody has called back yet, and the calls the head of the call centre has heard.
do $$
declare v_demo uuid := (select id from crm.staff where mobile = '+919000000090'); v_card uuid := (select id from crm.call_scorecard where status = 'active' and deleted_at is null limit 1); v_ver int; v_tt uuid := (select id from crm.task_type where code = 'MISSED_CALLBACK' and deleted_at is null); r record; k int := 0;
begin
  if (select count(*) from crm.call where created_by = v_demo and direction = 'in' and deleted_at is null) < 500 then
    with d as materialized (
      select y.*, y.missed and y.at < now() - interval '50 minutes' and (y.at < now() - interval '30 hours' or abs(hashtext(y.id::text || 'b')) % 6 > 0) as returned from (
        select gen_random_uuid() as id, gen_random_uuid() as back, x.*, a.id as agent, (abs(hashtext(x.person::text || 'm')) % 100) < 14 as missed from (
          select p.id as person, p.centre_id, p.n, (crm_private.today_ist() - (p.n * 5 % 28)::int + time '09:05')::timestamp at time zone 'Asia/Kolkata' + make_interval(mins => abs(hashtext(p.id::text || 'c')) % 560) as at from crm_private.demo_list_people() p where p.n between 1 and 2600 and p.centre_id is not null) x
        join lateral (select s.id from crm.staff_role sr join crm.role ro on ro.id = sr.role_id join crm.staff s on s.id = sr.staff_id where ro.code = 'call_centre_agent' and sr.centre_id = x.centre_id and sr.active and sr.deleted_at is null and s.deleted_at is null order by md5(s.id::text || x.n) limit 1) a on true
        where x.at < now() - interval '2 minutes') y),
    b as (insert into crm.call (id, centre_id, person_id, lead_id, staff_id, direction, started_at, duration_seconds, disposition_code, status, provider, provider_call_id, party_masked, match_status, created_at, created_by)
      select d.back, d.centre_id, d.person, null, d.agent, 'out', least(d.at + make_interval(mins => 4 + abs(hashtext(d.id::text)) % 44), now() - interval '1 minute'), 60 + abs(hashtext(d.id::text || 'l')) % 240, 'spoke', 'answered', 'dialshree', 'demo-back-' || d.n, 'XXXXXX' || lpad((d.n * 7 % 10000)::text, 4, '0'), 'matched', d.at, v_demo
        from d where d.returned returning id)
    insert into crm.call (id, centre_id, person_id, lead_id, staff_id, direction, started_at, duration_seconds, disposition_code, status, provider, provider_call_id, party_masked, queue, wait_seconds, match_status, returned_by_call_id, created_at, created_by)
      select d.id, d.centre_id, d.person, null, case when not d.missed then d.agent end, 'in', d.at, case when d.missed then 0 else 45 + abs(hashtext(d.id::text || 'l')) % 380 end, case when d.missed then 'missed' else 'spoke' end, case when d.missed then 'missed' else 'answered' end, 'dialshree', 'demo-in-' || d.n, 'XXXXXX' || lpad((d.n * 7 % 10000)::text, 4, '0'),
        (array['Appointments', 'Surgery and admission', 'General'])[1 + d.n % 3], 4 + abs(hashtext(d.id::text || 'w')) % 46, 'matched', case when d.returned then b.id end, d.at, v_demo from d left join b on b.id = d.back;
  end if;
  -- Each missed call that nobody has returned is one call to make.
  for r in select c.id, c.centre_id, c.person_id from crm.call c where c.created_by = v_demo and c.direction = 'in' and c.status = 'missed' and c.returned_by_call_id is null and c.deleted_at is null
      and not exists (select 1 from crm.task t where t.task_type_id = v_tt and t.person_id = c.person_id and t.status = 'open' and t.deleted_at is null) loop
    perform crm_private.create_task(v_tt, r.centre_id, r.person_id, null, 'person', r.person_id, null, null); k := k + 1;
  end loop;
  if v_card is not null and (select count(*) from crm.call_score where created_by = v_demo and deleted_at is null) < 100 then
    select version into v_ver from crm.call_scorecard where id = v_card;
    insert into crm.call_score (centre_id, call_id, scorecard_id, scorecard_version, source, criteria_scores, critical_fails, points, total, critical_fail, note, scored_by, created_at, created_by)
      select z.centre_id, z.id, v_card, v_ver, 'manual', z.marks, case when z.bad then array[(select i.code from crm.call_scorecard_item i where i.scorecard_id = v_card and i.kind = 'critical' and i.deleted_at is null order by md5(z.id::text || i.code) limit 1)] else '{}' end, z.points, case when z.bad then 0 else z.points end, z.bad,
        case when z.points < 60 then 'Offer a day and a time before the call ends' when z.points < 80 then 'Say what happens next before closing' end, coalesce(z.head, v_demo), z.started_at + interval '20 hours', v_demo
      from (select c.id, c.centre_id, c.started_at, (abs(hashtext(c.id::text || 'b')) % 70) = 0 as bad, m.marks, m.points, h.id as head from crm.call c
          cross join lateral (select jsonb_object_agg(q.code, jsonb_build_object('level', q.lv, 'points', q.pt, 'weight', q.weight, 'line', null)) as marks, sum(q.pt)::int as points from (
            select i.code, i.weight, g.lv, case g.lv when 'yes' then i.weight when 'partly' then round(i.weight / 2.0)::int else 0 end as pt from crm.call_scorecard_item i
              cross join lateral (select abs(hashtext(c.id::text || i.code)) % 100 as v, abs(hashtext(c.staff_id::text || 'q')) % 22 as weak, case i.code when 'next_step' then 24 when 'closing' then 16 when 'confirm' then 8 else 0 end as hard) y
              cross join lateral (select case when y.v < 58 - y.weak - y.hard + 24 then 'yes' when y.v < 86 - y.weak / 2 then 'partly' else 'no' end as lv) g where i.scorecard_id = v_card and i.kind = 'criterion' and i.deleted_at is null) q) m
          left join lateral (select s.id from crm.staff_role sr join crm.role ro on ro.id = sr.role_id join crm.staff s on s.id = sr.staff_id where ro.code in ('call_centre_head', 'unit_head') and sr.centre_id = c.centre_id and sr.active and sr.deleted_at is null and s.deleted_at is null order by ro.code, s.id limit 1) h on true
        where c.status = 'answered' and c.staff_id is not null and c.deleted_at is null and coalesce(c.duration_seconds, 0) >= 45 and c.started_at between now() - interval '45 days' and now() - interval '20 hours' and abs(hashtext(c.id::text || 's')) % 9 = 0 and c.staff_id is distinct from h.id
          and not exists (select 1 from crm.call_score x where x.call_id = c.id and x.is_current and x.deleted_at is null)) z;
  end if;
  raise notice 'missed calls to return: %', k;
end $$;

-- 13. What patients said: reasons and words for the scores of 06, the calls to unhappy patients (the newest ones still wait), and what was asked for from the bed.
do $$
declare v_demo uuid := (select id from crm.staff where mobile = '+919000000090'); v_tt uuid := (select id from crm.task_type where code = 'SERVICE_RECOVERY' and deleted_at is null); v_ask uuid := (select id from crm.task_type where code = 'SERVICE_REQUEST' and deleted_at is null); r record; v_rec uuid; v_task uuid; k int := 0; n int := 0;
begin
  with w(tag, low, high) as (values
    ('DISCHARGE', array['We were told in the morning that we can go. We left at eight in the evening.', 'The bill took five hours, and nobody told us why.', 'Medicines for home came only after we asked three times.'], array['Everything was ready when the doctor said we can go home.']),
    ('WAITING', array['Waited two hours outside the OPD although we had a time.', 'The scan was late, and my father had not eaten since the morning.'], array['We were called in on time.']),
    ('BILLING', array['The bill was higher than what we were told before the operation.', 'Every day another amount, and nobody explains it.'], array['The cost was explained before, and it stayed the same.']),
    ('FOOD', array['The food was cold every evening.', 'My mother does not eat onion. We told them twice.'], array['The food was good and warm.']),
    ('ROOM', array['The bathroom was not cleaned for a day.', 'The fan made noise the whole night, and nobody came to repair it.'], array['The room was always clean.']),
    ('NURSING', array['At night we had to call many times before somebody came.', 'The drip was finished, and nobody noticed.'], array['The sisters looked after my mother like family.', 'The nurse at night was very kind.']),
    ('DOCTOR', array['The doctor came for one minute and did not explain anything.', 'We never heard what the report says.'], array['The doctor explained everything in simple words.', 'We trust the doctor. He took his time.']),
    ('STAFF', array['The man at the desk shouted at my wife.', 'Nobody told us where to go.'], array['Everybody was polite and helped us.'])),
  s as (select x.id, x.score, (abs(hashtext(x.id::text || 'w')) % 100) as v, row_number() over (order by x.id) as n from crm.survey_response x where x.created_by = v_demo and x.tags = '{}' and x.deleted_at is null),
  t as (select s.id, s.score, s.v, (case when s.score <= 6 then array['DISCHARGE', 'DISCHARGE', 'WAITING', 'BILLING', 'BILLING', 'FOOD', 'ROOM', 'NURSING', 'STAFF', 'WAITING', 'DISCHARGE', 'DOCTOR'] else array['DOCTOR', 'NURSING', 'DOCTOR', 'NURSING', 'STAFF', 'ROOM', 'DISCHARGE', 'FOOD'] end) as pool from s where s.v < 82)
  update crm.survey_response u set tags = case when t.v % 5 = 0 and t.pool[1 + t.v % array_length(t.pool, 1)] <> t.pool[1 + (t.v / 7) % array_length(t.pool, 1)] then array[t.pool[1 + t.v % array_length(t.pool, 1)], t.pool[1 + (t.v / 7) % array_length(t.pool, 1)]] else array[t.pool[1 + t.v % array_length(t.pool, 1)]] end,
      comment = case when t.score <= 6 and t.v < 74 then w.low[1 + t.v % array_length(w.low, 1)] when t.score >= 9 and t.v < 40 then w.high[1 + t.v % array_length(w.high, 1)] end
    from t join w on w.tag = t.pool[1 + t.v % array_length(t.pool, 1)] where t.id = u.id;

  -- Nobody has called the unhappy patients of the last day and a half; the others were called.
  for r in select s.id, s.centre_id, s.person_id, s.score, s.created_at, abs(hashtext(s.id::text || 'r')) % 100 as v, (select x.id from crm.staff_role sr join crm.role ro on ro.id = sr.role_id join crm.staff x on x.id = sr.staff_id where ro.code = 'unit_head' and sr.centre_id = s.centre_id and sr.active and sr.deleted_at is null and x.deleted_at is null order by x.id limit 1) as head
      from crm.survey_response s where s.created_by = v_demo and s.score <= 6 and s.deleted_at is null and not exists (select 1 from crm.service_recovery q where q.survey_response_id = s.id) order by s.created_at loop
    if r.created_at < now() - interval '36 hours' then
      insert into crm.service_recovery (centre_id, person_id, survey_response_id, status, outcome, closed_at, closed_by, close_note, created_at, created_by)
        values (r.centre_id, r.person_id, r.id, 'closed', case when r.v < 84 then 'settled' when r.v < 93 then 'declined' else 'not_reached' end, r.created_at + make_interval(hours => 2 + r.v % 30), coalesce(r.head, v_demo),
          case when r.v < 84 then (array['Said sorry and listened. The family is content now.', 'Explained the bill line by line. It is clear to them now.', 'Spoke with the ward. The patient was glad that somebody called.', 'Told them what we changed at the desk. They will come again.'])[1 + r.v % 4] when r.v < 93 then 'Does not want to talk about it' else 'Rang three times on two days, nobody picks up.' end, r.created_at, v_demo);
    else
      insert into crm.service_recovery (centre_id, person_id, survey_response_id, created_at, created_by) values (r.centre_id, r.person_id, r.id, r.created_at, v_demo) returning id into v_rec;
      v_task := crm_private.create_task(v_tt, r.centre_id, r.person_id, null, 'service_recovery', v_rec, null, null);
      update crm.task set title = 'Unhappy patient (score ' || r.score || ' of 10): call and put it right', started_at = r.created_at, due_at = r.created_at + interval '24 hours', warn_at = r.created_at + interval '20 hours', created_at = r.created_at, attempts = r.v % 3 where id = v_task;
      update crm.service_recovery set task_id = v_task where id = v_rec; k := k + 1;
    end if;
  end loop;

  -- Asked for from the bed: answered in time or late, and a few of the last hour still open.
  if (select count(*) from crm.service_request where created_by = v_demo and deleted_at is null) < 200 then
    insert into crm.service_request (centre_id, admission_id, person_id, service_request_type_id, note, raised_via, status, raised_by, closed_at, closed_by, close_note, created_at, created_by)
      select z.centre_id, z.admission_id, z.person_id, z.type_id, z.note, case when z.v % 3 = 0 then 'bedside_qr' else 'staff' end, 'closed', case when z.v % 3 = 0 then null else z.who end, z.at + make_interval(mins => greatest(3, (z.target * (0.25 + (z.v % 100) / 100.0 * case when z.v % 6 = 0 then 3.2 else 0.95 end))::int)), z.who, null, z.at, v_demo
      from (select a.id as admission_id, a.centre_id, a.person_id, t.id as type_id, t.target_minutes as target, crm_private.demo_list_staff(g.v::bigint) as who, g.v, a.admitted_at + (coalesce(a.discharged_at, now()) - a.admitted_at) * ((g.v % 89) / 100.0 + 0.05) as at,
              case t.code when 'HOUSEKEEPING' then 'Please clean the bathroom' when 'FOOD' then (array['Tea without sugar', 'Food without onion and garlic', 'Food came cold'])[1 + g.v % 3] when 'MAINTENANCE' then (array['The fan is loud', 'The light at the bed does not work', 'The tap drips'])[1 + g.v % 3] when 'BILLING' then 'Wants to know the amount until today' when 'DOCTOR' then 'Wants to know when we can go home' else 'Help to the bathroom' end as note
            from crm.admission a cross join lateral (select abs(hashtext(a.id::text || i)) as v from generate_series(1, 3) i) g join lateral (select x.* from crm.service_request_type x where x.active and x.deleted_at is null order by md5(x.code || g.v::text) limit 1) t on true
            where a.created_by = v_demo and a.deleted_at is null and a.status in ('admitted', 'discharged') and a.admitted_at > now() - interval '40 days' and g.v % 100 < 45) z where z.at < now() - interval '3 hours';
    for r in select a.id, a.centre_id, a.person_id, t.id as type_id, t.name, t.target_minutes, t.owner_role_id, abs(hashtext(a.id::text || 'open')) as v from crm.admission a join lateral (select x.* from crm.service_request_type x where x.active and x.deleted_at is null order by md5(x.code || a.id::text) limit 1) t on true
        where a.created_by = v_demo and a.status = 'admitted' and a.deleted_at is null and abs(hashtext(a.id::text || 'open')) % 100 < 14 loop
      insert into crm.service_request (centre_id, admission_id, person_id, service_request_type_id, note, raised_via, status, raised_by, created_at, created_by)
        values (r.centre_id, r.id, r.person_id, r.type_id, null, 'bedside_qr', 'open', null, now() - make_interval(mins => r.v % 50), v_demo) returning id into v_rec;
      v_task := crm_private.create_task(v_ask, r.centre_id, r.person_id, null, 'service_request', v_rec, null, null);
      update crm.task set title = r.name, owner_role_id = r.owner_role_id, started_at = now() - make_interval(mins => r.v % 50), due_at = now() - make_interval(mins => r.v % 50) + make_interval(mins => r.target_minutes) where id = v_task;
      update crm.service_request set task_id = v_task where id = v_rec; n := n + 1;
    end loop;
  end if;
  raise notice 'unhappy patients to call: %, open requests: %', k, n;
end $$;
