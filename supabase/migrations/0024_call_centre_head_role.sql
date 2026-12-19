-- Adds the role "Call centre head" (owner's decision, 19 Dec 2026). Late lead and call work goes to this role first,
-- then the unit head. Touches nothing in public.
-- Rollback: point the three lead target times back at marketing_head, remove level 1 of NO_SHOW_240 and renumber
-- its unit-head level to 1, then switch the role off (active = false).
insert into crm.role (code, name, scope, display_order)
select 'call_centre_head', 'Call centre head', (select scope from crm.role where code = 'call_centre_agent'), 6
where not exists (select 1 from crm.role where code = 'call_centre_head');

insert into crm.role_permission (role_id, permission_id)
select r.id, p.id from crm.role r, crm.permission p
where r.code = 'call_centre_head'
  and p.code in ('person.view', 'person.edit', 'contact.view', 'lead.view', 'lead.work', 'lead.assign', 'appointment.view', 'appointment.manage')
  and not exists (select 1 from crm.role_permission x where x.role_id = r.id and x.permission_id = p.id);

update crm.sla_escalation_level l set to_role_id = (select id from crm.role where code = 'call_centre_head')
where l.to_role_id = (select id from crm.role where code = 'marketing_head')
  and l.sla_policy_id in (select id from crm.sla_policy where code in ('LEAD_FIRST_5', 'LEAD_RETRY_120', 'CALLBACK_10'));

update crm.sla_escalation_level l set level = 2
where l.sla_policy_id = (select id from crm.sla_policy where code = 'NO_SHOW_240') and l.level = 1;
insert into crm.sla_escalation_level (sla_policy_id, level, after_minutes, to_role_id)
select sp.id, 1, 60, r.id from crm.sla_policy sp, crm.role r
where sp.code = 'NO_SHOW_240' and r.code = 'call_centre_head'
on conflict (sla_policy_id, level) do nothing;
