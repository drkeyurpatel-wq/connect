-- 0143: the rows of patients in a bed and on the way home always say what the patient is here for.
--   1. "What for" of a patient who is going home was the step the discharge waits for (the same words that stand under "Next step"), and nothing at
--      all for a patient who leaves tomorrow. A nurse with three steps for one patient saw three rows that looked the same. Now it is the treatment,
--      and the step the patient waits for stands behind "Waiting for".
--   2. A patient who came as an emergency and has no treatment written down yet shows "Emergency admission" with the speciality, not an empty cell.
-- Touches nothing in public. Rollback: put back line_item from 0111 (create or replace), then select crm_private.line_refresh(null).

create or replace view crm_private.line_item as
select i.kind, i.stop, i.id, i.centre_id, i.person_id, i.consultant_id, i.doctor, case when i.kind = 'home' then h.what when i.kind = 'stay' then coalesce(i.what, h.what) else i.what end as what,
  case when i.kind = 'home' and i.state = 'Waiting for' and i.what is not null then 'Waiting for: ' || i.what else i.state end as state, i.state_on, i.plan_on, i.at, i.since, i.ticket, i.is_training,
  t.id as task_id, tt.code as task_code, t.due_at, t.started_at as task_since, t.attempts, r.code as desk_code, r.name as desk, t.owner_staff_id, s.full_name as staff,
  coalesce(i.plan_on > crm_private.today_ist() and (t.due_at is null or t.due_at >= ((crm_private.today_ist() + 1)::timestamp at time zone 'Asia/Kolkata')), false) as later,
  (i.waiting_late or coalesce(t.due_at < now(), false) or (t.id is null and coalesce(i.plan_on < crm_private.today_ist(), false))) as late,
  (t.id is null and i.plan_on is null and i.kind in ('lead', 'order', 'case', 'insurance', 'opinion', 'review', 'referral')) as nobody,
  greatest(0, case when t.due_at is not null then floor(extract(epoch from now() - t.due_at) / 86400) when i.plan_on is not null then crm_private.today_ist() - i.plan_on
                   when i.kind in ('lead', 'order', 'case', 'insurance', 'opinion', 'opd') then floor(extract(epoch from now() - i.since) / 86400) else 0 end)::int as days_late
from crm_private.open_item i
left join lateral (select k.* from crm.task k where k.id = coalesce(i.task_id, (select n.id from crm.task n where n.subject_type = 'open_item' and n.subject_id = i.id and n.status = 'open' and n.deleted_at is null limit 1))) t on true
left join lateral (
  select coalesce(nullif(c.procedure_text, ''), case a.admission_type when 'emergency' then 'Emergency admission' when 'direct' then 'Direct admission' else 'Admission' end || coalesce(': ' || sp.name, '')) as what
  from crm.admission a left join crm.admission_case c on c.id = a.admission_case_id left join crm.speciality sp on sp.id = a.speciality_id
  where a.id = case i.kind when 'stay' then i.id else (select d.admission_id from crm.discharge_case d where d.id = i.id) end) h on i.kind in ('stay', 'home')
left join crm.task_type tt on tt.id = t.task_type_id left join crm.role r on r.id = t.owner_role_id left join crm.staff s on s.id = t.owner_staff_id;

select crm_private.line_refresh(null);
