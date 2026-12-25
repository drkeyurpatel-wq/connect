-- Small additions found while building the call page and the doctor's day:
-- the call page knows the doctors for every call that can end in a booking, and whether the case is still open;
-- a doctor can call in their own next patient (the waiting-room screen then shows the token).
-- Touches nothing in public.
-- Rollback: put back call_card from 0113 and opd_step from 0109 (both with create or replace).

do $$ declare v text; r record; begin
  v := pg_get_functiondef('crm_private.call_card(uuid)'::regprocedure);
  for r in select * from (values
    ('v_code in (''CASE_FOLLOW_UP'', ''ADMIT_MISSED'', ''SURGERY_REDATE'') then ''admission_case''', 'v_code in (''CASE_FOLLOW_UP'', ''ADMIT_MISSED'', ''SURGERY_REDATE'', ''INSURANCE_TELL'') then ''admission_case'''),
    ('v_code in (''APPT_CONFIRM'', ''NO_SHOW_CALLBACK'', ''VISIT_BOOK'');', 'v_code in (''APPT_CONFIRM'', ''NO_SHOW_CALLBACK'', ''VISIT_BOOK'', ''FOLLOWUP'', ''TEST_TELL'', ''CASE_FOLLOW_UP'', ''ADMIT_MISSED'', ''SURGERY_REDATE'');'),
    ('''advised_at'', c.advised_at, ''planned_on''', '''consultant_id'', c.consultant_id, ''open'', c.closed_at is null and not exists (select 1 from crm.admission ad where ad.admission_case_id = c.id and ad.deleted_at is null and ad.status <> ''cancelled''), ''advised_at'', c.advised_at, ''planned_on'''),
    ('''doctor'', cs.full_name, ''next_step'', o.next_step', '''doctor'', cs.full_name, ''consultant_id'', o.consultant_id, ''next_step'', o.next_step')) as x(a, b) loop
    if position(r.a in v) = 0 then raise exception 'call_card has changed: %', r.a; end if;
    v := replace(v, r.a, r.b);
  end loop;
  execute v;
  v := pg_get_functiondef('crm_private.opd_step(uuid, text)'::regprocedure);
  if position('if not crm_private.can(''opd.manage'', v.centre_id) then' in v) = 0 then raise exception 'opd_step has changed'; end if;
  execute replace(v, 'if not crm_private.can(''opd.manage'', v.centre_id) then',
    'if not (crm_private.can(''opd.manage'', v.centre_id) or (p_step = ''called_in'' and crm_private.can(''opd.outcome'', v.centre_id) and v.consultant_id = crm_private.own_consultant_id())) then');
end $$;
