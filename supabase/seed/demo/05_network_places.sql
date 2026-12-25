-- Demo data at network scale, part 5: places and people for all six hospitals. Wards and beds (310), theatres, doctors with OPD hours,
-- and staff without a login so that work has an owner. Every row is created by "Health1 Demo Data" (mobile +919000000090), every
-- made-up doctor and staff member has "(demo)" in the name, and their numbers start with 55509, which no Indian mobile does.
-- 99_remove.sql clears it all. Used on the local test copy (docs/LOCAL_TEST_COPY.md); loading it on the live project needs the owner's yes.
do $places$
declare v_demo uuid := (select id from crm.staff where mobile = '+919000000090');
  m text[] := array['Rajesh','Mahesh','Dinesh','Jignesh','Nilesh','Hitesh','Bhavesh','Paresh','Kamlesh','Alpesh','Kalpesh','Rakesh','Vinod','Jayesh','Manoj','Sanjay','Ketan','Amit','Girish','Tushar','Vipul','Yogesh','Dilip','Samir','Imran','Dhruv','Parth','Karan','Nirav','Kunal'];
  f text[] := array['Hetal','Kinjal','Minal','Nisha','Pooja','Rashmi','Sejal','Sonal','Tejal','Vaishali','Zarina','Dimple','Khushbu','Nikita','Priyanka','Riddhi','Shital','Trupti','Aarti','Bhumika','Heena','Kajal','Jagruti','Daksha','Falguni','Nita','Parul','Sangita','Varsha','Dipti'];
  s text[] := array['Patel','Shah','Prajapati','Parmar','Solanki','Chauhan','Rathod','Makwana','Vaghela','Thakor','Desai','Joshi','Trivedi','Pandya','Panchal','Suthar','Barot','Raval','Chaudhary','Shaikh','Mansuri','Soni','Gohil','Dabhi'];
