/**
 * The screens on the wall (0207): how a TV is connected, what it may show, and that nobody can be recognised on it.
 * Needs the test copy with practice data (docs/LOCAL_TEST_COPY.md); skipped without it. Every try is taken back.
 */
import { execFileSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';

const DB = process.env.TEST_DB ?? ''; const SHILAJ = 'a7a61b81-4fb0-433b-a3d9-7b892ef5a5ea'; const VASTRAL = 'a407f740-eee1-4928-a7fa-33d5f66ba3e5';
const run = (sql: string): string => { try { return execFileSync('psql', [DB, '-At', '-v', 'ON_ERROR_STOP=1', '-q', '-c', sql], { stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 1 << 26 }).toString().trim(); } catch (e) { return `ERROR ${(e as { stderr: Buffer }).stderr.toString()}`; } };
const as = (who: string) => `select set_config('request.jwt.claims', json_build_object('sub', auth_user_id, 'role', 'authenticated')::text, true) is not null from crm.staff where mobile = '+9190000000${who}'; set local role authenticated;`;
const tx = (...sql: string[]) => run(`begin; ${sql.join(' ')} rollback;`).split('\n').filter((x) => x !== 't' && x !== '' && x !== 'ok');
const TOKEN = 'ab'.repeat(18); const CODE = '424242';
/** A screen that waits for its number to be typed in, with a key this test knows. */
const waiting = (until = "now() + interval '15 minutes'") => `insert into crm.wall_screen (code, code_until, token_hash) values ('${CODE}', ${until}, encode(extensions.digest('${TOKEN}', 'sha256'), 'hex'));`;
const save = (p: Record<string, unknown>) => `select 'ok' from crm.wall_screen_save('${JSON.stringify(p)}'::jsonb);`; const tv = `reset role; set local role anon; select crm.api_wall('{"token":"${TOKEN}"}');`;
const connect = (who: string, p: Record<string, unknown>) => tx(waiting(), as(who), save({ code: CODE, name: 'Zz screen', centre: SHILAJ, ...p }), tv);
const last = (r: string[]) => JSON.parse(r.at(-1)!) as Record<string, unknown>;

describe.skipIf(!DB)('connecting a TV', () => {
  it('a new screen gets a number and a key, and shows the number until somebody types it in', () => {
    const j = last(tx('set local role anon;', `select crm.api_wall('{}');`)); expect(j.code).toMatch(/^\d{6}$/); expect(j.token).toMatch(/^[0-9a-f]{36}$/); expect(Object.keys(j).sort()).toEqual(['code', 'token', 'until']);
    expect(last(tx(waiting(), tv))).toMatchObject({ code: CODE });
  });
  it('shows its hospital once the number is typed in, and nothing for a wrong, old or made-up key', () => {
    expect(last(connect('93', { kind: 'beds' }))).toMatchObject({ kind: 'beds', name: 'Zz screen' }); expect(tx(waiting("now() - interval '1 minute'"), as('93'), save({ code: CODE, name: 'Zz', centre: SHILAJ, kind: 'beds' })).join(' ')).toMatch(/No screen shows this number now/);
    expect(tx(waiting("now() - interval '1 minute'"), tv)).toEqual([]); expect(tx('set local role anon;', `select crm.api_wall('{"token":"${'cd'.repeat(18)}"}');`)).toEqual([]); expect(tx('set local role anon;', `select crm.api_wall('{"token":"x'' or 1=1"}');`)).toEqual([]);
  });
  it('one computer cannot use up the numbers of everybody', () => {
    const ask = (ip: string, via = '') => `reset role; select set_config('request.headers', '${via ? JSON.stringify({ 'cf-connecting-ip': via }) : ''}', true) is not null; set local role anon; select case when j ? 'busy' then 'busy' when j ->> 'code' ~ '^[0-9]{6}$' then 'number' end from (select crm.api_wall('{"ip":"${ip}"}') as j) z;`;
    const often = (n: number, who: string, via = 'null') => `reset role; insert into crm.wall_screen (code, code_until, token_hash, asked_by) select lpad((i + 500000)::text, 6, '0'), now() + interval '15 minutes', 'zz' || i || random(), array[${who}, ${via}] from generate_series(1, ${n}) i;`;
    const none = `reset role; update crm.wall_screen set created_at = created_at - interval '1 hour' where connected_at is null;`;
    expect(tx(none, often(19, `'203.0.113.9'`), ask('203.0.113.9'), ask('203.0.113.9'), ask('203.0.113.10'))).toEqual(['number', 'busy', 'number']);
    // A home has a whole block of the long addresses.
    expect(tx(none, often(20, `'2001:db8:1:1::/64'`), ask('2001:db8:1:1::77'), ask('2001:db8:1:2::77'))).toEqual(['busy', 'number']);
    // Past the app, with made-up addresses: the server it comes through is counted too. And a last net for everybody together.
    expect(tx(none, often(300, `'203.0.113.' || i`, `'198.51.100.7'`), ask('203.0.113.200', '198.51.100.7'), ask('203.0.113.200', '198.51.100.8'))).toEqual(['busy', 'number']); expect(tx(none, often(1000, `'10.0.' || i / 250 || '.' || i % 250`), ask('203.0.113.9'))).toEqual(['busy']);
  });
  it('is dark at once when it is stopped', () => { expect(tx(waiting(), as('93'), save({ code: CODE, name: 'Zz screen', centre: SHILAJ, kind: 'beds' }), 'reset role;', `select set_config('zz.id', id::text, true) is not null from crm.wall_screen where name = 'Zz screen' and stopped_at is null;`, as('93'), `select crm.wall_screen_stop(current_setting('zz.id')::uuid);`, tv)).toEqual([]); });
  it('says only "the same" while nothing has changed', () => { const r = tx(waiting(), as('93'), save({ code: CODE, name: 'Zz screen', centre: SHILAJ, kind: 'beds' }), 'reset role;', `create temp table k on commit preserve rows as select crm.api_wall('{"token":"${TOKEN}"}') j;`, `select crm.api_wall(jsonb_build_object('token', '${TOKEN}', 'have', j ->> 'mark')) from k;`); expect(last(r)).toMatchObject({ same: true }); });
  it('only who sets up the hospital connects a screen, all hospitals together only with the rights for all', () => {
    expect(connect('91', { kind: 'beds' }).join(' ')).toMatch(/not allowed to set up screens/); expect(connect('93', { kind: 'beds', centre: VASTRAL }).join(' ')).toMatch(/not allowed/); expect(connect('93', { kind: 'command', centre: null }).join(' ')).toMatch(/not allowed/);
    expect(last(connect('94', { kind: 'command', centre: null }))).toMatchObject({ kind: 'command' }); expect(connect('94', { kind: 'beds', centre: null }).join(' ')).toMatch(/Pick the hospital/); expect(connect('93', { kind: 'nothing' }).join(' ')).toMatch(/Pick what the screen shows/);
  });
  it('without a key nobody reads the screens or the boards of the staff', () => { for (const q of [`select crm.wall_now('beds', '${SHILAJ}');`, 'select crm.wall_screens();', 'select count(*) from crm.wall_screen;', `select crm_private.wall_picture('beds', '${SHILAJ}', null, null, null);`]) expect(tx('set local role anon;', q).join(' '), q).toMatch(/permission denied/); });
});

describe.skipIf(!DB)('nobody can be recognised on a wall', () => {
  const people = () => run(`select string_agg(distinct p.full_name, '|') from crm.person p where p.id in (select person_id from crm.admission where status = 'admitted' and centre_id = '${SHILAJ}' union select person_id from crm.opd_visit where visit_date = crm_private.today_ist() and centre_id = '${SHILAJ}')`).split('|');
  it.each(['opd', 'beds', 'stays', 'command'])('%s shows no name, phone, Health1 ID, age, illness or amount of a patient', (kind) => {
    const text = connect('93', { kind }).at(-1)!; expect(text.startsWith('{')).toBe(true); const all = people(); expect(all.length).toBeGreaterThan(20); for (const n of all) expect(text.includes(n), n).toBe(false);
    expect(text).not.toMatch(/H1-\d|\+91\d|\b[6-9]\d{9}\b|full_name|"person|health1_id|"age"|"sex"|procedure|diagnosis|_paise|"flags"/); expect(text).not.toMatch(/VIP|deposit|fall risk|infection/i);
  });
  it('the numbers of the wall are the numbers of the board', () => {
    const w = last(connect('93', { kind: 'beds' })) as { numbers: Record<string, number>; wards: { beds: { s: string }[] }[] }; const beds = w.wards.flatMap((x) => x.beds); expect(beds.length).toBe(Number(run(`select count(*) from crm.bed b join crm.ward x on x.id = b.ward_id where b.centre_id = '${SHILAJ}' and b.active and b.deleted_at is null and x.active and x.deleted_at is null`)));
    for (const s of ['ready', 'reserved', 'occupied', 'cleaning']) expect(w.numbers[s], s).toBe(beds.filter((b) => b.s === s).length); const st = last(connect('93', { kind: 'stays' })) as { numbers: { all: number }; wards: { rows: unknown[] }[] }; expect(st.wards.flatMap((x) => x.rows)).toHaveLength(st.numbers.all);
  });
  it('a doctor sees the own waiting room on the staff wall, a desk the whole hospital', () => {
    const doctors = (who: string) => (last(tx(as(who), `select crm.wall_now('opd', '${SHILAJ}');`)) as { doctors: { name: string }[] }).doctors.map((d) => d.name); const mine = doctors('92'); expect(mine.length).toBeLessThanOrEqual(1); expect(mine.every((n) => n.includes('Arjun Mehta'))).toBe(true); expect(doctors('91').length).toBeGreaterThanOrEqual(mine.length);
    expect(tx(as('91'), `select crm.wall_now('opd', '${VASTRAL}');`).join(' ')).toMatch(/ERROR|^$/);
  });
});
