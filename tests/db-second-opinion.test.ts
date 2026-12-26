/**
 * A second opinion does not end with telling it: every answer of the patient leaves exactly one next step, or a reason.
 * Needs the test copy with practice data (docs/LOCAL_TEST_COPY.md); skipped without it. Every try is taken back.
 */
import { execFileSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';

const DB = process.env.TEST_DB ?? ''; const SHILAJ = 'a7a61b81-4fb0-433b-a3d9-7b892ef5a5ea';
const run = (sql: string): string => { try { return execFileSync('psql', [DB, '-At', '-v', 'ON_ERROR_STOP=1', '-q', '-c', sql], { stdio: ['ignore', 'pipe', 'pipe'] }).toString().trim(); } catch (e) { return `ERROR ${(e as { stderr: Buffer }).stderr.toString()}`; } };
const as = (last2: string) => `select set_config('request.jwt.claims', json_build_object('sub', auth_user_id, 'role', 'authenticated')::text, true) is not null from crm.staff where mobile = '+9190000000${last2}';`;
const tx = (...sql: string[]) => run(`begin; ${sql.join(' ')} rollback;`).split('\n').filter((x) => x !== 't' && x !== 'f' && x !== '');
/** A patient nobody has anything open for, and a request with the doctor of login 92, answered with this advice. */
const ASK = (advice: string) => `create temporary table t_o as select p.id as person, c.id as doctor, c.speciality_id as spec, null::uuid as id from crm.person p, crm.consultant c where p.centre_id = '${SHILAJ}' and p.deleted_at is null and p.died_on is null and not exists (select 1 from crm.line_row l where l.person_id = p.id and l.open)
    and not exists (select 1 from crm.admission_case k where k.person_id = p.id) and not exists (select 1 from crm.opd_visit v where v.person_id = p.id) and c.staff_id = (select id from crm.staff where mobile = '+919000000092') and c.active order by p.id limit 1;
  ${as('71')} update t_o set id = crm.second_opinion_add(jsonb_build_object('person_id', person, 'centre_id', '${SHILAJ}', 'question', 'Is an operation needed now?', 'consultant_id', doctor));
  ${as('92')} select crm.second_opinion_step(id, 'opinion', null, 'The right knee needs an operation.', '${advice}') from t_o; ${as('71')}`;
const open = `(select string_agg(tt.code, ',' order by tt.code) from crm.task k join crm.task_type tt on tt.id = k.task_type_id where k.person_id = (select person from t_o) and k.status = 'open' and k.deleted_at is null)`;
const state = `select o.status || '|' || coalesce(o.decision, '-') || '|' || coalesce(${open}, 'nothing') from crm.second_opinion o where o.id = (select id from t_o);`;
const call = (answer: string, p = `'{}'::jsonb`) => `select crm.call_save((select k.id from crm.task k where k.subject_id = (select id from t_o) and k.status = 'open'), '${answer}', ${p});`;
const slot = `(select min(s.slot_start) from t_o, generate_series(1, 6) d, crm.appointment_slots(doctor, '${SHILAJ}', crm_private.today_ist() + d) s where s.booked < s.capacity)`;

describe.skipIf(!DB)('telling a second opinion', () => {
  it('is a call for the coordinator, and the patient stays on the line', () => {
    expect(tx(ASK('surgery_advised'), state, `select string_agg(state, ',') from crm_private.open_item where person_id = (select person from t_o);`)).toEqual(['opinion_given|-|SO_SHARE', 'Opinion ready, tell the patient']);
  });
  it('book: one appointment, no case and no second visit by rule', () => {
    expect(tx(ASK('surgery_advised'), call('book', `jsonb_build_object('slot', ${slot}, 'consultant_id', (select doctor from t_o))`), `select split_part(x, '|', 1) || '|' || split_part(x, '|', 2) from (${state.slice(0, -1)}) y(x);`,
      `select (select count(*) from crm.appointment a, t_o where a.person_id = t_o.person and a.status = 'booked') || ' appointment, ' || (select count(*) from crm.admission_case k, t_o where k.person_id = t_o.person) || ' case, ' || (select count(*) from crm.followup_task f, t_o where f.person_id = t_o.person) || ' visit due';`)).toEqual(['shared|comes', '1 appointment, 0 case, 0 visit due']);
  });
  it('wants the operation here: a case with its name for the counsellor', () => {
    expect(tx(ASK('surgery_advised'), call('operation')).join()).toMatch(/Write which operation/);
    expect(tx(ASK('surgery_advised'), call('operation', `'{"note": "Total knee replacement, right"}'`), state, `select procedure_text from crm.admission_case k, t_o where k.person_id = t_o.person;`)).toEqual(['shared|comes|CASE_ESTIMATE', 'Total knee replacement, right']);
    expect(tx(ASK('change_treatment'), call('operation', `'{"note": "Knee"}'`)).join()).toMatch(/No operation is advised/);
  });
  it('will come later: one visit to book, called shortly before', () => {
    expect(tx(ASK('visit_needed'), call('later', `jsonb_build_object('on', crm_private.today_ist() + 10)`), `select f.step_code || '|' || (f.due_on - crm_private.today_ist()) || '|' || (f.call_on - crm_private.today_ist()) from crm.followup_task f, t_o where f.person_id = t_o.person;`)).toEqual(['REFERRAL|10|8']);
    expect(tx(ASK('visit_needed'), call('later')).join()).toMatch(/Pick around which day/);
  });
  it('still thinking: a call in three days, as often as needed; a visit booked elsewhere settles it', () => {
    const due = `select (k.due_at at time zone 'Asia/Kolkata')::date - crm_private.today_ist() || ' days' from crm.task k where k.subject_id = (select id from t_o) and k.status = 'open';`;
    expect(tx(ASK('agree'), call('thinking', `'{"note": "Asks the son"}'`), state, due, call('thinking'), state)).toEqual(['shared|thinking|SO_ASK', '3 days', 'shared|thinking|SO_ASK']);
    expect(tx(ASK('agree'), call('thinking'), as('95'), `select crm.appointment_book(person, null, doctor, '${SHILAJ}', ${slot}, 'NEW', null) is not null from t_o;`, `select decision || '|' || (appointment_id is not null) from crm.second_opinion where id = (select id from t_o);`, `select count(*) from crm.task where subject_id = (select id from t_o) and status = 'open';`)).toEqual(['comes|true', '0']);
  });
  it('does not want it: closed with the reason, which has to be picked', () => {
    expect(tx(ASK('surgery_advised'), call('declined')).join()).toMatch(/Pick why/);
    expect(tx(ASK('surgery_advised'), call('declined', `'{"reason": "COST"}'`), state, `select decline_reason from crm.second_opinion_live where id = (select id from t_o);`)).toEqual(['shared|no|nothing', 'Cost']);
  });
  it('told the old way: the old rule holds, and where it did nothing the patient is asked', () => {
    const old = `select crm.second_opinion_step(id, 'share', null, null, null, 'call') from t_o;`;
    expect(tx(ASK('surgery_advised'), old, state)).toEqual(['shared|-|CASE_ESTIMATE']); expect(tx(ASK('visit_needed'), old, state)).toEqual(['shared|-|VISIT_BOOK']);
    expect(tx(ASK('agree'), old, state)).toEqual(['shared|thinking|SO_ASK']); expect(tx(ASK('no_action'), old, state)).toEqual(['shared|-|nothing']);
  });
  it('is refused to desks without the right, and cannot be answered twice', () => {
    expect(tx(ASK('agree'), as('72'), `select crm.second_opinion_answer(id, 'thinking', '{}') from t_o;`).join()).toMatch(/not allowed/);
    expect(tx(ASK('agree'), `select crm.second_opinion_answer(id, 'declined', '{"reason": "COST"}') from t_o;`, `select crm.second_opinion_answer(id, 'thinking', '{}') from t_o;`).join()).toMatch(/already done/);
  });
  it('the panel names doctors of the speciality first, then who has the least open', () => {
    expect(tx(`select (d -> 0 ->> 'same') || ',' || (select bool_and((a.v ->> 'same')::boolean >= (b.v ->> 'same')::boolean) from jsonb_array_elements(d) with ordinality a(v, i) join jsonb_array_elements(d) with ordinality b(v, i) on b.i = a.i + 1) from (select crm_private.opinion_doctors('${SHILAJ}', (select speciality_id from crm.consultant where staff_id = (select id from crm.staff where mobile = '+919000000092') limit 1)) as d) x;`)).toEqual(['true,true']);
  });
});
