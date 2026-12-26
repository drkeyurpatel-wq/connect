-- 0216: what an independent review of 0207 to 0215 found.
-- 1. Next two weeks (0212): one blocked half hour took the whole OPD session of a doctor out of the free times. Now only the times inside the block are taken out, as the booking page does it.
-- 2. Patients who stay away (0211): with a rule for one speciality switched on, a patient whose day for that rule was long past was called by no rule at all. The general rule now steps back only for a patient the exact rule has called or can still call.
-- 3. Called and not there (0208): when the vitals of such a patient are taken, the patient is here again.
-- 4. Practice patients raised five of the warnings of the command centre. They count nowhere now.
-- 5. Screens on the wall (0207): the limit for new numbers was one for the whole world, so one computer could keep every hospital from connecting a TV. Now it counts by the address that asks: 20 in ten minutes for one address, 300 through one server, and 1,000 altogether as a last net.
-- 6. Names in their own letters (0213): somebody on record with a name in mixed letters, such as "Ramesh પટેલ", is found by the whole name too.
-- 7. Texts of advertisements (0215): drafts are read by those who work with campaigns of that hospital, no longer by those of every hospital.
-- Safe to run twice. Run it again after 0207, 0208, 0209, 0211, 0212, 0214 or 0215. Rollback: run those files again; the policy as it stands in 0215.

