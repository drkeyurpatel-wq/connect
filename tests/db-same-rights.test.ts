/**
 * The small helpers behind every list ("at which hospitals may I do this", "whose patients are my own", "who is signed in") keep their plan since 0220, which made the app three times lighter.
 * They decide who sees what, so they must say exactly what the plain questions say that they stand for.
 * Needs the test copy with practice data (docs/LOCAL_TEST_COPY.md); skipped without it.
 */
import { execFileSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';

const DB = process.env.TEST_DB ?? ''; const SHILAJ = 'a7a61b81-4fb0-433b-a3d9-7b892ef5a5ea';
const run = (sql: string) => execFileSync('psql', [DB, '-At', '-v', 'ON_ERROR_STOP=1', '-q', '-c', sql], { stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 1 << 26 }).toString().trim();
/** Asks one question as every colleague who can sign in; the question gives the number of differences. */
const all = (question: string) => run(`begin; create temporary table t_out (who text, n bigint);
  do $x$ declare r record; k bigint; begin for r in select s.mobile, s.auth_user_id as uid from crm.staff s where s.auth_user_id is not null and s.active and s.deleted_at is null loop
    perform set_config('request.jwt.claims', json_build_object('sub', r.uid, 'role', 'authenticated')::text, true); ${question} insert into t_out values (r.mobile, k); end loop; end $x$;
  select count(*) || ' people, ' || coalesce(sum(n), 0) || ' differences ' || coalesce(string_agg(who, ',') filter (where n <> 0), '') from t_out; rollback;`);

describe.skipIf(!DB)('the quick helpers say the same as the plain questions', () => {
  const people = DB ? run('select count(*) from crm.staff where auth_user_id is not null and active and deleted_at is null') : '0'; const same = `${people} people, 0 differences`;
  it('where somebody may do something: every right, every hospital, every colleague', () => {
    expect(Number(people)).toBeGreaterThan(15);
    expect(all(`select count(*) into k from (select p.code, crm_private.centres_with(p.code) as ids, crm_private.my_centres(p.code, null) as mine from crm.permission p) p cross join crm.centre c
      where crm_private.can(p.code, c.id) is distinct from (c.id = any (p.ids)) or (c.deleted_at is null and crm_private.can(p.code, c.id)) is distinct from (c.id = any (p.mine));`)).toBe(same);
    expect(all(`select count(*) into k from crm.permission p cross join crm.centre c where cardinality(crm_private.my_centres(p.code, c.id)) <> case when c.deleted_at is null and crm_private.can(p.code, c.id) then 1 else 0 end;`)).toBe(same);
  }, 60_000);
  it('which lists somebody has: only where one of their rights opens it', () => {
    expect(all(`select count(*) into k from crm_private.my_stops(null) s cross join lateral unnest(s.centres) c(id) where not exists (select 1 from unnest(array['line.view', 'lead.view', 'appointment.view', 'opd.view', 'order.view', 'case.view', 'cashless.view', 'bed.view', 'ot.view', 'followup.view', 'financial.view', 'contact.view']) p where crm_private.can(p, c.id));`)).toBe(same);
    expect(all(`select count(*) into k from crm.centre c where c.deleted_at is null and c.active and crm_private.can('line.view', c.id) and (select count(*) from crm_private.my_stops(c.id) s where s.stop not in ('money', 'contact')) <> 10;`)).toBe(same);
  });
  it('a doctor has the own patients and no others; everybody else is not held back', () => {
    expect(all(`select case when (crm_private.own_consultant_id() is null) = (not exists (select 1 from crm.staff_role sr where sr.staff_id = crm_private.current_staff_id() and sr.active and sr.deleted_at is null)
      or exists (select 1 from crm.staff_role sr join crm.role o on o.id = sr.role_id where sr.staff_id = crm_private.current_staff_id() and sr.active and sr.deleted_at is null and o.active and o.deleted_at is null and o.scope <> 'own')) then 0 else 1 end into k;`)).toBe(same);
    const doctor = run(`begin; select set_config('request.jwt.claims', json_build_object('sub', auth_user_id, 'role', 'authenticated')::text, true) is null from crm.staff where mobile = '+919000000092'; create temporary table t_p as select x as id from crm_private.own_patient_ids() x;
      select count(*) from t_p; select count(*) from (select id from crm.person where deleted_at is null order by md5(id::text) limit 400 ) z where crm_private.is_own_patient(z.id) is distinct from (z.id in (select id from t_p)); select count(*) from t_p where not crm_private.is_own_patient(id); rollback;`).split('\n');
    expect(Number(doctor[1])).toBeGreaterThan(10); expect(doctor.slice(2)).toEqual(['0', '0']);
  }, 30_000);
  it('who is signed in: name, roles and rights as the row rules give them', () => {
    const as = (mobile: string) => run(`begin; select set_config('request.jwt.claims', json_build_object('sub', auth_user_id, 'role', 'authenticated')::text, true) is null from crm.staff where mobile = '${mobile}'; set local role authenticated;
      select crm.my_session() - 'permissions' - 'consultant_id' = crm.my_profile(), (select array_agg(x order by x) from jsonb_array_elements_text(crm.my_session() -> 'permissions') x) = (select array_agg(x order by x) from unnest(crm.my_permissions()) x), crm.my_session() ->> 'consultant_id' is not null; rollback;`).split('\n')[1];
    for (const last of ['60', '90', '91', '93', '94', '95', '74']) expect(as(`+9190000000${last}`), last).toBe('t|t|f'); expect(as('+919000000092')).toBe('t|t|t');
  });
  it('nobody signed in: nothing, for every one of them', () => {
    expect(run(`begin; select set_config('request.jwt.claims', '{}', true) is null; select crm_private.centres_with('opd.view') = '{}', crm_private.my_centres('opd.view', null) = '{}', crm_private.own_consultant_id() is null, (select count(*) from crm_private.my_stops(null)), (select count(*) from crm_private.own_patient_ids()), crm_private.my_session() is null, crm_private.pulse(null, null) is null; rollback;`).split('\n')[1]).toBe('t|t|t|0|0|t|t');
  });
  it('the red lines of the frame are the ones of the list, and an emergency shows to whoever gives beds', () => {
    const R = (code: string) => `(select id from crm.role where code = '${code}')`;
    for (const [who, role] of [['91', 'front_desk'], ['73', 'room_coordinator'], ['96', 'admission_desk'], ['93', 'unit_head']]) expect(run(`begin; select set_config('request.jwt.claims', json_build_object('sub', auth_user_id, 'role', 'authenticated')::text, true) is null from crm.staff where mobile = '+9190000000${who}';
      select crm_private.pulse(${R(role)}, '${SHILAJ}') -> 'alerts' = crm_private.alerts(${R(role)}, '${SHILAJ}'); rollback;`).split('\n')[1], role).toBe('t');
  });
});
