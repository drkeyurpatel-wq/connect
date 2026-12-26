/**
 * Unhappy patients (0185): the call after a low score has answers like every other call, what is still wrong goes on in the grievance register, and the page shows what the stay shows.
 * Needs the test copy with practice data (docs/LOCAL_TEST_COPY.md); skipped without it. Every try is taken back.
 */
import { execFileSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';
import { answersFor, type Card } from '../src/lib/answers';
import { KIND_OF_TAG, reviewAsk } from '../src/lib/feedback';
import { G_CATEGORY } from '../src/lib/grievance';

const DB = process.env.TEST_DB ?? ''; const SHILAJ = 'a7a61b81-4fb0-433b-a3d9-7b892ef5a5ea';
const as = (n: string) => `reset role; select set_config('request.jwt.claims', json_build_object('sub', (select auth_user_id from crm.staff where mobile = '+9190000000${n}'), 'role', 'authenticated')::text, true) is null; set local role authenticated;`;
const tx = (...sql: string[]) => { try { return execFileSync('psql', [DB, '-At', '-q', '-v', 'ON_ERROR_STOP=1', '-c', `begin; ${sql.join(' ')} rollback;`], { stdio: ['ignore', 'pipe', 'pipe'] }).toString().trim().split('\n').filter((l) => l !== 'f' && l !== ''); } catch (e) { return ['ERROR ' + ((e as { stderr: Buffer }).stderr.toString().split('\n').find((l) => l.includes('ERROR')) ?? '').replace(/^.*ERROR:\s*/, '')]; } };
/** A patient of Shilaj who went home and gives a low score to the coordinator. */
const LOW = (score = 3) => `create temporary table t_u as select a.id as stay, a.person_id as person, a.consultant_id as doctor, null::uuid as survey, null::uuid as rec, null::uuid as task from crm.admission a join crm.person p on p.id = a.person_id and p.deleted_at is null and not p.is_training and exists (select 1 from crm.person_contact pc where pc.person_id = p.id and pc.kind = 'mobile' and pc.deleted_at is null) where a.status = 'discharged' and a.centre_id = '${SHILAJ}' and a.deleted_at is null and not exists (select 1 from crm.survey_response s where s.admission_id = a.id) and not exists (select 1 from crm.service_recovery r where r.person_id = a.person_id) order by a.id limit 1; grant all on t_u to authenticated;
  ${as('71')} update t_u set survey = crm.survey_record(jsonb_build_object('admission_id', stay, 'score', ${score}, 'tags', jsonb_build_array('BILLING'), 'comment', 'Nobody explained the bill')); reset role; update t_u set rec = r.id, task = r.task_id from crm.service_recovery r where r.survey_response_id = t_u.survey;`;
const say = (answer: string, p = '{}') => `select crm.call_save((select task from t_u), '${answer}', '${p}'::jsonb);`;
const how = `reset role; select r.status || '|' || coalesce(r.outcome, '-') || '|' || k.status || '|' || coalesce(k.attempts, 0) || '|' || coalesce((select g.status || ' ' || g.category || ' ' || g.severity || ' ' || (g.admission_id is not distinct from (select stay from t_u)) || ' ' || (select s.mobile from crm.staff s where s.id = g.owner_staff_id) from crm.grievance g where g.id = r.grievance_id), '-') from crm.service_recovery r join crm.task k on k.id = r.task_id where r.id = (select rec from t_u);`;

describe.skipIf(!DB)('the call to an unhappy patient', () => {
  it('put right: words are needed, then it is finished', () => {
    expect(tx(LOW(), as('93'), say('settled'))[0]).toContain('Write what the patient said'); expect(tx(LOW(), as('93'), say('settled', '{"note": "Went through the bill, clear now"}'), how)).toEqual(['closed|settled|done|0|-']);
  });
  it('still wrong: it goes on in the register, tied to the stay, with whoever called', () => {
    expect(tx(LOW(), as('93'), say('grievance', '{"category": "billing"}'))[0]).toContain('Write what has to be put right');
    expect(tx(LOW(), as('93'), say('grievance', '{"note": "Wants the bill explained by the billing head", "category": "billing", "severity": "major"}'), how)).toEqual(['closed|grievance|done|0|acknowledged billing major true +919000000093']);
  });
  it('nobody picks up: it stays, and only after three tries it can be given up', () => {
    expect(tx(LOW(), as('93'), say('no_answer'), how)).toEqual(['open|-|open|1|-']); expect(tx(LOW(), as('93'), say('not_reached', '{"note": "Rang twice"}'))[0]).toContain('Try three times');
    expect(tx(LOW(), as('93'), say('no_answer'), say('no_answer'), say('no_answer'), say('not_reached', '{"note": "Rang on three days, and sent a message"}'), how)).toEqual(['closed|not_reached|done|3|-']);
  });
  it('is not ticked off without an answer, and not by a desk that may not', () => {
    expect(tx(LOW(), as('93'), `select crm.task_complete((select task from t_u), 'done');`)[0]).toContain('record what happened'); expect(tx(LOW(), as('66'), say('settled', '{"note": "All fine now"}'))[0]).toMatch(/not on your list|not allowed/); expect(tx(LOW(), as('91'), say('settled', '{"note": "All fine now"}'))[0]).toMatch(/not on your list|not allowed/);
  });
  it('the old way of closing still works', () => { expect(tx(LOW(), as('93'), `select crm.recovery_close((select rec from t_u), 'Spoke with the family');`, `select crm.recovery_close((select rec from t_u), 'Spoke with the family');`, how)).toEqual(['closed|settled|done|0|-']); });
  it('a score of 7 asks for no call', () => { expect(tx(LOW(7), `select coalesce(rec::text, 'none') from t_u;`)).toEqual(['none']); });
});

describe.skipIf(!DB)('one piece of feedback', () => {
  const page = `select coalesce((select (j -> 'survey' ->> 'score') || '|' || (j -> 'recovery' ->> 'mine') || '|' || (j -> 'person' ->> 'phone' is not null) || '|' || (j -> 'survey' -> 'tags' -> 0 ->> 'name') from (select crm.survey_page((select survey from t_u)) j) x where j is not null), 'nothing');`;
  it('the unit head can call, others read, the call centre and the gate get nothing', () => { expect(tx(LOW(), as('93'), page, as('66'), page, as('95'), page, as('74'), page)).toEqual(['3|true|true|Billing', '3|false|true|Billing', 'nothing', 'nothing']); });
  it('a doctor reads what his own patients said and nothing else', () => {
    const doctor = `(select id from crm.consultant where staff_id = (select id from crm.staff where mobile = '+919000000092'))`;
    expect(tx(LOW(), `update crm.survey_response set consultant_id = ${doctor} where id = (select survey from t_u);`, as('92'), page)[0]).toMatch(/^3\|/); expect(tx(LOW(), `update crm.survey_response set consultant_id = (select id from crm.consultant where id <> ${doctor} and deleted_at is null limit 1) where id = (select survey from t_u);`, as('92'), page)).toEqual(['nothing']);
  });
  it('shows what went wrong during the stay, and nothing when nothing did', () => {
    const kinds = `select coalesce(string_agg(x ->> 'k', ',' order by x ->> 'k'), 'nothing') from jsonb_array_elements(crm.survey_page((select survey from t_u)) -> 'troubles') x;`;
    const calm = `update crm.service_request set deleted_at = now() where admission_id = (select stay from t_u); update crm.discharge_case set left_at = fit_at + interval '30 minutes' where admission_id = (select stay from t_u); update crm.discharge_step set deleted_at = now() where discharge_case_id in (select id from crm.discharge_case where admission_id = (select stay from t_u)); update crm.admission set expected_discharge_on = (discharged_at at time zone 'Asia/Kolkata')::date where id = (select stay from t_u); update crm.insurance_request set deleted_at = now() where admission_id = (select stay from t_u); update crm.ot_booking set deleted_at = now() where admission_id = (select stay from t_u) and status = 'cancelled'; update crm.complaint set deleted_at = now() where admission_id = (select stay from t_u); update crm.round_entry set deleted_at = now() where admission_id = (select stay from t_u); update crm.grievance set deleted_at = now() where admission_id = (select stay from t_u);`;
    expect(tx(LOW(), calm, as('93'), kinds)).toEqual(['nothing']);
    const late = `update crm.discharge_case set left_at = fit_at + make_interval(mins => target_minutes + 90) where admission_id = (select stay from t_u); insert into crm.service_request (centre_id, admission_id, person_id, service_request_type_id, status, closed_at, created_at) select '${SHILAJ}', stay, person, (select id from crm.service_request_type where code = 'NURSING'), 'closed', now() - interval '1 day' + interval '55 minutes', now() - interval '1 day' from t_u; update crm.admission set expected_discharge_on = (discharged_at at time zone 'Asia/Kolkata')::date - 2 where id = (select stay from t_u);`;
    expect(tx(LOW(), calm, late, as('93'), kinds)).toEqual(['left_late,longer,requests_late']);
  });
  it('the chart says it to whoever may read feedback, until somebody has called', () => {
    const chip = `select coalesce(crm.chart((select person from t_u)) -> 'facts' -> 'unhappy' ->> 'score', 'nothing');`; expect(tx(LOW(), as('93'), chip, as('95'), chip, as('93'), say('declined'), chip)).toEqual(['3', 'nothing', 'nothing']);
  });
});

describe('the words', () => {
  const card = (attempts: number, register = true) => ({ task: { code: 'SERVICE_RECOVERY', attempts, subject_type: 'service_recovery' }, person: { id: 'p1' }, feedback: { register, codes: [], tags: [], troubles: [] } }) as unknown as Card; const keys = (c: Card) => answersFor(c).map((a) => a.key);
  it('giving up is offered after three tries, the register only to whoever may write in it', () => { expect(keys(card(0))).toEqual(['settled', 'grievance', 'declined']); expect(keys(card(3))).toContain('not_reached'); expect(keys(card(0, false))).not.toContain('grievance'); });
  it('every reason a patient can tick has a kind in the register', () => { for (const v of Object.values(KIND_OF_TAG)) expect(Object.keys(G_CATEGORY)).toContain(v); });
  it('asks for a review in the language of the patient', () => { for (const l of ['gu', 'hi', 'en', null]) expect(reviewAsk(l, 'https://example.org/r')).toContain('https://example.org/r'); expect(reviewAsk('gu', 'x')).toMatch(/[\u0a80-\u0aff]/); expect(reviewAsk('hi', 'x')).toMatch(/[\u0900-\u097f]/); });
});
