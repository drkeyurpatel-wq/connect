-- Phase 4, slice 3: feedback scores at discharge and day 30, service recovery for low scores, the Google review link. Touches nothing in public.
-- Rollback: drop view crm.survey_live; drop function crm.survey_record(jsonb), crm.recovery_close(uuid, text) and their crm_private twins;
--   drop table crm.service_recovery, crm.survey_response, crm.review_link, crm.survey_reason_tag;
--   delete permissions survey.view, survey.take, recovery.close with their role rows, task type SERVICE_RECOVERY and sla policy RECOVERY_24H.

create table crm.survey_reason_tag (
  id uuid primary key default gen_random_uuid(),
  centre_id uuid references crm.centre (id),
  code text not null unique,
  name text not null,
  active boolean not null default true,
  display_order int not null default 100
);
comment on table crm.survey_reason_tag is 'Reasons a patient can give for their score, by department.';

create table crm.review_link (
  id uuid primary key default gen_random_uuid(),
  centre_id uuid not null references crm.centre (id),
  consultant_id uuid references crm.consultant (id),
  url text not null check (url ~ '^https://'),
  active boolean not null default true
);
comment on table crm.review_link is 'The Google review link for a centre, or for one consultant at a centre.';

create table crm.survey_response (
  id uuid primary key default gen_random_uuid(),
  centre_id uuid not null references crm.centre (id),
  person_id uuid not null references crm.person (id),
  admission_id uuid references crm.admission (id),
  followup_task_id uuid references crm.followup_task (id),
  consultant_id uuid references crm.consultant (id),
  moment text not null check (moment in ('discharge', 'day30')),
  score int not null check (score between 0 and 10),
  tags text[] not null default '{}',
  comment text,
  review_url text,
  taken_by uuid references crm.staff (id),
  is_training boolean not null default false
);

create table crm.service_recovery (
  id uuid primary key default gen_random_uuid(),
  centre_id uuid not null references crm.centre (id),
  person_id uuid not null references crm.person (id),
  survey_response_id uuid not null unique references crm.survey_response (id),
  status text not null default 'open' check (status in ('open', 'closed')),
  task_id uuid references crm.task (id),
  closed_at timestamptz,
  closed_by uuid references crm.staff (id),
  close_note text
);
comment on table crm.service_recovery is 'Opened by a score of 6 or lower. The unit head calls the patient within 24 hours and closes it with a note.';

do $$
declare t text;
begin
  foreach t in array array['survey_reason_tag', 'review_link', 'survey_response', 'service_recovery'] loop
    execute format('alter table crm.%I add column created_at timestamptz not null default now(), add column created_by uuid references crm.staff (id), add column updated_at timestamptz not null default now(), add column deleted_at timestamptz', t);
    execute format('create trigger %I before update on crm.%I for each row execute function crm_private.touch_updated_at()', t || '_touch', t);
    execute format('alter table crm.%I enable row level security', t);
  end loop;
  foreach t in array array['survey_response', 'service_recovery'] loop
    execute format('revoke insert, update, delete on crm.%I from authenticated', t);
    execute format('create policy %I on crm.%I for select to authenticated using (crm_private.can(''survey.view'', centre_id))', t || '_read', t);
    execute format('create index %I on crm.%I (centre_id, created_at desc)', t || '_centre_idx', t);
    execute format('create index %I on crm.%I (person_id)', t || '_person_idx', t);
  end loop;
  foreach t in array array['survey_reason_tag', 'review_link'] loop
    execute format('create policy %I on crm.%I for select to authenticated using ((select crm_private.current_staff_id()) is not null)', t || '_read', t);
    execute format('create policy %I on crm.%I for insert to authenticated with check (crm_private.can_any(''masters.manage''))', t || '_insert', t);
    execute format('create policy %I on crm.%I for update to authenticated using (crm_private.can_any(''masters.manage'')) with check (crm_private.can_any(''masters.manage''))', t || '_update', t);
    execute format('grant select, insert, update on crm.%I to authenticated', t);
  end loop;
end $$;
create index survey_response_admission_idx on crm.survey_response (admission_id);
create index survey_response_followup_idx on crm.survey_response (followup_task_id);
create index survey_response_consultant_idx on crm.survey_response (consultant_id);
create index service_recovery_task_idx on crm.service_recovery (task_id);
create index review_link_centre_idx on crm.review_link (centre_id, consultant_id);

insert into crm.permission (code, name, permission_group, display_order) values
  ('survey.view', 'See feedback scores and service recovery cases', 'general', 46),
  ('survey.take', 'Record a patient''s feedback score', 'general', 47),
  ('recovery.close', 'Close a service recovery case', 'general', 48)
