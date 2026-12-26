-- Demo data at network scale, part 8: today. The patients of the day are made in the night and stay hidden until their minute comes;
-- demo_clock() then moves them along: arrived, vitals, doctor, tests, report, cost told, theatre, going home.

-- Every row of the plan belongs to one day: yesterday's plan is never played again.
alter table crm_private.demo_plan add column if not exists day date not null default crm_private.today_ist();
create index if not exists demo_plan_day_idx on crm_private.demo_plan (day);

create or replace function crm_private.demo_day(p_centre uuid, p_visits int, p_enquiries int) returns jsonb language plpgsql set search_path = '' as $fn$
declare
  v_demo uuid := (select id from crm.staff where mobile = '+919000000090'); v_today date := crm_private.today_ist(); d0 timestamptz := crm_private.today_ist()::timestamp at time zone 'Asia/Kolkata'; v_run int := nextval('crm_private.demo_no')::int;
  v_src uuid[]; v_ins uuid[]; v_pm uuid := (select id from crm.payer where code = 'PMJAY'); s_call uuid[]; s_couns uuid[]; s_diag uuid[]; v_people uuid[]; v_at timestamptz[]; v_c text[]; j jsonb := '{}'; n int;
  c_surgical text[] := array['joint_replacement','orthopedics','spine_surgery','cardiology','general_surgery','gi_surgery','gynecology','urology','neurosurgery','surgical_oncology','ent','ophthalmology'];
