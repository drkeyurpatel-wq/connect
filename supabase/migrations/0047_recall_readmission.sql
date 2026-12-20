-- Phase 4, slice 4: recall rules (patients called back so many days after a stay or an OPD visit) and the alert for a return within 30 days.
-- Touches nothing in public.
-- Rollback: select cron.unschedule('crm-recall-generate'); drop trigger admission_readmission_check on crm.admission;
--   drop function crm_private.admission_readmission_check(), crm_private.recall_generate(); drop table crm.recall_rule;
--   alter table crm.followup_task drop column basis_ref; update crm.flag_type set is_automatic = false where code = 'READMISSION_30';
--   delete task type READMISSION_REVIEW and sla policy READMISSION_24H.

create table crm.recall_rule (
  id uuid primary key default gen_random_uuid(),
  centre_id uuid references crm.centre (id),
  code text not null unique,
  name text not null,
  basis text not null check (basis in ('discharge', 'opd_visit')),
  days_after int not null check (days_after between 7 and 3650),
  speciality_id uuid references crm.speciality (id),
  owner_role_id uuid not null references crm.role (id),
  active boolean not null default true,
  display_order int not null default 100,
  created_at timestamptz not null default now(),
  created_by uuid references crm.staff (id),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
comment on table crm.recall_rule is 'Rules that call patients back: so many days after a discharge or after their last OPD visit. Each match becomes a follow-up for the desk named.';
create trigger recall_rule_touch before update on crm.recall_rule for each row execute function crm_private.touch_updated_at();
alter table crm.recall_rule enable row level security;
create policy recall_rule_read on crm.recall_rule for select to authenticated using ((select crm_private.current_staff_id()) is not null);
create policy recall_rule_insert on crm.recall_rule for insert to authenticated with check (crm_private.can_any('masters.manage'));
create policy recall_rule_update on crm.recall_rule for update to authenticated using (crm_private.can_any('masters.manage')) with check (crm_private.can_any('masters.manage'));
grant select, insert, update on crm.recall_rule to authenticated;
create index recall_rule_speciality_idx on crm.recall_rule (speciality_id);

alter table crm.followup_task add column basis_ref uuid;
comment on column crm.followup_task.basis_ref is 'For a recall: the stay or OPD visit the recall is counted from, so the same recall is never made twice.';
create index followup_task_recall_idx on crm.followup_task (step_code, person_id, basis_ref);
select crm_private.attach_audit();

insert into crm.recall_rule (code, name, basis, days_after, owner_role_id, display_order)
select x.code, x.name, x.basis, x.days, r.id, x.n
from (values ('POST_STAY_YEARLY', 'One year after a hospital stay: invite for a review', 'discharge', 365, 1),
             ('OPD_NOT_SEEN_180', 'Not seen for 6 months after an OPD visit: invite for a review', 'opd_visit', 180, 2)) x(code, name, basis, days, n),
  crm.role r where r.code = 'followup_desk'
on conflict (code) do nothing;

create function crm_private.recall_generate() returns int
language plpgsql security definer set search_path = '' as $$
declare ru record; m record; v_today date := (now() at time zone 'Asia/Kolkata')::date; v_n int := 0; v_id uuid; v_h1 text;
begin
  for ru in select * from crm.recall_rule where active and deleted_at is null loop
    for m in
      select a.centre_id, a.person_id, a.id as basis_ref, a.id as admission_id, a.consultant_id, ((dc.left_at at time zone 'Asia/Kolkata')::date + ru.days_after) as due_on, a.is_training
      from crm.admission a join crm.discharge_case dc on dc.admission_id = a.id and dc.status = 'left' and dc.discharge_type in ('routine', 'against_advice')
      where ru.basis = 'discharge' and a.deleted_at is null and (ru.speciality_id is null or a.speciality_id = ru.speciality_id)
        and (dc.left_at at time zone 'Asia/Kolkata')::date + ru.days_after between v_today - 30 and v_today
        and not exists (select 1 from crm.admission a2 where a2.person_id = a.person_id and a2.deleted_at is null and a2.admitted_at > dc.left_at)
      union all
      select v.centre_id, v.person_id, v.id, null::uuid, v.consultant_id, (v.visit_date + ru.days_after), v.is_training
      from crm.opd_visit v
      where ru.basis = 'opd_visit' and v.deleted_at is null and v.status = 'left' and (ru.speciality_id is null or v.speciality_id = ru.speciality_id)
        and v.visit_date + ru.days_after between v_today - 30 and v_today
        and not exists (select 1 from crm.opd_visit v2 where v2.person_id = v.person_id and v2.deleted_at is null and v2.visit_date > v.visit_date)
        and not exists (select 1 from crm.appointment ap where ap.person_id = v.person_id and ap.deleted_at is null and ap.status = 'booked' and ap.slot_start > now())
        and not exists (select 1 from crm.admission a3 where a3.person_id = v.person_id and a3.deleted_at is null and a3.arrived_at > v.arrived_at)
    loop
      if exists (select 1 from crm.followup_task f where f.step_code = 'RECALL:' || ru.code and f.person_id = m.person_id and f.basis_ref = m.basis_ref) then continue; end if;
      if not exists (select 1 from crm.person p where p.id = m.person_id and p.deleted_at is null and p.merged_into_id is null) then continue; end if;
      insert into crm.followup_task (centre_id, person_id, admission_id, consultant_id, step_code, title, kind, day_offset, owner_role_id, due_on, basis_ref, is_training)
      values (m.centre_id, m.person_id, m.admission_id, m.consultant_id, 'RECALL:' || ru.code, ru.name, 'visit', ru.days_after, ru.owner_role_id, m.due_on, m.basis_ref, m.is_training)
      returning id into v_id;
      select health1_id into v_h1 from crm.person where id = m.person_id;
      perform crm_private.write_event('recall.due', m.centre_id, 'followup', v_id, jsonb_build_object('recall_item_id', v_id, 'rule_id', ru.id), m.person_id, v_h1, null, null, null, 'engine', 'engine');
      v_n := v_n + 1;
    end loop;
  end loop;
  if v_n > 0 then perform crm_private.followup_release(); end if;
  return v_n;
end $$;

update crm.flag_type set is_automatic = true where code = 'READMISSION_30';
insert into crm.sla_policy (code, name, target_minutes, warn_percent) values ('READMISSION_24H', 'Re-admission within 30 days: review', 1440, 66) on conflict (code) do nothing;
insert into crm.task_type (code, name, owner_role_id, sla_policy_id)
select 'READMISSION_REVIEW', 'Came back within 30 days: review why', r.id, sp.id from crm.role r, crm.sla_policy sp where r.code = 'medical_director' and sp.code = 'READMISSION_24H'
on conflict (code) do nothing;

create function crm_private.admission_readmission_check() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_prev record; v_days int; v_h1 text; v_ft uuid; v_tt uuid; v_task uuid;
begin
  if new.status = 'admitted' and old.status is distinct from 'admitted' and old.admitted_at is null then
    select a.id, a.discharged_at into v_prev from crm.admission a
    where a.person_id = new.person_id and a.id <> new.id and a.deleted_at is null and a.status = 'discharged' and a.discharged_at > now() - interval '30 days'
    order by a.discharged_at desc limit 1;
    if v_prev.id is not null then
      v_days := greatest(0, (extract(epoch from now() - v_prev.discharged_at) / 86400)::int);
      select health1_id into v_h1 from crm.person where id = new.person_id;
      perform crm_private.write_event('readmission.detected', new.centre_id, 'admission', new.id,
        jsonb_build_object('admission_id', new.id, 'previous_admission_id', v_prev.id, 'days_between', v_days), new.person_id, v_h1, null, null, null, 'engine', 'engine', null, new.speciality_id, new.consultant_id);
      select id into v_ft from crm.flag_type where code = 'READMISSION_30';
      if v_ft is not null then
        insert into crm.flag (centre_id, admission_id, flag_type_id, note) values (new.centre_id, new.id, v_ft, 'Went home ' || v_days || ' day(s) ago')
        on conflict (admission_id, flag_type_id) where cleared_at is null do nothing;
      end if;
      select id into v_tt from crm.task_type where code = 'READMISSION_REVIEW' and active and deleted_at is null;
      if v_tt is not null then
        v_task := crm_private.create_task(v_tt, new.centre_id, new.person_id, null, 'readmission', new.id, null, null);
      end if;
    end if;
  end if;
  return null;
end $$;
create trigger admission_readmission_check after update on crm.admission for each row execute function crm_private.admission_readmission_check();

revoke execute on function crm_private.recall_generate(), crm_private.admission_readmission_check() from public, anon, authenticated;
select cron.schedule('crm-recall-generate', '15 1 * * *', 'select crm_private.recall_generate()');
