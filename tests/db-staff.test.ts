/**
 * Accounts of the staff (0194, 0196): where somebody signs in is written down, a new PIN ends the older sign-ins, and a colleague is added on one page with role and doctor.
 * Needs the test copy with practice data (docs/LOCAL_TEST_COPY.md); skipped without it. Every try is taken back.
 */
import { execFileSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';

const DB = process.env.TEST_DB ?? ''; const SHILAJ = 'a7a61b81-4fb0-433b-a3d9-7b892ef5a5ea'; const PIN = process.env.TEST_PIN ?? '424242'; const DEVICE = '11111111-2222-4333-8444-5555aaaa5555';
const run = (sql: string): string => { try { return execFileSync('psql', [DB, '-At', '-v', 'ON_ERROR_STOP=1', '-q', '-c', sql], { stdio: ['ignore', 'pipe', 'pipe'] }).toString().trim(); } catch (e) { return `ERROR ${(e as { stderr: Buffer }).stderr.toString().trim()}`; } };
const as = (last2: string) => `reset role; select set_config('request.jwt.claims', json_build_object('sub', auth_user_id, 'role', 'authenticated')::text, true) is not null from crm.staff where mobile = '+9190000000${last2}'; set local role authenticated;`;
const tx = (...sql: string[]) => run(`begin; ${sql.join(' ')} rollback;`).split('\n').filter((x) => x !== 't' && x !== 'f' && x !== '');
const id = (last2: string) => `(select id from crm.staff where mobile = '+9190000000${last2}')`; const role = (code: string) => `(select id from crm.role where code = '${code}')`;
const signIn = (pin: string, from: string) => `set local role anon; select 'in ' || (crm.staff_sign_in_from('9000000091', '${pin}', ${from}) ->> 'ok'); reset role;`;
const last = `select 'log ' || concat_ws(' | ', l.table_name, host(l.ip_address), l.user_agent, l.device_id, l.diff ->> 'new_device', l.diff ->> 'past_the_app', l.diff ->> 'locked_minutes') from crm.audit_log l where l.row_id = ${id('91')} and l.action = 'sign_in' order by l.occurred_at desc, l.ctid desc limit 1;`;
const phone = `jsonb_build_object('ip', '103.240.10.7', 'agent', 'Mozilla/5.0 (Android) Chrome', 'device', '${DEVICE}')`;

describe.skipIf(!DB)('a sign-in', () => {
  it('is written down with its address and device, and the first one on a device is marked', () => {
    expect(tx(signIn(PIN, phone), last)).toEqual(['in true', `log staff | 103.240.10.7 | Mozilla/5.0 (Android) Chrome | ${DEVICE} | true`]);
    expect(tx(signIn(PIN, phone), signIn(PIN, phone), last)[2]).toBe(`log staff | 103.240.10.7 | Mozilla/5.0 (Android) Chrome | ${DEVICE}`);
  });
  it('does not fail over an address or a device that makes no sense', () => {
    expect(tx(signIn(PIN, `jsonb_build_object('ip', 'x; select 1', 'agent', repeat('a', 900), 'device', 'mine')`), `select 'agent ' || length(l.user_agent) || coalesce(host(l.ip_address), ' none') || coalesce(l.device_id, ' none') from crm.audit_log l where l.row_id = ${id('91')} and l.action = 'sign_in' order by l.occurred_at desc, l.ctid desc limit 1;`)).toEqual(['in true', 'agent 300 none none']);
    expect(tx(signIn(PIN, 'null'))).toEqual(['in true']);
  });
  it('still works for the app that is live today, and is marked as one that did not say where it came from', () => {
    expect(tx(`set local role anon; select 'in ' || (crm.staff_sign_in('9000000091', '${PIN}') ->> 'ok'); reset role;`, last)).toEqual(['in true', 'log staff | true']);
  });
  it('locks after five wrong PINs, and the log says from where', () => {
    const out = tx(...Array.from({ length: 5 }, () => signIn('111112', phone)), last, signIn(PIN, phone)); expect(out.slice(0, 5)).toEqual(Array(5).fill('in false')); expect(out[5]).toBe(`log staff_lock | 103.240.10.7 | Mozilla/5.0 (Android) Chrome | ${DEVICE} | 15`); expect(out[6]).toBe('in false');
  });
});

describe.skipIf(!DB)('a new PIN', () => {
  const link = `create temporary table t_l as select crm_private.issue_pin_link(${id('91')}) as token; grant select on t_l to anon;`; const set = (pin: string) => `set local role anon; select 'set ' || coalesce(x ->> 'reason', x ->> 'ok') from crm.staff_set_pin_from((select token from t_l), '${pin}', ${phone}) x; reset role;`;
  const open = `select 'open ' || count(*) from auth.sessions where user_id = (select auth_user_id from crm.staff where id = ${id('91')}) and (not_after is null or not_after > now());`;
  it('ends every open sign-in of that person, and nobody else\'s', () => {
    const more = `insert into auth.sessions (id, user_id, created_at, updated_at) select gen_random_uuid(), auth_user_id, now(), now() from crm.staff where id in (${id('91')}, ${id('93')});`; const other = open.replace(id('91'), id('93'));
    const out = tx(more, link, other, set('580274'), open, other, signIn(PIN, phone), signIn('580274', phone)); expect(out[1]).toBe('set true'); expect(out[2]).toBe('open 0'); expect(out[3]).toBe(out[0]); expect(out.slice(4)).toEqual(['in false', 'in true']);
  });
  it('is not taken when it is easy to guess, and a link works once', () => { expect(tx(link, set('123456'), set('580274'), set('580275'))).toEqual(['set pin', 'set true', 'set link']); });
  it('and its link are in the log', () => { expect(tx(link, set('580274'), `select 'log ' || string_agg(l.action || ' ' || l.table_name, ', ' order by l.ctid) from crm.audit_log l where l.row_id = ${id('91')} and l.table_name like 'staff_pin%' and l.occurred_at >= now();`)).toEqual(['set true', 'log create staff_pin_link, update staff_pin']); });
});

describe.skipIf(!DB)('a new colleague', () => {
  const doctor = `create temporary table t_d as with x as (insert into crm.consultant (centre_id, full_name, speciality_id, active) select '${SHILAJ}', 'Dr Zz Probe', (select id from crm.speciality where deleted_at is null limit 1), true returning id) select id from x; grant select on t_d to authenticated;`;
  const add = (more: string) => `create temporary table t_n as select crm.staff_add(jsonb_build_object('name', '  Zz   Probe ', 'mobile', '98123 45678', 'centre', '${SHILAJ}') || ${more}) as id;`;
  it('is added in one step with roles and as the doctor', () => {
    expect(tx(doctor, as('93'), add(`jsonb_build_object('roles', jsonb_build_array(${role('consultant')}, ${role('counsellor')}), 'doctor', (select id from t_d), 'language', 'gu')`),
      `select concat_ws(' | ', c ->> 'name', (select string_agg(r ->> 'name' || ' ' || (r ->> 'centre'), ', ') from jsonb_array_elements(c -> 'roles') r), c -> 'doctor' ->> 'name', c ->> 'may_change', coalesce(c ->> 'pin_since', 'no pin')) from (select crm.staff_card(id) as c from t_n) z;`,
      `select 'needs ' || (crm.staff_list('{"q": "Zz Probe"}') -> 'rows' -> 0 ->> 'no_pin') || ' ' || (crm.staff_list('{"q": "5678"}') ->> 'total');`)).toEqual(['Zz Probe | Consultant Shilaj, Counsellor Shilaj | Dr Zz Probe | true | no pin', 'needs true 1']);
  });
  it('needs a role, a whole number, and a number nobody else signs in with', () => {
    expect(tx(as('93'), add(`'{}'::jsonb`)).join()).toMatch(/Choose the role/);
    expect(tx(as('93'), add(`jsonb_build_object('roles', jsonb_build_array(${role('front_desk')}), 'mobile', '12345')`)).join()).toMatch(/mobile number does not look right/);
    expect(tx(as('93'), add(`jsonb_build_object('roles', jsonb_build_array(${role('front_desk')}), 'mobile', '9000000091')`)).join()).toMatch(/Demo Front Desk already signs in with this number/);
  });
  it('is not joined to a doctor whom somebody else already is', () => { expect(tx(as('93'), `select crm.staff_is_doctor(${id('91')}, (select id from crm.consultant where staff_id = ${id('92')}));`).join()).toMatch(/Somebody else already signs in as this doctor/); });
  it('can be given a role twice without harm, and a role that was taken away comes back', () => {
    const n = `select 'roles ' || jsonb_array_length(crm.staff_card(${id('91')}) -> 'roles');`; const give = `select crm.staff_give_role(${id('91')}, ${role('billing')}, '${SHILAJ}');`; const take = `select crm.staff_take_role((select id from crm.staff_role where staff_id = ${id('91')} and role_id = ${role('billing')} and active));`;
    expect(tx(as('93'), n, give, give, n, take, n, give, n)).toEqual(['roles 1', 'roles 2', 'roles 1', 'roles 2']);
  });
});

describe.skipIf(!DB)('is the hospital ready', () => {
  it('names the desks where nobody sits', () => {
    const desks = `select 'empty ' || (crm.hospital_ready('${SHILAJ}') -> 0 ->> 'empty_desks');`; const out = tx(as('93'), desks, 'reset role;', `update crm.staff_role set active = false where role_id = ${role('counsellor')};`, as('93'), desks); expect(out[0]).toBe('empty []'); expect(out[1]).toBe('empty ["Counsellor"]');
  });
  it('gives the numbers of the hospitals to everybody, and only those', () => { expect(tx(`update crm.centre set phone = null, emergency_phone = null; update crm.centre set phone = '079 6190 1111' where code = 'SHILAJ';`, 'set local role anon;', `select crm.api_hospital_numbers() - 0 = '[]'::jsonb and crm.api_hospital_numbers() -> 0 ->> 'phone' = '079 6190 1111' and not (crm.api_hospital_numbers() -> 0) ? 'emergency' as ok;`, `select 'n ' || jsonb_array_length(crm.api_hospital_numbers());`)).toEqual(['n 1']); });
});