begin
  select array_agg(s.id) into v_src from (values ('META_LEAD_FORM', 30), ('GOOGLE_LEAD_FORM', 14), ('WEBSITE', 14), ('LANDING_PAGE', 8), ('INBOUND_CALL', 14), ('WHATSAPP', 10), ('REFERRER', 4), ('CAMP', 2)) x(code, w) join crm.source s on s.code = x.code cross join lateral generate_series(1, x.w);
  select array_agg(y.id) into v_ins from (values ('TPA_MEDI_ASSIST', 10), ('INS_STAR', 8), ('INS_HDFC_ERGO', 5), ('INS_CARE', 5), ('INS_NIVA_BUPA', 5), ('INS_ICICI_LOMBARD', 4), ('TPA_MDINDIA', 5)) x(code, w) join crm.payer y on y.code = x.code cross join lateral generate_series(1, x.w);
  select array_agg(sr.staff_id) filter (where r.code = 'call_centre_agent'), array_agg(sr.staff_id) filter (where r.code = 'counsellor'), array_agg(sr.staff_id) filter (where r.code = 'diagnostics_desk') into s_call, s_couns, s_diag
  from crm.staff_role sr join crm.role r on r.id = sr.role_id where sr.centre_id = p_centre and sr.active and sr.deleted_at is null;

  create temp table if not exists demo_t (run int, no int, kind text, person uuid, again uuid, doc uuid, spec uuid, code text, slot timestamptz, a int, b int, c int, d int, e int, f int, appt uuid, id uuid, id2 uuid, task uuid, task2 uuid, agent uuid, source uuid, payer text, payer_id uuid, out text, proc text, paise bigint, stay int, theatre boolean, r1 float8, r2 float8, r3 float8, r4 float8, r5 float8, r6 float8, r7 float8, r8 float8);
  insert into pg_temp.demo_t (run, no, kind, id, r1, r2, r3, r4, r5, r6, r7, r8)
  select v_run, row_number() over (), k.kind, gen_random_uuid(), random(), random(), random(), random(), random(), random(), random(), random() from (values ('opd', p_visits), ('noshow', greatest(1, round(p_visits * 0.09)::int)), ('lead', p_enquiries)) k(kind, n) cross join lateral generate_series(1, k.n) g;
  update pg_temp.demo_t t set doc = x.id, spec = x.speciality_id, code = x.code from (select z.no, q.* from pg_temp.demo_t z cross join lateral (
    select c.id, c.speciality_id, s.code from crm.consultant c join crm.speciality s on s.id = c.speciality_id cross join lateral generate_series(1, case when s.code in ('internal_medicine', 'orthopedics', 'cardiology', 'gynecology', 'pediatrics') then 4 when s.code in ('general_surgery', 'joint_replacement', 'urology', 'ent') then 3 else 2 end) g
    where c.centre_id = p_centre and c.active and c.deleted_at is null and c.full_name like '%(demo)' order by md5(z.no::text || z.r1::text || c.id::text || g::text) limit 1) q where z.run = v_run) x where t.run = v_run and t.no = x.no;
  -- The minute of the appointment: a full morning, a quiet lunch, a busier evening
  update pg_temp.demo_t t set a = case when t.kind = 'lead' then 430 + floor(t.r2 * 860)::int when t.r1 < 0.60 then 545 + floor(t.r2 * 17)::int * 15 when t.r1 < 0.68 then 800 + floor(t.r2 * 10)::int * 15 else 1005 + floor(t.r2 * 13)::int * 15 end, agent = crm_private.demo_pick(s_call), source = crm_private.demo_pick(v_src),
    payer = case when t.r8 < 0.42 then 'cash' when t.r8 < 0.76 then 'insurance' when t.r8 < 0.95 then 'pmjay' else 'other_scheme' end where t.run = v_run;
  update pg_temp.demo_t t set slot = d0 + make_interval(mins => t.a), appt = case when t.kind = 'noshow' or t.r3 < 0.78 then gen_random_uuid() end, payer_id = case t.payer when 'insurance' then crm_private.demo_pick(v_ins) when 'pmjay' then v_pm end,
    out = case when t.kind = 'lead' then case when t.r4 < 0.44 then 'booked' when t.r4 < 0.70 then 'spoke' when t.r4 < 0.92 then 'trying' else 'lost' end when t.kind = 'opd' then case when t.r4 < case when t.code = any (c_surgical) then 0.20 else 0.07 end then 'ADMISSION_ADVISED' when t.r4 < 0.46 then 'INVESTIGATIONS' when t.r4 < 0.78 then 'MEDICINES' when t.r4 < 0.96 then 'FOLLOW_UP' else 'REFERRED_INSIDE' end end where t.run = v_run;
  update pg_temp.demo_t t set b = t.a - 12 + floor(t.r5 * 30)::int, c = 5 + floor(t.r6 * 8)::int, d = 12 + floor(power(t.r7, 2.2) * 66)::int where t.run = v_run and t.kind = 'opd';
  update pg_temp.demo_t t set e = t.b + t.d + 6 + floor(t.r5 * 10)::int, f = t.b + t.d + 6 + floor(t.r5 * 10)::int + 8 + floor(t.r6 * 22)::int where t.run = v_run and t.kind = 'opd';
  update pg_temp.demo_t t set proc = p.name, paise = (p.lo + floor(t.r6 * (p.hi - p.lo)))::bigint * 100000, stay = p.stay, theatre = p.theatre, id2 = gen_random_uuid(), task = gen_random_uuid()
  from (select z.no, q.* from pg_temp.demo_t z cross join lateral (select y.* from crm_private.demo_proc y cross join lateral generate_series(1, y.w) g where y.spec = z.code order by md5(z.no::text || z.r2::text || y.name || g::text) limit 1) q where z.run = v_run and z.kind = 'opd' and z.out = 'ADMISSION_ADVISED') p where t.run = v_run and t.no = p.no;
  -- A third of the patients have been here before
  update pg_temp.demo_t t set again = q.person_id from (select x.person_id, row_number() over (order by random()) as n from (select distinct v.person_id from crm.opd_visit v where v.centre_id = p_centre and v.created_by = v_demo and v.status = 'left' and v.visit_date < v_today - 2 and v.deleted_at is null and not exists (select 1 from crm.line_row l where l.person_id = v.person_id and l.open)) x) q
    join (select z.no, row_number() over (order by z.no) as n from pg_temp.demo_t z where z.run = v_run and z.kind <> 'lead' and z.r8 > 0.64) w on w.n = q.n where t.run = v_run and t.no = w.no;
  select array_agg(least(t.slot, now()) order by t.no), array_agg(t.code order by t.no) into v_at, v_c from pg_temp.demo_t t where t.run = v_run and t.again is null;
  v_people := crm_private.demo_people(p_centre, v_at, v_c);
  update pg_temp.demo_t t set person = coalesce(t.again, v_people[x.n]) from (select z.no, count(*) filter (where z.again is null) over (order by z.no) as n from pg_temp.demo_t z where z.run = v_run) x where t.run = v_run and t.no = x.no;

  insert into crm.appointment (id, centre_id, person_id, consultant_id, speciality_id, appointment_type_id, slot_start, slot_end, status, booked_via, note, confirmed_at, created_at, created_by)
  select t.appt, p_centre, t.person, t.doc, t.spec, (select y.id from crm.appointment_type y where y.code = case when t.again is null then 'NEW' else 'FOLLOW_UP' end and y.deleted_at is null limit 1), t.slot, t.slot + interval '15 minutes', 'booked', case when t.r5 < 0.70 then 'staff' when t.r5 < 0.82 then 'whatsapp' when t.r5 < 0.93 then 'website' else 'landing_page' end,
    crm_private.demo_words((select sp.name from crm.speciality sp where sp.id = t.spec), t.person::text), case when t.r6 < 0.8 then d0 - interval '7 hours' end, d0 - make_interval(mins => 300 + floor(t.r7 * 5000)::int), v_demo from pg_temp.demo_t t where t.run = v_run and t.appt is not null;
  insert into crm_private.demo_plan (kind, subject_id, centre_id, person_id, start_min) select 'noshow', t.appt, p_centre, t.person, t.a + 75 from pg_temp.demo_t t where t.run = v_run and t.kind = 'noshow';
  insert into crm.opd_visit (id, centre_id, person_id, consultant_id, speciality_id, visit_date, token_no, is_walk_in, status, arrived_at, reason, created_at, created_by, deleted_at)
  select t.id, p_centre, t.person, t.doc, t.spec, v_today, coalesce((select max(v.token_no) from crm.opd_visit v where v.consultant_id = t.doc and v.visit_date = v_today), 0) + row_number() over (partition by t.doc order by t.b, t.no), t.appt is null, 'waiting', d0 + make_interval(mins => t.b), crm_private.demo_words((select sp.name from crm.speciality sp where sp.id = t.spec), t.person::text), d0 + make_interval(mins => t.b), v_demo, d0 from pg_temp.demo_t t where t.run = v_run and t.kind = 'opd';
  insert into crm_private.demo_plan (kind, subject_id, centre_id, person_id, link, start_min, m1, m2, m3, m4, m5, data) select 'opd', t.id, p_centre, t.person, t.appt, t.b, t.b + t.c, t.b + t.d, t.e, t.e + 5, t.f, jsonb_build_object('out', t.out) from pg_temp.demo_t t where t.run = v_run and t.kind = 'opd';
  get diagnostics n = row_count; j := j || jsonb_build_object('opd', n);

  -- Tests advised today: most are taken the same day, some are planned, some leave without a plan
  update pg_temp.demo_t t set id2 = gen_random_uuid(), task = gen_random_uuid(), task2 = gen_random_uuid() where t.run = v_run and t.kind = 'opd' and t.out = 'INVESTIGATIONS';
  insert into crm.task (id, centre_id, task_type_id, title, person_id, subject_type, subject_id, owner_role_id, owner_staff_id, sla_policy_id, started_at, warn_at, due_at, status, created_at, created_by, deleted_at)
  select case when tt.code = 'TEST_SEE' then t.task2 else t.task end, p_centre, tt.id, tt.name, t.person, 'order', t.id2, tt.owner_role_id, case when tt.code = 'DIAGNOSTIC_ORDER' then crm_private.demo_pick(s_diag) end, tt.sla_policy_id, d0, d0, d0, 'open', d0, v_demo, d0
  from pg_temp.demo_t t join crm.task_type tt on tt.code in ('DIAGNOSTIC_ORDER', 'TEST_SEE') and tt.deleted_at is null where t.run = v_run and t.kind = 'opd' and t.out = 'INVESTIGATIONS' and t.r3 < 0.74;
  insert into crm.care_order (id, centre_id, person_id, order_kind, test_item_id, test_name, urgency, status, place, opd_visit_id, consultant_id, planned_on, created_at, created_by, deleted_at)
  select t.id2, p_centre, t.person, i.order_kind, i.id, i.name, case when t.r5 > 0.92 then 'urgent' else 'routine' end, 'advised', 'here', t.id, t.doc, case when t.r3 between 0.74 and 0.90 then v_today + 1 + floor(t.r5 * 4)::int end, d0 + make_interval(mins => t.e), v_demo, d0
  from pg_temp.demo_t t cross join lateral (select x.* from crm.test_item x where x.active and x.deleted_at is null and (x.speciality_id = t.spec or x.speciality_id is null) order by (x.speciality_id is null)::int * 0.6 + ('x' || substr(md5(t.no::text || t.r1::text || x.name), 1, 6))::bit(24)::int / 16777216.0 limit 1) i where t.run = v_run and t.kind = 'opd' and t.out = 'INVESTIGATIONS';
  insert into crm_private.demo_plan (kind, subject_id, centre_id, person_id, link, link2, start_min, m1, m2, m3, m4)
  select 'order', t.id2, p_centre, t.person, case when t.r3 < 0.74 then t.task end, case when t.r3 < 0.74 then t.task2 end, t.e, x.t, x.t + x.p, x.t + x.p + 20 + floor(t.r1 * 100)::int, x.t + x.p + 30 + floor(t.r1 * 120)::int
  from pg_temp.demo_t t cross join lateral (select case when t.r3 < 0.74 then t.f + 5 + floor(t.r2 * 70)::int end as t, 45 + floor(t.r5 * 170)::int as p) x where t.run = v_run and t.kind = 'opd' and t.out = 'INVESTIGATIONS';
  insert into crm_private.demo_plan (kind, subject_id, centre_id, person_id, start_min, m1, m2)
  select 'task', k.id, p_centre, k.person_id, case when k.id = p.link then p.start_min + 6 else p.m2 end, case when k.id = p.link then p.m2 else p.m3 end, case when k.id = p.link then 120 else 60 end from crm_private.demo_plan p join crm.task k on k.id in (p.link, p.link2) where p.day = crm_private.today_ist() and p.kind = 'order' and p.centre_id = p_centre on conflict do nothing;

  -- Operation or admission advised today; the counsellor tells the cost the same day for most
  insert into crm.admission_case (id, centre_id, person_id, opd_visit_id, consultant_id, speciality_id, counsellor_staff_id, procedure_text, urgency, expected_stay_days, room_type, payer_type, payer_id, advised_at, needs_theatre, created_at, created_by, deleted_at)
  select t.id2, p_centre, t.person, t.id, t.doc, t.spec, crm_private.demo_pick(s_couns), t.proc, case when t.r5 > 0.88 then 'urgent' else 'planned' end, greatest(1, t.stay), (array['General', 'Twin sharing', 'Private'])[1 + floor(t.r1 * 3)::int], t.payer, t.payer_id, d0 + make_interval(mins => t.e), t.theatre, d0 + make_interval(mins => t.e), v_demo, d0 from pg_temp.demo_t t where t.run = v_run and t.kind = 'opd' and t.out = 'ADMISSION_ADVISED' and t.proc is not null;
  get diagnostics n = row_count; j := j || jsonb_build_object('advised', n);
  insert into crm.task (id, centre_id, task_type_id, title, person_id, subject_type, subject_id, owner_role_id, owner_staff_id, sla_policy_id, started_at, warn_at, due_at, status, created_at, created_by, deleted_at)
  select t.task, p_centre, tt.id, tt.name, t.person, 'admission_case', t.id2, tt.owner_role_id, c.counsellor_staff_id, tt.sla_policy_id, d0, d0, d0, 'open', d0, v_demo, d0 from pg_temp.demo_t t join crm.admission_case c on c.id = t.id2 join crm.task_type tt on tt.code = 'CASE_ESTIMATE' and tt.deleted_at is null where t.run = v_run;
  insert into crm_private.demo_plan (kind, subject_id, centre_id, person_id, start_min, m1, data) select 'case', t.id2, p_centre, t.person, t.e, x.m, jsonb_build_object('paise', t.paise) from pg_temp.demo_t t cross join lateral (select case when t.r3 < 0.66 then t.e + 25 + floor(t.r2 * 90)::int end as m) x where t.run = v_run and t.kind = 'opd' and t.out = 'ADMISSION_ADVISED' and t.proc is not null;
  insert into crm_private.demo_plan (kind, subject_id, centre_id, person_id, start_min, m1, m2) select 'task', t.task, p_centre, t.person, t.e, case when t.r3 < 0.66 then t.e + 25 + floor(t.r2 * 90)::int end, 120 from pg_temp.demo_t t where t.run = v_run and t.kind = 'opd' and t.out = 'ADMISSION_ADVISED' and t.proc is not null;

  -- Enquiries of the day: first call mostly within a quarter of an hour, then booked, call back, or no answer
  update pg_temp.demo_t t set b = t.a + 2 + floor(power(t.r5, 4) * 75)::int, task = gen_random_uuid(), task2 = gen_random_uuid(), appt = case when t.out = 'booked' then gen_random_uuid() end where t.run = v_run and t.kind = 'lead';
  insert into crm.lead (id, centre_id, person_id, source_id, speciality_id, concern_text, concern_type, payer_type, preferred_language, city, owner_staff_id, assigned_at, score, attempts, created_at, created_by, deleted_at)
  select t.id, p_centre, t.person, t.source, t.spec, (select w.words from crm_private.demo_say w where w.kind = 'concern' and w.spec = t.code order by md5(t.no::text || w.words) limit 1), case when t.r7 < 0.4 then 'surgical' else 'medical' end, t.payer, p.preferred_language, p.city, t.agent, d0 + make_interval(mins => t.a), 30 + floor(t.r7 * 65)::int, 0, d0 + make_interval(mins => t.a), v_demo, d0 from pg_temp.demo_t t join crm.person p on p.id = t.person where t.run = v_run and t.kind = 'lead';
  insert into crm.appointment (id, centre_id, person_id, lead_id, consultant_id, speciality_id, appointment_type_id, slot_start, slot_end, status, booked_via, note, created_at, created_by, deleted_at)
  select t.appt, p_centre, t.person, t.id, t.doc, t.spec, (select y.id from crm.appointment_type y where y.code = 'NEW' and y.deleted_at is null limit 1), x.s, x.s + interval '15 minutes', 'booked', 'staff', crm_private.demo_words((select sp.name from crm.speciality sp where sp.id = t.spec), t.person::text), d0 + make_interval(mins => t.b + 4), v_demo, d0 from pg_temp.demo_t t cross join lateral (select d0 + make_interval(days => 1 + floor(t.r6 * 4)::int, mins => 570 + floor(t.r7 * 40)::int * 15) as s) x where t.run = v_run and t.kind = 'lead' and t.appt is not null;
  insert into crm.task (id, centre_id, task_type_id, title, person_id, subject_type, subject_id, owner_role_id, owner_staff_id, sla_policy_id, started_at, warn_at, due_at, status, created_at, created_by, deleted_at)
  select case when k.first then t.task else t.task2 end, p_centre, tt.id, case when tt.code = 'LEAD_CALLBACK' then 'Spoke before, nothing booked yet: call again' else tt.name end, t.person, 'lead', t.id, tt.owner_role_id, t.agent, tt.sla_policy_id, d0, d0, d0, 'open', d0, v_demo, d0
  from pg_temp.demo_t t cross join (values (true), (false)) k(first) join crm.task_type tt on tt.deleted_at is null and tt.code = case when k.first then 'LEAD_FIRST_CONTACT' when t.out = 'spoke' then 'LEAD_CALLBACK' when t.out = 'trying' then 'LEAD_RETRY' end where t.run = v_run and t.kind = 'lead';
  insert into crm_private.demo_plan (kind, subject_id, centre_id, person_id, link, start_min, m1, m2, data) select 'lead', t.id, p_centre, t.person, t.appt, t.a, t.b, case when t.out <> 'trying' then t.b + 4 end, jsonb_build_object('out', t.out) from pg_temp.demo_t t where t.run = v_run and t.kind = 'lead';
  get diagnostics n = row_count; j := j || jsonb_build_object('leads', n);
  insert into crm_private.demo_plan (kind, subject_id, centre_id, person_id, start_min, m1, m2)
  select 'task', k.id, p_centre, k.person_id, case when tt.code = 'LEAD_FIRST_CONTACT' then t.a else t.b end, case when tt.code = 'LEAD_FIRST_CONTACT' then t.b end, case tt.code when 'LEAD_FIRST_CONTACT' then 5 when 'LEAD_RETRY' then 180 else 600 end from pg_temp.demo_t t join crm.task k on k.id in (t.task, t.task2) join crm.task_type tt on tt.id = k.task_type_id where t.run = v_run and t.kind = 'lead' on conflict do nothing;
  perform set_config('crm.line_people', '', true);
  return j;
