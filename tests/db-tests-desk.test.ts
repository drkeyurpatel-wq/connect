/**
 * What the tests desk and the wards may do with a test: a patient who comes straight to the lab, one who leaves without the test, and a test ordered by mistake.
 * Needs the test copy with practice data (docs/LOCAL_TEST_COPY.md); skipped without it. Every try is taken back.
 */
import { execFileSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';

const DB = process.env.TEST_DB ?? ''; const SHILAJ = 'a7a61b81-4fb0-433b-a3d9-7b892ef5a5ea';
const run = (sql: string): string => { try { return execFileSync('psql', [DB, '-At', '-v', 'ON_ERROR_STOP=1', '-q', '-c', sql], { stdio: ['ignore', 'pipe', 'pipe'] }).toString().trim(); } catch (e) { return `ERROR ${(e as { stderr: Buffer }).stderr.toString().split('\n').find((l) => l.includes('ERROR')) ?? ''}`; } };
const as = (last2: string) => `reset role; select set_config('request.jwt.claims', json_build_object('sub', auth_user_id, 'role', 'authenticated')::text, true) is not null from crm.staff where mobile = '+9190000000${last2}'; set local role authenticated;`;
const tx = (...sql: string[]) => run(`begin; ${sql.join(' ')} rollback;`).split('\n').filter((x) => x !== 't' && x !== 'f' && x !== '');
/** One test of an OPD patient that is planned, and one stay in a bed. */
const PICK = (status: string) => `create temporary table t_o as select id from crm.care_order where centre_id = '${SHILAJ}' and status = '${status}' and place = 'here' and admission_id is null and deleted_at is null order by created_at desc limit 1; grant select on t_o to authenticated;
  create temporary table t_s as select id, person_id from crm.admission where centre_id = '${SHILAJ}' and status = 'admitted' and deleted_at is null and not is_training order by admitted_at limit 1; grant select on t_s to authenticated;`;
const state = `reset role; select o.status || '|' || coalesce((o.planned_on - crm_private.today_ist())::text, '-') || '|' || (select count(*) from crm.task k where k.id = o.task_id and k.status = 'open') from crm.care_order o where o.id = (select id from t_o);`;
const side = `select (x -> 'order' ->> 'can_plan') || '|' || (x -> 'order' ->> 'can_step') || '|' || (jsonb_array_length(x -> 'reasons') > 0)::text from (select to_jsonb(crm.side('order', (select id from t_o))) as x) z;`;
const NEW = `create temporary table t_n as select null::uuid as id; grant all on t_n to authenticated;`;
const order = `update t_n set id = (select crm.order_place((select id from t_s), 'lab', 'Practice test', 'routine')::uuid);`;
const mine = `reset role; select status || '|' || (select count(*) from crm.task k where k.id = o.task_id and k.status = 'open') from crm.care_order o where o.id = (select id from t_n);`;

describe.skipIf(!DB)('a test at the tests desk', () => {
  it('a patient who comes straight to the lab is taken there, without another desk', () => {
    expect(tx(PICK('advised'), as('65'), side, `select crm.order_plan((select id from t_o), 'now', null, null, null);`, state)).toEqual(['true|true|true', 'ordered|0|1']);
  });
  it('a patient who leaves without the test gets another day, or a reason', () => {
    expect(tx(PICK('ordered'), as('65'), side, `select crm.order_plan((select id from t_o), 'later', crm_private.today_ist() + 3, null, null);`, state)).toEqual(['true|true|true', 'advised|3|0']);
    expect(tx(PICK('ordered'), as('65'), `select crm.order_plan((select id from t_o), 'declined', null, 'COST', null);`, state)[0]).toMatch(/^declined\|/);
    expect(tx(PICK('ordered'), as('65'), `select crm.order_plan((select id from t_o), 'declined', null, null, null);`).join()).toMatch(/Pick why the test is not being done/);
  });
  it('a desk that neither plans nor does tests changes nothing', () => {
    for (const desk of ['61', '72', '73']) expect(tx(PICK('ordered'), as(desk), `select crm.order_plan((select id from t_o), 'declined', null, 'COST', null);`).join()).toMatch(/not allowed|not found/);
  });
});

describe.skipIf(!DB)('a test ordered by mistake', () => {
  it('is taken back by the ward as long as nothing was done, and leaves no work behind', () => {
    expect(tx(PICK('ordered'), NEW, as('69'), order, mine, as('69'), `select crm.order_step((select id from t_n), 'cancelled', false);`, mine)).toEqual(['ordered|1', 'cancelled|0']);
  });
  it('is not taken back once it was done, nor by a desk that may not order tests', () => {
    expect(tx(PICK('ordered'), NEW, as('69'), order, as('65'), `select crm.order_step((select id from t_n), 'taken', false);`, as('69'), `select crm.order_step((select id from t_n), 'cancelled', false);`).join()).toMatch(/not allowed/);
    expect(tx(PICK('ordered'), NEW, as('69'), order, as('91'), `select crm.order_step((select id from t_n), 'cancelled', false);`).join()).toMatch(/not allowed/);
  });
});
