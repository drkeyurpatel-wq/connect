-- 0221: a day whose patients are gone counts nobody any more.
--
-- crm.line_day keeps, for every hospital, day and station, how many came, went on and were lost. The job wrote the days that have
-- patients and left the others as they were. When the only patient of such a day was put away (a double record, a test patient, the
-- demo data), the old number stayed for ever, on the command centre and on the wall screen. Now such a day goes back to 0.
--
-- Rollback: run the function crm_private.line_day_refresh from the last file before this one that writes it.

create or replace function crm_private.line_day_refresh(p_from date default null, p_to date default null) returns integer
language plpgsql security definer set search_path to '' as $function$
declare n int; v_to date := coalesce(p_to, crm_private.today_ist()); v_from date := coalesce(p_from, crm_private.today_ist() - 45); r record; k int := 0;
begin
  for r in select c.id from crm.centre c where c.deleted_at is null and c.active loop
    with x as materialized (
      select z.on_day, case z.link when 'visits' then 'review' when 'calls' then 'followup' else z.link end as stop, count(*) as came, count(*) filter (where z.part = 'done') as went_on,
        count(*) filter (where z.part in ('lost', 'elsewhere')) as lost, count(*) filter (where z.part = 'open') as still_open
      from crm_private.leak_rows(array[r.id], v_from, v_to) z where z.on_day between v_from and v_to group by 1, 2),
    up as (
      insert into crm.line_day as d (centre_id, day, stop, came, went_on, lost, still_open) select r.id, x.on_day, x.stop, x.came, x.went_on, x.lost, x.still_open from x
      on conflict (centre_id, day, stop) do update set came = excluded.came, went_on = excluded.went_on, lost = excluded.lost, still_open = excluded.still_open
      where (d.came, d.went_on, d.lost, d.still_open) is distinct from (excluded.came, excluded.went_on, excluded.lost, excluded.still_open) returning 1),
    gone as (
      update crm.line_day d set came = 0, went_on = 0, lost = 0, still_open = 0
      where d.centre_id = r.id and d.day between v_from and v_to and (d.came, d.went_on, d.lost, d.still_open) is distinct from (0, 0, 0, 0)
        and not exists (select 1 from x where x.on_day = d.day and x.stop = d.stop) returning 1)
    select (select count(*) from up) + (select count(*) from gone) into n;
    k := k + n;
  end loop;
  return k;
end $function$;
-- Only the job of the database itself runs it, as before.
revoke execute on function crm_private.line_day_refresh(date, date) from public, anon, authenticated, service_role;
