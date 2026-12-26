-- 0206: a request to an insurer that is taken back is told.
-- The history of a patient said "Sent to" the insurer and never that the request was taken back, so the next colleague thought it was still with them. The history on the chart and in the panel now says so, with the reason that was written down.
-- Safe to run twice; run it again after the files of chart_log (0132, 0179, 0199, 0200). Rollback: run those files again.
do $do$ declare r record; begin
  for r in select p.oid::regprocedure::text as sig from pg_proc p where p.pronamespace = 'crm_private'::regnamespace and p.proname = 'chart_log' loop
    perform crm_private.put_in(r.sig, 'insurer_withdrawn', array[
      $a$    union all select q.decided_at, 'insurer_' || q.status, 'money',$a$,
      $b$    union all select q.decided_at, 'insurer_withdrawn', 'money', p.name, q.note, null, '/cashless/' || q.id, null from crm.insurance_request q left join crm.payer p on p.id = q.payer_id where q.centre_id = any (v_ins) and q.person_id = p_person and q.deleted_at is null and q.decided_at is not null and q.status = 'withdrawn'
    union all select q.decided_at, 'insurer_' || q.status, 'money',$b$]);
  end loop;
end $do$;
