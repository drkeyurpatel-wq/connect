-- 0209: a patient who asks again is called now, and the app says when something is unusual.
-- 1. A second form, message or referral of a patient whose enquiry is still open did nothing except for the public enquiry page: the words of it were lost, and the call stayed where it was, even days away.
--    Now (crm_private.asked_again, for every channel): what is new is added to what was said before, the call is due within ten minutes, the risk of the patient goes up ("ASKED_AGAIN" in crm.risk_rule), and the history shows it.
-- 2. Four more warnings for managers (crm.watch_rule, limits in Settings, "Warnings on the command centre"). They show on the command centre, in the huddle and on the command room's TV by themselves:
--    SOURCE_SILENT    a form, an advertisement or a phone line that usually brings enquiries has brought none for so long that chance does not explain it: it may be broken.
--    SOURCE_JUMP      one source brings several times its usual number today: somebody has to call them.
--    OPD_NOT_STARTED  patients wait, the hours of the doctor have begun, and nobody has been called in.
--    OPD_LEFT         patients went home without having seen the doctor (0208).
--    Two of them are about somebody or something with a name. Their code is "RULE:Name" in crm_private.watch_now, and {who} in the words is replaced by it.
-- Safe to run twice. Run it again after the files that write lead_intake (0166, 0179), event_loops (0141 and later), line_calc (0127, 0129, 0150, 0170, 0177, 0182), chart_log (0208), watch_now (0130, 0160, 0208), command (0164, 0198), huddle (0159, 0162), wall_command (0207) and action_give (0159).
-- Rollback: switch the rules off in Settings; run the older files of these functions.

create or replace function crm_private.asked_again(p_lead uuid)
returns uuid language plpgsql security definer set search_path to ''
as $$
declare l crm.lead; t crm.touch; k crm.task; v_due timestamptz; v_before timestamptz;
begin
  select * into l from crm.lead where id = p_lead and closed_at is null and deleted_at is null;
  select * into t from crm.touch where id = l.last_touch_id and deleted_at is null;
  -- Somebody who stands at the desk or is on the phone is being helped; a list that is read in is not a question.
  if t.id is null or t.kind not in ('form', 'message') then return null; end if;
  -- The same form sent twice within a few minutes is one question.
  select max(x.created_at) into v_before from crm.touch x where x.lead_id = l.id and x.id <> t.id and x.deleted_at is null;
  if greatest(coalesce(v_before, l.created_at), l.created_at) > now() - interval '10 minutes' then return null; end if;
  update crm.lead set callback_at = null where id = l.id and callback_at > now();
  select x.* into k from crm.task x join crm.task_type tt on tt.id = x.task_type_id where tt.code in ('LEAD_FIRST_CONTACT', 'LEAD_RETRY', 'LEAD_CALLBACK') and x.subject_type = 'lead' and x.subject_id = l.id and x.status = 'open' and x.deleted_at is null order by x.due_at limit 1;
  if k.id is null then return crm_private.new_task('LEAD_CALLBACK', l.centre_id, l.person_id, 'lead', l.id, 'Asked again: call now', null, l.owner_staff_id, 10); end if;
  v_due := crm_private.work_time(k.owner_role_id, k.centre_id, now(), 10);
  update crm.task set title = 'Asked again: call now', warn_at = case when due_at > v_due then now() + (v_due - now()) * 0.75 else warn_at end, missed_at = case when due_at > v_due then null else missed_at end, due_at = least(due_at, v_due) where id = k.id;
  -- Its time is running now, also late in the evening. A change of the time takes the mark away, so it is set after it.
  update crm.task set running = true where id = k.id and not running;
  return k.id;
end $$;
revoke execute on function crm_private.asked_again(uuid) from public, anon, authenticated;

do $do$ declare r record; begin
  for r in select p.oid::regprocedure::text as sig from pg_proc p where p.pronamespace = 'crm_private'::regnamespace and p.proname = 'lead_intake' loop
    perform crm_private.put_in(r.sig, 'position(lower(btrim(p', array[
      $a$p ->> 'click_id', p ->> 'landing_page_url', p ->> 'device', coalesce(p -> 'raw', '{}'::jsonb))$a$,
      $b$p ->> 'click_id', p ->> 'landing_page_url', p ->> 'device', coalesce(p -> 'raw', '{}'::jsonb) || jsonb_strip_nulls(jsonb_build_object('concern', nullif(left(btrim(p ->> 'concern'), 500), ''))))$b$,
      $a$    update crm.lead set last_touch_id = v_touch where id = v_lead;$a$,
      $b$    -- What the patient wrote is added to what was said before. The words of a call stay on the call.
    update crm.lead set last_touch_id = v_touch, concern_text = case when v_kind not in ('call', 'manual', 'walk_in', 'import') and nullif(btrim(p ->> 'concern'), '') is not null and position(lower(btrim(p ->> 'concern')) in lower(coalesce(concern_text, ''))) = 0
      then left(concat_ws('. ', nullif(btrim(concern_text), ''), btrim(p ->> 'concern')), 500) else concern_text end where id = v_lead;$b$]);
  end loop;
