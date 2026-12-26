-- 0188: small corrections found while walking the screens.
--   1. The chart names the doctor who advised the operation. The summary took the first of all doctors the patient had seen.
--   2. A length of time reads the same everywhere. The reasons beside a patient cut 1 h 58 min down to "1 h" while the head of the same page said "2 h", and said "43 h" where the list said "1 day".
-- Touches nothing in public. Changes no table.
-- Rollback: chart as it stands in 0185, dur_words as in 0127.
select crm_private.put_in('crm_private.chart(uuid)', '''doctor'', (select x.full_name from crm.consultant x where x.id = k.consultant_id)', array[
  '''advised_at'', k.advised_at, ''open'', k.closed_at is null,', '''doctor'', (select x.full_name from crm.consultant x where x.id = k.consultant_id), ''advised_at'', k.advised_at, ''open'', k.closed_at is null,']);

-- The same rule as span() in src/lib/due.ts: minutes and hours are rounded, a day is a full day.
create or replace function crm_private.dur_words(p_minutes numeric) returns text language sql immutable set search_path = '' as $$
  select case when p_minutes is null then null when abs(p_minutes) < 60 then greatest(1, round(abs(p_minutes)))::int || ' min' when abs(p_minutes) < 1440 then round(abs(p_minutes) / 60)::int || ' h'
    when abs(p_minutes) < 2880 then '1 day' else floor(abs(p_minutes) / 1440)::int || ' days' end $$;
revoke execute on function crm_private.dur_words(numeric) from public, anon, authenticated;
