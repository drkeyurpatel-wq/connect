/**
 * "To do now" in the evening (0198): work that was given with a limit of a few hours is due after midnight, and still belongs on today's list.
 * Needs the test copy with practice data (docs/LOCAL_TEST_COPY.md); skipped without it. Every try is taken back.
 */
import { execFileSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';

const DB = process.env.TEST_DB ?? ''; const SHILAJ = 'a7a61b81-4fb0-433b-a3d9-7b892ef5a5ea';
const run = (sql: string): string => { try { return execFileSync('psql', [DB, '-At', '-v', 'ON_ERROR_STOP=1', '-q', '-c', sql], { stdio: ['ignore', 'pipe', 'pipe'] }).toString().trim(); } catch (e) { return `ERROR ${(e as { stderr: Buffer }).stderr.toString().trim()}`; } };
const as = (last2: string) => `reset role; select set_config('request.jwt.claims', json_build_object('sub', auth_user_id, 'role', 'authenticated')::text, true) is not null from crm.staff where mobile = '+9190000000${last2}'; set local role authenticated;`;
const tx = (...sql: string[]) => run(`begin; ${sql.join(' ')} rollback;`).split('\n').filter((x) => x !== 't' && x !== 'f' && x !== '');
const role = (code: string) => `(select id from crm.role where code = '${code}')`;

describe.skipIf(!DB)('until when work counts as now', () => {
  const until = (at: string) => run(`select to_char(crm_private.now_until('${at}+05:30') at time zone 'Asia/Kolkata', 'DD HH24:MI');`);
  it('by day: until midnight', () => { expect(until('2026-12-28 00:30')).toBe('29 00:00'); expect(until('2026-12-28 09:00')).toBe('29 00:00'); expect(until('2026-12-28 15:59')).toBe('29 00:00'); });
  it('in the evening and at night: the next eight hours', () => { expect(until('2026-12-28 19:40')).toBe('29 03:40'); expect(until('2026-12-28 23:59')).toBe('29 07:59'); });
});

describe.skipIf(!DB)('a test that is given in the evening', () => {
  // The clock of the copy decides the hour; the task is written so that it is due after midnight either way, or in the next hours when it is day.
  const give = (due: string) => `create temporary table t_k as select crm_private.new_task('DIAGNOSTIC_ORDER', '${SHILAJ}', (select id from crm.person where centre_id = '${SHILAJ}' and deleted_at is null and merged_into_id is null order by id limit 1), 'care_order', gen_random_uuid(), 'X-ray and scans: try', null, null, null) as id; update crm.task set due_at = ${due} where id = (select id from t_k); grant select on t_k to authenticated;`;
  const tab = `select 'tab ' || m.tab from crm_private.my_tasks(${role('diagnostics_desk')}, '${SHILAJ}') m where m.id = (select id from t_k);`; const ask = (due: string) => tx(give(due), as('65').replace('set local role authenticated;', ''), tab);
  it('stands in the list of now with a limit of up to eight hours', () => { expect(ask(`now() + interval '4 hours'`)).toEqual(['tab now']); expect(ask(`now() + interval '8 hours'`)).toEqual(['tab now']); });
  it('stands under later when it is planned for tomorrow', () => { expect(ask(`greatest((crm_private.today_ist() + 1)::timestamp at time zone 'Asia/Kolkata' + interval '10 hours', now() + interval '9 hours')`)).toEqual(['tab later']); });
  it('the number in the menu, the list and the command centre agree', () => {
    const out = tx(give(`now() + interval '7 hours'`), as('65'), `select 'list ' || (crm.queue(jsonb_build_object('stop', 'mine', 'role', ${role('diagnostics_desk')}, 'centre', '${SHILAJ}')) -> 'views' ->> 'now');`, `select 'menu ' || (crm.pulse(${role('diagnostics_desk')}, '${SHILAJ}') -> 'mine' ->> 'now');`);
    expect(out[0].split(' ')[1]).toBe(out[1].split(' ')[1]); expect(Number(out[0].split(' ')[1])).toBeGreaterThan(0);
  });
});

describe.skipIf(!DB)('a limit that runs, and a day that was picked', () => {
  const PERSON = `(select id from crm.person where centre_id = '${SHILAJ}' and deleted_at is null and merged_into_id is null and died_on is null order by id limit 1)`; const plain = (last2: string) => as(last2).replace('set local role authenticated;', '');
  const give = (code: string, minutes = 'null') => `create temporary table t_k as select crm_private.new_task('${code}', '${SHILAJ}', ${PERSON}, 'admission_case', gen_random_uuid(), 'Try', null, null, ${minutes}) as id;`;
  const tab = (desk: string) => `select 'tab ' || m.tab || ' ' || k.running from crm_private.my_tasks(${role(desk)}, '${SHILAJ}') m join crm.task k on k.id = m.id where m.id = (select id from t_k);`; const plan = (at: string) => `update crm.task set due_at = ${at} where id = (select id from t_k);`;
  const TOMORROW = `(crm_private.today_ist() + 1)::timestamp at time zone 'Asia/Kolkata' + interval '10 hours 30 minutes'`;
  it('a case for the counsellor is to do now, whenever it is given', () => { expect(tx(give('CASE_ESTIMATE'), plain('64'), tab('counsellor'))).toEqual(['tab now true']); });
  it('once somebody plans it for tomorrow it stands under later', () => { expect(tx(give('CASE_ESTIMATE'), plan(TOMORROW), plain('64'), tab('counsellor'))).toEqual(['tab later false']); });
  it('a call that was planned for the day after tomorrow is not running, also when its kind has a limit of a whole working day', () => { expect(tx(give('TEST_CALL'), plan(`${TOMORROW} + interval '1 day'`), plain('91'), tab('front_desk'))).toEqual(['tab later false']); });
  it('a limit in minutes counts as a limit', () => { expect(tx(give('SURGERY_REDATE', '25'), plain('64'), tab('counsellor'))).toEqual(['tab now true']); });
  it('changing the title or the person does not touch it', () => { expect(tx(give('CASE_ESTIMATE'), `update crm.task set title = 'Other', attempts = 2 where id = (select id from t_k);`, plain('64'), tab('counsellor'))).toEqual(['tab now true']); });
  it('an action from the huddle is seen at once, although its last day is next week', () => { expect(tx(give('HUDDLE_ACTION'), plan(`now() + interval '6 days'`), plain('93'), tab('unit_head'))).toEqual(['tab now false']); });
});
