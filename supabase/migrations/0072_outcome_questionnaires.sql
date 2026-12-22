-- Outcome questionnaires at day 90, 180 and 365 after a hospital stay, by speciality. Touches nothing in public.
-- Each one becomes a follow-up for the follow-up desk; the answers are kept as an outcome score.
-- Rollback: unschedule job crm-outcome-generate; drop the functions below; drop tables crm.outcome_score, crm.outcome_question, crm.outcome_questionnaire.

create table crm.outcome_questionnaire (
  id uuid primary key default gen_random_uuid(),
  centre_id uuid references crm.centre (id),
  code text not null unique check (code ~ '^[A-Z0-9_]+$'),
  name text not null,
  speciality_id uuid not null references crm.speciality (id),
  days int[] not null default '{90,180,365}',
  active boolean not null default true,
  display_order int not null default 0,
  created_at timestamptz not null default now(),
  created_by uuid references crm.staff (id),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
comment on table crm.outcome_questionnaire is 'A set of outcome questions asked some days after a stay, for patients of one speciality.';
create table crm.outcome_question (
  id uuid primary key default gen_random_uuid(),
  centre_id uuid references crm.centre (id),
  questionnaire_id uuid not null references crm.outcome_questionnaire (id),
  code text not null check (code ~ '^[a-z0-9_]+$'),
  label text not null,
  kind text not null default 'scale' check (kind in ('scale', 'yes_no')),
  higher_is_better boolean not null default true,
  active boolean not null default true,
  display_order int not null default 0,
  created_at timestamptz not null default now(),
  created_by uuid references crm.staff (id),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  unique (questionnaire_id, code)
);
comment on table crm.outcome_question is 'One question: a 0 to 10 scale or yes/no. higher_is_better says which end is good, so answers can be added into one score.';
create table crm.outcome_score (
  id uuid primary key default gen_random_uuid(),
  centre_id uuid not null references crm.centre (id),
  person_id uuid not null references crm.person (id),
  admission_id uuid references crm.admission (id),
  followup_task_id uuid not null unique references crm.followup_task (id),
  questionnaire_id uuid not null references crm.outcome_questionnaire (id),
  day_offset int not null,
  answers jsonb not null,
  score int not null check (score between 0 and 100),
  note text,
  taken_by uuid references crm.staff (id),
  taken_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  created_by uuid references crm.staff (id),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
comment on table crm.outcome_score is 'The answers to one outcome questionnaire and the score out of 100 (100 is best).';
create index outcome_score_person_idx on crm.outcome_score (person_id);
create trigger outcome_questionnaire_touch before update on crm.outcome_questionnaire for each row execute function crm_private.touch_updated_at();
create trigger outcome_question_touch before update on crm.outcome_question for each row execute function crm_private.touch_updated_at();
create trigger outcome_score_touch before update on crm.outcome_score for each row execute function crm_private.touch_updated_at();
alter table crm.outcome_questionnaire enable row level security;
alter table crm.outcome_question enable row level security;
alter table crm.outcome_score enable row level security;
create policy outcome_questionnaire_read on crm.outcome_questionnaire for select to authenticated using (true);
create policy outcome_questionnaire_add on crm.outcome_questionnaire for insert to authenticated with check (crm_private.can_any('masters.manage'));
create policy outcome_questionnaire_change on crm.outcome_questionnaire for update to authenticated using (crm_private.can_any('masters.manage')) with check (crm_private.can_any('masters.manage'));
create policy outcome_question_read on crm.outcome_question for select to authenticated using (true);
create policy outcome_question_add on crm.outcome_question for insert to authenticated with check (crm_private.can_any('masters.manage'));
create policy outcome_question_change on crm.outcome_question for update to authenticated using (crm_private.can_any('masters.manage')) with check (crm_private.can_any('masters.manage'));
create policy outcome_score_read on crm.outcome_score for select to authenticated using (crm_private.can('followup.view', centre_id));
revoke insert, update, delete on crm.outcome_score from authenticated;
revoke delete on crm.outcome_questionnaire, crm.outcome_question from authenticated;
grant select on crm.outcome_questionnaire, crm.outcome_question, crm.outcome_score to authenticated;
grant insert, update on crm.outcome_questionnaire, crm.outcome_question to authenticated;
select crm_private.attach_audit();

-- Starting questionnaires. The wording is a first draft for the Medical Director to check.
insert into crm.outcome_questionnaire (code, name, speciality_id, display_order)
select x.code, x.name, s.id, x.ord from (values
  ('JOINT', 'After a joint replacement', 'Joint Replacement Surgery', 1),
  ('SPINE', 'After spine surgery', 'Spine Surgery', 2),
  ('CARDIAC', 'After a heart procedure', 'Cardiology', 3),
  ('CANCER_SURGERY', 'After cancer surgery', 'Surgical Oncology', 4),
  ('CANCER_MEDICAL', 'During and after cancer treatment', 'Medical Oncology', 5)
) x(code, name, speciality, ord) join crm.speciality s on s.name = x.speciality and s.deleted_at is null;
insert into crm.outcome_question (questionnaire_id, code, label, kind, higher_is_better, display_order)
select q.id, x.code, x.label, x.kind, x.better, x.ord from crm.outcome_questionnaire q join (values
  ('JOINT', 'pain', 'How much pain is there in the joint now? (0 none, 10 worst)', 'scale', false, 1),
  ('JOINT', 'walk', 'Can the patient walk without a stick or walker?', 'yes_no', true, 2),
  ('JOINT', 'stairs', 'Can the patient climb stairs?', 'yes_no', true, 3),
  ('JOINT', 'daily', 'How well can the patient do daily activities? (0 not at all, 10 fully)', 'scale', true, 4),
  ('JOINT', 'satisfied', 'How satisfied is the patient with the result? (0 not at all, 10 fully)', 'scale', true, 5),
  ('SPINE', 'pain', 'How much back or leg pain is there now? (0 none, 10 worst)', 'scale', false, 1),
  ('SPINE', 'weakness', 'Is there numbness or weakness in the legs or arms?', 'yes_no', false, 2),
  ('SPINE', 'sitting', 'Can the patient sit for 30 minutes without pain?', 'yes_no', true, 3),
  ('SPINE', 'work', 'Is the patient back to work or usual activities?', 'yes_no', true, 4),
  ('SPINE', 'satisfied', 'How satisfied is the patient with the result? (0 not at all, 10 fully)', 'scale', true, 5),
  ('CARDIAC', 'symptoms', 'Is there chest pain or breathlessness on walking?', 'yes_no', false, 1),
  ('CARDIAC', 'medicines', 'Is the patient taking the medicines every day?', 'yes_no', true, 2),
  ('CARDIAC', 'readmitted', 'Has the patient been admitted to any hospital since going home?', 'yes_no', false, 3),
  ('CARDIAC', 'walking', 'Does the patient walk for 30 minutes on most days?', 'yes_no', true, 4),
  ('CARDIAC', 'satisfied', 'How satisfied is the patient with the result? (0 not at all, 10 fully)', 'scale', true, 5),
  ('CANCER_SURGERY', 'pain', 'How much pain is there now? (0 none, 10 worst)', 'scale', false, 1),
  ('CANCER_SURGERY', 'eating', 'Is the patient eating normally?', 'yes_no', true, 2),
  ('CANCER_SURGERY', 'reviews', 'Has the patient come for every planned review or treatment?', 'yes_no', true, 3),
  ('CANCER_SURGERY', 'new_symptoms', 'Are there any new symptoms that worry the patient?', 'yes_no', false, 4),
  ('CANCER_SURGERY', 'satisfied', 'How satisfied is the patient with the care? (0 not at all, 10 fully)', 'scale', true, 5),
  ('CANCER_MEDICAL', 'pain', 'How much pain is there now? (0 none, 10 worst)', 'scale', false, 1),
  ('CANCER_MEDICAL', 'eating', 'Is the patient eating normally?', 'yes_no', true, 2),
  ('CANCER_MEDICAL', 'cycles', 'Has the patient come for every planned cycle or review?', 'yes_no', true, 3),
  ('CANCER_MEDICAL', 'new_symptoms', 'Are there any new symptoms that worry the patient?', 'yes_no', false, 4),
  ('CANCER_MEDICAL', 'satisfied', 'How satisfied is the patient with the care? (0 not at all, 10 fully)', 'scale', true, 5)
) x(qcode, code, label, kind, better, ord) on x.qcode = q.code;

-- Each night: for patients who went home after a stay in a speciality that has a questionnaire, makes the follow-up a week before each day falls due.
create function crm_private.outcome_generate() returns int
language plpgsql security definer set search_path = '' as $$
declare m record; v_today date := (now() at time zone 'Asia/Kolkata')::date; v_n int := 0; v_role uuid;
begin
  select id into v_role from crm.role where code = 'followup_desk';
  for m in
    select a.centre_id, a.person_id, a.id as admission_id, dc.id as case_id, a.consultant_id, q.id as questionnaire_id, q.code, q.name, d.day,
      ((dc.left_at at time zone 'Asia/Kolkata')::date + d.day) as due_on, a.is_training
    from crm.outcome_questionnaire q
    cross join lateral unnest(q.days) as d(day)
    join crm.admission a on a.speciality_id = q.speciality_id and a.deleted_at is null
    join crm.discharge_case dc on dc.admission_id = a.id and dc.status = 'left' and dc.discharge_type in ('routine', 'against_advice') and dc.deleted_at is null
    join crm.person p on p.id = a.person_id and p.deleted_at is null and p.merged_into_id is null
    where q.active and q.deleted_at is null and d.day between 1 and 730
      and (dc.left_at at time zone 'Asia/Kolkata')::date + d.day between v_today - 30 and v_today + 7
      and not exists (select 1 from crm.followup_task f where f.step_code = 'OUTCOMEQ:' || q.code || ':' || d.day and f.person_id = a.person_id and f.basis_ref = a.id)
  loop
    insert into crm.followup_task (centre_id, person_id, admission_id, discharge_case_id, consultant_id, step_code, title, kind, day_offset, owner_role_id, due_on, basis_ref, is_training)
    values (m.centre_id, m.person_id, m.admission_id, m.case_id, m.consultant_id, 'OUTCOMEQ:' || m.code || ':' || m.day, 'Day ' || m.day || ' outcome questions: ' || m.name, 'survey', m.day, v_role, m.due_on, m.admission_id, m.is_training);
    v_n := v_n + 1;
  end loop;
  if v_n > 0 then perform crm_private.followup_release(); end if;
  return v_n;
end $$;

-- Saves the answers to an outcome follow-up, works out the score, and closes the follow-up. A concern goes to the doctor's team as usual.
-- p_answers: {"<question code>": 0..10 for a scale, true or false for yes/no}.
create function crm_private.outcome_record(p_followup uuid, p_answers jsonb, p_note text, p_concern boolean) returns uuid
language plpgsql security definer set search_path = '' as $$
declare f crm.followup_task; q crm.outcome_questionnaire; i record; v_sum numeric := 0; v_n int := 0; v numeric; v_out jsonb := '{}'::jsonb; v_id uuid; v_h1 text; v_score int;
  v_note text := left(nullif(btrim(coalesce(p_note, '')), ''), 500);
begin
  select * into f from crm.followup_task where id = p_followup and deleted_at is null for update;
  if f.id is null then raise exception 'Follow-up not found'; end if;
  if not crm_private.can('followup.work', f.centre_id) then raise exception 'You are not allowed to record follow-ups at this centre' using errcode = 'insufficient_privilege'; end if;
  if f.step_code not like 'OUTCOMEQ:%' then raise exception 'This follow-up has no outcome questions' using errcode = 'check_violation'; end if;
  if f.status <> 'due' then raise exception 'This follow-up is already closed' using errcode = 'check_violation'; end if;
  select * into q from crm.outcome_questionnaire where code = split_part(f.step_code, ':', 2);
  if q.id is null then raise exception 'The questions for this follow-up were not found' using errcode = 'check_violation'; end if;
  for i in select code, kind, higher_is_better from crm.outcome_question where questionnaire_id = q.id and active and deleted_at is null order by display_order loop
    if i.kind = 'scale' then
      v := (p_answers ->> i.code)::numeric;
      if v is null or v < 0 or v > 10 then raise exception 'Answer every question' using errcode = 'check_violation'; end if;
      v_out := v_out || jsonb_build_object(i.code, v);
    else
      if jsonb_typeof(p_answers -> i.code) is distinct from 'boolean' then raise exception 'Answer every question' using errcode = 'check_violation'; end if;
      v := case when (p_answers ->> i.code)::boolean then 10 else 0 end;
      v_out := v_out || jsonb_build_object(i.code, (p_answers ->> i.code)::boolean);
    end if;
    v_sum := v_sum + case when i.higher_is_better then v else 10 - v end;
    v_n := v_n + 1;
  end loop;
  if v_n = 0 then raise exception 'This questionnaire has no questions in use' using errcode = 'check_violation'; end if;
  if coalesce(p_concern, false) and v_note is null then raise exception 'Write what the patient said, so the doctor''s team knows' using errcode = 'check_violation'; end if;
  v_score := round(v_sum * 10 / v_n)::int;
  insert into crm.outcome_score (centre_id, person_id, admission_id, followup_task_id, questionnaire_id, day_offset, answers, score, note, taken_by, created_by)
  values (f.centre_id, f.person_id, f.admission_id, f.id, q.id, f.day_offset, v_out, v_score, v_note, crm_private.current_staff_id(), crm_private.current_staff_id())
  returning id into v_id;
  select health1_id into v_h1 from crm.person where id = f.person_id;
  perform crm_private.write_event('outcome.recorded', f.centre_id, 'outcome_score', v_id,
    jsonb_build_object('outcome_score_id', v_id, 'instrument_code', q.code, 'day_offset', f.day_offset, 'score', v_score), f.person_id, v_h1);
  perform crm_private.followup_log(f.id, case when coalesce(p_concern, false) then 'concern' else 'fine' end, v_note, null);
  return v_id;
end $$;

create function crm.outcome_record(p_followup uuid, p_answers jsonb, p_note text default null, p_concern boolean default false) returns uuid
language sql set search_path = '' as $$ select crm_private.outcome_record(p_followup, p_answers, p_note, p_concern) $$;
revoke execute on function crm_private.outcome_generate(), crm_private.outcome_record(uuid, jsonb, text, boolean), crm.outcome_record(uuid, jsonb, text, boolean) from public, anon;
revoke execute on function crm_private.outcome_generate() from authenticated;
grant execute on function crm_private.outcome_record(uuid, jsonb, text, boolean), crm.outcome_record(uuid, jsonb, text, boolean) to authenticated, service_role;

create view crm.outcome_score_live with (security_invoker = true) as
  select o.id, o.centre_id, o.person_id, o.admission_id, o.followup_task_id, o.questionnaire_id, q.code as questionnaire_code, q.name as questionnaire_name, o.day_offset, o.answers, o.score, o.note,
    s.full_name as taken_by_name, o.taken_at
  from crm.outcome_score o join crm.outcome_questionnaire q on q.id = o.questionnaire_id left join crm.staff s on s.id = o.taken_by
  where o.deleted_at is null;
grant select on crm.outcome_score_live to authenticated;

select cron.schedule('crm-outcome-generate', '20 1 * * *', 'select crm_private.outcome_generate()');
