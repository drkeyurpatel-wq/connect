-- Two leftovers that needed nobody:
-- 1. A corporate contract about to end: 60 days before its end date the account's owner (or the marketing head) gets a task
--    "Renew the contract with <company>", opened on the corporate account. Raised by a nightly job; one task per contract end.
-- 2. Outcome scores by doctor: a report of the day-90/180/365 outcome answers per doctor, questionnaire and day, with the
--    number answered and the average, best and worst score. It reads with the person's own rights (doctors see their own).
-- Touches nothing in public.
-- Rollback: unschedule crm-contract-ending; revoke execute on and remove crm_private.contract_ending_daily and crm.report_outcomes;
-- remove task type CONTRACT_RENEW and target time CONTRACT_RENEW_60D.

insert into crm.sla_policy (code, name, target_minutes, warn_percent) values ('CONTRACT_RENEW_60D', 'Renew a corporate contract before it ends', 86400, 50)
on conflict (code) do nothing;
insert into crm.sla_escalation_level (sla_policy_id, level, after_minutes, to_role_id)
select sp.id, 1, 1440, r.id from crm.sla_policy sp join crm.role r on r.code = 'unit_head'
where sp.code = 'CONTRACT_RENEW_60D' and not exists (select 1 from crm.sla_escalation_level e where e.sla_policy_id = sp.id and e.level = 1 and e.deleted_at is null);
insert into crm.task_type (code, name, owner_role_id, sla_policy_id)
select 'CONTRACT_RENEW', 'Renew the corporate contract', r.id, sp.id from crm.role r, crm.sla_policy sp
where r.code = 'marketing_head' and sp.code = 'CONTRACT_RENEW_60D'
on conflict (code) do nothing;

create or replace function crm_private.contract_ending_daily() returns int
language plpgsql security definer set search_path = '' as $$
declare r record; v_tt uuid; v_task uuid; n int := 0; v_today date := (now() at time zone 'Asia/Kolkata')::date;
begin
  select id into v_tt from crm.task_type where code = 'CONTRACT_RENEW' and active and deleted_at is null;
  if v_tt is null then return 0; end if;
  for r in
    select c.id, c.centre_id, c.ends_on, c.title, a.id as account_id, a.name, a.owner_staff_id
    from crm.corporate_contract c join crm.corporate_account a on a.id = c.corporate_account_id
    where c.deleted_at is null and a.deleted_at is null and a.active and c.ends_on between v_today and v_today + 60
      -- not already renewed: no later contract for the same account starting on or after this one ends
      and not exists (select 1 from crm.corporate_contract n where n.corporate_account_id = a.id and n.deleted_at is null and n.id <> c.id and n.ends_on > c.ends_on)
      and not exists (select 1 from crm.task t where t.task_type_id = v_tt and t.subject_type = 'corporate_account' and t.subject_id = a.id
                      and t.title like '%' || to_char(c.ends_on, 'DD Mon YYYY') || '%')
  loop
    v_task := crm_private.create_task(v_tt, r.centre_id, null, null, 'corporate_account', r.account_id, null, null);
    update crm.task set title = 'Renew the contract with ' || r.name || ' (ends ' || to_char(r.ends_on, 'DD Mon YYYY') || ')',
      owner_staff_id = coalesce(r.owner_staff_id, owner_staff_id), due_at = least(due_at, (r.ends_on - 14)::timestamp at time zone 'Asia/Kolkata')
    where id = v_task;
    perform crm_private.write_event('corporate.contract.ending', r.centre_id, 'corporate_account', r.account_id,
      jsonb_build_object('corporate_account_id', r.account_id, 'contract_id', r.id, 'ends_on', r.ends_on, 'task_id', v_task),
      null, null, null, null, null, 'contract_ending_daily', 'engine');
    n := n + 1;
  end loop;
  return n;
end $$;
revoke execute on function crm_private.contract_ending_daily() from public, anon, authenticated;
grant execute on function crm_private.contract_ending_daily() to service_role;
select cron.schedule('crm-contract-ending', '40 0 * * *', 'select crm_private.contract_ending_daily()');

create or replace function crm.report_outcomes(p_from date, p_to date, p_centre uuid default null)
returns table (consultant_id uuid, consultant_name text, centre_id uuid, questionnaire_name text, day_offset int, answers int,
               average_score numeric, best_score int, worst_score int)
language sql stable set search_path = '' as $$
  select co.id, co.full_name, s.centre_id, q.name, s.day_offset, count(*)::int, round(avg(s.score), 1), max(s.score), min(s.score)
  from crm.outcome_score s
  join crm.outcome_questionnaire q on q.id = s.questionnaire_id
  join crm.admission a on a.id = s.admission_id
  join crm.consultant co on co.id = a.consultant_id
  where s.deleted_at is null and not a.is_training
    and (s.taken_at at time zone 'Asia/Kolkata')::date between p_from and p_to
    and (p_centre is null or s.centre_id = p_centre)
  group by co.id, co.full_name, s.centre_id, q.name, s.day_offset
  order by co.full_name, q.name, s.day_offset
$$;
revoke execute on function crm.report_outcomes(date, date, uuid) from public, anon;
grant execute on function crm.report_outcomes(date, date, uuid) to authenticated, service_role;