on conflict (code) do nothing;
insert into crm.role_permission (role_id, permission_id)
select r.id, p.id from crm.role r, crm.permission p
where ((p.code = 'survey.view' and r.code in ('cmd', 'unit_head', 'team_lead', 'medical_director', 'consultant', 'marketing_head', 'patient_coordinator', 'followup_desk', 'nursing_incharge', 'app_admin'))
    or (p.code = 'survey.take' and r.code in ('patient_coordinator', 'followup_desk', 'nursing_incharge', 'front_desk', 'app_admin'))
    or (p.code = 'recovery.close' and r.code in ('cmd', 'unit_head', 'medical_director', 'app_admin')))
  and not exists (select 1 from crm.role_permission x where x.role_id = r.id and x.permission_id = p.id);
select crm_private.attach_audit();

insert into crm.survey_reason_tag (code, name, display_order) values
  ('DOCTOR', 'Doctor', 1), ('NURSING', 'Nursing', 2), ('ROOM', 'Room and cleanliness', 3), ('FOOD', 'Food', 4), ('BILLING', 'Billing', 5),
  ('WAITING', 'Waiting time', 6), ('DISCHARGE', 'Discharge process', 7), ('STAFF', 'Staff behaviour', 8), ('OTHER', 'Something else', 99)
on conflict (code) do nothing;

insert into crm.sla_policy (code, name, target_minutes, warn_percent) values ('RECOVERY_24H', 'Service recovery: call within 24 hours', 1440, 66) on conflict (code) do nothing;
insert into crm.sla_escalation_level (sla_policy_id, level, after_minutes, to_role_id)
select sp.id, 1, 240, r.id from crm.sla_policy sp, crm.role r where sp.code = 'RECOVERY_24H' and r.code = 'cmd'
on conflict (sla_policy_id, level) do nothing;
insert into crm.task_type (code, name, owner_role_id, sla_policy_id)
select 'SERVICE_RECOVERY', 'Unhappy patient: call and put it right', r.id, sp.id from crm.role r, crm.sla_policy sp where r.code = 'unit_head' and sp.code = 'RECOVERY_24H'
on conflict (code) do nothing;

