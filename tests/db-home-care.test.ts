/**
 * Care at home without gaps: a missed visit gets another day, every step has its task, and the patient stays on the line until the last call.
 * Needs the test copy with practice data (docs/LOCAL_TEST_COPY.md); skipped without it. Every try is taken back.
 */
import { execFileSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';

const DB = process.env.TEST_DB ?? ''; const SHILAJ = 'a7a61b81-4fb0-433b-a3d9-7b892ef5a5ea';
const run = (sql: string): string => { try { return execFileSync('psql', [DB, '-At', '-v', 'ON_ERROR_STOP=1', '-q', '-c', sql], { stdio: ['ignore', 'pipe', 'pipe'] }).toString().trim(); } catch (e) { return `ERROR ${(e as { stderr: Buffer }).stderr.toString()}`; } };
const as = (last2: string) => `select set_config('request.jwt.claims', json_build_object('sub', auth_user_id, 'role', 'authenticated')::text, true) is not null from crm.staff where mobile = '+9190000000${last2}';`;
const tx = (...sql: string[]) => run(`begin; ${sql.join(' ')} rollback;`).split('\n').filter((x) => x !== 't' && x !== 'f' && x !== '');
const ASK = `create temporary table t_h as select p.id as person, null::uuid as id from crm.person p where p.centre_id = '${SHILAJ}' and p.deleted_at is null and p.died_on is null and not exists (select 1 from crm.line_row l where l.person_id = p.id and l.open) order by p.id limit 1;
  ${as('66')} update t_h set id = crm.home_care_request_add(jsonb_build_object('person_id', person, 'services', '["nurse"]'::jsonb, 'address', '12, Shanti Nagar', 'start_on', crm_private.today_ist(), 'visits_planned', 2, 'every_days', 2));`;
const accept = `select crm.home_care_step(id, 'accept') from t_h;`; const nth = (n: number) => `(select id from crm.home_care_visit where request_id = (select id from t_h) and visit_no = ${n})`;
const open = `select coalesce((select string_agg(tt.code, ',' order by tt.code) from crm.task k join crm.task_type tt on tt.id = k.task_type_id where k.person_id = (select person from t_h) and k.status = 'open' and k.deleted_at is null), 'nothing');`;
const days = `select string_agg(visit_no || ' ' || status || ' ' || (visit_on - crm_private.today_ist()), ', ' order by visit_no) from crm.home_care_visit where request_id = (select id from t_h);`;
const line = `select coalesce((select state || ', ' || coalesce((plan_on - crm_private.today_ist())::text, 'no day') from crm_private.open_item where kind = 'homecare' and person_id = (select person from t_h)), 'gone');`;
const save = (n: number, p: string) => `select crm.home_care_visit_save(${nth(n)}, ${p});`;

describe.skipIf(!DB)('care at home', () => {
  it('has an owner at every step', () => {
    expect(tx(ASK, open, line, accept, `select crm_private.home_care_daily() is not null;`, open, line)).toEqual(['HOMECARE_ACCEPT', 'Home care asked for, to be accepted, no day', 'HOMECARE_VISIT', 'Home care going on, 0']);
  });
  it('a request or a visit that lost its task gets it back with the next sweep', () => {
    expect(tx(ASK, `update crm.task set status = 'cancelled' where subject_id = (select id from t_h);`, open, `select crm_private.home_care_daily() is not null;`, open)).toEqual(['nothing', 'HOMECARE_ACCEPT']);
  });
  it('a missed visit needs a reason and can get another day at once, and the number of planned visits stays', () => {
    expect(tx(ASK, accept, save(1, `'{"step": "missed"}'`)).join()).toMatch(/Say why/);
    expect(tx(ASK, accept, save(1, `jsonb_build_object('step', 'missed', 'note', 'Door was locked', 'on', crm_private.today_ist() + 1)`), days, `select visits_planned from crm.home_care_request where id = (select id from t_h);`)).toEqual(['1 missed 0, 2 planned 2, 3 planned 1', '2']);
  });
  it('a visit missed without a new day can be made up for later, once', () => {
    const again = save(1, `jsonb_build_object('step', 'again', 'on', crm_private.today_ist() + 4)`);
    expect(tx(ASK, accept, save(1, `'{"step": "missed", "note": "Door was locked"}'`), again, days)).toEqual(['1 missed 0, 2 planned 2, 3 planned 4']); expect(tx(ASK, accept, save(1, `'{"step": "missed", "note": "Door was locked"}'`), again, again).join()).toMatch(/another day already/);
  });
  it('a moved visit loses today’s task, and nothing can be moved into the past', () => {
    expect(tx(ASK, accept, `select crm_private.home_care_daily() is not null;`, save(1, `jsonb_build_object('step', 'move', 'on', crm_private.today_ist() + 1)`), open, days)).toEqual(['nothing', '1 planned 1, 2 planned 2']);
    expect(tx(ASK, accept, save(1, `jsonb_build_object('step', 'move', 'on', crm_private.today_ist() - 1)`)).join()).toMatch(/from today on/);
  });
  it('stays on the line until we have asked how it went; a problem goes to the doctor', () => {
    const all = [ASK, accept, save(1, `'{"step": "done"}'`), save(2, `'{"step": "done"}'`)];
    expect(tx(...all, open, line)).toEqual(['HOMECARE_CALL', 'Home care is over, ask how it went, no day']);
    expect(tx(...all, `select crm.home_care_call_save(id, '{"step": "problem"}') from t_h;`).join()).toMatch(/Write what the problem is/);
    expect(tx(...all, `select crm.home_care_call_save(id, '{"step": "problem", "note": "Wound is red"}') from t_h;`, open)).toEqual(['FOLLOWUP_CONCERN']); expect(tx(...all, `select crm.home_care_call_save(id, '{"step": "fine"}') from t_h;`, open, line)).toEqual(['nothing', 'gone']);
  });
  it('another visit after the last one takes the call back until that visit', () => {
    expect(tx(ASK, accept, save(2, `'{"step": "missed", "note": "Not at home"}'`), save(1, `'{"step": "done"}'`), open, save(2, `jsonb_build_object('step', 'again', 'on', crm_private.today_ist() + 1)`), open, `select status from crm.home_care_request where id = (select id from t_h);`)).toEqual(['HOMECARE_CALL', 'nothing', 'active']);
  });
  it('is recorded only by the desk that does it', () => { expect(tx(ASK, accept, as('95'), save(1, `'{"step": "done"}'`)).join()).toMatch(/not allowed/); });
});
