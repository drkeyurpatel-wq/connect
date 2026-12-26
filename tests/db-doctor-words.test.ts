/**
 * What a doctor reads about the own patients (0201): the advice of a rule in words a doctor can follow. Everybody else reads the words of the rule.
 * Needs the test copy with practice data (docs/LOCAL_TEST_COPY.md); skipped without it. Every try is taken back.
 */
import { execFileSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';

const DB = process.env.TEST_DB ?? '';
const run = (sql: string): string => { try { return execFileSync('psql', [DB, '-At', '-v', 'ON_ERROR_STOP=1', '-q', '-c', sql], { stdio: ['ignore', 'pipe', 'pipe'] }).toString().trim(); } catch (e) { return `ERROR ${(e as { stderr: Buffer }).stderr.toString().trim()}`; } };
const tx = (...sql: string[]) => run(`begin; ${sql.join(' ')} rollback;`).split('\n').filter((x) => x !== '' && x !== 't' && x !== 'f');
const as = (last2: string) => `select set_config('request.jwt.claims', json_build_object('sub', auth_user_id, 'role', 'authenticated')::text, true) is not null from crm.staff where mobile = '+9190000000${last2}';`;
const GIVEN = `'[{"code": "CRITICAL", "text": "Critical result", "advice": "Call the doctor now.", "points": 60}, {"code": "PAPERS_OPEN", "text": "Papers open", "advice": "Open the papers and finish what is missing.", "points": 4}, {"code": "THINKING", "text": "Thinking", "points": 2}]'::jsonb`;
const read = `select 'reads ' || coalesce(x.r ->> 'advice', '-') || ' / ' || (x.r ->> 'text') from jsonb_array_elements(crm_private.reasons_read(${GIVEN})) with ordinality x(r, n) order by x.n;`;

describe.skipIf(!DB)('the reasons of a patient, in the words of the reader', () => {
  it('a doctor reads what a doctor can do; the reason itself and its order stay', () => { expect(tx(as('92'), read)).toEqual(['reads Look at the report now. / Critical result', 'reads Open the papers and finish what is missing. / Papers open', 'reads - / Thinking']); });
  it('a desk, a manager and somebody with several roles read the words of the rule', () => { for (const who of ['69', '71', '93', '94', '90']) expect(tx(as(who), read)[0]).toBe('reads Call the doctor now. / Critical result'); });
  it('without words of its own a rule reads the same for everybody, and nothing stays nothing', () => {
    expect(tx(`update crm.risk_rule set advice_doctor = null where code = 'CRITICAL';`, as('92'), read)[0]).toBe('reads Call the doctor now. / Critical result'); expect(tx(as('92'), `select 'none ' || coalesce(crm_private.reasons_read(null)::text, 'null') || ' ' || crm_private.reasons_read('[]')::text;`)).toEqual(['none null []']);
  });
  it('the panel, the chart, the page of a stay and of a surgery patient use it', () => { expect(run(`select string_agg(p.proname, ',' order by p.proname) from pg_proc p where p.pronamespace = 'crm_private'::regnamespace and p.prosrc ~ 'reasons_read' and p.proname <> 'reasons_read';`)).toBe('case_more,chart,side,stay_page'); });
});
