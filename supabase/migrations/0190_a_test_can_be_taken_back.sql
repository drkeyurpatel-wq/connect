-- 0190: the tests desk plans too, a test that was ordered by mistake can be taken back, and nobody who leaves against advice is called fit.
--   1. order_plan, and the panel beside the list: whoever works at the tests desk may also say "the patient is here", "another day", "somewhere else" or "does not want it". Until now only the front desk,
--      the call centre and the other desks that plan could. A patient who came straight to the lab, or who left it without the test, stood on the list of the tests desk with nothing to press.
--   2. order_step: whoever may order tests for this patient may cancel one as long as nothing was done yet. Until now only the tests desk could, so a ward could not take back its own mistake.
--   3. The panel offers only the reasons that fit a test, and offers them also for a test that is to be done now.
--   4. A patient who leaves against the doctor's advice: the family was told "Fit to go home: discharge papers are being made", and the timeline said "Fit to go home". Both were wrong. The family now gets
--      no message at that moment, and the timeline says that the patient leaves against advice, or is fit to travel to another hospital.
--   5. A patient who comes before the planned day (the evening before the operation) can be checked in: from two days before, the same patients as on the list of arrivals. Until now the button only came up
--      on the planned day itself.
-- Touches nothing in public. Changes no table.
-- Rollback: order_plan, order_step, side_more, case_more, event_family_update and stay_log as they stand after 0189 (the pieces put in below, taken out again).
select crm_private.put_in('crm_private.order_plan(uuid, text, date, text, text)', '''order.manage''', array[
  'if not crm_private.can_plan(o.centre_id) then', 'if not (crm_private.can_plan(o.centre_id) or crm_private.can(''order.manage'', o.centre_id)) then']);

select crm_private.put_in('crm_private.order_step(uuid, text, boolean)', '''order.place''', array[
  'if not (crm_private.can(''order.manage'', o.centre_id) or (p_step = ''reported''',
  'if not (crm_private.can(''order.manage'', o.centre_id) or (p_step = ''cancelled'' and o.status in (''advised'', ''ordered'') and crm_private.can_for(''order.place'', o.centre_id, o.person_id)) or (p_step = ''reported''']);

select crm_private.put_in('crm_private.side_more(crm.line_row)', '''can_cancel''', array[
  'or crm_private.can(''followup.work'', c) or crm_private.can(''case.work'', c))),
      ''reasons'', case when o.status = ''advised'' then',
  'or crm_private.can(''followup.work'', c) or crm_private.can(''case.work'', c) or crm_private.can(''order.manage'', c)),
        ''can_cancel'', crm_private.can(''order.manage'', c) or crm_private.can(''order.place'', c)),
      ''reasons'', case when o.status in (''advised'', ''ordered'') then',
  'from crm.decline_reason r where r.active and r.deleted_at is null) end)
      into v from crm.care_order o', 'from crm.decline_reason r where r.for_tests and r.active and r.deleted_at is null) end)
      into v from crm.care_order o']);

select crm_private.put_in('crm_private.event_family_update()', '''against_advice''', array[
  'when ''death'' then return null;', 'when ''death'' then return null;
      when ''against_advice'' then if v_kind = ''fit_to_go'' then return null; end if;']);

select crm_private.put_in('crm_private.stay_log(crm.admission)', '''leaves_against''', array[
  'union all select d.fit_at, ''fit'', ''stay'', null, null,', 'union all select d.fit_at, case d.discharge_type when ''against_advice'' then ''leaves_against'' when ''referred_out'' then ''fit_travel'' else ''fit'' end, ''stay'', null, null,']);

select crm_private.put_in('crm_private.side_more(crm.line_row)', 'planned_admission_on <= v_today + 2', array[
  '''can_arrive'', k.planned_admission_on <= v_today and', '''can_arrive'', k.planned_admission_on <= v_today + 2 and']);

select crm_private.put_in('crm_private.case_more(crm.admission_case)', 'planned_admission_on <= crm_private.today_ist() + 2', array[
  '''arrive'', c.closed_at is null and c.planned_admission_on <= crm_private.today_ist() and', '''arrive'', c.closed_at is null and c.planned_admission_on <= crm_private.today_ist() + 2 and']);
