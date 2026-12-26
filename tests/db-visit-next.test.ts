/**
 * Whom to visit next among the referring doctors (0210): the reasons, their words and their order.
 * Needs the test copy with practice data (docs/LOCAL_TEST_COPY.md); skipped without it. Every try is taken back.
 */
import { execFileSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';

const DB = process.env.TEST_DB ?? ''; const SHILAJ = 'a7a61b81-4fb0-433b-a3d9-7b892ef5a5ea';
const run = (sql: string): string => { try { return execFileSync('psql', [DB, '-At', '-v', 'ON_ERROR_STOP=1', '-q', '-c', sql], { stdio: ['ignore', 'pipe', 'pipe'] }).toString().trim(); } catch (e) { return `ERROR ${(e as { stderr: Buffer }).stderr.toString().trim()}`; } };
const tx = (...sql: string[]) => run(`begin; ${sql.join(' ')} rollback;`).split('\n').filter((x) => x !== 't' && x !== 'f' && x !== '');
const today = `(now() at time zone 'Asia/Kolkata')::date`;
const DOCTOR = `create temporary table t_r as with r as (insert into crm.referrer (centre_id, kind, full_name, tier, created_at) values ('${SHILAJ}', (select kind from crm.referrer limit 1), 'Dr Zz Test', 'B', now() - interval '2 years') returning id) select id, (select id from crm.person where deleted_at is null and not is_training limit 1) as pid from r;`;
/** `n` patients, one every day, the last one `ago` days ago. */
const sent = (n: number, ago: number) => `insert into crm.referral (centre_id, referrer_id, person_id, referred_on) select '${SHILAJ}', id, pid, ${today} - ${ago} - i from t_r, generate_series(0, ${n - 1}) i;`;
const visited = (ago: number, next?: number) => `insert into crm.referrer_visit (centre_id, referrer_id, visited_at, notes, next_visit_on) select '${SHILAJ}', id, now() - interval '${ago} days', 'Met', ${next === undefined ? 'null' : `${today} + (${next})`} from t_r;`;
const why = `select l.visit_points || ' ' || coalesce(array_to_string(l.visit_reasons, '; '), 'no reason') from crm.referrer_live l join t_r using (id);`;

describe.skipIf(!DB)('whom to visit next', () => {
  it('a doctor who sends fewer than before, long before the 90 days are over', () => {
    expect(tx(DOCTOR, visited(20), sent(12, 35), sent(1, 5), why)).toEqual(['60 Sent 6 a month before, 1 in the last 30 days']);
    expect(tx(DOCTOR, visited(20), sent(12, 35), sent(5, 5), why)).toEqual(['0 no reason']); expect(tx(DOCTOR, visited(20), sent(3, 35), why)).toEqual(['0 no reason']);
  });
  it('a doctor who stopped, for a year', () => {
    expect(tx(DOCTOR, sent(4, 120), why)[0]).toMatch(/^30 Sent 4 in all, nobody since \d+ [A-Z][a-z]{2}$/); expect(tx(DOCTOR, sent(4, 400), why)).toEqual(['0 no reason']); expect(tx(DOCTOR, sent(1, 120), why)).toEqual(['0 no reason']);
  });
  it('a planned visit that is due, also when the last visit was a week ago', () => { expect(tx(DOCTOR, visited(7, 0), why)[0]).toMatch(/^20 Visit planned for \d+ [A-Z][a-z]{2}$/); expect(tx(DOCTOR, visited(7, 3), why)).toEqual(['0 no reason']); });
  it('a doctor who sends regularly and was not visited for long, or never', () => {
    expect(tx(DOCTOR, sent(5, 1), visited(70), why)[0]).toMatch(/^15 Sent 5 in 90 days, last visit /); expect(tx(DOCTOR, sent(5, 1), why)).toEqual(['15 Sent 5 in 90 days, never visited']); expect(tx(DOCTOR, sent(5, 1), visited(40), why)).toEqual(['0 no reason']);
  });
  it('a new doctor nobody has been to, and nobody who was seen in the last two weeks', () => {
    expect(tx(DOCTOR, `update crm.referrer set created_at = now() where id = (select id from t_r);`, why)).toEqual(['10 New, not visited yet']); expect(tx(DOCTOR, visited(10), sent(12, 35), sent(1, 5), why)).toEqual(['0 no reason']);
  });
  it('adds the reasons up, the strongest first, and follows the points in Settings', () => {
    const two = tx(DOCTOR, sent(12, 35), sent(1, 5), visited(65, -30), why)[0]; expect(two).toMatch(/^120 Sent 6 a month before, 1 in the last 30 days; /); expect(two).toMatch(/Visit planned for /); expect(two).toMatch(/Sent 13 in 90 days, last visit /);
    expect(tx(DOCTOR, sent(5, 1), `update crm.visit_rule set active = false where code = 'THANKS';`, why)).toEqual(['0 no reason']); expect(tx(DOCTOR, sent(5, 1), `update crm.visit_rule set points = 4 where code = 'THANKS';`, why)).toEqual(['20 Sent 5 in 90 days, never visited']);
  });
  it('is only for doctors who are in touch', () => { expect(tx(DOCTOR, sent(5, 1), `update crm.referrer set active = false where id = (select id from t_r);`, why)).toEqual(['0 no reason']); });
});
