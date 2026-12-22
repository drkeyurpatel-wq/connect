-- Bedside rounds saved on a phone with no network: the phone gives each round its own reference and the time it was taken,
-- and sends it when the network is back. The same round sent twice is stored once. Touches nothing in public.
-- Rollback: restore crm_private.round_record from 0041_requests_rounds.sql; drop index round_entry_client_ref_key and column crm.round_entry.client_ref.

alter table crm.round_entry add column client_ref uuid;
comment on column crm.round_entry.client_ref is 'Set by a phone that saved the round while it had no network. The same round sent twice is stored once.';
create unique index round_entry_client_ref_key on crm.round_entry (client_ref) where client_ref is not null;

create or replace function crm_private.round_record(p_admission uuid, p jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare a crm.admission; v_id uuid; v_h1 text; d text; v int; v_comment text := left(nullif(btrim(coalesce(p ->> 'comment', '')), ''), 500);
  v_ref uuid := nullif(p ->> 'client_ref', '')::uuid; v_at timestamptz := nullif(p ->> 'done_at', '')::timestamptz;
begin
  if v_ref is not null then
    select id into v_id from crm.round_entry where client_ref = v_ref;
    if v_id is not null then return v_id; end if;
  end if;
  a := crm_private.stay_for_service(p_admission);
  foreach d in array array['doctor', 'nursing', 'room', 'food', 'billing'] loop
    v := (p ->> d)::int;
    if v is null or v not between 1 and 5 then
      raise exception 'Give all five ratings' using errcode = 'check_violation';
    end if;
  end loop;
  -- The time the round was taken, as the phone saw it; ignored if it is in the future or more than two days old.
  if v_at is null or v_at > now() or v_at < now() - interval '48 hours' then v_at := now(); end if;
  insert into crm.round_entry (centre_id, admission_id, person_id, rating_doctor, rating_nursing, rating_room, rating_food, rating_billing, comment, done_by, done_at, created_by, client_ref)
  values (a.centre_id, a.id, a.person_id, (p ->> 'doctor')::int, (p ->> 'nursing')::int, (p ->> 'room')::int, (p ->> 'food')::int, (p ->> 'billing')::int, v_comment,
    crm_private.current_staff_id(), v_at, crm_private.current_staff_id(), v_ref)
  returning id into v_id;
  select health1_id into v_h1 from crm.person where id = a.person_id;
  perform crm_private.write_event('round.recorded', a.centre_id, 'round_entry', v_id,
    jsonb_build_object('round_entry_id', v_id, 'admission_id', a.id, 'has_comment', v_comment is not null, 'saved_offline', v_ref is not null,
      'ratings', jsonb_build_object('doctor', (p ->> 'doctor')::int, 'nursing', (p ->> 'nursing')::int, 'room', (p ->> 'room')::int, 'food', (p ->> 'food')::int, 'billing', (p ->> 'billing')::int)),
    a.person_id, v_h1, null, null, null, 'screen');
  foreach d in array array['doctor', 'nursing', 'room', 'food', 'billing'] loop
    if (p ->> d)::int <= 3 and not exists (select 1 from crm.complaint c where c.admission_id = a.id and c.department = d and c.status = 'open' and c.deleted_at is null) then
      perform crm_private.complaint_open_inner(a, 'round', d, coalesce(v_comment, 'Low rating at the bedside round: ' || (p ->> d) || ' out of 5'), v_id);
    end if;
  end loop;
  return v_id;
end $$;
