-- Phase 1, slice 1 (second part): how leads come in and how staff work them. Touches nothing in public.
-- Rollback: drop the functions and views below; re-create crm_private.create_task and crm_private.process_event from 0008.

-- Finds the person an enquiry belongs to, or makes a new one. Same mobile and a similar name is the same person;
-- a different name on the same mobile is a new person in the same household.
create function crm_private.person_resolve(
  p_centre uuid, p_name text, p_mobile text, p_dob date, p_city text, p_language text, p_entry_point text, p_is_training boolean
) returns table (person_id uuid, health1_id text, is_new boolean)
language plpgsql security definer set search_path = '' as $$
declare
  v_mobile text := crm_private.normalise_mobile(p_mobile);
  v_staff uuid := crm_private.current_staff_id();
  v_id uuid; v_h1 text; v_household uuid;
begin
  if v_mobile is null then
    raise exception 'Mobile number is not valid' using errcode = 'check_violation';
  end if;
  if crm_private.normalise_name(p_name) is null then
    raise exception 'Name is required' using errcode = 'check_violation';
  end if;
  select m.person_id, m.health1_id into v_id, v_h1
  from crm.person_find_matches(v_mobile, p_name, p_dob) m
  where m.strength = 'same_person' order by m.score desc limit 1;
  if v_id is not null then
    return query select v_id, v_h1, false;
    return;
  end if;

  select p.household_id into v_household
  from crm.person p join crm.person_contact c on c.person_id = p.id
  where c.kind = 'mobile' and c.value = v_mobile and c.deleted_at is null
    and p.deleted_at is null and p.household_id is not null
  limit 1;
  if v_household is null and exists (
      select 1 from crm.person_contact c join crm.person p on p.id = c.person_id
      where c.kind = 'mobile' and c.value = v_mobile and c.deleted_at is null and p.deleted_at is null) then
    insert into crm.household (centre_id, created_by) values (p_centre, v_staff) returning id into v_household;
    update crm.person p set household_id = v_household
    where p.deleted_at is null and p.household_id is null
      and exists (select 1 from crm.person_contact c
                  where c.person_id = p.id and c.kind = 'mobile' and c.value = v_mobile and c.deleted_at is null);
  end if;

  insert into crm.person as np (centre_id, full_name, name_normalised, date_of_birth, city, preferred_language, household_id, is_training, created_by)
  values (p_centre, p_name, '', p_dob, nullif(btrim(p_city), ''), coalesce(p_language, 'en'), v_household, coalesce(p_is_training, false), v_staff)
  returning np.id, np.health1_id into v_id, v_h1;
  insert into crm.person_contact (centre_id, person_id, kind, value, is_primary, created_by)
  values (p_centre, v_id, 'mobile', v_mobile, true, v_staff);
  perform crm_private.write_event('person.created', p_centre, 'person', v_id,
    jsonb_build_object('entry_point', p_entry_point, 'household_id', v_household), v_id, v_h1);
  if v_household is not null then
    perform crm_private.write_event('household.linked', p_centre, 'person', v_id,
      jsonb_build_object('household_id', v_household), v_id, v_h1);
  end if;
  return query select v_id, v_h1, true;
end $$;

-- Score 0 to 100: half the source quality, plus points for concern, payer and being a known person.
create function crm_private.lead_score(p_lead uuid) returns int
language sql stable security definer set search_path = '' as $$
  select least(100, greatest(0,
    (s.quality_score / 2)
    + coalesce((select r.points from crm.scoring_rule r where r.factor = 'concern' and r.match_value = l.concern_type and r.active and r.deleted_at is null), 0)
    + coalesce((select r.points from crm.scoring_rule r where r.factor = 'payer' and r.match_value = l.payer_type and r.active and r.deleted_at is null), 0)
    + case when exists (select 1 from crm.lead o where o.person_id = l.person_id and o.id <> l.id and o.deleted_at is null)
           then coalesce((select r.points from crm.scoring_rule r where r.factor = 'history' and r.match_value = 'known_person' and r.active and r.deleted_at is null), 0)
           else 0 end))::int
  from crm.lead l join crm.source s on s.id = l.source_id
  where l.id = p_lead
$$;