end $do$;
select crm_private.put_in('crm_private.event_loops()', 'asked_again', array[
  $a$    elsif new.name = 'patient.left' then$a$,
  $b$    elsif new.name = 'lead.enquiry.repeated' then
      perform crm_private.asked_again(new.subject_id);
    elsif new.name = 'patient.left' then$b$]);
-- The trigger names the events it listens to.
do $do$
declare v text := (select pg_get_triggerdef(oid) from pg_trigger where tgrelid = 'crm.event'::regclass and tgname = 'event_loops'); a text := 'ARRAY[''lead.closed''::text,';
begin
  if position('lead.enquiry.repeated' in v) > 0 then return; end if;
  if (length(v) - length(replace(v, a, ''))) / length(a) <> 1 then raise exception 'The trigger event_loops is not what this migration expects'; end if;
  execute replace(replace(v, a, a || ' ''lead.enquiry.repeated''::text,'), 'CREATE TRIGGER', 'CREATE OR REPLACE TRIGGER');
end $do$;

insert into crm.risk_rule (code, stops, name, reason, advice, points, start_at, max_points, for_callers, display_order)
select 'ASKED_AGAIN', '{enquiry}', 'Asked again before anyone called back', 'Asked us again and is still waiting for a call', 'Call now, and begin with an apology.', 15, 0, 30, true, (select display_order from crm.risk_rule where code = 'NOT_CALLED' and centre_id is null limit 1)
where not exists (select 1 from crm.risk_rule where code = 'ASKED_AGAIN' and deleted_at is null);
do $do$
declare v text := pg_get_viewdef('crm_private.line_calc'::regclass); a text := '(''NO_ANSWER''::text,';
begin
  if position('ASKED_AGAIN' in v) > 0 then return; end if;
  if (length(v) - length(replace(v, a, ''))) / length(a) <> 1 then raise exception 'crm_private.line_calc is not what this migration expects'; end if;
  execute 'create or replace view crm_private.line_calc as ' || replace(v, a, '(''ASKED_AGAIN''::text, CASE WHEN i.kind = ''lead'' THEN (SELECT count(*) FROM crm.touch again WHERE again.lead_id = l.id AND again.kind IN (''form'', ''message'') AND again.deleted_at IS NULL AND again.created_at > GREATEST(l.created_at + interval ''10 minutes'', COALESCE(lc.at, l.created_at))) END, 1, NULL::text), ' || a);
end $do$;
do $do$ declare r record; begin
  for r in select p.oid::regprocedure::text as sig from pg_proc p where p.pronamespace = 'crm_private'::regnamespace and p.proname = 'chart_log' loop
    perform crm_private.put_in(r.sig, $m$'asked_again'$m$, array[
      $a$    union all select a.created_at, 'booked', 'visits',$a$,
      $b$    union all select t.created_at, 'asked_again', 'calls', s.name, nullif(t.raw ->> 'concern', ''), null, '/leads/' || l.id, null from crm.touch t join crm.lead l on l.id = t.lead_id and l.deleted_at is null left join crm.source s on s.id = t.source_id where l.centre_id = any (v_lead) and l.person_id = p_person and t.deleted_at is null and t.id <> l.first_touch_id and t.kind in ('form', 'message')
    union all select a.created_at, 'booked', 'visits',$b$]);
  end loop;
end $do$;

