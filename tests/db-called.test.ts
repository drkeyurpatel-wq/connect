/**
 * The patient who is called and is not there, and the one who goes home without having seen the doctor (0208). Before this, the second one was gone without a trace.
 * Needs the test copy with practice data (docs/LOCAL_TEST_COPY.md); skipped without it. Every try is taken back.
 */
import { execFileSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';

const DB = process.env.TEST_DB ?? ''; const SHILAJ = 'a7a61b81-4fb0-433b-a3d9-7b892ef5a5ea';
const run = (sql: string): string => { try { return execFileSync('psql', [DB, '-At', '-v', 'ON_ERROR_STOP=1', '-q', '-c', sql], { stdio: ['ignore', 'pipe', 'pipe'] }).toString().trim(); } catch (e) { return `ERROR ${(e as { stderr: Buffer }).stderr.toString().trim()}`; } };
const as = (last2: string) => `reset role; select set_config('request.jwt.claims', json_build_object('sub', auth_user_id, 'role', 'authenticated')::text, true) is not null from crm.staff where mobile = '+9190000000${last2}'; set local role authenticated;`;
const tx = (...sql: string[]) => run(`begin; ${sql.join(' ')} rollback;`).split('\n').filter((x) => x !== 't' && x !== 'f' && x !== '');

/** Three patients of Shilaj without a visit, a booking or an open call, the doctor with a login, and another doctor. All of the doctor's other patients of today are out of the way. */
const START = `create temporary table t_v as select (select c.id from crm.consultant c join crm.staff s on s.id = c.staff_id where s.mobile = '+919000000092') as doc,
    (select c.id from crm.consultant c where c.centre_id = '${SHILAJ}' and c.active and c.deleted_at is null and c.staff_id is distinct from (select id from crm.staff where mobile = '+919000000092') order by c.full_name limit 1) as doc2, p.ids[1] as p1, p.ids[2] as p2, p.ids[3] as p3, null::uuid as v1, null::uuid as v2, null::uuid as v3, null::uuid as ap
  from (select array_agg(x.id order by x.id) as ids from (select p.id from crm.person p where p.centre_id = '${SHILAJ}' and p.deleted_at is null and p.merged_into_id is null and p.died_on is null
    and not exists (select 1 from crm.appointment a where a.person_id = p.id) and not exists (select 1 from crm.opd_visit v where v.person_id = p.id) and not exists (select 1 from crm.followup_task f where f.person_id = p.id)
    and not exists (select 1 from crm.loyalty_member m where m.person_id = p.id) order by p.id limit 3) x) p; grant all on t_v to authenticated;
  update crm.opd_visit set status = 'left', left_at = now() where consultant_id = (select doc from t_v) and visit_date = crm_private.today_ist() and status not in ('left', 'cancelled');`;
const come = (n: 1 | 2 | 3, doc = 'doc') => `${as('91')} update t_v set v${n} = (crm.check_in(jsonb_build_object('centre_id', '${SHILAJ}', 'person_id', p${n}, 'consultant_id', ${doc})) ->> 'visit')::uuid; reset role; update crm.opd_visit set arrived_at = now() - interval '${60 - n * 10} minutes' where id = (select v${n} from t_v);`;
const step = (who: string, n: 1 | 2 | 3, name: string) => `${as(who)} select crm.opd_step(v${n}, '${name}') from t_v;`;
const visit = (n: 1 | 2 | 3) => `reset role; select concat_ws(' | ', v.status, 'called ' || (v.called_at is not null), 'again ' || (v.recalled_at is not null), 'away ' || (v.missed_call_at is not null), 'unseen ' || (v.unseen_at is not null)) from crm.opd_visit v, t_v t where v.id = t.v${n};`;
const which = `case (x ->> 'id')::uuid when t.v1 then '1' when t.v2 then '2' when t.v3 then '3' else '?' end`;
const doctorsList = `${as('92')} select 'doctor ' || string_agg(${which}, ' ' order by o) from t_v t, jsonb_array_elements(crm.doctor_day() -> 'opd') with ordinality z(x, o);`;
const board = `${as('91')} select 'board ' || string_agg(${which} || case when x ? 'away' then '*' else '' end, ' ' order by o) from t_v t, jsonb_array_elements(crm.opd_flow('${SHILAJ}') -> 'doctors') d, jsonb_array_elements(d -> 'visits') with ordinality z(x, o) where (d ->> 'id')::uuid = t.doc;`;
const wall = `${as('91')} select 'missed ' || jsonb_array_length(crm.wall_now('opd', '${SHILAJ}') -> 'missed');`;

describe.skipIf(!DB)('a patient who is called and is not there', () => {
  it('can be called again, by the doctor too: the time is kept for the screen in the waiting room', () => {
    expect(tx(START, come(1), step('92', 1, 'called_in'), step('92', 1, 'called_again'), visit(1))).toEqual(['in_consult | called true | again true | away false | unseen false']);
  });
  it('goes behind those who are here, on every list, and frees the doctor', () => {
    expect(tx(START, come(1), come(2), come(3), doctorsList, step('92', 1, 'called_in'), step('92', 1, 'not_here'), visit(1), doctorsList, board)).toEqual(['doctor 1 2 3', 'waiting | called false | again false | away true | unseen false', 'doctor 2 3 1', 'board 2 3 1*']);
  });
  it('stands on the screen in the waiting room until the patient is back, and then has the old place again', () => {
    const none = Number(tx(START, wall)[0].split(' ')[1]);
    expect(tx(START, come(1), come(2), step('91', 1, 'called_in'), step('91', 1, 'not_here'), wall, step('91', 1, 'here_again'), wall, visit(1), doctorsList)).toEqual([`missed ${none + 1}`, `missed ${none}`, 'waiting | called false | again false | away false | unseen false', 'doctor 1 2']);
  });
  it('is not one of those who wait before the next patient, nor in the warning about long waits', () => {
    const before = `${as('91')} select 'before ' || (crm.token_slip(v2) ->> 'before') from t_v;`;
    const [first, second] = tx(START, come(1), come(2), before, step('91', 1, 'called_in'), step('91', 1, 'not_here'), before); expect(first).toBe('before 1'); expect(second).toBe('before 0');
  });
  it('keeps the vitals that were taken', () => {
    expect(tx(START, come(1), step('91', 1, 'vitals_done'), step('91', 1, 'called_in'), step('91', 1, 'not_here'), visit(1))[0]).toMatch(/^vitals_done \| called false/);
  });
  it('is here again when the vitals are taken', () => {
    expect(tx(START, come(1), come(2), step('91', 1, 'called_in'), step('91', 1, 'not_here'), doctorsList, step('91', 1, 'vitals_done'), visit(1), doctorsList)).toEqual(['doctor 2 1', 'vitals_done | called false | again false | away false | unseen false', 'doctor 1 2']);
  });
  it('is only moved by the front desk or the own doctor, and never backwards out of a finished visit', () => {
    expect(tx(START, come(1, 'doc2'), step('91', 1, 'called_in'), step('92', 1, 'not_here')).join()).toMatch(/not allowed/);
    expect(tx(START, come(1), step('92', 1, 'left_unseen')).join()).toMatch(/not allowed/);
    expect(tx(START, come(1), step('91', 1, 'not_here')).join()).toMatch(/does not come next/);
    expect(tx(START, come(1), step('91', 1, 'here_again')).join()).toMatch(/does not come next/);
  });
});

describe.skipIf(!DB)('a patient who goes home without having seen the doctor', () => {
  const due = `reset role; select concat_ws(' | ', f.step_code, f.status, f.due_on = crm_private.today_ist(), f.call_on = crm_private.today_ist(), f.consultant_id = t.doc, f.note) from crm.followup_task f, t_v t where f.opd_visit_id = t.v1;`;
  const call = `reset role; select concat_ws(' | ', k.title, tt.code, ro.code, k.status) from crm.task k join crm.task_type tt on tt.id = k.task_type_id join crm.role ro on ro.id = k.owner_role_id, crm.followup_task f, t_v t where f.opd_visit_id = t.v1 and k.subject_id = f.id;`;
  it('is called by the call centre the same day, and the call knows why', () => {
    const script = `reset role; create temporary table t_k as select k.id from crm.task k, crm.followup_task f, t_v t where f.opd_visit_id = t.v1 and k.subject_id = f.id; grant all on t_k to authenticated; ${as('95')} select 'script ' || (crm.call_card(id) -> 'script' ->> 'title') from t_k;`;
    expect(tx(START, come(1), step('91', 1, 'left_unseen'), visit(1), due, call, script)).toEqual(['cancelled | called false | again false | away false | unseen true', 'REVIEW | due | t | t | t | Left without having seen the doctor, after waiting 50 minutes.',
      'Left without seeing the doctor: call and give a new time | VISIT_BOOK | call_centre_agent | open', 'script Left without seeing the doctor: say sorry and give a time']);
  });
  it('a used booking does not come back as "did not come"', () => {
    const book = `${as('95')} update t_v set ap = crm.appointment_book(p1, null, doc, '${SHILAJ}', ((crm_private.today_ist() + 1)::text || ' 11:00')::timestamp at time zone 'Asia/Kolkata', null, null); reset role; update crm.appointment set slot_start = now() + interval '20 minutes', slot_end = now() + interval '35 minutes' where id = (select ap from t_v); ${as('91')} update t_v set v1 = crm.opd_check_in(ap);`;
    expect(tx(START, book, step('91', 1, 'left_unseen'), `reset role; select 'booking ' || a.status from crm.appointment a, t_v t where a.id = t.ap;`)).toEqual(['booking completed']);
  });
  it('is counted on "OPD now", for the doctor, in the history and where we lose patients', () => {
    const flow = `${as('91')} select 'flow ' || (x ->> 'state') || ' ' || (x ->> 'waited') from t_v t, jsonb_array_elements(crm.opd_flow('${SHILAJ}') -> 'unseen') x where (x ->> 'id')::uuid = t.v1;`;
    const day = `${as('92')} select 'doctor ' || (crm.doctor_day() ->> 'unseen')::int;`; const log = `${as('91')} reset role; select 'history ' || (x ->> 'kind') from t_v t, jsonb_array_elements(crm_private.chart_log(t.p1, 20)) x where x ->> 'kind' in ('unseen', 'visit');`;
    const leak = `reset role; select 'lost ' || count(*) from crm_private.leak_items(array['${SHILAJ}'::uuid], crm_private.today_ist(), crm_private.today_ist(), 'visits') l, t_v t where l.person_id = t.p1 and to_jsonb(l)::text like '%Left without being seen%';`;
    const was = Number(tx(START, day)[0].split(' ')[1]);
    expect(tx(START, come(1), step('91', 1, 'left_unseen'), flow, day, log, leak)).toEqual(['flow call 50', `doctor ${was + 1}`, 'history unseen', 'lost 1']);
  });
  it('coming back on the same day closes the call by itself', () => {
    expect(tx(START, come(1), step('91', 1, 'left_unseen'), `${as('91')} select crm.check_in(jsonb_build_object('centre_id', '${SHILAJ}', 'person_id', p1, 'consultant_id', doc)) is not null from t_v;`, due, call).map((x) => x.split(' | ').slice(0, 2).join(' | '))).toEqual(['REVIEW | done', 'Left without seeing the doctor: call and give a new time | VISIT_BOOK']);
  });
  it('written down the next morning, the minutes are left out and the evening\'s question is answered', () => {
    const old = `reset role; update crm.opd_visit set visit_date = visit_date - 1, arrived_at = arrived_at - interval '1 day', token_no = 980 where id = (select v1 from t_v); select crm_private.new_task('OPD_ADVICE_MISSING', '${SHILAJ}', p1, 'opd_visit', v1) is not null from t_v;`;
    const asked = `reset role; select 'question ' || k.status from crm.task k join crm.task_type tt on tt.id = k.task_type_id, t_v t where tt.code = 'OPD_ADVICE_MISSING' and k.subject_id = t.v1;`;
    expect(tx(START, come(1), old, step('91', 1, 'left_unseen'), due, asked)).toEqual(['REVIEW | due | t | t | t | Left without having seen the doctor.', 'question done']);
  });
  it('a check-in that was a mistake is taken back all day long, and leaves no call behind', () => {
    expect(tx(START, come(1), `${as('91')} select crm.check_in_undo(v1) from t_v;`, visit(1), `reset role; select 'calls ' || count(*) from crm.followup_task f, t_v t where f.opd_visit_id = t.v1;`)).toEqual(['cancelled | called false | again false | away false | unseen false', 'calls 0']);
  });
});
