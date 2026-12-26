-- 0140: a language model behind two buttons, for the day a key is added: "Ask the AI" when the app's own rules do not understand a question, and
-- "simpler, shorter, warmer, in Gujarati" beside a message a person is writing. This file holds the log of every text that leaves and every answer
-- that comes back, the switch per hospital, a limit per person and day, and the names that must be taken out before a text leaves.
-- The texts in the log are the ones that left: names, numbers and dates are already marks like [[1]].
-- Rollback: revoke execute on the functions; the table may stay.
create table if not exists crm.ai_call (
  id uuid primary key default gen_random_uuid(), centre_id uuid references crm.centre (id), staff_id uuid not null references crm.staff (id),
  use text not null check (use in ('ask', 'draft')), how text, sent text not null check (char_length(sent) between 1 and 4000),
  outcome text not null default 'waiting' check (outcome in ('waiting', 'answered', 'unclear', 'thrown_away', 'failed')), answer text, note text, model text, ms int, tokens_in int, tokens_out int,
  created_at timestamptz not null default now(), created_by uuid default crm_private.current_staff_id() references crm.staff (id), updated_at timestamptz not null default now(), deleted_at timestamptz);
create index if not exists ai_call_staff_idx on crm.ai_call (staff_id, created_at desc);
create index if not exists ai_call_centre_idx on crm.ai_call (centre_id, created_at desc);
create index if not exists ai_call_created_by_idx on crm.ai_call (created_by);
alter table crm.ai_call enable row level security;
do $$ begin
  if not exists (select 1 from pg_policy where polrelid = 'crm.ai_call'::regclass and polname = 'ai_call_read') then
    create policy ai_call_read on crm.ai_call for select to authenticated using (centre_id = any ((select crm_private.centres_with('audit.view'))::uuid[]) or (centre_id is null and (select crm_private.can('audit.view', null))));
  end if;
  if not exists (select 1 from pg_trigger where tgrelid = 'crm.ai_call'::regclass and tgname = 'touch_updated_at') then
    create trigger touch_updated_at before update on crm.ai_call for each row execute function crm_private.touch_updated_at();
  end if;
end $$;
grant select on crm.ai_call to authenticated, service_role; revoke insert, update, delete on crm.ai_call from authenticated, anon;
select crm_private.attach_audit();
insert into crm.connector_status (connector, name, is_stub) values ('claude', 'Language model (Claude)', true) on conflict (connector) do nothing;

-- Written down before the text leaves. Gives back the number of the entry, or the reason why nothing may leave.
create or replace function crm_private.ai_call_begin(p_use text, p_how text, p_sent text, p_centre uuid, p_limit int) returns jsonb language plpgsql security definer set search_path = '' as $fn$
declare v_me uuid := crm_private.current_staff_id(); v_c uuid := (select x from unnest(crm_private.centres_seen()) x where x = p_centre); v_id uuid; n int;
begin
  if v_me is null then raise exception 'Sign in first' using errcode = 'insufficient_privilege'; end if;
  if v_c is not null and exists (select 1 from crm.ai_switch s where s.centre_id = v_c and s.agent = p_use and not s.is_on and s.deleted_at is null) then return jsonb_build_object('refuse', 'The language model is switched off for this hospital.'); end if;
  select count(*) into n from crm.ai_call k where k.staff_id = v_me and k.created_at > now() - interval '24 hours';
  if n >= greatest(1, least(coalesce(p_limit, 200), 2000)) then return jsonb_build_object('refuse', 'You have asked the language model very often today. It is free again tomorrow.'); end if;
  insert into crm.ai_call (centre_id, staff_id, use, how, sent) values (v_c, v_me, p_use, left(p_how, 40), left(p_sent, 4000)) returning id into v_id;
  return jsonb_build_object('id', v_id);
end $fn$;