-- How many enquiries a source should have brought since its last one, or by this time of the day: the same hours of the last four weeks. A silence is told for three days, after that it is meant.
-- Only channels that a machine keeps open can break; that nobody walked in or that a doctor sent nobody is another matter (Referring doctors).
create or replace function crm_private.watch_sources(p_centres uuid[])
returns table (code text, centre_id uuid, who text, n integer)
language sql stable security definer set search_path to ''
as $$
  with r as materialized (select distinct on (w.code, c.id) w.code, c.id as centre_id, w.limit_value as x, w.at_least from crm.watch_rule w join crm.centre c on c.id = any (p_centres) and (w.centre_id is null or w.centre_id = c.id) where w.code in ('SOURCE_SILENT', 'SOURCE_JUMP') and w.active and w.deleted_at is null order by w.code, c.id, w.centre_id nulls last),
  t as materialized (select crm_private.today_ist()::timestamp at time zone 'Asia/Kolkata' as day0, (now() at time zone 'Asia/Kolkata')::time as clock),
  e as materialized (select x.source_id, x.centre_id, x.at, (x.at at time zone 'Asia/Kolkata')::time as clock from (
      select l.source_id, l.centre_id, l.created_at as at from crm.lead l where l.created_at > now() - interval '28 days' and l.deleted_at is null and not l.is_training and l.source_id is not null and exists (select 1 from r)
      union all select y.source_id, y.centre_id, y.created_at from crm.touch y join crm.lead l on l.id = y.lead_id and l.first_touch_id is distinct from y.id and not l.is_training where y.created_at > now() - interval '28 days' and y.deleted_at is null and y.source_id is not null and exists (select 1 from r)) x),
  -- Once for every hospital, and once for all of them together (an empty hospital): a form that breaks is silent everywhere.
  g as materialized (select e.source_id, coalesce(e.centre_id, '00000000-0000-0000-0000-000000000000') as centre_id, max(e.at) as last, min(e.at) as first, count(*) as k from e group by grouping sets ((e.source_id, e.centre_id), (e.source_id))),
  w as materialized (select g.source_id, g.centre_id, g.last, g.k, greatest(1, least(28, extract(epoch from now() - g.first) / 86400)) as days, floor(extract(epoch from now() - g.last) / 86400) as full_days, (g.last at time zone 'Asia/Kolkata')::time as t0, t.clock as t1
    from g, t where g.k >= 8 and g.last between now() - interval '3 days' and now() - interval '1 hour'),
  s as materialized (select w.source_id, w.centre_id, w.last, (w.full_days * w.k + count(*) filter (where case when w.t0 <= w.t1 then a.clock between w.t0 and w.t1 else a.clock >= w.t0 or a.clock <= w.t1 end)) / w.days as due
    from w join (select e.source_id, e.centre_id, e.clock from e union all select e.source_id, '00000000-0000-0000-0000-000000000000', e.clock from e) a on a.source_id = w.source_id and a.centre_id = w.centre_id group by w.source_id, w.centre_id, w.last, w.full_days, w.k, w.days),
  d as (select e.source_id, e.centre_id, count(*) filter (where e.at >= t.day0) as today, count(*) filter (where e.at < t.day0 and e.clock <= t.clock) / greatest(1, least(27, extract(epoch from t.day0 - min(e.at)) / 86400)) as usual from e, t group by e.source_id, e.centre_id, t.day0)
  select 'SOURCE_SILENT', z.hospital, so.name, floor(extract(epoch from now() - z.last) / 3600)::int
    from (select distinct on (r.centre_id, s.source_id) r.centre_id as hospital, s.source_id, s.last from r join s on s.due >= r.x and (s.centre_id = r.centre_id or (s.centre_id = '00000000-0000-0000-0000-000000000000' and exists (select 1 from g where g.source_id = s.source_id and g.centre_id = r.centre_id))) where r.code = 'SOURCE_SILENT' order by r.centre_id, s.source_id, s.last desc) z
    join crm.source so on so.id = z.source_id and so.code = any (array['META_LEAD_FORM', 'GOOGLE_LEAD_FORM', 'WEBSITE', 'WEBSITE_CHAT', 'LANDING_PAGE', 'WHATSAPP', 'INBOUND_CALL', 'GOOGLE_BUSINESS', 'JUSTDIAL', 'PRACTO'])
  union all select 'SOURCE_JUMP', r.centre_id, so.name, d.today::int from r join d on d.centre_id = r.centre_id and d.today >= r.at_least and d.today > r.x * greatest(d.usual, 1) join crm.source so on so.id = d.source_id where r.code = 'SOURCE_JUMP'
$$;
revoke execute on function crm_private.watch_sources(uuid[]) from public, anon, authenticated;