begin
  if v_demo is null then raise exception 'Run 01_people_and_places.sql first'; end if;
  perform setseed(0.4242);
  -- Wards
  insert into crm.ward (centre_id, code, name, floor, kind, display_order, created_by)
  select c.id, x.code, x.name, x.floor, x.kind, x.ord, v_demo
  from (values ('SHILAJ','HDU','High care','4','icu',5), ('SHILAJ','MW','Mother and child','5','ward',6),
    ('VASTRAL','GW','General ward','1','ward',1), ('VASTRAL','TS','Twin sharing','2','ward',2), ('VASTRAL','PR','Private rooms','3','ward',3), ('VASTRAL','ICU','ICU','4','icu',4), ('VASTRAL','MW','Mother and child','2','ward',5),
    ('GANDHINAGAR','GW','General ward','1','ward',1), ('GANDHINAGAR','TS','Twin sharing','2','ward',2), ('GANDHINAGAR','PR','Private rooms','3','ward',3), ('GANDHINAGAR','ICU','ICU','4','icu',4), ('GANDHINAGAR','MW','Mother and child','2','ward',5),
    ('HIMMATNAGAR','GW','General ward','1','ward',1), ('HIMMATNAGAR','TS','Twin sharing','2','ward',2), ('HIMMATNAGAR','PR','Private rooms','2','ward',3), ('HIMMATNAGAR','ICU','ICU','3','icu',4),
    ('MODASA','GW','General ward','1','ward',1), ('MODASA','TS','Twin sharing','1','ward',2), ('MODASA','PR','Private rooms','2','ward',3), ('MODASA','ICU','ICU','2','icu',4),
    ('PALANPUR','GW','General ward','1','ward',1), ('PALANPUR','TS','Twin sharing','1','ward',2), ('PALANPUR','PR','Private rooms','2','ward',3), ('PALANPUR','ICU','ICU','2','icu',4)) x(centre, code, name, floor, kind, ord)
  join crm.centre c on c.code = x.centre on conflict (centre_id, code) do nothing;
  -- Beds: how many each ward should have
  insert into crm.bed (centre_id, ward_id, code, room_type, display_order, status, created_by)
  select w.centre_id, w.id, w.code || '-' || lpad(g.n::text, 2, '0'), case w.code when 'GW' then 'General' when 'MW' then 'General' when 'TS' then 'Twin sharing' when 'PR' then 'Private' else 'ICU' end, g.n, 'ready', v_demo
  from (values ('SHILAJ','GW',24), ('SHILAJ','TS',20), ('SHILAJ','PR',22), ('SHILAJ','ICU',14), ('SHILAJ','HDU',8), ('SHILAJ','MW',12),
    ('VASTRAL','GW',18), ('VASTRAL','TS',14), ('VASTRAL','PR',12), ('VASTRAL','ICU',10), ('VASTRAL','MW',6),
    ('GANDHINAGAR','GW',14), ('GANDHINAGAR','TS',12), ('GANDHINAGAR','PR',12), ('GANDHINAGAR','ICU',8), ('GANDHINAGAR','MW',4),
    ('HIMMATNAGAR','GW',16), ('HIMMATNAGAR','TS',10), ('HIMMATNAGAR','PR',6), ('HIMMATNAGAR','ICU',8),
    ('MODASA','GW',14), ('MODASA','TS',6), ('MODASA','PR',4), ('MODASA','ICU',6),
    ('PALANPUR','GW',14), ('PALANPUR','TS',6), ('PALANPUR','PR',4), ('PALANPUR','ICU',6)) x(centre, ward, n)
  join crm.centre c on c.code = x.centre join crm.ward w on w.centre_id = c.id and w.code = x.ward and w.deleted_at is null
  cross join lateral generate_series(1, x.n) g(n) on conflict (centre_id, code) do nothing;
  -- Theatres
  insert into crm.theatre (centre_id, code, name, kind, display_order, created_by)
  select c.id, x.code, x.name, x.kind, x.ord, v_demo
  from (values ('SHILAJ','OT3','Theatre 3','ot',4), ('SHILAJ','OT4','Theatre 4','ot',5), ('VASTRAL','OT1','Theatre 1','ot',1), ('VASTRAL','OT2','Theatre 2','ot',2), ('VASTRAL','CATH','Cath lab','cath_lab',3),
    ('GANDHINAGAR','OT1','Theatre 1','ot',1), ('GANDHINAGAR','OT2','Theatre 2','ot',2), ('GANDHINAGAR','CATH','Cath lab','cath_lab',3), ('HIMMATNAGAR','OT1','Theatre 1','ot',1), ('HIMMATNAGAR','OT2','Theatre 2','ot',2), ('HIMMATNAGAR','CATH','Cath lab','cath_lab',3),
    ('MODASA','OT1','Theatre 1','ot',1), ('MODASA','CATH','Cath lab','cath_lab',2), ('PALANPUR','OT1','Theatre 1','ot',1), ('PALANPUR','CATH','Cath lab','cath_lab',2)) x(centre, code, name, kind, ord)
  join crm.centre c on c.code = x.centre on conflict (centre_id, code) do nothing;
  -- Doctors
  insert into crm.consultant (centre_id, speciality_id, full_name, display_order, created_by)
  select c.id, sp.id, x.name || ' (demo)', 20 + row_number() over (partition by c.id order by x.name), v_demo
  from (values ('SHILAJ','Dr Vivek Rana','orthopedics'), ('SHILAJ','Dr Kartik Vyas','spine_surgery'), ('SHILAJ','Dr Hemant Oza','cardiology'), ('SHILAJ','Dr Jay Bhavsar','urology'), ('SHILAJ','Dr Nikhil Parikh','gi_surgery'),
    ('SHILAJ','Dr Ritu Malhotra','oncology'), ('SHILAJ','Dr Devang Thakkar','surgical_oncology'), ('SHILAJ','Dr Alok Naik','nephrology'), ('SHILAJ','Dr Mona Kapadia','pulmonology'), ('SHILAJ','Dr Suresh Amin','internal_medicine'),
    ('SHILAJ','Dr Yash Pathak','neurosurgery'), ('SHILAJ','Dr Pallavi Dave','pediatrics'), ('SHILAJ','Dr Krunal Sheth','ent'),
    ('VASTRAL','Dr Bhargav Patel','orthopedics'), ('VASTRAL','Dr Manan Shukla','joint_replacement'), ('VASTRAL','Dr Tejas Parekh','cardiology'), ('VASTRAL','Dr Falguni Raval','general_surgery'), ('VASTRAL','Dr Sweta Jani','gynecology'),
    ('VASTRAL','Dr Ronak Acharya','urology'), ('VASTRAL','Dr Prakash Bhatt','internal_medicine'), ('VASTRAL','Dr Ankit Solanki','neurology'), ('VASTRAL','Dr Rupal Shah','nephrology'), ('VASTRAL','Dr Chirag Vora','pulmonology'), ('VASTRAL','Dr Mitali Gandhi','ent'), ('VASTRAL','Dr Hiral Modi','pediatrics'),
    ('GANDHINAGAR','Dr Saurabh Trivedi','joint_replacement'), ('GANDHINAGAR','Dr Dhaval Barot','orthopedics'), ('GANDHINAGAR','Dr Ishita Pandya','cardiology'), ('GANDHINAGAR','Dr Kunjan Desai','general_surgery'), ('GANDHINAGAR','Dr Nandini Rao','gynecology'),
    ('GANDHINAGAR','Dr Parag Mistry','urology'), ('GANDHINAGAR','Dr Vandana Joshi','internal_medicine'), ('GANDHINAGAR','Dr Amol Kulkarni','gastroenterology'), ('GANDHINAGAR','Dr Reema Khatri','ophthalmology'), ('GANDHINAGAR','Dr Tapan Dalal','neurology'),
    ('HIMMATNAGAR','Dr Jaydeep Chaudhary','orthopedics'), ('HIMMATNAGAR','Dr Harsh Suthar','joint_replacement'), ('HIMMATNAGAR','Dr Nimesh Patel','cardiology'), ('HIMMATNAGAR','Dr Bhavin Prajapati','general_surgery'), ('HIMMATNAGAR','Dr Kruti Soni','gynecology'),
    ('HIMMATNAGAR','Dr Mehul Vaghela','internal_medicine'), ('HIMMATNAGAR','Dr Ashish Panchal','urology'), ('HIMMATNAGAR','Dr Avani Parmar','pediatrics'),
    ('MODASA','Dr Imtiyaz Mansuri','orthopedics'), ('MODASA','Dr Darshan Upadhyay','cardiology'), ('MODASA','Dr Sagar Rathod','general_surgery'), ('MODASA','Dr Jinal Patel','gynecology'), ('MODASA','Dr Rahul Damor','internal_medicine'), ('MODASA','Dr Nirali Thakor','pediatrics'), ('MODASA','Dr Vatsal Shah','urology'),
    ('PALANPUR','Dr Lalit Chauhan','orthopedics'), ('PALANPUR','Dr Urvi Mehta','cardiology'), ('PALANPUR','Dr Hardik Rabari','general_surgery'), ('PALANPUR','Dr Sonal Chaudhary','gynecology'), ('PALANPUR','Dr Firoz Pathan','internal_medicine'), ('PALANPUR','Dr Tanvi Shah','neurology'), ('PALANPUR','Dr Milind Joshi','nephrology')) x(centre, name, spec)
  join crm.centre c on c.code = x.centre join crm.speciality sp on sp.code = x.spec and sp.deleted_at is null
  where not exists (select 1 from crm.consultant k where k.full_name = x.name || ' (demo)' and k.deleted_at is null);
  insert into crm.consultant_centre (centre_id, consultant_id, created_by) select k.centre_id, k.id, v_demo from crm.consultant k where k.full_name like '%(demo)' and k.deleted_at is null on conflict (centre_id, consultant_id) do nothing;
  insert into crm.consultant_session (centre_id, consultant_id, weekday, start_time, end_time, slot_minutes, capacity_per_slot, created_by)
  select k.centre_id, k.id, d.d, t.a, t.b, 15, 2, v_demo from crm.consultant k cross join generate_series(1, 6) d(d) cross join (values (time '09:30', time '13:30'), (time '17:00', time '20:00')) t(a, b)
  where k.full_name like '%(demo)' and k.deleted_at is null and not exists (select 1 from crm.consultant_session z where z.consultant_id = k.id and z.deleted_at is null);
  -- Staff without a login
  with want as (
    select c.id as centre_id, r.id as role_id, g.n, row_number() over (order by c.code, r.code, g.n) as no
    from (values ('call_centre_agent',4,3,2,2,1,1), ('counsellor',4,3,2,2,1,1), ('cashless_desk',3,2,2,1,1,1), ('front_desk',4,3,2,2,1,1), ('admission_desk',2,1,1,1,1,1), ('nursing_incharge',5,3,3,2,2,2), ('patient_coordinator',3,2,2,1,1,1),
      ('ot_coordinator',2,1,1,1,1,1), ('diagnostics_desk',2,2,1,1,1,1), ('billing',2,1,1,1,1,1), ('pharmacy',1,1,1,1,1,1), ('room_coordinator',2,1,1,1,1,1), ('followup_desk',3,2,2,1,1,1)) x(role, sh, va, ga, hi, mo, pa)
    join crm.role r on r.code = x.role cross join crm.centre c
    cross join lateral generate_series(1, case c.code when 'SHILAJ' then x.sh when 'VASTRAL' then x.va when 'GANDHINAGAR' then x.ga when 'HIMMATNAGAR' then x.hi when 'MODASA' then x.mo when 'PALANPUR' then x.pa else 0 end) g(n)
    where c.deleted_at is null and not exists (select 1 from crm.staff z where z.mobile = '+915550900001')),
  person as materialized (select w.*, gen_random_uuid() as id, (case when random() < 0.62 then f[1 + floor(random() * 30)::int] else m[1 + floor(random() * 30)::int] end) || ' ' || s[1 + floor(random() * 24)::int] || ' (demo)' as full_name from want w),
  st as (insert into crm.staff (id, centre_id, full_name, mobile, preferred_language, created_by) select p.id, p.centre_id, p.full_name, '+9155509' || lpad(p.no::text, 5, '0'), 'gu', v_demo from person p returning id)
  insert into crm.staff_role (staff_id, role_id, centre_id, created_by) select p.id, p.role_id, p.centre_id, v_demo from person p;
end $places$;
select c.code, (select count(*) from crm.bed b where b.centre_id = c.id and b.deleted_at is null and b.active) beds, (select count(*) from crm.theatre t where t.centre_id = c.id and t.deleted_at is null) theatres,
  (select count(*) from crm.consultant k where k.centre_id = c.id and k.deleted_at is null and k.active) doctors, (select count(*) from crm.staff s where s.centre_id = c.id and s.active and s.deleted_at is null) staff from crm.centre c order by 1;