select crm_private.put_in('crm_private.outlook(uuid)', 'away_n', array[
  $a$  o as materialized ( -- The appointment times of the doctors, without the ones who are away that day.
    select x.centre_id, co.speciality_id as area, w.d, sum(floor(extract(epoch from x.end_time - x.start_time) / 60 / greatest(x.slot_minutes, 1)) * greatest(coalesce(x.capacity_per_slot, 1), 1))::int as places
$a$, $b$  bl as materialized (select y.consultant_id, y.centre_id, y.starts_at, y.ends_at from crm.calendar_block y where y.deleted_at is null and y.ends_at > t0 and y.starts_at < t0 + interval '15 days'),
  o as materialized ( -- The appointment times of the doctors, without the times a doctor is away.
    select x.centre_id, co.speciality_id as area, w.d, sum((t.all_n - t.away_n) * greatest(coalesce(x.capacity_per_slot, 1), 1))::int as places
$b$,
  $a$ join w on w.d > d0 and extract(dow from w.d) = x.weekday
    where x.centre_id = any (v_c)$a$, $b$ join w on w.d > d0 and extract(dow from w.d) = x.weekday
      cross join lateral (select greatest(x.slot_minutes, 1) as len, (w.d + x.start_time) at time zone 'Asia/Kolkata' as t1, (w.d + x.end_time) at time zone 'Asia/Kolkata' as t2) m
      cross join lateral (select floor(extract(epoch from m.t2 - m.t1) / 60 / m.len)::int as all_n) c
      cross join lateral (select c.all_n, case when exists (select 1 from bl where bl.consultant_id = x.consultant_id and (bl.centre_id is null or bl.centre_id = x.centre_id) and bl.starts_at < m.t2 and bl.ends_at > m.t1)
        then (select count(*)::int from generate_series(0, c.all_n - 1) i(i) where exists (select 1 from bl where bl.consultant_id = x.consultant_id and (bl.centre_id is null or bl.centre_id = x.centre_id) and bl.starts_at < m.t1 + make_interval(mins => (i.i + 1) * m.len) and bl.ends_at > m.t1 + make_interval(mins => i.i * m.len))) else 0 end as away_n) t
    where x.centre_id = any (v_c)$b$,
  $a$ and (x.valid_to is null or x.valid_to >= w.d)
      and not exists (select 1 from crm.calendar_block y where y.consultant_id = x.consultant_id and (y.centre_id is null or y.centre_id = x.centre_id) and y.deleted_at is null and y.starts_at < ((w.d + x.end_time) at time zone 'Asia/Kolkata') and y.ends_at > ((w.d + x.start_time) at time zone 'Asia/Kolkata'))
$a$, $b$ and (x.valid_to is null or x.valid_to >= w.d)
$b$]);

select crm_private.put_in('crm_private.recall_generate()', 'can still call', array[
  $a$        and (ru.speciality_id is not null or not exists (select 1 from crm.recall_rule s where s.active and s.deleted_at is null and s.basis = ru.basis and s.times is null and s.speciality_id = a.speciality_id))
$a$, $b$        -- The general rule steps back for a patient whom the rule of the speciality has called or can still call.
        and (ru.speciality_id is not null or not exists (select 1 from crm.recall_rule s where s.active and s.deleted_at is null and s.basis = ru.basis and s.times is null and s.speciality_id = a.speciality_id
          and ((dc.left_at at time zone 'Asia/Kolkata')::date + s.days_after >= v_today - 30 or exists (select 1 from crm.followup_task g where g.person_id = a.person_id and g.basis_ref = a.id and g.step_code = 'RECALL:' || s.code))))
$b$,
  $a$        and (ru.speciality_id is not null or not exists (select 1 from crm.recall_rule s where s.active and s.deleted_at is null and s.basis = ru.basis and s.times is null and s.speciality_id = v.speciality_id))
$a$, $b$        and (ru.speciality_id is not null or not exists (select 1 from crm.recall_rule s where s.active and s.deleted_at is null and s.basis = ru.basis and s.times is null and s.speciality_id = v.speciality_id
          and (v.visit_date + s.days_after >= v_today - 30 or exists (select 1 from crm.followup_task g where g.person_id = v.person_id and g.basis_ref = v.id and g.step_code = 'RECALL:' || s.code))))
$b$]);

select crm_private.put_in('crm_private.opd_step(uuid,text)', 'vitals_at = now(), missed_call_at = null', array[
  $a$set status = 'vitals_done', vitals_at = now() where id = v.id;$a$, $b$set status = 'vitals_done', vitals_at = now(), missed_call_at = null where id = v.id;$b$]);

select crm_private.put_in('crm_private.watch_now(uuid[])', 'not o.is_training and o.is_critical', array[
  $a$and o.status = 'reported' and o.is_critical and o.deleted_at is null$a$, $b$and o.status = 'reported' and not o.is_training and o.is_critical and o.deleted_at is null$b$,
  $a$and o.missed_call_at is null and o.deleted_at is null and o.arrived_at < now()$a$, $b$and o.missed_call_at is null and o.deleted_at is null and not o.is_training and o.arrived_at < now()$b$,
  $a$and o.status in ('booked', 'sent_for') and o.deleted_at is null$a$, $b$and o.status in ('booked', 'sent_for') and o.deleted_at is null and not o.is_training$b$,
  $a$and d.status = 'in_progress' and d.deleted_at is null$a$, $b$and d.status = 'in_progress' and d.deleted_at is null and not d.is_training$b$,
  $a$and o.missed_call_at is null and o.deleted_at is null
$a$, $b$and o.missed_call_at is null and o.deleted_at is null and not o.is_training
$b$]);

alter table crm.wall_screen add column if not exists asked_by text[];
comment on column crm.wall_screen.asked_by is 'The address a number was asked from, and the server it came through: so that one computer cannot use up the numbers of everybody.';
create index if not exists wall_screen_waiting on crm.wall_screen (created_at) where connected_at is null;
select crm_private.put_in('crm_private.api_wall(jsonb)', 'asked_by', array[
  $a$j jsonb; v_mark text;
begin$a$, $b$j jsonb; v_mark text; v_from jsonb; v_ip inet; v_who text; v_via text;
begin$b$,
  $a$  if (select count(*) from crm.wall_screen x where x.connected_at is null and x.created_at > now() - interval '10 minutes') >= 60 then return jsonb_build_object('busy', true); end if;
$a$, $b$  -- One home or office has a whole block of the long addresses: it counts as one.
  v_from := crm_private.asked_from(jsonb_build_object('ip', p ->> 'ip')); v_ip := (v_from ->> 'ip')::inet; v_who := case when family(v_ip) = 6 then text(network(set_masklen(v_ip, 64))) else host(v_ip) end; v_via := v_from ->> 'via';
  if exists (select 1 from crm.wall_screen x where x.connected_at is null and x.created_at > now() - interval '10 minutes'
    having count(*) >= 1000 or count(*) filter (where x.asked_by[1] = v_who) >= 20 or count(*) filter (where x.asked_by[2] = v_via) >= 300) then return jsonb_build_object('busy', true); end if;
$b$,
  $a$insert into crm.wall_screen (code, code_until, token_hash) values (v_code, now() + interval '15 minutes', encode(extensions.digest(v_token, 'sha256'), 'hex'));$a$,
  $b$insert into crm.wall_screen (code, code_until, token_hash, asked_by) values (v_code, now() + interval '15 minutes', encode(extensions.digest(v_token, 'sha256'), 'hex'), array[v_who, v_via]);$b$]);

-- Whoever is on record with a name in mixed letters: 0213 had left them out, because the old way of comparing had cut those letters off already.
update crm.person set full_name = full_name where full_name ~ U&'[\0900-\0AFF]' and name_normalised is distinct from crm_private.normalise_name(full_name);

alter policy campaign_text_read on crm.campaign_text using (deleted_at is null and exists (select 1 from crm.campaign k where k.id = campaign_id
  and case when k.centre_id is null then (select crm_private.can_any('marketing.view')) or (select crm_private.can_any('marketing.manage')) else crm_private.can('marketing.view', k.centre_id) or crm_private.can('marketing.manage', k.centre_id) end));

notify pgrst, 'reload schema';