end $fn$;

-- Moves the day along to the minute it is now. Each run handles only what has come up since the last one. Patients a member of staff has worked on today are left alone.
create or replace function crm_private.demo_clock(p_all boolean default false) returns int language plpgsql set search_path = '' as $fn$
declare
  v_demo uuid := (select id from crm.staff where mobile = '+919000000090'); d0 timestamptz := crm_private.today_ist()::timestamp at time zone 'Asia/Kolkata'; m int := floor(extract(epoch from now() - (crm_private.today_ist()::timestamp at time zone 'Asia/Kolkata')) / 60)::int; k int; v uuid[]; v_now crm_private.demo_plan[]; st crm_private.demo_state;
  v_jl uuid := (select id from crm.journey_definition where subject_type = 'lead' and active and deleted_at is null limit 1); v_jc uuid := (select id from crm.journey_definition where subject_type = 'admission_case' and active and deleted_at is null limit 1);
begin
  select * into st from crm_private.demo_state; if not found or st.day <> crm_private.today_ist() then return 0; end if;
  k := case when p_all or st.clock_at is null or st.clock_at < d0 then -1 else floor(extract(epoch from st.clock_at - d0) / 60)::int end; if m <= k then return 0; end if;
  select coalesce(array_agg(p), '{}') into v_now from crm_private.demo_plan p where p.day = crm_private.today_ist() and p.start_min <= m and (p.start_min > k or p.m1 between k + 1 and m or p.m2 between k + 1 and m or p.m3 between k + 1 and m or p.m4 between k + 1 and m or p.m5 between k + 1 and m)
    and not exists (select 1 from crm.event e where e.person_id = p.person_id and e.occurred_at >= d0 and e.actor_type = 'staff');
  -- OPD
  update crm.appointment a set status = case when p.kind = 'noshow' then 'no_show' when p.m5 <= m then 'completed' else 'arrived' end from unnest(v_now) p where p.kind in ('opd', 'noshow') and a.id = case when p.kind = 'noshow' then p.subject_id else p.link end;
  update crm.opd_visit x set deleted_at = null, appointment_id = p.link, status = case when p.m5 <= m then 'left' when p.m3 <= m then 'consult_done' when p.m2 <= m then 'in_consult' when p.m1 <= m then 'vitals_done' else 'waiting' end, vitals_at = case when p.m1 <= m then d0 + make_interval(mins => p.m1) end, called_at = case when p.m2 <= m then d0 + make_interval(mins => p.m2) end,
    consult_ended_at = case when p.m3 <= m then d0 + make_interval(mins => p.m3) end, billing_done_at = case when p.m4 <= m then d0 + make_interval(mins => p.m4) end, left_at = case when p.m5 <= m then d0 + make_interval(mins => p.m5) end, outcome_id = case when p.m3 <= m then (select o.id from crm.visit_outcome o where o.code = p.data ->> 'out' and o.deleted_at is null limit 1) end, outcome_at = case when p.m3 <= m then d0 + make_interval(mins => p.m3) end
  from unnest(v_now) p where p.kind = 'opd' and x.id = p.subject_id;
  insert into crm.task (centre_id, task_type_id, title, person_id, subject_type, subject_id, owner_role_id, sla_policy_id, started_at, warn_at, due_at, status, created_at, created_by)
  select p.centre_id, tt.id, tt.name, p.person_id, 'appointment', p.subject_id, tt.owner_role_id, tt.sla_policy_id, now(), now() + interval '2 hours', now() + interval '3 hours', 'open', now(), v_demo from unnest(v_now) p join crm.task_type tt on tt.code = 'NO_SHOW_CALLBACK' and tt.deleted_at is null where p.kind = 'noshow';
  -- Tests
  update crm.care_order x set deleted_at = null, status = case when p.link is null then 'advised' when p.m4 <= m then 'closed' when p.m3 <= m then 'seen' when p.m2 <= m then 'reported' when p.m1 <= m then 'taken' else 'ordered' end, started_at = case when p.link is not null then d0 + make_interval(mins => p.start_min + 6) end, taken_at = case when p.m1 <= m then d0 + make_interval(mins => p.m1) end, reported_at = case when p.m2 <= m then d0 + make_interval(mins => p.m2) end,
    seen_at = case when p.m3 <= m then d0 + make_interval(mins => p.m3) end, next_step = case when p.m3 <= m then 'fine' end, told_at = case when p.m4 <= m then d0 + make_interval(mins => p.m4) end, closed_at = case when p.m4 <= m then d0 + make_interval(mins => p.m4) end, task_id = case when p.m3 <= m then null when p.m2 <= m then p.link2 else p.link end
  from unnest(v_now) p where p.kind = 'order' and x.id = p.subject_id;
  -- Operation advised, and the cost told
  update crm.admission_case x set deleted_at = null, estimate_amount_paise = case when p.m1 <= m then (p.data ->> 'paise')::bigint end from unnest(v_now) p where p.kind = 'case' and x.id = p.subject_id;
  insert into crm.journey_instance (centre_id, journey_definition_id, person_id, subject_type, subject_id, stage_id, stage_entered_at, started_at, created_at, created_by) select p.centre_id, v_jc, p.person_id, 'admission_case', p.subject_id, s.id, d0 + make_interval(mins => p.start_min), d0 + make_interval(mins => p.start_min), d0 + make_interval(mins => p.start_min), v_demo
  from unnest(v_now) p join crm.stage s on s.journey_definition_id = v_jc and s.code = 'ADVISED' where p.kind = 'case' and not exists (select 1 from crm.journey_instance i where i.subject_type = 'admission_case' and i.subject_id = p.subject_id);
  insert into crm.estimate (id, centre_id, admission_case_id, latest_version_no, created_at, created_by) select p.subject_id, p.centre_id, p.subject_id, 1, d0 + make_interval(mins => p.m1), v_demo from unnest(v_now) p where p.kind = 'case' and p.m1 <= m on conflict do nothing;
  insert into crm.estimate_version (centre_id, estimate_id, version_no, kind, room_type, payer_type, lines, total_paise, shared_at, shared_by, created_at, created_by)
  select p.centre_id, p.subject_id, 1, 'package', c.room_type, c.payer_type, jsonb_build_array(jsonb_build_object('label', c.procedure_text || ' package', 'amount_paise', c.estimate_amount_paise)), c.estimate_amount_paise, d0 + make_interval(mins => p.m1), c.counsellor_staff_id, d0 + make_interval(mins => p.m1), v_demo from unnest(v_now) p join crm.admission_case c on c.id = p.subject_id where p.kind = 'case' and p.m1 <= m and not exists (select 1 from crm.estimate_version e where e.estimate_id = p.subject_id);
  update crm.journey_instance i set stage_id = s.id, stage_entered_at = d0 + make_interval(mins => p.m1) from unnest(v_now) p join crm.stage s on s.journey_definition_id = v_jc and s.code = 'ESTIMATE_SHARED' where p.kind = 'case' and p.m1 <= m and i.subject_type = 'admission_case' and i.subject_id = p.subject_id and i.ended_at is null;
  insert into crm.case_contact (centre_id, admission_case_id, kind, note, staff_id, contacted_at, created_at, created_by)
  select p.centre_id, p.subject_id, 'counselling', (select w.words from crm_private.demo_say w where w.kind = 'contact' order by md5(p.subject_id::text || w.words) limit 1), c.counsellor_staff_id, d0 + make_interval(mins => p.m1), d0 + make_interval(mins => p.m1), v_demo from unnest(v_now) p join crm.admission_case c on c.id = p.subject_id where p.kind = 'case' and p.m1 <= m and not exists (select 1 from crm.case_contact x where x.admission_case_id = p.subject_id);
  -- Enquiries
  update crm.lead l set deleted_at = null, attempts = case when p.m1 <= m then 1 else 0 end, first_response_at = case when p.m1 <= m then d0 + make_interval(mins => p.m1) end, contacted_at = case when p.m2 <= m then d0 + make_interval(mins => p.m1) end, closed_at = case when p.m2 <= m and p.data ->> 'out' = 'lost' then d0 + make_interval(mins => p.m2) end, lost_reason_id = case when p.m2 <= m and p.data ->> 'out' = 'lost' then (select r.id from crm.lost_reason r where r.code = 'NOT_RELEVANT' limit 1) end
  from unnest(v_now) p where p.kind = 'lead' and l.id = p.subject_id;
  update crm.appointment a set deleted_at = null from unnest(v_now) p where p.kind = 'lead' and a.id = p.link and p.m2 <= m;
  insert into crm.journey_instance (centre_id, journey_definition_id, person_id, subject_type, subject_id, stage_id, stage_entered_at, started_at, created_at, created_by) select p.centre_id, v_jl, p.person_id, 'lead', p.subject_id, s.id, d0 + make_interval(mins => p.start_min), d0 + make_interval(mins => p.start_min), d0 + make_interval(mins => p.start_min), v_demo
  from unnest(v_now) p join crm.stage s on s.journey_definition_id = v_jl and s.code = 'NEW' where p.kind = 'lead' and not exists (select 1 from crm.journey_instance i where i.subject_type = 'lead' and i.subject_id = p.subject_id);
  update crm.journey_instance i set stage_id = s.id, stage_entered_at = d0 + make_interval(mins => p.m1), ended_at = case when s.code = 'CLOSED' then d0 + make_interval(mins => p.m2) end, end_code = case when s.code = 'CLOSED' then 'lost' end
  from unnest(v_now) p join crm.stage s on s.journey_definition_id = v_jl and s.code = case when p.m2 is null or p.m2 > m then 'ATTEMPTED' when p.data ->> 'out' = 'booked' then 'APPOINTMENT_BOOKED' when p.data ->> 'out' = 'lost' then 'CLOSED' else 'CONTACTED' end where p.kind = 'lead' and p.m1 <= m and i.subject_type = 'lead' and i.subject_id = p.subject_id and i.ended_at is null;
  insert into crm.call (centre_id, person_id, lead_id, staff_id, direction, started_at, duration_seconds, disposition_code, status, match_status, created_at, created_by)
  select p.centre_id, p.person_id, p.subject_id, l.owner_staff_id, 'out', d0 + make_interval(mins => p.m1), case when p.m2 is null then 0 else 150 end, case when p.m2 is null then 'no_answer' else 'spoke' end, case when p.m2 is null then 'not_answered' else 'answered' end, 'matched', d0 + make_interval(mins => p.m1), v_demo from unnest(v_now) p join crm.lead l on l.id = p.subject_id where p.kind = 'lead' and p.m1 between k + 1 and m;
  -- Admissions of the day
  update crm.admission x set deleted_at = null, status = case when p.m1 <= m then 'admitted' else 'arrived' end, arrived_at = d0 + make_interval(mins => p.start_min), admitted_at = case when p.m1 <= m then d0 + make_interval(mins => p.m1) end, admission_case_id = p.link, current_bed_id = case when p.m1 <= m then p.link2 end, ward_accepted_at = case when p.m2 <= m then d0 + make_interval(mins => p.m2) end from unnest(v_now) p where p.kind = 'arrive' and x.id = p.subject_id;
  update crm.bed b set status = 'occupied', reserved_case_id = null, status_since = d0 + make_interval(mins => p.m1) from unnest(v_now) p where p.kind = 'arrive' and p.m1 <= m and b.id = p.link2 and b.status = 'reserved';
  insert into crm.bed_assignment (centre_id, admission_id, bed_id, from_at, kind, created_at, created_by) select p.centre_id, p.subject_id, p.link2, d0 + make_interval(mins => p.m1), 'admit', d0 + make_interval(mins => p.m1), v_demo from unnest(v_now) p where p.kind = 'arrive' and p.m1 <= m and not exists (select 1 from crm.bed_assignment b where b.admission_id = p.subject_id);
  update crm.admission_case c set closed_at = d0 + make_interval(mins => p.m1) from unnest(v_now) p where p.kind = 'arrive' and p.m1 <= m and c.id = p.link and c.closed_at is null;
  update crm.ot_booking o set admission_id = p.subject_id from unnest(v_now) p where p.kind = 'arrive' and p.m1 <= m and o.admission_case_id = p.link and o.admission_id is null and o.deleted_at is null;
  -- Theatre
  update crm.ot_booking o set status = case when p.m5 <= m then 'out' when p.m4 <= m then 'ended' when p.m3 <= m then 'started' when p.m2 <= m then 'in_ot' when p.m1 <= m then 'sent_for' else 'booked' end, sent_for_at = case when p.m1 <= m then d0 + make_interval(mins => p.m1) end, in_at = case when p.m2 <= m then d0 + make_interval(mins => p.m2) end, anaesthesia_at = case when p.m3 <= m then d0 + make_interval(mins => p.m3 - 10) end,
    started_at = case when p.m3 <= m then d0 + make_interval(mins => p.m3) end, ended_at = case when p.m4 <= m then d0 + make_interval(mins => p.m4) end, out_at = case when p.m5 <= m then d0 + make_interval(mins => p.m5) end, out_to = case when p.m5 <= m then 'ward' end from unnest(v_now) p where p.kind = 'theatre' and o.id = p.subject_id and p.m1 <= m;
  -- Going home
  update crm.discharge_case x set status = case when p.m5 <= m then 'left' else 'in_progress' end, fit_at = d0 + make_interval(mins => p.start_min), left_at = case when p.m5 <= m then d0 + make_interval(mins => p.m5) end from unnest(v_now) p where p.kind = 'discharge' and x.id = p.subject_id;
  update crm.discharge_step x set status = case when p.m1 <= m then 'done' else 'pending' end, started_at = d0 + make_interval(mins => p.start_min), done_at = case when p.m1 <= m then d0 + make_interval(mins => p.m1) end, task_id = p.link from unnest(v_now) p where p.kind = 'dstep' and x.id = p.subject_id;
  update crm.admission x set status = 'discharged', discharged_at = d0 + make_interval(mins => p.m5) from unnest(v_now) p where p.kind = 'discharge' and p.m5 <= m and x.id = p.link and x.status = 'admitted';
  update crm.bed b set status = 'cleaning', status_since = d0 + make_interval(mins => p.m5) from unnest(v_now) p join crm.admission x on x.id = p.link where p.kind = 'discharge' and p.m5 <= m and b.id = x.current_bed_id and b.status = 'occupied';
  -- Work that goes with it: it appears, and is done
  update crm.task t set deleted_at = null, started_at = d0 + make_interval(mins => p.start_min), created_at = d0 + make_interval(mins => p.start_min), due_at = d0 + make_interval(mins => p.start_min + p.m2), warn_at = d0 + make_interval(mins => p.start_min + (p.m2 * 0.75)::int), status = case when p.m1 <= m then 'done' else 'open' end, completed_at = case when p.m1 <= m then d0 + make_interval(mins => p.m1) end, in_time = case when p.m1 <= m then p.m1 <= p.start_min + p.m2 end
  from unnest(v_now) p where p.kind = 'task' and t.id = p.subject_id;
  -- Beds are cleaned after about half an hour
  update crm.bed b set status = 'ready', status_since = now() where b.status = 'cleaning' and b.status_since < now() - interval '50 minutes' and exists (select 1 from crm_private.demo_plan p join crm.admission x on x.id = p.link where p.day = crm_private.today_ist() and p.kind = 'discharge' and x.current_bed_id = b.id);
  -- The desks' own steps close these; here the clock moves the patient and the bed, so it closes them too.
  perform crm_private.finish_task(k.id, 'done', 'Done', 'screen', null, null) from crm.task k join crm.task_type tt on tt.id = k.task_type_id where k.status = 'open' and k.deleted_at is null
    and ((tt.code = 'DISCHARGE_LEAVE' and exists (select 1 from crm.discharge_case x where x.id = k.subject_id and x.status = 'left')) or (tt.code = 'BED_CLEAN' and exists (select 1 from crm.bed b where b.id = k.subject_id and b.status in ('ready', 'reserved', 'occupied'))));
  update crm_private.demo_state set clock_at = d0 + make_interval(mins => m);
  select array_agg(distinct p.person_id) into v from unnest(v_now) p where p.person_id is not null;
  perform set_config('crm.line_people', '', true);
  if v is not null and cardinality(v) < 400 then perform crm_private.line_refresh(v); end if;
  return coalesce(cardinality(v), 0);
