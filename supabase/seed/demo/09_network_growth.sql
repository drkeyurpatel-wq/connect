-- Demo data at network scale, part 9: advertising. Campaigns online, on hoardings, in print and on the radio, what was spent on them week by week,
-- how often their links were opened, and the made-up enquiries of 06 and 07 given to the campaign that brought them. Rows are created_by the demo
-- staff record, so 99_remove.sql takes them away with the rest. Can be run again: campaigns that exist stay, only what is missing is added.
do $$
declare v_demo uuid := (select id from crm.staff where mobile = '+919000000090'); v_today date := crm_private.today_ist(); r record; v_id uuid; w int; v_week date; v_paid bigint;
begin
  if v_demo is null then raise exception 'Run 01_people_and_places.sql first'; end if;
  for r in select * from (values
      ('DEMO-AD-KNEE', 'Knee pain, walk again', 'META_LEAD_FORM', 'online', null, array['joint_replacement', 'orthopedics'], 45000, 1100000, 150),
      ('DEMO-AD-KNEECOST', 'Knee replacement cost', 'GOOGLE_LEAD_FORM', 'online', null, array['joint_replacement', 'orthopedics'], 38000, 1000000, 150),
      ('DEMO-AD-PMJAY', 'Angioplasty free under PMJAY', 'META_LEAD_FORM', 'online', 'Himmatnagar', array['cardiology'], 9000, 150000, 90),
      ('DEMO-AD-HEART', 'Heart check before winter', 'META_LEAD_FORM', 'online', null, array['cardiology'], 30000, 420000, 75),
      ('DEMO-AD-HERNIA', 'Hernia and gall bladder, keyhole', 'GOOGLE_LEAD_FORM', 'online', null, array['general_surgery', 'gi_surgery'], 28000, 700000, 140),
      ('DEMO-AD-BIRTH', 'Normal delivery package', 'META_LEAD_FORM', 'online', 'Vastral', array['gynecology'], 14000, 300000, 120),
      ('DEMO-AD-FIBROID', 'Fibroid, keyhole', 'GOOGLE_LEAD_FORM', 'online', null, array['gynecology'], 12000, 250000, 110),
      ('DEMO-AD-STONE', 'Kidney stone, home the same day', 'GOOGLE_LEAD_FORM', 'online', null, array['urology', 'nephrology'], 16000, 350000, 120),
      ('DEMO-AD-SPINE', 'Spine clinic', 'META_LEAD_FORM', 'online', null, array['spine_surgery', 'neurosurgery', 'neurology'], 15000, 300000, 100),
      ('DEMO-AD-CANCER', 'Cancer: a second opinion in two days', 'GOOGLE_LEAD_FORM', 'online', null, array['surgical_oncology', 'oncology'], 11000, 250000, 100),
      ('DEMO-AD-CHILD', 'Children''s clinic in the evening', 'META_LEAD_FORM', 'online', 'Vastral', array['pediatrics'], 7000, 120000, 80),
      ('DEMO-AD-EYE', 'Cataract day', 'META_LEAD_FORM', 'online', null, array['ophthalmology'], 5000, 80000, 70),
      ('DEMO-AD-HEALTH', 'Health1 near you', 'META_LEAD_FORM', 'online', null, array[]::text[], 18000, 400000, 160),
      ('DEMO-AD-HOARD', 'Hoardings on SG highway', 'HOARDING', 'hoarding', 'Shilaj', array[]::text[], 15000, 250000, 90),
      ('DEMO-AD-PAPER', 'Newspaper: knee day on Sunday', 'PRINT', 'print', null, array['joint_replacement', 'orthopedics'], 35000, 250000, 35),
      ('DEMO-AD-RADIO', 'Radio: listen to your heart', 'RADIO', 'radio', null, array['cardiology'], 10000, 90000, 60)) x(code, name, source, kind, place, specs, week, budget, days) loop
    select id into v_id from crm.campaign where code = r.code and deleted_at is null;
    if v_id is null then
      insert into crm.campaign (centre_id, source_id, speciality_id, code, name, kind, starts_on, ends_on, active, budget_paise, short_code, created_at, created_by)
      values ((select c.id from crm.centre c where c.name = 'Health1 ' || r.place), (select s.id from crm.source s where s.code = r.source and s.deleted_at is null order by s.centre_id nulls first limit 1), (select p.id from crm.speciality p where p.code = r.specs[1] and p.deleted_at is null), r.code, r.name, r.kind, v_today - r.days, case when r.days < 50 then v_today + 10 end, true, r.budget * 100,
        lower(replace(r.code, 'DEMO-AD-', 'd')), (v_today - r.days)::timestamp at time zone 'Asia/Kolkata', v_demo) returning id into v_id;
      for w in 0 .. r.days / 7 loop
        v_week := v_today - w * 7; exit when v_week < v_today - r.days; v_paid := round(r.week * (0.8 + random() * 0.4) / 100) * 100 * 100;
        insert into crm.offline_spend (centre_id, campaign_id, spent_on, amount_paise, description, created_at, created_by) select coalesce(c.centre_id, (select x.id from crm.centre x where x.name = 'Health1 Shilaj')), c.id, v_week, v_paid, 'Week to ' || to_char(v_week, 'DD Mon'), v_week::timestamp at time zone 'Asia/Kolkata', v_demo from crm.campaign c where c.id = v_id;
      end loop;
      if r.kind in ('online', 'hoarding') then
        insert into crm.campaign_click (campaign_id, clicked_at, device) select v_id, now() - random() * make_interval(days => least(r.days, 60)), case when random() < 0.86 then 'phone' else 'computer' end from generate_series(1, (r.week / 45.0 * least(r.days, 60) / 7.0)::int) g;
      end if;
    end if;
    -- The enquiries of this source and speciality that have no campaign yet; some always stay without one, as in real life.
    update crm.lead l set campaign_id = v_id from crm.source s, crm.speciality p
      where s.id = l.source_id and p.id = l.speciality_id and l.campaign_id is null and l.created_by = v_demo and l.deleted_at is null and l.created_at >= (v_today - r.days)::timestamp at time zone 'Asia/Kolkata'
        and (s.code = r.source or (r.kind in ('hoarding', 'print', 'radio') and s.code = 'INBOUND_CALL')) and (cardinality(r.specs) = 0 or p.code = any (r.specs)) and (r.place is null or l.centre_id = (select c.id from crm.centre c where c.name = 'Health1 ' || r.place))
        and (abs(hashtext(l.id::text)) % 100) < case when r.kind = 'online' then case when r.code in ('DEMO-AD-KNEE', 'DEMO-AD-KNEECOST', 'DEMO-AD-HERNIA') then 88 when r.code = 'DEMO-AD-HEALTH' then 70 else 82 end else 12 end;
  end loop;
