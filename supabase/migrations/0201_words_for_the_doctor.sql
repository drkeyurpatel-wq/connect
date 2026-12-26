-- 0201: what a doctor reads about the own patients.
-- 1. "First visit" stood beside a patient who had been here in the morning, was sent for an X-ray and came back with it: the doctor's list looked only at the days before today. Every earlier visit counts now, today's included.
-- 2. The AI layer told the doctor "Call the doctor now" about the doctor's own critical report. A rule may have words of its own for the doctor (crm.risk_rule.advice_doctor, Settings, "What raises the risk of losing a patient").
--    They are put in where the reasons are read: the panel, the chart, the page of a surgery patient and of a stay. Every other desk reads what it read before.
-- Safe to run twice; run it again after any file that writes doctor_day, side, chart, case_more or stay_page anew. Rollback: empty advice_doctor; run the older file of doctor_day again.
select crm_private.put_in((select p.oid::regprocedure::text from pg_proc p where p.pronamespace = 'crm_private'::regnamespace and p.proname = 'doctor_day'), 'b.arrived_at < x.arrived_at', array[
  $a$where b.person_id = x.person_id and b.deleted_at is null and b.status <> 'cancelled' and b.visit_date < v_today)$a$, $b$where b.person_id = x.person_id and b.deleted_at is null and b.status <> 'cancelled' and b.arrived_at < x.arrived_at)$b$,
  $a$where b.person_id = a.person_id and b.deleted_at is null and b.status <> 'cancelled' and b.visit_date < v_today)$a$, $b$where b.person_id = a.person_id and b.deleted_at is null and b.status <> 'cancelled' and b.arrived_at < greatest(a.slot_start, now()))$b$]);

alter table crm.risk_rule add column if not exists advice_doctor text;
comment on column crm.risk_rule.advice_doctor is 'What the doctor of the patient reads instead of the advice. Empty: the same words as everybody.';
update crm.risk_rule r set advice_doctor = x.words from (values ('CRITICAL', 'Look at the report now.'), ('REPORT_WAIT', 'Look at the report today.'), ('COMPARING', 'Call the patient today.'), ('LONG_STAY', 'Name a new day for going home.'),
  ('RED_FLAG', 'Please speak to the patient today.'), ('EMERGENCY_COMING', 'Be ready for the patient.')) x(code, words) where r.code = x.code and r.advice_doctor is null and r.deleted_at is null;

create or replace function crm_private.reasons_read(p_reasons jsonb)
returns jsonb language plpgsql stable security definer set search_path to ''
as $$
begin
  if p_reasons is null or crm_private.own_consultant_id() is null then return p_reasons; end if;
  return (select coalesce(jsonb_agg(case when u.words is not null and x.r ? 'advice' then x.r || jsonb_build_object('advice', u.words) else x.r end order by x.n), '[]'::jsonb)
    from jsonb_array_elements(p_reasons) with ordinality x(r, n)
    left join lateral (select k.advice_doctor as words from crm.risk_rule k where k.code = x.r ->> 'code' and k.deleted_at is null and nullif(btrim(k.advice_doctor), '') is not null limit 1) u on true);
end $$;
comment on function crm_private.reasons_read(jsonb) is 'The reasons of a patient in the words of the reader: a doctor reads what the doctor can do.';
revoke execute on function crm_private.reasons_read(jsonb) from public, anon, authenticated;

select crm_private.put_in('crm_private.side(text,uuid)', 'reasons_read', array[
  $a$'reasons', case when v_contact and crm_private.here_of(pe.id, v_centre) is null then l.reasons else ($a$, $b$'reasons', crm_private.reasons_read(case when v_contact and crm_private.here_of(pe.id, v_centre) is null then l.reasons else ($b$,
  $a$from jsonb_array_elements(l.reasons) with ordinality x(r, n)) end, 'late_from'$a$, $b$from jsonb_array_elements(l.reasons) with ordinality x(r, n)) end), 'late_from'$b$]);
do $do$ declare r record; begin
  for r in select p.oid::regprocedure::text as sig, p.proname from pg_proc p where p.pronamespace = 'crm_private'::regnamespace and p.proname in ('chart', 'stay_page', 'case_more') loop
    perform crm_private.put_in(r.sig, 'reasons_read', case r.proname
      when 'chart' then array[$a$'reasons', case when s.may then l.reasons else '[]'::jsonb end,$a$, $b$'reasons', crm_private.reasons_read(case when s.may then l.reasons else '[]'::jsonb end),$b$]
      when 'stay_page' then array[$a$'reasons', l.reasons) end,$a$, $b$'reasons', crm_private.reasons_read(l.reasons)) end,$b$]
      else array[$a$'reasons', (select coalesce(jsonb_agg(case when (v_here$a$, $b$'reasons', crm_private.reasons_read((select coalesce(jsonb_agg(case when (v_here$b$,
        $a$from jsonb_array_elements(l.reasons) r where crm_private.can('case.view', c.centre_id))) end,$a$, $b$from jsonb_array_elements(l.reasons) r where crm_private.can('case.view', c.centre_id)))) end,$b$] end);
  end loop;
end $do$;
