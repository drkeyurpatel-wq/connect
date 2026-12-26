/**
 * The number above a list is the number of rows you find when you open it: for the head of all hospitals, and for one hospital.
 * Needs the test copy (docs/LOCAL_TEST_COPY.md); skipped without it.
 */
import { execFileSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';

const DB = process.env.TEST_DB ?? ''; const SHILAJ = 'a7a61b81-4fb0-433b-a3d9-7b892ef5a5ea';
const run = (sql: string) => execFileSync('psql', [DB, '-At', '-v', 'ON_ERROR_STOP=1', '-q', '-c', sql], { stdio: ['ignore', 'pipe', 'pipe'] }).toString().trim();
const as = (last2: string) => `select set_config('request.jwt.claims', json_build_object('sub', (select auth_user_id from crm.staff where mobile = '+9190000000${last2}'), 'role', 'authenticated')::text, true) is null; set local role authenticated;`;
const lines = (last2: string, ...sql: string[]) => run(`begin; ${as(last2)} ${sql.join(' ')} rollback;`).split('\n').filter((x) => x !== 't' && x !== 'f' && x !== '');
const day = 'crm_private.today_ist()'; const from = (d: string) => `(${d})::timestamp at time zone 'Asia/Kolkata'`;

/** Name, the number the screen shows, and the rows of its list. "@" stands for the hospital, or for all of them. */
const PAIRS: [string, string, string][] = [
  ['loyalty: in use', `crm.loyalty_numbers(@) ->> 'live'`, `crm.loyalty_card_live x where x.status = 'active' and x.ends_on >= ${day}`],
  ['loyalty: ending', `crm.loyalty_numbers(@) ->> 'due'`, `crm.loyalty_card_live x where x.status = 'active' and x.ends_on between ${day} and ${day} + 30`],
  ['loyalty: ended', `crm.loyalty_numbers(@) ->> 'ended'`, `crm.loyalty_card_live x where x.status <> 'cancelled' and (x.status = 'expired' or x.ends_on < ${day})`],
  ['referring doctors', `crm.network_numbers(@) ->> 'all'`, 'crm.referrer_live x where x.active'],
  ['referring doctors: visit due', `crm.network_numbers(@) ->> 'due'`, 'crm.referrer_live x where x.active and x.visit_due'],
  ['referring doctors: stopped sending', `crm.network_numbers(@) ->> 'stopped'`, 'crm.referrer_live x where x.active and x.stopped_sending'],
  ['companies', `crm.network_numbers(@) ->> 'accounts'`, 'crm.corporate_live x where x.active'],
  ['companies: contract ending', `crm.network_numbers(@) ->> 'renew'`, 'crm.corporate_live x where x.active and (x.contract_ended or x.contract_ending_soon)'],
  ['WhatsApp: open', `crm.inbox_numbers(@) ->> 'open'`, `crm.conversation_live x where x.status = 'open'`],
  ['WhatsApp: nobody has it', `crm.inbox_numbers(@) ->> 'unassigned'`, `crm.conversation_live x where x.status = 'open' and x.assigned_staff_id is null`],
  ['feedback: waiting for a call', `crm.feedback_numbers(@) ->> 'waiting'`, `crm.survey_live x where not x.is_training and x.recovery_status = 'open'`],
  ['feedback: unhappy', `crm.feedback_numbers(@) ->> 'low'`, `crm.survey_live x where not x.is_training and x.score <= 6 and x.taken_at >= ${from(`${day} - 30`)}`],
  ['feedback: happy', `crm.feedback_numbers(@) ->> 'happy'`, `crm.survey_live x where not x.is_training and x.score >= 9 and x.taken_at >= ${from(`${day} - 30`)}`],
  ['feedback: all', `crm.feedback_numbers(@) ->> 'taken'`, `crm.survey_live x where not x.is_training and x.taken_at >= ${from(`${day} - 30`)}`],
  ['grievances: open', `crm.grievance_numbers(@) ->> 'open'`, `crm.grievance_live x where x.status in ('open', 'acknowledged', 'investigating')`],
  ['grievances: for review', `crm.grievance_numbers(@) ->> 'review'`, `crm.grievance_live x where x.status = 'resolved'`],
  ['grievances: this month', `crm.grievance_numbers(@) ->> 'received'`, `crm.grievance_live x where x.received_at >= ${from(`date_trunc('month', ${day}::timestamp)`)} and x.received_at < ${from(`date_trunc('month', ${day}::timestamp) + interval '1 month'`)}`],
  ['gate: inside now', `crm.gate_numbers(@) ->> 'inside'`, 'crm.visitor_pass x where x.inside and x.stopped_at is null and x.deleted_at is null'],
];
const centre = (c: string) => (c ? `'${c}'` : 'null');

describe.skipIf(!DB)('the numbers above a list', () => {
  for (const [who, where, c] of [['94', 'all hospitals', ''], ['94', 'one hospital', SHILAJ], ['93', 'the head of one hospital', '']] as const) {
    it(`are the rows of the list: ${where}`, () => {
      const got = lines(who, ...PAIRS.map(([name, n, rows]) => `select '${name}|' || (${n.replace('@', centre(c))}) || '|' || (select count(*) from ${rows}${c ? ` and x.centre_id = '${c}'` : ''});`));
      expect(got).toHaveLength(PAIRS.length); expect(got.filter((l) => { const [, a, b] = l.split('|'); return a !== b; })).toEqual([]);
      expect(got.filter((l) => Number(l.split('|')[1]) > 0).length).toBeGreaterThan(10);
    });
  }
  it('late work of the desks adds up to the late work of the hospital', () => {
    const [a, b] = lines('94', `select sum((d ->> 'n')::int) from jsonb_array_elements(crm.late_by_desk('${SHILAJ}')) d;`, `select count(*) from crm.task_live t where t.centre_id = '${SHILAJ}' and t.status = 'open' and t.due_at < now();`);
    expect(a).toBe(b); expect(Number(a)).toBeGreaterThan(50);
  });
});

describe.skipIf(!DB)('package prices', () => {
  it('reach the last operation of the alphabet, page by page, each once', () => {
    const [total, seen, twice] = lines('95', `with t as (select (crm.price_list('${SHILAJ}', null, null, 0, 50) ->> 'total')::int as n), p as (select r ->> 'procedure_id' as id, g.i from t cross join generate_series(0, 20) g(i) cross join lateral jsonb_array_elements(crm.price_list('${SHILAJ}', null, null, g.i, 50) -> 'rows') r),
      k as (select p.id, count(distinct p.i) as pages from p group by p.id) select unnest(array[(select n from t), (select count(*) from k), (select count(*) from k where pages > 1)]);`);
    expect(Number(total)).toBeGreaterThan(200); expect(seen).toBe(total); expect(twice).toBe('0');
  });
});

describe.skipIf(!DB)('who may look after a referring doctor', () => {
  it('is staff with the network right, and only a person with that right sees the list', () => {
    expect(Number(lines('67', 'select count(*) from crm.network_owners();')[0])).toBeGreaterThan(0); expect(lines('91', 'select count(*) from crm.network_owners();')).toEqual(['0']);
    expect(lines('67', "select set_config('t.ids', (select string_agg(id::text, ',') from crm.network_owners()), true) is null; reset role;",
      `select count(*) from unnest(string_to_array(current_setting('t.ids'), ',')) o(id) where not exists (select 1 from crm.staff_role sr join crm.role_permission rp on rp.role_id = sr.role_id join crm.permission p on p.id = rp.permission_id where sr.staff_id = o.id::uuid and p.code in ('network.view', 'network.manage'));`)).toEqual(['0']);
  });
});