end $fn$;
revoke execute on function crm_private.demo_day(uuid, int, int), crm_private.demo_clock(boolean) from public, anon, authenticated;

-- The start of a practice day: makes today's patients for every hospital, once, and brings the day up to the minute. After that demo_clock() is enough.
create or replace function crm_private.demo_morning() returns date language plpgsql set search_path = '' as $fn$
declare v_today date := crm_private.today_ist(); r record;
begin
  -- Two callers at the same moment would make the day twice.
  perform pg_advisory_xact_lock(hashtext('demo_morning'));
  if exists (select 1 from crm_private.demo_state where day = v_today) then perform crm_private.demo_clock(); return v_today; end if;
  for r in select c.id, x.v, x.e from (values ('SHILAJ', 70, 26), ('VASTRAL', 45, 16), ('GANDHINAGAR', 40, 14), ('HIMMATNAGAR', 35, 9), ('MODASA', 25, 8), ('PALANPUR', 25, 7)) x(code, v, e) join crm.centre c on c.code = x.code where c.active and c.deleted_at is null loop
    perform crm_private.demo_day(r.id, r.v, r.e);
  end loop;
  insert into crm_private.demo_state (day, living_until, clock_at) values (v_today, v_today + 60, null) on conflict (only_row) do update set day = excluded.day, clock_at = null;
  perform crm_private.demo_clock(true);
  return v_today;
end $fn$;
revoke execute on function crm_private.demo_morning() from public, anon, authenticated;
