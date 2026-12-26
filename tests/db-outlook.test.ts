/**
 * What to expect in the next two weeks (crm.outlook, 0212): the same weekday of the last four weeks, beside what is booked, and how far off it was.
 * Needs the test copy with practice data (docs/LOCAL_TEST_COPY.md); skipped without it. Every try is taken back.
 */
import { execFileSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';
import type { Outlook } from '@/lib/outlook';

const DB = process.env.TEST_DB ?? ''; const SHILAJ = 'a7a61b81-4fb0-433b-a3d9-7b892ef5a5ea';
const run = (sql: string): string => { try { return execFileSync('psql', [DB, '-At', '-v', 'ON_ERROR_STOP=1', '-q', '-c', sql], { stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 1 << 26 }).toString().trim(); } catch (e) { return `ERROR ${(e as { stderr: Buffer }).stderr.toString().trim()}`; } };
const as = (who: string) => `select set_config('request.jwt.claims', json_build_object('sub', auth_user_id, 'role', 'authenticated')::text, true) is not null from crm.staff where mobile = '+9190000000${who}'; set local role authenticated;`;
const tx = (...sql: string[]) => run(`begin; ${sql.join(' ')} rollback;`).split('\n').filter((x) => x !== 't' && x !== '').join('\n');
const look = (who: string, centre: string | null = SHILAJ, ...first: string[]) => JSON.parse(tx(...first, as(who), `select crm.outlook(${centre ? `'${centre}'` : 'null'});`)) as Outlook;
/** A hospital of its own with one doctor: nothing on record but what a test puts there. */
const ZZ = '00000000-0000-4000-8000-0000000000aa'; const DOC = '00000000-0000-4000-8000-0000000000ab';
const EMPTY = `insert into crm.centre (id, code, name, city) values ('${ZZ}', 'ZZTEST', 'Health1 Zz Test', 'Zz'); insert into crm.consultant (id, centre_id, full_name, speciality_id) values ('${DOC}', '${ZZ}', 'Dr Zz Test', (select id from crm.speciality where code = 'cardiology'));`;
const seen = (ago: number, n: number, practice = false) => `insert into crm.opd_visit (centre_id, person_id, consultant_id, visit_date, token_no, status, arrived_at, called_at, left_at, is_training) select '${ZZ}', (select id from crm.person where deleted_at is null limit 1), '${DOC}', crm_private.today_ist() - ${ago}, ${practice ? 9000 : 5000} + g, 'left', now() - interval '${ago} days', now() - interval '${ago} days', now() - interval '${ago} days', ${practice} from generate_series(1, ${n}) g;`;

describe.skipIf(!DB)('the next two weeks', () => {
  it('fourteen days from tomorrow, for one hospital and for all', () => {
    const one = look('93'); const all = look('94', null); const today = run('select crm_private.today_ist()');
    expect(one.days).toHaveLength(14); expect(all.days).toHaveLength(14); expect(one.day).toBe(today); expect(one.days[0].on > today).toBe(true); expect(one.hospitals.map((h) => h.id)).toEqual([SHILAJ]); expect(all.hospitals.length).toBeGreaterThan(4);
    for (const d of all.days) for (const k of ['opd', 'admitted', 'operated'] as const) if (d[k].mid !== null) { expect(d[k].mid).toBeGreaterThanOrEqual(d[k].low as number); expect(d[k].mid).toBeLessThanOrEqual(d[k].high as number); }
  });
  it('the middle of the same weekday of the last four weeks, with the lowest and the highest', () => {
    const d = look('94', ZZ, EMPTY, seen(34, 9), seen(6, 10), seen(13, 20), seen(20, 30), seen(27, 100)); const day = d.days[0].opd;
    expect(day).toMatchObject({ mid: 25, low: 10, high: 100, booked: 0 }); expect(d.days[7].opd).toMatchObject({ mid: 25, low: 10, high: 100 }); expect(d.days[1].opd).toMatchObject({ mid: 0, low: 0, high: 0 });
    expect(d.week.opd).toEqual({ next: 25, last: 10, booked: 0 }); expect(d.areas[0]).toMatchObject({ week: 40 });
  });
  it('tells how far off it was: nothing when every week was the same, much when it was not', () => {
    const even = [6, 13, 20, 27, 34, 41].map((a) => seen(a, 20)); expect(look('94', ZZ, EMPTY, ...even).off.opd).toBe(0);
    expect(look('94', ZZ, EMPTY, seen(6, 40), seen(13, 40), ...[20, 27, 34, 41].map((a) => seen(a, 20))).off.opd).toBe(50);
  });
  it('says nothing about a day it has seen only once, and nothing at all in the first week', () => {
    const d = look('94', ZZ, EMPTY, seen(5, 10), seen(3, 12)); expect(d.days.every((x) => x.opd.mid === null)).toBe(true); expect(d.week.opd.next).toBeNull(); expect(d.off.opd ?? null).toBeNull(); expect(d.weeks).toBe(0);
    expect(look('94', ZZ, EMPTY).days).toHaveLength(14);
  });
  it('practice patients do not count, and what is booked stands beside it', () => {
    const book = `insert into crm.appointment (centre_id, person_id, consultant_id, appointment_type_id, slot_start, slot_end, status) select '${ZZ}', (select id from crm.person where deleted_at is null limit 1), '${DOC}', (select id from crm.appointment_type limit 1), (crm_private.today_ist() + 1 + time '10:00') at time zone 'Asia/Kolkata', (crm_private.today_ist() + 1 + time '10:15') at time zone 'Asia/Kolkata', 'booked';`;
    const d = look('94', ZZ, EMPTY, seen(6, 10), seen(13, 10), seen(6, 50, true), book); expect(d.days[0].opd).toMatchObject({ mid: 10, booked: 1 }); expect(d.week.opd.booked).toBe(1);
  });
  it('counts the appointment times of the doctors, without the one who is away', () => {
    const doc = `(select x.consultant_id from crm.consultant_session x join crm.consultant c on c.id = x.consultant_id and c.active and c.deleted_at is null where x.centre_id = '${SHILAJ}' and x.active and x.deleted_at is null and x.weekday = extract(dow from crm_private.today_ist() + 1) order by x.consultant_id limit 1)`;
    const away = `insert into crm.calendar_block (centre_id, consultant_id, starts_at, ends_at, reason) select '${SHILAJ}', ${doc}, (crm_private.today_ist() + 1)::timestamp at time zone 'Asia/Kolkata', (crm_private.today_ist() + 2)::timestamp at time zone 'Asia/Kolkata', 'leave';`;
    const before = look('93').days[0].opd.places as number; const after = look('93', SHILAJ, away).days[0].opd.places as number; expect(before).toBeGreaterThan(0); expect(after).toBeLessThan(before);
  });
  it('a blocked half hour takes out its own times only, not the whole session of the doctor', () => {
    const session = `insert into crm.consultant_session (centre_id, consultant_id, weekday, start_time, end_time, slot_minutes) values ('${ZZ}', '${DOC}', extract(dow from crm_private.today_ist() + 1)::int, '09:00', '13:00', 10);`;
    const block = (from: string, to: string, day = 1) => `insert into crm.calendar_block (centre_id, consultant_id, starts_at, ends_at, reason) values ('${ZZ}', '${DOC}', (crm_private.today_ist() + ${day} + time '${from}') at time zone 'Asia/Kolkata', (crm_private.today_ist() + ${day} + time '${to}') at time zone 'Asia/Kolkata', 'leave');`;
    const places = (...blocks: string[]) => look('94', ZZ, EMPTY, session, ...blocks).days[0].opd.places;
    expect(places()).toBe(24); expect(places(block('12:30', '13:00'))).toBe(21); expect(places(block('12:35', '12:55'))).toBe(21); expect(places(block('12:30', '13:00'), block('12:45', '14:00'))).toBe(21);
    expect(places(block('08:00', '09:00'))).toBe(24); expect(places(block('00:00', '23:59'))).toBe(0); expect(places(block('09:00', '13:00', 2))).toBe(24);
    // The booking page counts the same times.
    const free = JSON.parse(tx(EMPTY, session, block('12:35', '12:55'), as('94'), `select crm.booking_week('${ZZ}', crm_private.today_ist() + 1, 1) -> 'doctors' -> 0 -> 'free' -> 0;`)) as number; expect(free).toBe(21);
  });
  it('only for those who may see the numbers of the hospital', () => { for (const who of ['91', '92', '95']) expect(tx(as(who), `select crm.outlook('${SHILAJ}');`)).toMatch(/not allowed/); expect(run(`select has_function_privilege('anon', 'crm.outlook(uuid)', 'execute')`)).toBe('f'); });
});
