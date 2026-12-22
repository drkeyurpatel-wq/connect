-- Package catalogue: what a procedure costs at each centre, by room type and how the patient pays, with the usual stay and what the
-- package includes and leaves out, for the call centre, counsellors and front desk. Prices are loaded by an admin from a sheet.
-- Touches nothing in public.
-- Rollback: revoke execute on and remove crm.package_import and crm_private.package_import; remove view crm.package_catalogue;
-- remove columns stay_days, inclusions, exclusions, note from crm.tariff_package in a later migration the owner approves.

alter table crm.tariff_package add column if not exists stay_days int check (stay_days is null or stay_days between 0 and 365);
alter table crm.tariff_package add column if not exists inclusions text;
alter table crm.tariff_package add column if not exists exclusions text;
alter table crm.tariff_package add column if not exists note text;
comment on column crm.tariff_package.inclusions is 'What the package price covers, in plain words, as told to the patient.';
comment on column crm.tariff_package.exclusions is 'What the package does not cover (for example implants, blood, extra days).';

create or replace view crm.package_catalogue with (security_invoker = true) as
  select t.id, t.centre_id, ce.name as centre_name, t.procedure_id, pr.name as procedure_name, pr.code as procedure_code,
    pr.speciality_id, sp.name as speciality_name, t.name, t.room_type, t.payer_type, t.amount_paise,
    coalesce(t.stay_days, pr.expected_stay_days) as stay_days, t.inclusions, t.exclusions, t.note, t.updated_at
  from crm.tariff_package t
  join crm.procedure pr on pr.id = t.procedure_id and pr.deleted_at is null and pr.active
  join crm.centre ce on ce.id = t.centre_id
  left join crm.speciality sp on sp.id = pr.speciality_id
  where t.deleted_at is null and t.active;
grant select on crm.package_catalogue to authenticated;