-- What came back. Only the person who asked can close the entry, once and within ten minutes.
create or replace function crm_private.ai_call_end(p_id uuid, p jsonb) returns void language plpgsql security definer set search_path = '' as $fn$
declare k crm.ai_call;
begin
  update crm.ai_call set outcome = case when p ->> 'outcome' in ('answered', 'unclear', 'thrown_away') then p ->> 'outcome' else 'failed' end, answer = left(p ->> 'answer', 4000), note = left(p ->> 'note', 300), model = left(p ->> 'model', 80),
    ms = least((p ->> 'ms')::numeric, 600000)::int, tokens_in = least((p ->> 'tokens_in')::numeric, 1e9)::int, tokens_out = least((p ->> 'tokens_out')::numeric, 1e9)::int
  where id = p_id and staff_id = crm_private.current_staff_id() and outcome = 'waiting' and created_at > now() - interval '10 minutes' returning * into k;
  if k.id is null then return; end if;
  if k.outcome = 'failed' then update crm.connector_status set last_failure_at = now(), last_error = k.note where connector = 'claude';
  else update crm.connector_status set last_success_at = now(), last_error = null, is_stub = false where connector = 'claude'; end if;
end $fn$;

-- The names in a message about this patient: the patient, the family, the doctors and the hospital. They are taken out before the text leaves.
create or replace function crm_private.ai_names(p_person uuid) returns text[] language plpgsql stable security definer set search_path = '' as $fn$
declare pe crm.person; begin
  select * into pe from crm.person where id = p_person and deleted_at is null;
  if pe.id is null or not crm_private.can_for('person.view', pe.centre_id, pe.id) then raise exception 'This patient is not in your list' using errcode = 'insufficient_privilege'; end if;
  return array(select distinct x from (
    select pe.full_name union all select h.full_name from crm.person h where pe.household_id is not null and h.household_id = pe.household_id and h.deleted_at is null
    union all select f.name from crm.family_contact f join crm.admission a on a.id = f.admission_id where a.person_id = pe.id and f.deleted_at is null
    union all select c.full_name from crm.consultant c where c.id in (select v.consultant_id from crm.opd_visit v where v.person_id = pe.id union select k.consultant_id from crm.admission_case k where k.person_id = pe.id union select a.consultant_id from crm.appointment a where a.person_id = pe.id)
    union all select ce.name from crm.centre ce union all select pe.city union all select pe.area) n(x) where x is not null and x <> '');
end $fn$;

create or replace function crm.ai_call_begin(p_use text, p_how text, p_sent text, p_centre uuid default null, p_limit int default 200) returns jsonb language sql set search_path = '' as $$ select crm_private.ai_call_begin(p_use, p_how, p_sent, p_centre, p_limit) $$;
create or replace function crm.ai_call_end(p_id uuid, p jsonb) returns void language sql set search_path = '' as $$ select crm_private.ai_call_end(p_id, p) $$;
create or replace function crm.ai_names(p_person uuid) returns text[] language sql stable set search_path = '' as $$ select crm_private.ai_names(p_person) $$;
revoke execute on function crm_private.ai_call_begin(text, text, text, uuid, int), crm_private.ai_call_end(uuid, jsonb), crm_private.ai_names(uuid), crm.ai_call_begin(text, text, text, uuid, int), crm.ai_call_end(uuid, jsonb), crm.ai_names(uuid) from public, anon;
grant execute on function crm_private.ai_call_begin(text, text, text, uuid, int), crm_private.ai_call_end(uuid, jsonb), crm_private.ai_names(uuid), crm.ai_call_begin(text, text, text, uuid, int), crm.ai_call_end(uuid, jsonb), crm.ai_names(uuid) to authenticated, service_role;

-- The AI desk tells managers where the language model is switched off and how much it was used in the last seven days.
do $$ declare v text := pg_get_functiondef('crm_private.ai_desk(jsonb)'::regprocedure); a text := '''manage'', crm_private.can_any(''masters.manage'')) into v;'; begin
  if position('''model'', case' in v) > 0 then return; end if;
  if position(a in v) = 0 then raise exception 'ai_desk: text not found'; end if;
  execute replace(v, a, '''manage'', crm_private.can_any(''masters.manage''), ''model'', case when crm_private.can_any(''masters.manage'') then jsonb_build_object(
        ''off'', (select coalesce(jsonb_agg(jsonb_build_object(''centre'', s.centre_id, ''use'', s.agent)), ''[]''::jsonb) from crm.ai_switch s where s.agent in (''ask'', ''draft'') and not s.is_on and s.deleted_at is null and s.centre_id = any (v_c)),
        ''n'', (select count(*) from crm.ai_call k where k.created_at > now() - interval ''7 days'' and (k.centre_id is null or k.centre_id = any (v_c)))) end) into v;');
end $$;
