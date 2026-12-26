-- One page for each thing: a request to an insurer and a theatre booking are worked on where the patient is, on the page of the operation or of the stay.
--   request_facts: what every screen shows of one request, with the dates of its way and what was asked and answered.
--   case_page: opens for the surgeon of the booking when the case belongs to another doctor, and for the billing desk, which has to know what is
--   planned and what the insurer gives. Like theatre, rooms and wards, billing sees no talks with the family and no reasons.
-- Touches nothing in public. Rollback: create or replace case_page, stay_page, case_more and side_more from 0153 to 0155.

create or replace function crm_private.request_facts(q crm.insurance_request) returns jsonb language sql stable security definer set search_path = '' as $fn$
  select jsonb_build_object('id', q.id, 'status', q.status, 'kind', q.kind, 'payer', (select y.name from crm.payer y where y.id = q.payer_id), 'tpa', q.tpa_name, 'ref', q.claim_ref,
    'given', case when m.see then q.approved_paise end, 'asked', case when m.see then q.requested_paise end, 'note', q.note, 'query', q.query_text,
    'made_at', q.created_at, 'made_by', (select s.full_name from crm.staff s where s.id = q.created_by), 'sent_at', q.sent_at, 'query_at', q.query_at, 'answered_at', q.answered_at, 'decided_at', q.decided_at, 'can', crm_private.can('cashless.manage', q.centre_id))
  from (select crm_private.can('financial.view', q.centre_id) as see) m;
$fn$;
revoke all on function crm_private.request_facts(crm.insurance_request) from public, anon, authenticated;

select crm_private.put_in('crm_private.case_page(uuid)', 'request_facts', array[
  $a$'insurance', case when v_ins then coalesce((select jsonb_agg(jsonb_build_object('id', q.id, 'kind', q.kind, 'status', q.status, 'payer', py.name, 'asked_paise', case when v_money then q.requested_paise end, 'approved_paise', case when v_money then q.approved_paise end, 'sent_at', q.sent_at, 'decided_at', q.decided_at) order by q.created_at desc)
        from crm.insurance_request q left join crm.payer py on py.id = q.payer_id where q.admission_case_id = c.id and q.deleted_at is null), '[]'::jsonb) end,$a$,
  $b$'insurance', case when v_ins then coalesce((select jsonb_agg(crm_private.request_facts(q) order by q.status in ('to_send', 'sent', 'query') desc, q.created_at desc) from crm.insurance_request q where q.admission_case_id = c.id and q.deleted_at is null), '[]'::jsonb) end,$b$,
  $a$if c.id is null or not (v_view or crm_private.can('checklist.work', c.centre_id)) or (v_own is not null and c.consultant_id is distinct from v_own) then return null; end if;$a$,
  $b$if c.id is null or not (v_view or crm_private.can('checklist.work', c.centre_id) or crm_private.can('cashless.view', c.centre_id))
    or (v_own is not null and c.consultant_id is distinct from v_own and not exists (select 1 from crm.ot_booking s where s.admission_case_id = c.id and s.consultant_id = v_own and s.deleted_at is null)) then return null; end if;$b$]);

select crm_private.put_in('crm_private.stay_page(uuid)', 'request_facts', array[
  $a$jsonb_agg(jsonb_build_object('id', q.id, 'status', q.status, 'kind', q.kind, 'payer', (select y.name from crm.payer y where y.id = q.payer_id), 'tpa', q.tpa_name, 'ref', q.claim_ref, 'given', case when v_money then q.approved_paise end, 'asked', case when v_money then q.requested_paise end, 'note', q.note, 'sent_at', q.sent_at, 'decided_at', q.decided_at, 'query', q.query_text, 'can', crm_private.can('cashless.manage', c)) order by$a$,
  $b$jsonb_agg(crm_private.request_facts(q) order by$b$]);

-- Who operates: not always the doctor who advised it.
select crm_private.put_in('crm_private.case_more(crm.admission_case)', '''surgeon''', array[$a$'status', o.status, 'anaesthetist',$a$, $b$'status', o.status, 'surgeon', (select co.full_name from crm.consultant co where co.id = o.consultant_id), 'anaesthetist',$b$]);
select crm_private.put_in('crm_private.stay_page(uuid)', '''surgeon''', array[$a$'status', o.status, 'anaesthetist',$a$, $b$'status', o.status, 'surgeon', (select co.full_name from crm.consultant co where co.id = o.consultant_id), 'anaesthetist',$b$]);