select crm_private.put_in('crm_private.watch_now(uuid[])', 'watch_sources', array[
  $a$  select q.code, q.centre_id, q.n, q.v from q join r on r.code = q.code and r.centre_id = q.centre_id where q.n >= r.at_least$a$,
  $b$  select q.code, q.centre_id, q.n, q.v from q join r on r.code = split_part(q.code, ':', 1) and r.centre_id = q.centre_id where q.n >= r.at_least$b$,
  $a$    union all select 'BED_DIRTY', r.centre_id,$a$,
  $b$    union all select z.code || ':' || z.who, z.centre_id, z.n, null from crm_private.watch_sources(p_centres) z
    union all select 'OPD_LEFT', r.centre_id, count(*)::int, null from r join crm.opd_visit o on o.centre_id = r.centre_id and o.visit_date = crm_private.today_ist() and o.unseen_at is not null and o.deleted_at is null and not o.is_training and o.unseen_at - o.arrived_at >= make_interval(mins => r.x::int) where r.code = 'OPD_LEFT' group by 1, 2
    union all select 'OPD_NOT_STARTED:' || replace(z.full_name, ' (demo)', ''), r.centre_id, z.k, null from r cross join lateral (
        select co.full_name, count(o.id)::int as k from crm.consultant_session s join crm.consultant co on co.id = s.consultant_id join crm.opd_visit o on o.consultant_id = s.consultant_id and o.centre_id = s.centre_id and o.visit_date = crm_private.today_ist() and o.status in ('waiting', 'vitals_done') and o.missed_call_at is null and o.deleted_at is null
        where s.centre_id = r.centre_id and s.active and s.deleted_at is null and s.weekday = extract(dow from crm_private.today_ist()) and (s.valid_from is null or s.valid_from <= crm_private.today_ist()) and (s.valid_to is null or s.valid_to >= crm_private.today_ist())
          and (now() at time zone 'Asia/Kolkata')::time between s.start_time + make_interval(mins => r.x::int) and s.end_time
          and not exists (select 1 from crm.opd_visit x where x.consultant_id = s.consultant_id and x.centre_id = s.centre_id and x.visit_date = crm_private.today_ist() and x.deleted_at is null and (x.status = 'in_consult' or (x.called_at at time zone 'Asia/Kolkata')::time >= s.start_time - interval '1 hour'))
        group by s.id, co.full_name) z where r.code = 'OPD_NOT_STARTED'
    union all select 'BED_DIRTY', r.centre_id,$b$]);

insert into crm.watch_rule (code, name, name_one, advice, limit_value, at_least, serious, display_order)
select x.* from (values
  ('OPD_NOT_STARTED', '{who} has not started: {n} patients wait and the hours began over {x} minutes ago', null, 'Call the doctor, and tell the patients when it begins. This is when they go home.', 30, 2, true, 5),
  ('SOURCE_SILENT', '{who}: no enquiry for {n} hours, when {x} or more are usual in that time', null, 'It may be broken. Send one enquiry yourself, or ask the person who runs the advertisement.', 8, 2, true, 7),
  ('OPD_LEFT', '{n} patients waited {x} minutes or more in the OPD today and went home without seeing the doctor', 'One patient waited {x} minutes or more in the OPD today and went home without seeing the doctor', 'The call centre calls them today. Look at which doctor''s list is behind.', 20, 2, false, 9),
  ('SOURCE_JUMP', '{who}: {n} enquiries today, more than {x} times the usual', null, 'Put one more person on new enquiries, and look at whether they are real patients.', 3, 12, false, 10)
) x (code, name, name_one, advice, limit_value, at_least, serious, display_order) where not exists (select 1 from crm.watch_rule w where w.code = x.code and w.deleted_at is null);

-- The name goes into the words, in all three places that show the warnings.
do $do$ declare r record; begin
  for r in select p.oid::regprocedure::text as sig from pg_proc p where p.pronamespace = 'crm_private'::regnamespace and p.proname in ('command', 'huddle', 'wall_command') loop
    perform crm_private.put_in(r.sig, $m$'{who}'$m$, array[
      $a$'text', replace(replace(case$a$, $b$'text', replace(replace(replace(case$b$,
      $a$else wr.name end, '{n}', wn.n::text), '{x}', trim_scale(wr.limit_value)::text)$a$, $b$else wr.name end, '{n}', wn.n::text), '{x}', trim_scale(wr.limit_value)::text), '{who}', split_part(wn.code, ':', 2))$b$,
      $a$'name', wr.name,$a$, $b$'name', replace(wr.name, '{who}', split_part(wn.code, ':', 2)),$b$,
      $a$join wr on wr.code = wn.code$a$, $b$join wr on wr.code = split_part(wn.code, ':', 1)$b$]);
  end loop;
end $do$;
select crm_private.put_in('crm_private.action_give(uuid,text,uuid,timestamptz,text)', 'split_part(v_about', array[
  $a$where w.code = v_about and w.deleted_at is null$a$, $b$where w.code = split_part(v_about, ':', 1) and w.deleted_at is null$b$]);
