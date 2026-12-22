-- Found in testing: a consultant's own login cannot read the tables behind the grid, so their own row came back empty.
-- The grid now applies its own access rule (cockpit.view for the centre, or the consultant's own row) and reads with the owner's rights.
-- The working function moves to crm_private; crm.consultant_grid stays as the thin caller. Touches nothing in public.
-- Rollback: drop function crm.consultant_grid(date, date, uuid, uuid, uuid); alter function crm_private.consultant_grid(date, date, uuid, uuid, uuid) set schema crm;
--   alter function crm.consultant_grid(date, date, uuid, uuid, uuid) security invoker;
alter function crm.consultant_grid(date, date, uuid, uuid, uuid) security definer;
alter function crm.consultant_grid(date, date, uuid, uuid, uuid) set schema crm_private;
create function crm.consultant_grid(p_from date, p_to date, p_centre uuid default null, p_speciality uuid default null, p_consultant uuid default null)
returns table (consultant_id uuid, consultant_name text, centre_id uuid, centre_name text, speciality_name text, is_visiting boolean,
  opd_booked_today int, opd_seen_today int, opd_waiting_now int, inpatients int, ot_today int, discharges_planned_today int, discharges_done_today int,
  appointments int, appointments_kept int, opd_visits int, advised int, advised_converted int, admitted int, open_cases int, open_estimate_paise bigint, open_over_7_days int,
  long_stay int, open_complaints int, round_score numeric,
  discharges int, discharge_median_minutes int, fit_marked int, fit_before_10 int,
  followups_missed int, feedback_score numeric, feedback_count int, review_rating numeric, review_count int)
language sql stable set search_path = '' as $$ select * from crm_private.consultant_grid(p_from, p_to, p_centre, p_speciality, p_consultant) $$;
revoke execute on function crm_private.consultant_grid(date, date, uuid, uuid, uuid), crm.consultant_grid(date, date, uuid, uuid, uuid) from public, anon;
grant execute on function crm_private.consultant_grid(date, date, uuid, uuid, uuid), crm.consultant_grid(date, date, uuid, uuid, uuid) to authenticated, service_role;
