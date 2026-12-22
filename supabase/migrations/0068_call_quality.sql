-- Call centre: recordings kept in a private store, a versioned scorecard, call scores with an override kept beside them, weekly agent cards.
-- Touches nothing in public. Adds one private storage bucket (call-recordings) and two access rules on storage.objects for that bucket only.
-- Rollback: drop the functions and views below; drop policies call_recordings_add and call_recordings_read on storage.objects; drop tables
-- crm.call_score, crm.call_scorecard_item, crm.call_scorecard; remove permissions call.score and call.scorecard; restore view crm.call_live from 0030.

insert into crm.permission (code, name, permission_group, display_order) values
  ('call.score', 'Score calls and change a score', 'general', 55),
  ('call.scorecard', 'Change the call scorecard', 'general', 56)
on conflict (code) do nothing;
insert into crm.role_permission (role_id, permission_id)
select r.id, p.id from crm.role r, crm.permission p
where ((p.code = 'call.score' and r.code in ('call_centre_head', 'unit_head', 'app_admin'))
    or (p.code = 'call.scorecard' and r.code in ('call_centre_head', 'app_admin')))
  and not exists (select 1 from crm.role_permission x where x.role_id = r.id and x.permission_id = p.id);

create table crm.call_scorecard (
  id uuid primary key default gen_random_uuid(),
  centre_id uuid references crm.centre (id),
  version int not null unique,
  name text not null,
  status text not null default 'draft' check (status in ('draft', 'active', 'retired')),
  activated_at timestamptz,
  created_at timestamptz not null default now(),
  created_by uuid references crm.staff (id),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
comment on table crm.call_scorecard is 'A version of the call quality scorecard. One is in use at a time; a version that has been used is never edited.';
create unique index call_scorecard_one_active on crm.call_scorecard ((true)) where status = 'active' and deleted_at is null;
create unique index call_scorecard_one_draft on crm.call_scorecard ((true)) where status = 'draft' and deleted_at is null;
create trigger call_scorecard_touch before update on crm.call_scorecard for each row execute function crm_private.touch_updated_at();

create table crm.call_scorecard_item (
  id uuid primary key default gen_random_uuid(),
  centre_id uuid references crm.centre (id),
  scorecard_id uuid not null references crm.call_scorecard (id),
  kind text not null check (kind in ('criterion', 'critical')),
  code text not null,
  label text not null,
  weight int not null default 0 check (weight between 0 and 100),
  display_order int not null default 0,
  created_at timestamptz not null default now(),
  created_by uuid references crm.staff (id),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  unique (scorecard_id, code)
);
comment on table crm.call_scorecard_item is 'One line of a scorecard: a criterion with a weight, or a critical fail that sets the score to zero.';
create trigger call_scorecard_item_touch before update on crm.call_scorecard_item for each row execute function crm_private.touch_updated_at();

create table crm.call_score (
  id uuid primary key default gen_random_uuid(),
  centre_id uuid not null references crm.centre (id),
  call_id uuid not null references crm.call (id),
  scorecard_id uuid not null references crm.call_scorecard (id),
  scorecard_version int not null,
  source text not null default 'manual' check (source in ('manual', 'auto')),
  criteria_scores jsonb not null,
  critical_fails text[] not null default '{}',
  points int not null check (points between 0 and 100),
  total int not null check (total between 0 and 100),
  critical_fail boolean not null default false,
  note text,
  scored_by uuid references crm.staff (id),
  is_current boolean not null default true,
  override_total int check (override_total between 0 and 100),
  override_note text,
  overridden_by uuid references crm.staff (id),
  overridden_at timestamptz,
  created_at timestamptz not null default now(),
  created_by uuid references crm.staff (id),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
comment on table crm.call_score is 'The quality score of one call against one scorecard version. A changed score (override) is kept beside the first score, never in its place.';
create unique index call_score_one_current on crm.call_score (call_id) where is_current and deleted_at is null;
create index call_score_call_idx on crm.call_score (call_id);
create trigger call_score_touch before update on crm.call_score for each row execute function crm_private.touch_updated_at();

alter table crm.call_scorecard enable row level security;
alter table crm.call_scorecard_item enable row level security;
alter table crm.call_score enable row level security;
create policy call_scorecard_read on crm.call_scorecard for select to authenticated using (true);
create policy call_scorecard_item_read on crm.call_scorecard_item for select to authenticated using (true);
-- A score is seen by whoever may see its call (agents: their own calls).
create policy call_score_read on crm.call_score for select to authenticated using (exists (select 1 from crm.call c where c.id = call_score.call_id));
revoke insert, update, delete on crm.call_scorecard, crm.call_scorecard_item, crm.call_score from authenticated;
grant select on crm.call_scorecard, crm.call_scorecard_item, crm.call_score to authenticated;
select crm_private.attach_audit();

-- Scorecard version 1, from the call centre module scope (draft, to be fixed after the manual pilot).
insert into crm.call_scorecard (version, name, status, activated_at) values (1, 'Scorecard 1', 'active', now());
insert into crm.call_scorecard_item (scorecard_id, kind, code, label, weight, display_order)
select s.id, x.kind, x.code, x.label, x.weight, x.ord
from crm.call_scorecard s, (values
  ('criterion', 'greeting', 'Greeting with hospital name and agent name', 10, 1),
  ('criterion', 'need', 'Caller''s need understood before answering', 15, 2),
  ('criterion', 'correct', 'Information given was correct (doctor, timing, price, location)', 20, 3),
  ('criterion', 'next_step', 'Appointment or next step offered', 20, 4),
  ('criterion', 'confirm', 'Caller''s name and number confirmed', 10, 5),
  ('criterion', 'tone', 'Tone: polite, unhurried, caller''s language', 15, 6),
  ('criterion', 'closing', 'Clear closing with what happens next', 10, 7),
  ('critical', 'wrong_info', 'Wrong medical or price information', 0, 8),
  ('critical', 'rude', 'Rudeness', 0, 9),
  ('critical', 'emergency', 'Emergency call not transferred immediately', 0, 10)
) x(kind, code, label, weight, ord)
where s.version = 1;

-- Starts the next version as a copy of the one in use. Returns the draft that is already open if there is one.
create function crm_private.scorecard_new_version() returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_id uuid; v_active uuid; v_next int;
begin
  if not crm_private.can_any('call.scorecard') then raise exception 'You are not allowed to change the scorecard' using errcode = 'insufficient_privilege'; end if;
  select id into v_id from crm.call_scorecard where status = 'draft' and deleted_at is null;
  if v_id is not null then return v_id; end if;
  select id into v_active from crm.call_scorecard where status = 'active' and deleted_at is null;
  select coalesce(max(version), 0) + 1 into v_next from crm.call_scorecard;
  insert into crm.call_scorecard (version, name, created_by) values (v_next, 'Scorecard ' || v_next, crm_private.current_staff_id()) returning id into v_id;
  insert into crm.call_scorecard_item (scorecard_id, kind, code, label, weight, display_order, created_by)
  select v_id, i.kind, i.code, i.label, i.weight, i.display_order, crm_private.current_staff_id()
  from crm.call_scorecard_item i where i.scorecard_id = v_active and i.deleted_at is null;
  return v_id;
end $$;

-- Adds, changes or removes one line of a draft scorecard.
create function crm_private.scorecard_item_save(p_scorecard uuid, p_item uuid, p_kind text, p_label text, p_weight int, p_remove boolean) returns uuid
language plpgsql security definer set search_path = '' as $$
declare s crm.call_scorecard; v_id uuid; v_label text := left(nullif(btrim(coalesce(p_label, '')), ''), 160); v_weight int := coalesce(p_weight, 0);
begin
  if not crm_private.can_any('call.scorecard') then raise exception 'You are not allowed to change the scorecard' using errcode = 'insufficient_privilege'; end if;
  select * into s from crm.call_scorecard where id = p_scorecard and deleted_at is null for update;
  if s.id is null then raise exception 'Scorecard not found'; end if;
  if s.status <> 'draft' then raise exception 'This version is in use or was used. Start a new version to change it.' using errcode = 'check_violation'; end if;
  if p_item is not null and coalesce(p_remove, false) then
    update crm.call_scorecard_item set deleted_at = now() where id = p_item and scorecard_id = s.id and deleted_at is null;
    return p_item;
  end if;
  if v_label is null or char_length(v_label) < 3 then raise exception 'Write what is checked' using errcode = 'check_violation'; end if;
  if p_item is not null then
    select id into v_id from crm.call_scorecard_item where id = p_item and scorecard_id = s.id and deleted_at is null;
    if v_id is null then raise exception 'Line not found'; end if;
    update crm.call_scorecard_item set label = v_label, weight = case when kind = 'criterion' then v_weight else 0 end where id = v_id;
    return v_id;
  end if;
  if p_kind not in ('criterion', 'critical') then raise exception 'Unknown kind of line' using errcode = 'check_violation'; end if;
  insert into crm.call_scorecard_item (scorecard_id, kind, code, label, weight, display_order, created_by)
  values (s.id, p_kind, 'c_' || substr(md5(random()::text || clock_timestamp()::text), 1, 10), v_label, case when p_kind = 'criterion' then v_weight else 0 end,
    (select coalesce(max(display_order), 0) + 1 from crm.call_scorecard_item where scorecard_id = s.id), crm_private.current_staff_id())
  returning id into v_id;
  return v_id;
end $$;

-- Puts a draft into use. The weights must add up to 100. The version in use until now is kept for the scores made with it.
create function crm_private.scorecard_activate(p_scorecard uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare s crm.call_scorecard; v_sum int; v_n int;
begin
  if not crm_private.can_any('call.scorecard') then raise exception 'You are not allowed to change the scorecard' using errcode = 'insufficient_privilege'; end if;
  select * into s from crm.call_scorecard where id = p_scorecard and deleted_at is null for update;
  if s.id is null then raise exception 'Scorecard not found'; end if;
  if s.status <> 'draft' then raise exception 'Only a draft can be put into use' using errcode = 'check_violation'; end if;
  select coalesce(sum(weight), 0), count(*) into v_sum, v_n from crm.call_scorecard_item where scorecard_id = s.id and kind = 'criterion' and deleted_at is null;
  if v_n = 0 then raise exception 'Add at least one thing to check' using errcode = 'check_violation'; end if;
  if v_sum <> 100 then raise exception 'The weights add up to %. They must add up to 100.', v_sum using errcode = 'check_violation'; end if;
  update crm.call_scorecard set status = 'retired' where status = 'active' and deleted_at is null;
  update crm.call_scorecard set status = 'active', activated_at = now() where id = s.id;
end $$;

-- Who may see a call: the same rule as the read rule on crm.call, for use where that rule cannot apply by itself.
create function crm_private.call_readable(p_call uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from crm.call c
    where c.id = p_call and c.deleted_at is null
      and (crm_private.can('call.view_all', c.centre_id)
        or (crm_private.can('lead.view', c.centre_id)
          and (c.staff_id = crm_private.current_staff_id()
            or exists (select 1 from crm.lead l where l.id = c.lead_id and l.owner_staff_id = crm_private.current_staff_id())))))
$$;

-- Scores a call against the scorecard in use. p_scores: {"<code>": {"level": "yes" | "partly" | "no", "line": "what was said"}}.
-- An earlier score of the same call is kept, marked as not current.
create function crm_private.call_score_save(p_call uuid, p_scores jsonb, p_critical text[], p_note text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare c crm.call; s crm.call_scorecard; i record; v_level text; v_points int := 0; v_p int; v_out jsonb := '{}'::jsonb; v_crit text[] := '{}'; v_id uuid;
  v_h1 text; v_me uuid := crm_private.current_staff_id();
begin
  select * into c from crm.call where id = p_call and deleted_at is null for update;
  if c.id is null then raise exception 'Call not found'; end if;
  if not crm_private.can('call.score', c.centre_id) then raise exception 'You are not allowed to score calls at this centre' using errcode = 'insufficient_privilege'; end if;
  if c.status <> 'answered' then raise exception 'Only a call that was answered can be scored' using errcode = 'check_violation'; end if;
  if c.staff_id is not null and c.staff_id = v_me then raise exception 'Someone else must score your own call' using errcode = 'check_violation'; end if;
  select * into s from crm.call_scorecard where status = 'active' and deleted_at is null;
  if s.id is null then raise exception 'No scorecard is in use. Set one up in Settings.' using errcode = 'check_violation'; end if;
  for i in select code, kind, weight from crm.call_scorecard_item where scorecard_id = s.id and deleted_at is null order by display_order loop
    if i.kind = 'criterion' then
      v_level := p_scores -> i.code ->> 'level';
      if v_level is null or v_level not in ('yes', 'partly', 'no') then raise exception 'Mark every line Yes, Partly or No' using errcode = 'check_violation'; end if;
      v_p := case v_level when 'yes' then i.weight when 'partly' then round(i.weight / 2.0)::int else 0 end;
      v_points := v_points + v_p;
      v_out := v_out || jsonb_build_object(i.code, jsonb_build_object('level', v_level, 'points', v_p, 'weight', i.weight,
        'line', left(nullif(btrim(coalesce(p_scores -> i.code ->> 'line', '')), ''), 500)));
    elsif i.code = any (coalesce(p_critical, '{}')) then
      v_crit := array_append(v_crit, i.code);
    end if;
  end loop;
  update crm.call_score set is_current = false where call_id = c.id and is_current and deleted_at is null;
  insert into crm.call_score (centre_id, call_id, scorecard_id, scorecard_version, source, criteria_scores, critical_fails, points, total, critical_fail, note, scored_by, created_by)
  values (c.centre_id, c.id, s.id, s.version, 'manual', v_out, v_crit, v_points, case when cardinality(v_crit) > 0 then 0 else v_points end, cardinality(v_crit) > 0,
    left(nullif(btrim(coalesce(p_note, '')), ''), 1000), v_me, v_me)
  returning id into v_id;
  select health1_id into v_h1 from crm.person where id = c.person_id;
  perform crm_private.write_event('call.scored', c.centre_id, 'call', c.id, jsonb_build_object('call_id', c.id, 'score_id', v_id, 'scorecard_version', s.version,
    'total', case when cardinality(v_crit) > 0 then 0 else v_points end, 'critical_fail', cardinality(v_crit) > 0, 'source', 'manual'), c.person_id, v_h1);
  return v_id;
end $$;

-- Changes the score of a call, with a note. The first score stays on the row.
create function crm_private.call_score_override(p_score uuid, p_total int, p_note text) returns void
language plpgsql security definer set search_path = '' as $$
declare sc crm.call_score; v_note text := left(nullif(btrim(coalesce(p_note, '')), ''), 1000); v_person uuid; v_h1 text;
begin
  select * into sc from crm.call_score where id = p_score and deleted_at is null for update;
  if sc.id is null then raise exception 'Score not found'; end if;
  if not crm_private.can('call.score', sc.centre_id) then raise exception 'You are not allowed to change scores at this centre' using errcode = 'insufficient_privilege'; end if;
  if not sc.is_current then raise exception 'This is an older score of the call' using errcode = 'check_violation'; end if;
  if p_total is null or p_total < 0 or p_total > 100 then raise exception 'The score must be from 0 to 100' using errcode = 'check_violation'; end if;
  if v_note is null or char_length(v_note) < 3 then raise exception 'Write why the score is changed' using errcode = 'check_violation'; end if;
  update crm.call_score set override_total = p_total, override_note = v_note, overridden_by = crm_private.current_staff_id(), overridden_at = now() where id = sc.id;
  select c.person_id, p.health1_id into v_person, v_h1 from crm.call c left join crm.person p on p.id = c.person_id where c.id = sc.call_id;
  perform crm_private.write_event('call.score.overridden', sc.centre_id, 'call', sc.call_id,
    jsonb_build_object('call_id', sc.call_id, 'score_id', sc.id, 'from_total', sc.total, 'to_total', p_total), v_person, v_h1);
end $$;

-- Recordings. Files live in the private bucket call-recordings under <centre id>/<call id>/<file name>.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('call-recordings', 'call-recordings', false, 52428800,
  array['audio/mpeg', 'audio/mp3', 'audio/wav', 'audio/x-wav', 'audio/wave', 'audio/mp4', 'audio/x-m4a', 'audio/m4a', 'audio/ogg', 'audio/webm', 'audio/aac', 'audio/gsm', 'audio/x-gsm'])
on conflict (id) do nothing;

create function crm_private.recording_path_parts(p_name text, out centre_id uuid, out call_id uuid)
language sql immutable set search_path = '' as $$
  select case when p_name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[A-Za-z0-9._-]{1,120}$' then split_part(p_name, '/', 1)::uuid end,
         case when p_name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[A-Za-z0-9._-]{1,120}$' then split_part(p_name, '/', 2)::uuid end
$$;

-- May this file be added? Only by someone who may upload the call log at that centre, for a real call that has no recording yet.
create function crm_private.recording_path_ok(p_name text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from crm_private.recording_path_parts(p_name) x join crm.call c on c.id = x.call_id and c.centre_id = x.centre_id
    where c.deleted_at is null and c.recording_path is null and crm_private.can('call.import', c.centre_id))
$$;

-- May this file be read? Only by someone who may see the call it belongs to.
create function crm_private.recording_readable(p_name text) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select crm_private.call_readable(x.call_id) from crm_private.recording_path_parts(p_name) x), false)
$$;

create policy call_recordings_add on storage.objects for insert to authenticated
  with check (bucket_id = 'call-recordings' and crm_private.recording_path_ok(name));
create policy call_recordings_read on storage.objects for select to authenticated
  using (bucket_id = 'call-recordings' and crm_private.recording_readable(name));

-- Ties an uploaded file to its call.
create function crm_private.call_recording_attach(p_call uuid, p_path text) returns void
language plpgsql security definer set search_path = '' as $$
declare c crm.call; x record; v_h1 text;
begin
  select * into c from crm.call where id = p_call and deleted_at is null for update;
  if c.id is null then raise exception 'Call not found'; end if;
  if not crm_private.can('call.import', c.centre_id) then raise exception 'You are not allowed to add recordings at this centre' using errcode = 'insufficient_privilege'; end if;
  if c.recording_path is not null then raise exception 'This call already has a recording' using errcode = 'check_violation'; end if;
  select * into x from crm_private.recording_path_parts(p_path);
  if x.call_id is distinct from c.id or x.centre_id is distinct from c.centre_id then raise exception 'The file is not in the place for this call' using errcode = 'check_violation'; end if;
  if not exists (select 1 from storage.objects o where o.bucket_id = 'call-recordings' and o.name = p_path) then raise exception 'The file did not arrive. Upload it again.' using errcode = 'check_violation'; end if;
  update crm.call set recording_path = p_path where id = c.id;
  select health1_id into v_h1 from crm.person where id = c.person_id;
  perform crm_private.write_event('call.recording.attached', c.centre_id, 'call', c.id, jsonb_build_object('call_id', c.id), c.person_id, v_h1);
end $$;

-- Called each time someone plays a recording: checks access, writes who played it and when, returns where the file is.
create function crm_private.call_recording_play(p_call uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare c crm.call;
begin
  select * into c from crm.call where id = p_call and deleted_at is null;
  if c.id is null or not crm_private.call_readable(c.id) then raise exception 'Call not found' using errcode = 'insufficient_privilege'; end if;
  if c.recording_path is null then raise exception 'This call has no recording' using errcode = 'check_violation'; end if;
  insert into crm.audit_log (centre_id, actor_staff_id, actor_auth_uid, action, table_name, row_id, person_id, diff)
  values (c.centre_id, crm_private.current_staff_id(), auth.uid(), 'read', 'call_recording', c.id, c.person_id, jsonb_build_object('played', true));
  return c.recording_path;
end $$;

-- Which calls a batch of recording files belongs to: the file name must contain the call's id from the phone system.
create function crm.call_recording_match(p_names text[])
returns table (file_name text, call_id uuid, centre_id uuid)
language sql stable set search_path = '' as $$
  select distinct on (n.name) n.name, c.id, c.centre_id
  from unnest(p_names[1:200]) as n(name)
  join crm.call c on c.deleted_at is null and c.recording_path is null and c.provider_call_id is not null and char_length(c.provider_call_id) >= 4
    and position(lower(c.provider_call_id) in lower(n.name)) > 0
  order by n.name, char_length(c.provider_call_id) desc, c.started_at desc
$$;

create view crm.call_score_live with (security_invoker = true) as
  select sc.id, sc.centre_id, sc.call_id, sc.scorecard_id, sc.scorecard_version, sc.source, sc.criteria_scores, sc.critical_fails, sc.points, sc.total, sc.critical_fail,
    sc.note, sc.scored_by, s1.full_name as scored_by_name, sc.is_current, sc.override_total, sc.override_note, sc.overridden_by, s2.full_name as overridden_by_name,
    sc.overridden_at, coalesce(sc.override_total, sc.total) as final_total, sc.created_at
  from crm.call_score sc
  left join crm.staff s1 on s1.id = sc.scored_by
  left join crm.staff s2 on s2.id = sc.overridden_by
  where sc.deleted_at is null;
grant select on crm.call_score_live to authenticated;

create or replace view crm.call_live with (security_invoker = true) as
  select c.id, c.centre_id, ce.name as centre_name, c.person_id, p.full_name, p.health1_id, c.lead_id, c.staff_id, s.full_name as staff_name,
    c.agent_ref, c.direction, c.status, c.disposition_code, c.started_at, c.duration_seconds, c.wait_seconds, c.queue, c.party_masked,
    c.match_status, c.provider, c.note, c.returned_by_call_id, (c.recording_path is not null) as has_recording, c.import_batch_id,
    (c.direction = 'in' and c.status = 'missed' and c.returned_by_call_id is null) as waiting_for_call_back,
    coalesce(sc.override_total, sc.total) as score_total, sc.critical_fail as score_critical, c.provider_call_id, c.dialled_number, c.answered_at, c.ended_at
  from crm.call c
  join crm.centre ce on ce.id = c.centre_id
  left join crm.person p on p.id = c.person_id
  left join crm.staff s on s.id = c.staff_id
  left join crm.call_score sc on sc.call_id = c.id and sc.is_current and sc.deleted_at is null
  where c.deleted_at is null;

-- One card per agent for the days chosen. An agent sees their own card; heads see every agent they may see calls of.
create function crm.call_agent_cards(p_from date, p_to date, p_centre uuid default null)
returns table (staff_id uuid, staff_name text, calls_handled int, calls_scored int, average_score int, appointments int, booking_percent int, lowest jsonb)
language sql stable set search_path = '' as $$
  with k as (
    select c.id, c.staff_id, c.started_at, c.person_id, coalesce(sc.override_total, sc.total) as final_total, sc.critical_fail
    from crm.call c
    left join crm.call_score sc on sc.call_id = c.id and sc.is_current and sc.deleted_at is null
    where c.deleted_at is null and c.staff_id is not null and c.status = 'answered'
      and (c.started_at at time zone 'Asia/Kolkata')::date between p_from and p_to
      and (p_centre is null or c.centre_id = p_centre)
      and not exists (select 1 from crm.lead l where l.id = c.lead_id and l.is_training)
  ), g as (
    select k.staff_id, count(*)::int as handled, (count(k.final_total))::int as scored, round(avg(k.final_total))::int as average
    from k group by k.staff_id
  )
  select s.id, s.full_name, g.handled, g.scored, g.average, a.n,
    case when g.handled > 0 then least(100, round(100.0 * a.n / g.handled))::int end,
    coalesce((select jsonb_agg(jsonb_build_object('call_id', w.id, 'total', w.final_total, 'critical_fail', w.critical_fail, 'started_at', w.started_at) order by w.final_total, w.started_at)
      from (select k.id, k.final_total, k.critical_fail, k.started_at from k where k.staff_id = s.id and k.final_total is not null order by k.final_total, k.started_at limit 3) w), '[]'::jsonb)
  from g
  join crm.staff s on s.id = g.staff_id
  cross join lateral (
    select count(*)::int as n from crm.appointment x
    where x.created_by = s.id and x.deleted_at is null and not x.is_training and (x.created_at at time zone 'Asia/Kolkata')::date between p_from and p_to
      and (p_centre is null or x.centre_id = p_centre)) a
  order by g.handled desc, s.full_name
$$;

create function crm.scorecard_new_version() returns uuid language sql set search_path = '' as $$ select crm_private.scorecard_new_version() $$;
create function crm.scorecard_item_save(p_scorecard uuid, p_item uuid, p_kind text, p_label text, p_weight int, p_remove boolean default false) returns uuid
language sql set search_path = '' as $$ select crm_private.scorecard_item_save(p_scorecard, p_item, p_kind, p_label, p_weight, p_remove) $$;
create function crm.scorecard_activate(p_scorecard uuid) returns void language sql set search_path = '' as $$ select crm_private.scorecard_activate(p_scorecard) $$;
create function crm.call_score_save(p_call uuid, p_scores jsonb, p_critical text[], p_note text) returns uuid
language sql set search_path = '' as $$ select crm_private.call_score_save(p_call, p_scores, p_critical, p_note) $$;
create function crm.call_score_override(p_score uuid, p_total int, p_note text) returns void
language sql set search_path = '' as $$ select crm_private.call_score_override(p_score, p_total, p_note) $$;
create function crm.call_recording_attach(p_call uuid, p_path text) returns void
language sql set search_path = '' as $$ select crm_private.call_recording_attach(p_call, p_path) $$;
create function crm.call_recording_play(p_call uuid) returns text
language sql set search_path = '' as $$ select crm_private.call_recording_play(p_call) $$;

revoke execute on function crm_private.scorecard_new_version(), crm_private.scorecard_item_save(uuid, uuid, text, text, int, boolean), crm_private.scorecard_activate(uuid),
  crm_private.call_readable(uuid), crm_private.call_score_save(uuid, jsonb, text[], text), crm_private.call_score_override(uuid, int, text),
  crm_private.recording_path_parts(text), crm_private.recording_path_ok(text), crm_private.recording_readable(text),
  crm_private.call_recording_attach(uuid, text), crm_private.call_recording_play(uuid), crm.call_recording_match(text[]), crm.call_agent_cards(date, date, uuid),
  crm.scorecard_new_version(), crm.scorecard_item_save(uuid, uuid, text, text, int, boolean), crm.scorecard_activate(uuid),
  crm.call_score_save(uuid, jsonb, text[], text), crm.call_score_override(uuid, int, text), crm.call_recording_attach(uuid, text), crm.call_recording_play(uuid)
  from public, anon;
grant execute on function crm_private.scorecard_new_version(), crm_private.scorecard_item_save(uuid, uuid, text, text, int, boolean), crm_private.scorecard_activate(uuid),
  crm_private.call_readable(uuid), crm_private.call_score_save(uuid, jsonb, text[], text), crm_private.call_score_override(uuid, int, text),
  crm_private.recording_path_parts(text), crm_private.recording_path_ok(text), crm_private.recording_readable(text),
  crm_private.call_recording_attach(uuid, text), crm_private.call_recording_play(uuid), crm.call_recording_match(text[]), crm.call_agent_cards(date, date, uuid),
  crm.scorecard_new_version(), crm.scorecard_item_save(uuid, uuid, text, text, int, boolean), crm.scorecard_activate(uuid),
  crm.call_score_save(uuid, jsonb, text[], text), crm.call_score_override(uuid, int, text), crm.call_recording_attach(uuid, text), crm.call_recording_play(uuid)
  to authenticated, service_role;
