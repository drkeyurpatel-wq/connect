/**
 * Calling patients back who stay away (0211): the own rhythm of a regular patient, the most exact rule, and one patient who died does not stop the calls of all the others.
 * Needs the test copy with practice data (docs/LOCAL_TEST_COPY.md); skipped without it. Every try is taken back.
 */
import { execFileSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';

const DB = process.env.TEST_DB ?? ''; const SHILAJ = 'a7a61b81-4fb0-433b-a3d9-7b892ef5a5ea';
const run = (sql: string): string => { try { return execFileSync('psql', [DB, '-At', '-v', 'ON_ERROR_STOP=1', '-q', '-c', sql], { stdio: ['ignore', 'pipe', 'pipe'] }).toString().trim(); } catch (e) { return `ERROR ${(e as { stderr: Buffer }).stderr.toString().trim()}`; } };
const tx = (...sql: string[]) => run(`begin; ${sql.join(' ')} rollback;`).split('\n').filter((x) => x !== 't' && x !== 'f' && x !== '');
/** Two patients nobody has anything open with. */
const START = `create temporary table t_p as select row_number() over (order by p.id) as n, p.id as pid from crm.person p where p.deleted_at is null and p.died_on is null and p.merged_into_id is null and not p.is_training and p.centre_id = '${SHILAJ}'
    and not exists (select 1 from crm.appointment a where a.person_id = p.id) and not exists (select 1 from crm.admission_case c where c.person_id = p.id) and not exists (select 1 from crm.admission c where c.person_id = p.id) and not exists (select 1 from crm.followup_task f where f.person_id = p.id)
    and not exists (select 1 from crm.opd_visit v where v.person_id = p.id) and not exists (select 1 from crm.daycare_session s where s.person_id = p.id) and not exists (select 1 from crm.health_check h where h.person_id = p.id) order by p.id limit 2;`;
let token = 500;
const seen = (n: 1 | 2, ...ago: number[]) => ago.map((a) => `insert into crm.opd_visit (centre_id, person_id, consultant_id, speciality_id, visit_date, token_no, status, arrived_at, left_at) select '${SHILAJ}', t.pid, c.id, c.speciality_id, crm_private.today_ist() - ${a}, ${(token += 1)}, 'left', now() - interval '${a} days', now() - interval '${a} days' from t_p t, (select id, speciality_id from crm.consultant where centre_id = '${SHILAJ}' and active and speciality_id is not null order by id limit 1) c where t.n = ${n};`).join(' ');
/** The job of the morning, and how many calls it made for these two. */
const morning = `create temporary table if not exists t_run (n int); insert into t_run select crm_private.recall_generate(); select 'made ' || (select count(*) from crm.followup_task f join t_p t on t.pid = f.person_id where f.status = 'due');`;
const calls = `select concat_ws(' | ', t.n, f.step_code, f.note) from t_p t join crm.followup_task f on f.person_id = t.pid order by t.n, f.step_code;`;

describe.skipIf(!DB)('calling back patients who stay away', () => {
  it('one patient who has died does not stop the calls of the others, and is not called', () => {
    expect(tx(START, seen(1, 180), seen(2, 180), `update crm.person set died_on = crm_private.today_ist() - 5 where id = (select pid from t_p where n = 1);`, morning, calls)).toEqual(['made 1', '2 | RECALL:OPD_NOT_SEEN_180']);
  });
  it('a patient who comes every four weeks is missed after eight, one who comes every three months only after six', () => {
    expect(tx(START, seen(1, 60, 88, 116), morning, calls)).toEqual([expect.stringMatching(/^made 1$/), expect.stringMatching(/^1 \| RECALL:REGULAR_AWAY \| Usually comes every 4 weeks, last seen on \d+ [A-Z][a-z]{2}\.$/)]);
    expect(tx(START, seen(1, 50, 78, 106), morning)).toEqual(['made 0']); expect(tx(START, seen(1, 100, 190, 280), morning)).toEqual(['made 0']);
    expect(tx(START, seen(1, 185, 275, 365), `update crm.recall_rule set active = false where code <> 'REGULAR_AWAY';`, morning, calls)[1]).toMatch(/Usually comes every 3 months/);
  });
  it('two visits are no rhythm, and somebody who comes twice a week for a dressing is not called after two', () => { expect(tx(START, seen(1, 60, 88), morning)).toEqual(['made 0']); expect(tx(START, seen(1, 20, 23, 26, 29), morning)).toEqual(['made 0']); });
  it('asks once, and not again by the general rule within four months', () => {
    expect(tx(START, seen(1, 100, 145, 190), morning, morning, `update crm.followup_task set status = 'done', done_at = now() where person_id = (select pid from t_p where n = 1); update crm.opd_visit set visit_date = visit_date - 85 where person_id = (select pid from t_p where n = 1);`, morning)).toEqual(['made 1', 'made 1', 'made 0']); // one call in all, and none after it
  });
  it('leaves out whoever somebody is in touch with already', () => {
    const doc = `(select consultant_id from crm.opd_visit where person_id = (select pid from t_p where n = 1) limit 1)`;
    expect(tx(START, seen(1, 60, 88, 116), `insert into crm.appointment (centre_id, person_id, consultant_id, appointment_type_id, slot_start, slot_end, status) select '${SHILAJ}', pid, ${doc}, (select id from crm.appointment_type limit 1), now() + interval '3 days', now() + interval '3 days 15 minutes', 'booked' from t_p where n = 1;`, morning)).toEqual(['made 0']);
    expect(tx(START, seen(1, 60, 88, 116), `insert into crm.admission_case (centre_id, person_id, consultant_id, procedure_text, urgency) select '${SHILAJ}', pid, ${doc}, 'Knee', 'planned' from t_p where n = 1;`, morning)).toEqual(['made 0']);
  });
  it('the rule for one speciality takes the place of the general one', () => {
    const own = `insert into crm.recall_rule (code, name, basis, days_after, speciality_id, owner_role_id) select 'ZZ_90', 'Three months', 'opd_visit', 90, (select speciality_id from crm.consultant where centre_id = '${SHILAJ}' and active and speciality_id is not null order by id limit 1), (select id from crm.role where code = 'followup_desk');`;
    expect(tx(START, own, seen(1, 90), morning, calls)).toEqual(['made 1', '1 | RECALL:ZZ_90']);
    // Its day is still to come: the general rule waits for it.
    expect(tx(START, own.replace(', 90, (select speciality_id', ', 365, (select speciality_id'), seen(1, 180), morning)).toEqual(['made 0']);
    // It has called already, long enough ago for another call: the general rule does not ask a second time for the same visit.
    const called = `insert into crm.followup_task (centre_id, person_id, step_code, title, kind, day_offset, owner_role_id, due_on, status, basis_ref, created_at) select v.centre_id, v.person_id, 'RECALL:ZZ_90', 'Zz', 'visit', 45, (select id from crm.role where code = 'followup_desk'), crm_private.today_ist() - 130, 'done', v.id, now() - interval '130 days' from crm.opd_visit v where v.person_id = (select pid from t_p where n = 1);`;
    expect(tx(START, own.replace(', 90, (select speciality_id', ', 45, (select speciality_id'), seen(1, 180), called, morning)).toEqual(['made 0']);
  });
  it('a patient whose day for that rule is long past is called by the general one, and not by nobody', () => {
    const own = `insert into crm.recall_rule (code, name, basis, days_after, speciality_id, owner_role_id) select 'ZZ_90', 'Three months', 'opd_visit', 90, (select speciality_id from crm.consultant where centre_id = '${SHILAJ}' and active and speciality_id is not null order by id limit 1), (select id from crm.role where code = 'followup_desk');`;
    expect(tx(START, own, seen(1, 180), morning, calls)).toEqual(['made 1', '1 | RECALL:OPD_NOT_SEEN_180']); expect(tx(START, own, seen(1, 90), seen(2, 180), morning, calls)).toEqual(['made 2', '1 | RECALL:ZZ_90', '2 | RECALL:OPD_NOT_SEEN_180']);
  });
  it('the times for the specialities wait for the Medical Director', () => { expect(run(`select count(*) from crm.recall_rule where code in ('HEART_90', 'CANCER_30', 'BONES_120', 'SUGAR_90', 'SKIN_365') and active`)).toBe('0'); });
  it('the call has a script of its own', () => {
    const card = `select 'script ' || (crm.call_card(id) -> 'script' ->> 'title') from t_k;`;
    expect(tx(START, seen(1, 60, 88, 116), morning, `create temporary table t_k as select k.id from crm.task k join crm.followup_task f on f.id = k.subject_id join t_p t on t.pid = f.person_id; select set_config('request.jwt.claims', json_build_object('sub', auth_user_id, 'role', 'authenticated')::text, true) is not null from crm.staff where mobile = '+919000000066';`, card)).toEqual(['made 1', 'script Inviting a patient back who has stayed away']);
  });
});