-- The least loaded person who takes new leads at this centre and is under the cap; nobody if all are full.
create function crm_private.lead_pick_owner(p_centre uuid) returns uuid
language sql stable security definer set search_path = '' as $$
  select s.id
  from crm.assignment_rule ar
  join crm.staff_role sr on sr.role_id = ar.role_id and sr.active and sr.deleted_at is null
    and (sr.centre_id is null or sr.centre_id = p_centre)
  join crm.staff s on s.id = sr.staff_id and s.active and s.deleted_at is null and s.exited_at is null
  cross join lateral (
    select count(*) as open_leads, max(l.assigned_at) as last_given
    from crm.lead l where l.owner_staff_id = s.id and l.closed_at is null and l.deleted_at is null
  ) load
  where ar.active and ar.deleted_at is null and (ar.centre_id is null or ar.centre_id = p_centre)
    and load.open_leads < ar.max_open_leads
  order by (ar.centre_id is null), load.open_leads, load.last_given nulls first
  limit 1
$$;

-- The one way an enquiry comes in, from any source. A known person with an open lead gets a new touch on that lead;
-- otherwise a new lead is made, scored, given an owner and its 5-minute clock starts.
create function crm_private.lead_intake(p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_centre uuid; v_source crm.source; v_campaign uuid; v_speciality uuid;
  v_person uuid; v_h1 text; v_new boolean; v_lead uuid; v_touch uuid; v_owner uuid; v_score int;
  v_training boolean := coalesce((p ->> 'is_training')::boolean, false);
  v_kind text := coalesce(p ->> 'kind', 'form');
  v_repeat boolean := false;
  v_key text := 'lead:' || nullif(p ->> 'idempotency_key', '');
begin
  -- The same delivery sent twice gives the first answer back and writes nothing new.
  if v_key is not null then
    select e.subject_id, e.person_id, e.health1_id into v_lead, v_person, v_h1
    from crm_private.event_key k join crm.event e on e.id = k.event_id
    where k.idempotency_key = v_key;
    if v_lead is not null then
      return jsonb_build_object('lead_id', v_lead, 'person_id', v_person, 'health1_id', v_h1,
                                'is_repeat_enquiry', false, 'is_new_person', false, 'already_received', true);
    end if;
  end if;

  v_centre := coalesce(
    nullif(p ->> 'centre_id', '')::uuid,
    (select id from crm.centre where code = upper(p ->> 'centre_code') and deleted_at is null),
    (select id from crm.centre where active and deleted_at is null order by display_order, name limit 1));
  select * into v_source from crm.source where code = upper(coalesce(p ->> 'source_code', '')) and deleted_at is null;
  if v_source.id is null then
    select * into v_source from crm.source where code = 'OTHER';
  end if;
  select id into v_campaign from crm.campaign where code = upper(coalesce(p ->> 'campaign_code', '')) and deleted_at is null;
  v_speciality := coalesce(nullif(p ->> 'speciality_id', '')::uuid,
    (select id from crm.speciality where code = upper(coalesce(p ->> 'speciality_code', '')) and deleted_at is null));

  select r.person_id, r.health1_id, r.is_new into v_person, v_h1, v_new
  from crm_private.person_resolve(v_centre, p ->> 'full_name', p ->> 'mobile', nullif(p ->> 'date_of_birth', '')::date,
    p ->> 'city', nullif(p ->> 'language', ''), coalesce(p ->> 'entry_point', 'lead:' || lower(v_source.code)), v_training) r;

  select l.id into v_lead from crm.lead l
  where l.person_id = v_person and l.closed_at is null and l.deleted_at is null
  order by l.created_at desc limit 1;
  v_repeat := v_lead is not null;

  if not v_repeat then
    insert into crm.lead (centre_id, person_id, source_id, campaign_id, speciality_id, concern_text, concern_type, payer_type,
                          preferred_language, city, is_training, created_by)
    values (v_centre, v_person, v_source.id, v_campaign, v_speciality, nullif(btrim(p ->> 'concern'), ''),
            nullif(p ->> 'concern_type', ''), nullif(p ->> 'payer_type', ''), nullif(p ->> 'language', ''),
            nullif(btrim(p ->> 'city'), ''), v_training, crm_private.current_staff_id())
    returning id into v_lead;
  end if;

  insert into crm.touch (centre_id, person_id, lead_id, source_id, campaign_id, kind, utm_source, utm_medium, utm_campaign,
                         utm_term, utm_content, click_id_type, click_id, landing_page_url, device, raw)
  values (v_centre, v_person, v_lead, v_source.id, v_campaign,
          case when v_kind in ('form', 'call', 'message', 'click', 'walk_in', 'import', 'manual') then v_kind else 'form' end,
          p ->> 'utm_source', p ->> 'utm_medium', p ->> 'utm_campaign', p ->> 'utm_term', p ->> 'utm_content',
          case when p ->> 'click_id_type' in ('gclid', 'fbclid', 'wbraid', 'gbraid', 'msclkid') then p ->> 'click_id_type' end,
          p ->> 'click_id', p ->> 'landing_page_url', p ->> 'device', coalesce(p -> 'raw', '{}'::jsonb))
  returning id into v_touch;
  perform crm_private.write_event('touch.recorded', v_centre, 'touch', v_touch,
    jsonb_build_object('touch_id', v_touch, 'source_code', v_source.code, 'campaign_id', v_campaign, 'click_id_type', p ->> 'click_id_type'),
    v_person, v_h1, null, null, null, 'engine', 'engine');

  if v_repeat then
    update crm.lead set last_touch_id = v_touch where id = v_lead;
    perform crm_private.write_event('lead.enquiry.repeated', v_centre, 'lead', v_lead,
      jsonb_build_object('lead_id', v_lead, 'touch_id', v_touch, 'source_code', v_source.code), v_person, v_h1, v_key);
  else
    v_owner := crm_private.lead_pick_owner(v_centre);
    update crm.lead set first_touch_id = v_touch, last_touch_id = v_touch, owner_staff_id = v_owner,
      assigned_at = case when v_owner is not null then now() end
    where id = v_lead;
    v_score := crm_private.lead_score(v_lead);
    update crm.lead set score = v_score where id = v_lead;
    perform crm_private.write_event('lead.created', v_centre, 'lead', v_lead,
      jsonb_build_object('lead_id', v_lead, 'source_code', v_source.code, 'campaign_id', v_campaign, 'preferred_centre_id', v_centre,
                         'concern_code', nullif(p ->> 'concern_type', ''), 'language', nullif(p ->> 'language', '')),
      v_person, v_h1, v_key, null, null,
      case when crm_private.current_staff_id() is not null then 'screen' else 'api' end, null, null, v_speciality);
    if v_owner is not null then
      perform crm_private.write_event('lead.assigned', v_centre, 'lead', v_lead,
        jsonb_build_object('lead_id', v_lead, 'owner_staff_id', v_owner, 'rule', 'round_robin'), v_person, v_h1, null, null, null, 'engine', 'engine');
    end if;
    perform crm_private.write_event('lead.scored', v_centre, 'lead', v_lead,
      jsonb_build_object('lead_id', v_lead, 'score', v_score, 'rule_version', 1), v_person, v_h1, null, null, null, 'engine', 'engine');
  end if;

  return jsonb_build_object('lead_id', v_lead, 'person_id', v_person, 'health1_id', v_h1,
                            'is_repeat_enquiry', v_repeat, 'is_new_person', v_new);
end $$;

-- A task made for a lead goes to the lead's owner. (Replaces the function from 0008; one line added.)
create or replace function crm_private.create_task(
  p_task_type uuid, p_centre uuid, p_person uuid, p_instance uuid, p_subject_type text, p_subject_id uuid,
  p_event uuid, p_correlation uuid
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_tt record; v_id uuid; v_due timestamptz; v_warn timestamptz; v_owner uuid;
begin
  select tt.id, tt.code, tt.name, tt.owner_role_id, tt.sla_policy_id, sp.target_minutes, sp.warn_percent, r.code as role_code
  into v_tt
  from crm.task_type tt
  join crm.role r on r.id = tt.owner_role_id
  left join crm.sla_policy sp on sp.id = tt.sla_policy_id and sp.active and sp.deleted_at is null
  where tt.id = p_task_type;
  if v_tt.id is null then
    raise exception 'Task type not found';
  end if;
  if v_tt.target_minutes is not null then
    v_due := now() + make_interval(mins => v_tt.target_minutes);
    v_warn := now() + make_interval(secs => v_tt.target_minutes * 60.0 * v_tt.warn_percent / 100);
  end if;
  if p_subject_type = 'lead' then
    select owner_staff_id into v_owner from crm.lead where id = p_subject_id;
  end if;
  insert into crm.task (centre_id, task_type_id, title, person_id, journey_instance_id, subject_type, subject_id,
                        owner_role_id, owner_staff_id, sla_policy_id, warn_at, due_at, source_event_id)
  values (p_centre, v_tt.id, v_tt.name, p_person, p_instance, p_subject_type, p_subject_id,
          v_tt.owner_role_id, v_owner, case when v_tt.target_minutes is not null then v_tt.sla_policy_id end, v_warn, v_due, p_event)
  returning id into v_id;
  perform crm_private.write_event('task.created', p_centre, 'task', v_id,
    jsonb_build_object('task_id', v_id, 'task_type', v_tt.code, 'task_type_id', v_tt.id, 'owner_role', v_tt.role_code,
                       'owner_staff_id', v_owner, 'due_at', v_due),
    p_person, null, null, p_correlation, p_event, 'engine', 'engine');
  return v_id;
end $$;

-- An event also belongs to a journey when its payload names the journey's subject, for example
-- appointment.booked with lead_id in the payload moves the lead's journey. (Replaces the function from 0008.)
create or replace function crm_private.process_event() returns trigger
language plpgsql security definer set search_path = '' as $$
declare d record; i record; v_rule crm.stage_rule; v_id uuid; v_ev uuid;
begin
  if new.source = 'engine' then
    return null;
  end if;

  for d in
    select jd.id, s.id as start_stage_id, s.code as start_code
    from crm.journey_definition jd
    join crm.stage s on s.journey_definition_id = jd.id and s.is_start and s.deleted_at is null
    where jd.start_event_name = new.name and jd.subject_type = new.subject_type
      and jd.active and jd.deleted_at is null
      and (jd.centre_id is null or jd.centre_id = new.centre_id)
      and not exists (select 1 from crm.journey_instance x
                      where x.journey_definition_id = jd.id and x.subject_type = new.subject_type
                        and x.subject_id = new.subject_id and x.ended_at is null)
  loop
    insert into crm.journey_instance (centre_id, journey_definition_id, person_id, subject_type, subject_id, stage_id, created_by)
    values (new.centre_id, d.id, new.person_id, new.subject_type, new.subject_id, d.start_stage_id, crm_private.current_staff_id())
    returning id into v_id;
    v_ev := crm_private.write_event('journey.started', new.centre_id, 'journey_instance', v_id,
      jsonb_build_object('journey_definition_id', d.id, 'stage_code', d.start_code),
      new.person_id, new.health1_id, null, new.correlation_id, new.id, 'engine', 'engine');
    perform crm_private.run_automations('journey.started', new.centre_id, d.id, v_id, d.start_stage_id,
      new.person_id, new.subject_type, new.subject_id, v_ev, new.correlation_id);
  end loop;

  for i in
    select ji.* from crm.journey_instance ji
    where ji.ended_at is null and ji.deleted_at is null
      and ((ji.subject_type = new.subject_type and ji.subject_id = new.subject_id)
           or (new.subject_type = 'task' and ji.id = (select k.journey_instance_id from crm.task k where k.id = new.subject_id))
           or ji.id::text = new.payload ->> 'journey_instance_id'
           or (new.subject_type <> ji.subject_type and ji.subject_id::text = new.payload ->> (ji.subject_type || '_id')))
  loop
    select sr.* into v_rule from crm.stage_rule sr
    where sr.journey_definition_id = i.journey_definition_id and sr.on_event_name = new.name
      and sr.active and sr.deleted_at is null
      and (sr.centre_id is null or sr.centre_id = new.centre_id)
      and (sr.from_stage_id is null or sr.from_stage_id = i.stage_id)
      and (sr.when_task_type_id is null or sr.when_task_type_id::text = new.payload ->> 'task_type_id')
    order by sr.display_order, sr.created_at
    limit 1;
    if v_rule.id is not null and v_rule.to_stage_id <> i.stage_id then
      perform crm_private.move_stage(i.id, v_rule.to_stage_id, v_rule.id, null, new.id, new.correlation_id);
    end if;
    perform crm_private.run_automations(new.name, new.centre_id, i.journey_definition_id, i.id,
      (select stage_id from crm.journey_instance where id = i.id),
      i.person_id, i.subject_type, i.subject_id, new.id, new.correlation_id);
  end loop;

  perform crm_private.run_automations(new.name, new.centre_id, null, null, null,
    new.person_id, new.subject_type, new.subject_id, new.id, new.correlation_id);
  return null;
end $$;

-- ---------------------------------------------------------------- staff actions on a lead
create function crm_private.lead_for_work(p_lead uuid) returns crm.lead
language plpgsql security definer set search_path = '' as $$
declare v_l crm.lead;
begin
  select * into v_l from crm.lead where id = p_lead and deleted_at is null for update;
  if v_l.id is null then
    raise exception 'Lead not found';
  end if;
  if not crm_private.can('lead.work', v_l.centre_id) then
    raise exception 'You are not allowed to work on leads at this centre' using errcode = 'insufficient_privilege';
  end if;
  if v_l.closed_at is not null then
    raise exception 'This lead is closed';
  end if;
  return v_l;
end $$;

create function crm_private.lead_add(p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_centre uuid := nullif(p ->> 'centre_id', '')::uuid;
begin
  if v_centre is null or not crm_private.can('lead.work', v_centre) then
    raise exception 'You are not allowed to add leads at this centre' using errcode = 'insufficient_privilege';
  end if;
  return crm_private.lead_intake(p || jsonb_build_object('kind', coalesce(p ->> 'kind', 'manual')));
end $$;

-- Logs a call. "spoke" is first real contact; no answer, busy and switched off count as an attempt;
-- wrong number closes the lead.
create function crm_private.lead_log_call(p_lead uuid, p_outcome text, p_note text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_l crm.lead := crm_private.lead_for_work(p_lead); v_h1 text; v_call uuid;
begin
  if p_outcome not in ('spoke', 'no_answer', 'busy', 'switched_off', 'wrong_number') then
    raise exception 'Pick what happened on the call';
  end if;
  select health1_id into v_h1 from crm.person where id = v_l.person_id;
  insert into crm.call (centre_id, person_id, lead_id, staff_id, direction, disposition_code, note, created_by)
  values (v_l.centre_id, v_l.person_id, v_l.id, crm_private.current_staff_id(), 'out', p_outcome, nullif(btrim(p_note), ''), crm_private.current_staff_id())
  returning id into v_call;
  perform crm_private.write_event('call.ended', v_l.centre_id, 'call', v_call,
    jsonb_build_object('call_id', v_call, 'disposition_code', p_outcome, 'lead_id', v_l.id), v_l.person_id, v_h1, null, null, null, 'engine', 'staff');

  update crm.lead set first_response_at = coalesce(first_response_at, now()),
    attempts = attempts + case when p_outcome <> 'spoke' then 1 else 0 end,
    contacted_at = case when p_outcome = 'spoke' then coalesce(contacted_at, now()) else contacted_at end,
    callback_at = null
  where id = v_l.id;

  if p_outcome = 'spoke' then
    perform crm_private.write_event('lead.contacted', v_l.centre_id, 'lead', v_l.id,
      jsonb_build_object('lead_id', v_l.id, 'channel', 'call',
        'response_seconds', extract(epoch from coalesce(v_l.first_response_at, now()) - v_l.created_at)::int), v_l.person_id, v_h1);
  elsif p_outcome = 'wrong_number' then
    update crm.lead set closed_at = now(), lost_reason_id = (select id from crm.lost_reason where code = 'WRONG_NUMBER'),
      close_note = nullif(btrim(p_note), '') where id = v_l.id;
    perform crm_private.write_event('lead.closed', v_l.centre_id, 'lead', v_l.id,
      jsonb_build_object('lead_id', v_l.id, 'reason_code', 'WRONG_NUMBER'), v_l.person_id, v_h1);
  else
    perform crm_private.write_event('lead.contact.attempted', v_l.centre_id, 'lead', v_l.id,
      jsonb_build_object('lead_id', v_l.id, 'channel', 'call', 'attempt_no', v_l.attempts + 1), v_l.person_id, v_h1);
  end if;
end $$;

-- Fixes a time to call back. The task turns amber at that time and red 10 minutes later.
create function crm_private.lead_set_callback(p_lead uuid, p_at timestamptz, p_note text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_l crm.lead := crm_private.lead_for_work(p_lead); v_h1 text; v_inst uuid; v_task uuid; t record;
begin
  if p_at is null or p_at < now() - interval '1 minute' or p_at > now() + interval '90 days' then
    raise exception 'Pick a callback time from now up to 90 days ahead';
  end if;
  select health1_id into v_h1 from crm.person where id = v_l.person_id;
  select id into v_inst from crm.journey_instance where subject_type = 'lead' and subject_id = v_l.id and ended_at is null;
  for t in select k.id from crm.task k join crm.task_type tt on tt.id = k.task_type_id
           where k.subject_type = 'lead' and k.subject_id = v_l.id and k.status = 'open' and tt.code in ('LEAD_CALLBACK', 'LEAD_RETRY') loop
    perform crm_private.finish_task(t.id, 'cancelled', 'A new callback time was set', 'engine', null, null);
  end loop;
  update crm.lead set callback_at = p_at where id = v_l.id;
  v_task := crm_private.create_task((select id from crm.task_type where code = 'LEAD_CALLBACK'), v_l.centre_id, v_l.person_id,
    v_inst, 'lead', v_l.id, null, null);
  update crm.task set warn_at = p_at, due_at = p_at + interval '10 minutes', note = nullif(btrim(p_note), '') where id = v_task;
  perform crm_private.write_event('lead.callback.set', v_l.centre_id, 'lead', v_l.id,
    jsonb_build_object('lead_id', v_l.id, 'due_at', p_at), v_l.person_id, v_h1, null, null, null, 'engine', 'staff');
end $$;

create function crm_private.lead_close(p_lead uuid, p_reason_code text, p_note text, p_deferred_until date) returns void
language plpgsql security definer set search_path = '' as $$
declare v_l crm.lead := crm_private.lead_for_work(p_lead); v_h1 text; v_reason crm.lost_reason;
begin
  select * into v_reason from crm.lost_reason
  where code = upper(coalesce(p_reason_code, '')) and applies_to = 'lead' and active and deleted_at is null;
  if v_reason.id is null then
    raise exception 'Pick a reason for closing';
  end if;
  if v_reason.needs_date and (p_deferred_until is null or p_deferred_until <= current_date) then
    raise exception 'Give the date to call again, after today';
  end if;
  select health1_id into v_h1 from crm.person where id = v_l.person_id;
  update crm.lead set closed_at = now(), lost_reason_id = v_reason.id, close_note = nullif(btrim(p_note), ''),
    deferred_until = case when v_reason.needs_date then p_deferred_until end, callback_at = null
  where id = v_l.id;
  perform crm_private.write_event('lead.closed', v_l.centre_id, 'lead', v_l.id,
    jsonb_build_object('lead_id', v_l.id, 'reason_code', v_reason.code,
      'deferred_until', case when v_reason.needs_date then p_deferred_until end), v_l.person_id, v_h1);
end $$;

create function crm_private.lead_assign(p_lead uuid, p_staff uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_l crm.lead; v_h1 text; v_me uuid := crm_private.current_staff_id();
begin
  select * into v_l from crm.lead where id = p_lead and deleted_at is null and closed_at is null for update;
  if v_l.id is null then
    raise exception 'Lead not found or already closed';
  end if;
  -- Anyone who works leads may take a lead for themselves; giving it to someone else needs the assign permission.
  if not (crm_private.can('lead.assign', v_l.centre_id) or (p_staff = v_me and crm_private.can('lead.work', v_l.centre_id))) then
    raise exception 'You are not allowed to give this lead to someone else' using errcode = 'insufficient_privilege';
  end if;
  if not exists (select 1 from crm.staff where id = p_staff and active and deleted_at is null) then
    raise exception 'Staff member not found';
  end if;
  select health1_id into v_h1 from crm.person where id = v_l.person_id;
  update crm.lead set owner_staff_id = p_staff, assigned_at = now() where id = v_l.id;
  update crm.task set owner_staff_id = p_staff where subject_type = 'lead' and subject_id = v_l.id and status = 'open';
  perform crm_private.write_event('lead.assigned', v_l.centre_id, 'lead', v_l.id,
    jsonb_build_object('lead_id', v_l.id, 'owner_staff_id', p_staff, 'rule', 'manual'), v_l.person_id, v_h1, null, null, null, 'engine', 'staff');
end $$;

create function crm.lead_add(p jsonb) returns jsonb
language sql set search_path = '' as $$ select crm_private.lead_add(p) $$;
create function crm.lead_log_call(p_lead uuid, p_outcome text, p_note text default null) returns void
language sql set search_path = '' as $$ select crm_private.lead_log_call(p_lead, p_outcome, p_note) $$;
create function crm.lead_set_callback(p_lead uuid, p_at timestamptz, p_note text default null) returns void
language sql set search_path = '' as $$ select crm_private.lead_set_callback(p_lead, p_at, p_note) $$;
create function crm.lead_close(p_lead uuid, p_reason_code text, p_note text default null, p_deferred_until date default null) returns void
language sql set search_path = '' as $$ select crm_private.lead_close(p_lead, p_reason_code, p_note, p_deferred_until) $$;
create function crm.lead_assign(p_lead uuid, p_staff uuid) returns void
language sql set search_path = '' as $$ select crm_private.lead_assign(p_lead, p_staff) $$;

-- ---------------------------------------------------------------- what the lead screens read
create view crm.lead_live with (security_invoker = true) as
  select l.id, l.centre_id, c.name as centre_name, l.person_id, p.full_name, p.health1_id, p.mobile_masked,
    l.source_id, s.name as source_name, s.code as source_code, l.campaign_id,
    l.speciality_id, sp.name as speciality_name, l.concern_text, l.concern_type, l.payer_type, l.preferred_language, l.city,
    l.owner_staff_id, o.full_name as owner_name, l.score, l.attempts, l.created_at, l.first_response_at, l.contacted_at,
    l.callback_at, l.closed_at, l.lost_reason_id, lr.name as lost_reason_name, l.deferred_until, l.close_note, l.is_training,
    coalesce(st.code, case when l.closed_at is not null then 'CLOSED' else 'NEW' end) as stage_code,
    coalesce(st.name, case when l.closed_at is not null then 'Closed' else 'New' end) as stage_name,
    coalesce(st.display_order, 0) as stage_order,
    case when l.first_response_at is not null then extract(epoch from l.first_response_at - l.created_at)::int end as first_response_seconds,
    t.title as next_task, t.due_at as next_due_at,
    case when t.id is null then 'none'
         when t.due_at is not null and now() >= t.due_at then 'red'
         when t.warn_at is not null and now() >= t.warn_at then 'amber'
         else 'green' end as colour
  from crm.lead l
  join crm.person p on p.id = l.person_id
  join crm.centre c on c.id = l.centre_id
  join crm.source s on s.id = l.source_id
  left join crm.speciality sp on sp.id = l.speciality_id
  left join crm.staff o on o.id = l.owner_staff_id
  left join crm.lost_reason lr on lr.id = l.lost_reason_id
  left join lateral (
    select ji.stage_id from crm.journey_instance ji
    where ji.subject_type = 'lead' and ji.subject_id = l.id and ji.deleted_at is null
    order by ji.started_at desc limit 1) ji on true
  left join crm.stage st on st.id = ji.stage_id
  left join lateral (
    select k.id, k.title, k.due_at, k.warn_at from crm.task k
    where k.subject_type = 'lead' and k.subject_id = l.id and k.status = 'open' and k.deleted_at is null
    order by k.due_at nulls last limit 1) t on true
  where l.deleted_at is null;

-- Stage moves of each lead, read from the event log.
create view crm.lead_stage_history with (security_invoker = true) as
  select e.id, ji.subject_id as lead_id, e.centre_id, e.occurred_at,
    e.payload ->> 'from_stage_code' as from_stage_code, e.payload ->> 'to_stage_code' as to_stage_code,
    e.is_override, e.override_reason, e.actor_id
  from crm.event e
  join crm.journey_instance ji on ji.id = e.subject_id and ji.subject_type = 'lead'
  where e.subject_type = 'journey_instance' and e.name in ('journey.stage.changed', 'journey.stage.overridden');

revoke execute on all functions in schema crm_private from public, anon;
revoke execute on all functions in schema crm from public, anon;
grant execute on all functions in schema crm to authenticated, service_role;
grant execute on function crm_private.lead_add(jsonb), crm_private.lead_log_call(uuid, text, text),
  crm_private.lead_set_callback(uuid, timestamptz, text), crm_private.lead_close(uuid, text, text, date),
  crm_private.lead_assign(uuid, uuid) to authenticated, service_role;
grant execute on function crm_private.lead_intake(jsonb) to service_role;
-- Signing in and setting a PIN stay the only things open to callers who are not signed in.
grant execute on function crm.staff_sign_in(text, text), crm.staff_set_pin(text, text) to anon;
grant execute on function crm_private.staff_sign_in(text, text), crm_private.staff_set_pin(text, text) to anon;