create function crm_private.survey_record(p jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare a crm.admission; f crm.followup_task; v_centre uuid; v_person uuid; v_cons uuid; v_adm uuid; v_moment text := p ->> 'moment'; v_score int := (p ->> 'score')::int;
  v_tags text[]; v_id uuid; v_h1 text; v_url text; v_tt uuid; v_task uuid; v_rec uuid; v_training boolean; v_step uuid;
begin
  if nullif(p ->> 'followup_id', '') is not null then
    select * into f from crm.followup_task where id = (p ->> 'followup_id')::uuid and deleted_at is null;
    if f.id is null then raise exception 'Follow-up not found'; end if;
    v_centre := f.centre_id; v_person := f.person_id; v_cons := f.consultant_id; v_adm := f.admission_id; v_moment := coalesce(v_moment, 'day30');
  elsif nullif(p ->> 'admission_id', '') is not null then
    select * into a from crm.admission where id = (p ->> 'admission_id')::uuid and deleted_at is null;
    if a.id is null then raise exception 'Patient not found'; end if;
    v_centre := a.centre_id; v_person := a.person_id; v_cons := a.consultant_id; v_adm := a.id; v_moment := coalesce(v_moment, 'discharge');
  else
    raise exception 'Pick the patient' using errcode = 'check_violation';
  end if;
  if not crm_private.can('survey.take', v_centre) then
    raise exception 'You are not allowed to record feedback at this centre' using errcode = 'insufficient_privilege';
  end if;
  if v_moment not in ('discharge', 'day30') then raise exception 'Pick when the feedback is taken' using errcode = 'check_violation'; end if;
  if v_score is null or v_score not between 0 and 10 then raise exception 'Pick a score from 0 to 10' using errcode = 'check_violation'; end if;
  select coalesce(array_agg(t.code order by t.display_order), '{}') into v_tags from crm.survey_reason_tag t
  where t.active and t.deleted_at is null and t.code in (select upper(x) from jsonb_array_elements_text(coalesce(p -> 'tags', '[]'::jsonb)) x);
  if exists (select 1 from crm.survey_response s where s.admission_id is not distinct from v_adm and s.person_id = v_person and s.moment = v_moment and s.deleted_at is null) then
    raise exception 'Feedback for this stay has already been recorded' using errcode = 'check_violation';
  end if;
  select url into v_url from crm.review_link where centre_id = v_centre and active and deleted_at is null and (consultant_id = v_cons or consultant_id is null)
  order by (consultant_id is null) limit 1;
  select health1_id, is_training into v_h1, v_training from crm.person where id = v_person;
  insert into crm.survey_response (centre_id, person_id, admission_id, followup_task_id, consultant_id, moment, score, tags, comment, review_url, taken_by, is_training, created_by)
  values (v_centre, v_person, v_adm, f.id, v_cons, v_moment, v_score, v_tags, left(nullif(btrim(coalesce(p ->> 'comment', '')), ''), 1000), v_url,
    crm_private.current_staff_id(), v_training, crm_private.current_staff_id())
  returning id into v_id;
  perform crm_private.write_event('feedback.received', v_centre, 'survey_response', v_id,
    jsonb_build_object('response_id', v_id, 'score', v_score, 'tag_codes', to_jsonb(v_tags), 'moment', v_moment), v_person, v_h1, null, null, null, 'screen', null, null, null, v_cons);
  if v_score <= 6 then
    insert into crm.service_recovery (centre_id, person_id, survey_response_id, created_by) values (v_centre, v_person, v_id, crm_private.current_staff_id()) returning id into v_rec;
    select id into v_tt from crm.task_type where code = 'SERVICE_RECOVERY' and active and deleted_at is null;
    if v_tt is not null then
      v_task := crm_private.create_task(v_tt, v_centre, v_person, null, 'service_recovery', v_rec, null, null);
      update crm.task set title = 'Unhappy patient (score ' || v_score || ' of 10): call and put it right' where id = v_task;
      update crm.service_recovery set task_id = v_task where id = v_rec;
    end if;
    perform crm_private.write_event('service_recovery.opened', v_centre, 'service_recovery', v_rec, jsonb_build_object('case_id', v_rec, 'response_id', v_id), v_person, v_h1, null, null, null, 'engine', 'engine');
  end if;
  if v_url is not null then
    perform crm_private.write_event('review.requested', v_centre, 'survey_response', v_id, jsonb_build_object('centre_id', v_centre, 'consultant_id', v_cons), v_person, v_h1, null, null, null, 'screen');
  end if;
  if v_moment = 'discharge' then
    select d.id into v_step from crm.discharge_step d join crm.discharge_case c on c.id = d.discharge_case_id
    where c.admission_id = v_adm and c.status = 'in_progress' and d.code = 'FEEDBACK' and d.status = 'pending';
    if v_step is not null and crm_private.can('discharge.work', v_centre) then
      perform crm_private.discharge_step_set(v_step, 'done', null);
    end if;
  end if;
  if f.id is not null and f.status = 'due' and crm_private.can('followup.work', v_centre) then
    perform crm_private.followup_log(f.id, case when v_score <= 6 then 'concern' else 'fine' end, 'Feedback score ' || v_score || ' of 10', null);
  end if;
  return v_id;
end $$;

create function crm_private.recovery_close(p_recovery uuid, p_note text) returns void
language plpgsql security definer set search_path = '' as $$
declare r crm.service_recovery; v_h1 text; v_note text := left(nullif(btrim(coalesce(p_note, '')), ''), 1000);
begin
  select * into r from crm.service_recovery where id = p_recovery and deleted_at is null for update;
  if r.id is null then raise exception 'Case not found'; end if;
  if not crm_private.can('recovery.close', r.centre_id) then
    raise exception 'You are not allowed to close this case' using errcode = 'insufficient_privilege';
  end if;
  if r.status = 'closed' then return; end if;
  if v_note is null or char_length(v_note) < 5 then
    raise exception 'Write what the patient said and what was done' using errcode = 'check_violation';
  end if;
  update crm.service_recovery set status = 'closed', closed_at = now(), closed_by = crm_private.current_staff_id(), close_note = v_note where id = r.id;
  if r.task_id is not null then perform crm_private.finish_task(r.task_id, 'done', v_note, 'screen', null, null); end if;
  select health1_id into v_h1 from crm.person where id = r.person_id;
  perform crm_private.write_event('service_recovery.closed', r.centre_id, 'service_recovery', r.id, jsonb_build_object('case_id', r.id), r.person_id, v_h1, null, null, null, 'screen');
end $$;

create function crm.survey_record(p jsonb) returns uuid language sql set search_path = '' as $$ select crm_private.survey_record(p) $$;
create function crm.recovery_close(p_recovery uuid, p_note text) returns void language sql set search_path = '' as $$ select crm_private.recovery_close(p_recovery, p_note) $$;

create view crm.survey_live with (security_invoker = true) as
  select s.id, s.centre_id, s.person_id, p.full_name, p.health1_id, s.admission_id, s.consultant_id, co.full_name as consultant_name, s.moment, s.score, s.tags, s.comment,
    s.review_url, s.created_at as taken_at, s.is_training, r.id as recovery_id, r.status as recovery_status, r.close_note as recovery_note, r.closed_at as recovery_closed_at,
    case when r.status = 'open' then extract(epoch from now() - r.created_at)::int end as recovery_open_seconds
  from crm.survey_response s
  join crm.person p on p.id = s.person_id
  left join crm.consultant co on co.id = s.consultant_id
  left join crm.service_recovery r on r.survey_response_id = s.id and r.deleted_at is null
  where s.deleted_at is null;

revoke execute on function crm_private.survey_record(jsonb), crm_private.recovery_close(uuid, text), crm.survey_record(jsonb), crm.recovery_close(uuid, text) from public, anon;
grant execute on function crm_private.survey_record(jsonb), crm_private.recovery_close(uuid, text), crm.survey_record(jsonb), crm.recovery_close(uuid, text) to authenticated, service_role;
