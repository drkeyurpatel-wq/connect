-- Removes the old RoboLapCon 2026 objects from public, on the owner's word (17 Dec 2026), after the copy
-- into crm.programme_* was counted and matched. Website tables, the prototype tables, public.audit_log
-- (and its rows) and the shared type whatsapp_direction are not touched.
-- No CASCADE is used: if anything outside this list depends on these objects, the migration stops.
-- Rollback: none from this file. The rows live on in crm.programme_*; polls, poll answers and audience
-- questions were not copied (owner's decision) and can only come back from a database backup.

-- Stops unless every copied table still matches its old table.
do $$
declare bad text;
begin
  select string_agg(k, ', ') into bad from (
    select 'registration' k, (select count(*) from public.rlc_delegates) o, (select count(*) from crm.programme_registration) n
    union all select 'attendance', (select count(*) from public.rlc_delegate_attendance), (select count(*) from crm.programme_attendance)
    union all select 'checkin', (select count(*) from public.rlc_checkin_scans), (select count(*) from crm.programme_checkin)
    union all select 'message', (select count(*) from public.rlc_whatsapp_messages), (select count(*) from crm.programme_message)
    union all select 'badge', (select count(*) from public.rlc_print_jobs), (select count(*) from crm.programme_print_job where kind = 'badge')
    union all select 'certificate print', (select count(*) from public.rlc_cert_print_jobs), (select count(*) from crm.programme_print_job where kind = 'certificate')
    union all select 'invite code', (select count(*) from public.rlc_invite_codes), (select count(*) from crm.programme_invite_code)
    union all select 'slot', (select count(*) from public.rlc_drylab_slots), (select count(*) from crm.programme_slot)
    union all select 'feedback', (select count(*) from public.rlc_feedback), (select count(*) from crm.programme_feedback)
    union all select 'session', (select count(*) from public.rlc_sessions), (select count(*) from crm.programme_session)
    union all select 'faculty', (select count(*) from public.rlc_faculty), (select count(*) from crm.programme_faculty)
    union all select 'track', (select count(*) from public.rlc_tracks), (select count(*) from crm.programme_track)
    union all select 'programme', (select count(*) from public.events), (select count(*) from crm.programme)
  ) x where o <> n;
  if bad is not null then
    raise exception 'Not dropping: counts differ for %', bad;
  end if;
end $$;

drop view public.events_public;
drop view public.rlc_sponsors_public;

-- Ordinary functions first (some return the table types), then tables, then the trigger functions.
do $$
declare f record;
begin
  for f in
    select p.oid::regprocedure as sig from pg_catalog.pg_proc p join pg_catalog.pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.prorettype <> 'trigger'::regtype
      and (p.proname like 'rlc\_%' or p.proname like 'event\_%')
  loop
    execute 'drop function ' || f.sig;
  end loop;
end $$;

drop table
  public.event_poll_responses, public.event_polls, public.event_qa_upvotes, public.event_qa,
  public.event_live_updates, public.event_certificates,
  public.rlc_cert_print_jobs, public.rlc_print_jobs, public.rlc_checkin_scans, public.rlc_delegate_attendance,
  public.rlc_drylab_slots, public.rlc_feedback, public.rlc_whatsapp_messages, public.rlc_whatsapp_templates,
  public.rlc_certificates, public.rlc_cert_config, public.rlc_sessions, public.rlc_faculty, public.rlc_sponsors,
  public.rlc_tracks, public.rlc_delegates, public.rlc_invite_codes, public.events;

do $$
declare f record;
begin
  for f in
    select p.oid::regprocedure as sig from pg_catalog.pg_proc p join pg_catalog.pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and (p.proname like 'rlc\_%' or p.proname like 'event\_%' or p.proname = 'touch_event_polls_updated_at')
  loop
    execute 'drop function ' || f.sig;
  end loop;
end $$;

drop type public.rlc_checkin_location, public.rlc_delegate_specialty, public.rlc_delegate_status, public.rlc_dietary,
  public.rlc_experience_band, public.rlc_faculty_role, public.rlc_invite_code_status, public.rlc_message_kind,
  public.rlc_scan_type, public.rlc_session_type, public.rlc_sponsor_tier,
  public.cert_status, public.event_poll_status, public.event_poll_type;

-- The copy has run; its function reads tables that no longer exist.
drop function crm_private.copy_robolapcon();