end $$;

-- The page two of these ads lead to. For all hospitals: the form asks the patient for the nearest one.
insert into crm.landing_page (centre_id, campaign_id, slug, title, template, language, status, published_at, blocks, created_at, created_by)
select (select x.id from crm.centre x where x.name = 'Health1 Shilaj'), c.id, y.slug, y.title, 'speciality', y.lang, 'published', now() - interval '30 days', y.blocks, now() - interval '31 days', (select id from crm.staff where mobile = '+919000000090')
from (values ('DEMO-AD-KNEE', 'demo-knee-pain', 'Knee pain? Walk again. (demo)', 'en', $j$[
    {"type": "hero", "heading": "Knee pain? Walk again.", "subheading": "See an orthopaedic doctor at the Health1 hospital nearest to you."},
    {"type": "text", "heading": "How the visit goes", "body": "The doctor asks about your pain and examines the knee.\nIf a test is needed, it is done in the same hospital.\nYou go home with a clear plan: exercises, medicines, or the talk about an operation."},
    {"type": "faq", "heading": "Common questions", "items": ["Does every knee pain need an operation? | No. The doctor examines you first and explains the choices.", "What should I bring? | Old reports, X-rays and the list of your medicines.", "Can my family come with me? | Yes, please bring somebody who helps you at home.", "Do you take insurance? | Yes. Bring your card, the insurance desk checks it with you."]},
    {"type": "form", "heading": "Book a visit"}]$j$::jsonb),
  ('DEMO-AD-HEART', 'demo-heart-check', 'હૃદયની તપાસ (demo)', 'gu', $j$[
    {"type": "hero", "heading": "શિયાળા પહેલાં હૃદયની તપાસ કરાવો", "subheading": "તમારી નજીકની Health1 હોસ્પિટલમાં હૃદયના ડૉક્ટરને મળો."},
    {"type": "text", "heading": "મુલાકાતમાં શું થાય છે", "body": "ડૉક્ટર તમારી તકલીફ સાંભળે છે અને તપાસ કરે છે.\nજરૂર હોય તો ECG અને લોહીની તપાસ એ જ હોસ્પિટલમાં થાય છે.\nડૉક્ટર તમને સમજાવે છે કે આગળ શું કરવું."},
    {"type": "form", "heading": "મુલાકાત નક્કી કરો"}]$j$::jsonb)) y(code, slug, title, lang, blocks)
join crm.campaign c on c.code = y.code and c.deleted_at is null
where not exists (select 1 from crm.landing_page l where l.slug = y.slug);
