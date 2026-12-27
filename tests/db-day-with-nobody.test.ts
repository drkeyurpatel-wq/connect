/**
 * The daily counts of the command centre: a day whose patients are gone (a double record, the demo data) counts nobody any more, and
 * the other days stay as they are. Needs the test copy (docs/LOCAL_TEST_COPY.md); skipped without it.
 */
import { execFileSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';

const DB = process.env.TEST_DB ?? ''; const SHILAJ = 'a7a61b81-4fb0-433b-a3d9-7b892ef5a5ea';
const run = (sql: string) => execFileSync('psql', [DB, '-At', '-q', '-v', 'ON_ERROR_STOP=1', '-c', sql], { stdio: ['ignore', 'pipe', 'pipe'] }).toString().trim().split('\n');

describe.skipIf(!DB)('a day with nobody left', () => {
  it('goes back to 0, and no other day changes', () => {
    // A day long before the first patient: whoever was counted there once is gone. Everything is taken back at the end.
    const day = 'crm_private.today_ist() - 900';
    const [before, after, others, again] = run(`begin; do $x$ begin perform crm_private.line_day_refresh(); end $x$; create temp table was as select centre_id, day, stop, came, went_on, lost, still_open from crm.line_day;
      insert into crm.line_day (centre_id, day, stop, came, went_on, lost, still_open) values ('${SHILAJ}', ${day}, 'opd', 3, 1, 2, 0);
      select came || ' came, ' || lost || ' lost' from crm.line_day where centre_id = '${SHILAJ}' and day = ${day};
      do $x$ begin perform crm_private.line_day_refresh(${day}, crm_private.today_ist() - 890); perform crm_private.line_day_refresh(); end $x$;
      select came || ' came, ' || lost || ' lost' from crm.line_day where centre_id = '${SHILAJ}' and day = ${day};
      select count(*) || ' other days changed' from crm.line_day d join was w using (centre_id, day, stop) where (d.came, d.went_on, d.lost, d.still_open) is distinct from (w.came, w.went_on, w.lost, w.still_open);
      select crm_private.line_day_refresh(${day}, crm_private.today_ist() - 890) || ' left to correct'; rollback;`);
    expect([before, after, others, again]).toEqual(['3 came, 2 lost', '0 came, 0 lost', '0 other days changed', '0 left to correct']);
  });
  it('is run by the database itself only', () => {
    expect(run(`select bool_or(has_function_privilege(r, 'crm_private.line_day_refresh(date, date)', 'execute')) from unnest(array['anon', 'authenticated']) r`)).toEqual(['f']);
  });
});
