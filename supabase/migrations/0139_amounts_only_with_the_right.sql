-- 0139: two older functions still gave amounts to people who do not hold financial.view: the page of one surgery patient (estimate, discounts, what
-- the insurer approved) and the grid of doctors (value of open estimates). Found by supabase/tests/money.sql, which asks every function as every role
-- without that right. Those desks still see that the cost was told, when, by whom, and whether the family agreed.
-- Rollback: run the functions again from 0117 (case_page) and from their last version before this file (consultant_grid).
do $$
declare
  v text; r record;
begin
  v := pg_get_functiondef('crm_private.case_page(uuid)'::regprocedure);
  for r in select * from (values
    (1, 'v_ins boolean; v_today date', 'v_ins boolean; v_money boolean; v_today date'),
    (2, 'v_ins := crm_private.can(''cashless.view'', c.centre_id);', 'v_ins := crm_private.can(''cashless.view'', c.centre_id); v_money := crm_private.can(''financial.view'', c.centre_id);'),
    (3, '''estimate_paise'', c.estimate_amount_paise, ''discount_paise'', c.discount_approved_paise)', '''estimate_paise'', case when v_money then c.estimate_amount_paise end, ''discount_paise'', case when v_money then c.discount_approved_paise else 0 end)'),
    (4, '''lines'', e.lines, ''total_paise'', e.total_paise, ''change'', e.change_percent, ''note'', e.note,', '''lines'', case when v_money then e.lines else ''[]''::jsonb end, ''total_paise'', case when v_money then e.total_paise end, ''change'', case when v_money then e.change_percent end, ''note'', case when v_money then e.note end,'),
    (5, 'where d.admission_case_id = c.id and d.deleted_at is null), ''[]''::jsonb),', 'where v_money and d.admission_case_id = c.id and d.deleted_at is null), ''[]''::jsonb),'),
    (6, '''asked_paise'', q.requested_paise, ''approved_paise'', q.approved_paise,', '''asked_paise'', case when v_money then q.requested_paise end, ''approved_paise'', case when v_money then q.approved_paise end,'),
    (7, '''can'', jsonb_build_object(''work'',', '''can'', jsonb_build_object(''money'', v_money, ''work'',')) x(n, was, is_now) order by n loop
    if position(r.was in v) = 0 then raise exception 'case_page: text % not found', r.n; end if;
    v := replace(v, r.was, r.is_now);
  end loop;
  execute v;
  v := pg_get_functiondef('crm_private.consultant_grid(date,date,uuid,uuid,uuid)'::regprocedure);
  if position('oc.n, oc.value, oc.old,' in v) = 0 then raise exception 'consultant_grid: text not found'; end if;
  execute replace(v, 'oc.n, oc.value, oc.old,', 'oc.n, case when c.centre_id = any ((select crm_private.centres_with(''financial.view''))::uuid[]) then oc.value end, oc.old,');
end $$;