-- Load prices from a sheet. One row per price: procedure, speciality, centre (code, name, or "All"), room type, who pays, price in
-- paise, usual stay, includes, excludes. A procedure not yet known is added. A price for the same procedure, centre, room type and
-- payer is updated, not doubled. Rows that cannot be used are returned with the reason; the rest are saved.
create or replace function crm_private.package_import(p_rows jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare r jsonb; n int := 0; v_proc uuid; v_spec uuid; v_pay text; v_room text; v_amount bigint; v_centres uuid[]; c uuid; v_pkg uuid;
  v_name text; v_code text; k int; added_proc int := 0; added int := 0; updated int := 0; problems jsonb := '[]'::jsonb; v_row int;
begin
  if crm_private.current_staff_id() is null then raise exception 'Sign in first' using errcode = 'insufficient_privilege'; end if;
  if jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) > 2000 then raise exception 'Send up to 2,000 rows at a time' using errcode = 'check_violation'; end if;
  for r in select * from jsonb_array_elements(p_rows) loop
    n := n + 1; v_row := coalesce((r ->> 'row')::int, n);
    v_name := btrim(coalesce(r ->> 'procedure', ''));
    v_room := btrim(coalesce(r ->> 'room_type', ''));
    v_pay := lower(btrim(coalesce(r ->> 'payer', '')));
    v_pay := case when v_pay in ('cash', 'self-pay', 'self pay', 'selfpay', 'self') then 'cash' when v_pay in ('insurance', 'tpa', 'cashless') then 'insurance'
      when v_pay in ('corporate', 'company') then 'corporate' when v_pay in ('pmjay', 'ma', 'pmjay / ma') then 'pmjay' when v_pay in ('other_scheme', 'scheme', 'cghs', 'echs', 'esic') then 'other_scheme' end;
    v_amount := nullif(r ->> 'amount_paise', '')::bigint;
    if char_length(v_name) < 2 then problems := problems || jsonb_build_object('row', v_row, 'why', 'no procedure name'); continue; end if;
    if v_room = '' then problems := problems || jsonb_build_object('row', v_row, 'why', 'no room type'); continue; end if;
    if v_pay is null then problems := problems || jsonb_build_object('row', v_row, 'why', 'who pays is not one of: self-pay, insurance, corporate, PMJAY, scheme'); continue; end if;
    if v_amount is null or v_amount <= 0 then problems := problems || jsonb_build_object('row', v_row, 'why', 'no price'); continue; end if;
    if lower(btrim(coalesce(r ->> 'centre', ''))) in ('', 'all', 'all centres') then
      select array_agg(id) into v_centres from crm.centre where deleted_at is null and active;
    else
      select array_agg(id) into v_centres from crm.centre where deleted_at is null and (lower(code) = lower(btrim(r ->> 'centre')) or lower(name) = lower(btrim(r ->> 'centre')) or lower(name) = 'health1 ' || lower(btrim(r ->> 'centre')));
    end if;
    if v_centres is null then problems := problems || jsonb_build_object('row', v_row, 'why', 'centre not found'); continue; end if;
    if exists (select 1 from unnest(v_centres) x where not crm_private.can('masters.manage', x)) then
      problems := problems || jsonb_build_object('row', v_row, 'why', 'your role cannot set prices for this centre'); continue;
    end if;
    select id into v_spec from crm.speciality where deleted_at is null and lower(name) = lower(btrim(coalesce(r ->> 'speciality', '')));
    select id into v_proc from crm.procedure where deleted_at is null and lower(name) = lower(v_name) limit 1;
    if v_proc is null then
      v_code := upper(left(regexp_replace(v_name, '[^A-Za-z0-9]+', '_', 'g'), 40)); k := 1;
      while exists (select 1 from crm.procedure where code = v_code || case when k > 1 then '_' || k else '' end) loop k := k + 1; end loop;
      insert into crm.procedure (code, name, speciality_id, expected_stay_days, active, created_by)
      values (v_code || case when k > 1 then '_' || k else '' end, left(v_name, 160), v_spec, nullif(r ->> 'stay_days', '')::int, true, crm_private.current_staff_id())
      returning id into v_proc;
      added_proc := added_proc + 1;
    elsif v_spec is not null then
      update crm.procedure set speciality_id = coalesce(speciality_id, v_spec) where id = v_proc;
    end if;
    foreach c in array v_centres loop
      select id into v_pkg from crm.tariff_package where procedure_id = v_proc and centre_id = c and lower(room_type) = lower(v_room) and payer_type = v_pay and deleted_at is null limit 1;
      if v_pkg is null then
        insert into crm.tariff_package (centre_id, procedure_id, name, room_type, payer_type, amount_paise, stay_days, inclusions, exclusions, note, active, created_by)
        values (c, v_proc, left(v_name || ' · ' || v_room, 200), left(v_room, 60), v_pay, v_amount, nullif(r ->> 'stay_days', '')::int,
          left(nullif(btrim(coalesce(r ->> 'includes', '')), ''), 1000), left(nullif(btrim(coalesce(r ->> 'excludes', '')), ''), 1000), left(nullif(btrim(coalesce(r ->> 'note', '')), ''), 500), true, crm_private.current_staff_id());
        added := added + 1;
      else
        update crm.tariff_package set amount_paise = v_amount, active = true,
          stay_days = coalesce(nullif(r ->> 'stay_days', '')::int, stay_days),
          inclusions = coalesce(left(nullif(btrim(coalesce(r ->> 'includes', '')), ''), 1000), inclusions),
          exclusions = coalesce(left(nullif(btrim(coalesce(r ->> 'excludes', '')), ''), 1000), exclusions),
          note = coalesce(left(nullif(btrim(coalesce(r ->> 'note', '')), ''), 500), note)
        where id = v_pkg;
        updated := updated + 1;
      end if;
    end loop;
  end loop;
  perform crm_private.write_event('package.prices.loaded', coalesce(v_centres[1], (select id from crm.centre where deleted_at is null order by name limit 1)), 'staff', crm_private.current_staff_id(),
    jsonb_build_object('rows', n, 'procedures_added', added_proc, 'prices_added', added, 'prices_updated', updated, 'rows_skipped', jsonb_array_length(problems)));
  return jsonb_build_object('rows', n, 'procedures_added', added_proc, 'prices_added', added, 'prices_updated', updated, 'problems', problems);
end $$;
create or replace function crm.package_import(p_rows jsonb) returns jsonb language sql set search_path = '' as $$ select crm_private.package_import(p_rows) $$;
revoke execute on function crm_private.package_import(jsonb), crm.package_import(jsonb) from public, anon;
grant execute on function crm_private.package_import(jsonb), crm.package_import(jsonb) to authenticated, service_role;
