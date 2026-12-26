/**
 * One patient's way through the hospital, as rules of the database. Needs the test copy (docs/LOCAL_TEST_COPY.md); skipped without it:
 *   TEST_DB="postgresql://postgres@127.0.0.1:5433/h1" npx vitest run tests/db-line.test.ts
 * Every test runs in a transaction that is rolled back.
 */
import { execFileSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';

const DB = process.env.TEST_DB ?? ''; const SHILAJ = 'a7a61b81-4fb0-433b-a3d9-7b892ef5a5ea'; const DAY = 'crm_private.today_ist()';
const run = (sql: string) => execFileSync('psql', [DB, '-At', '-v', 'ON_ERROR_STOP=1', '-q', '-c', sql], { stdio: ['ignore', 'pipe', 'pipe'] }).toString().trim();
/** Acts as the person with this demo login. */
const as = (last2: string) => `select set_config('request.jwt.claims', json_build_object('sub', (select auth_user_id from crm.staff where mobile = '+9190000000${last2}'), 'role', 'authenticated')::text, true) is null;`;
const keep = (name: string, sql: string) => `select set_config('t.${name}', (${sql})::text, true) is null;`; const kept = (name: string) => `current_setting('t.${name}')::uuid`;
/** The lines the statements print, without the true/false of the helpers above. */
const tx = (...sql: string[]) => run(`begin; ${sql.join(' ')} rollback;`).split('\n').filter((x) => x !== 't' && x !== 'f' && x !== '');
const refused = (...sql: string[]) => { try { tx(...sql); return 'nothing was refused'; } catch (e) { return String((e as { stderr?: Buffer }).stderr ?? e).split('\n')[0].replace(/^ERROR:\s*/, ''); } };

/** A surgery patient at Shilaj who has not come in yet, with a doctor and no operation booked. */
const SURGERY = `select c.id from crm.admission_case c where c.centre_id = '${SHILAJ}' and c.closed_at is null and c.deleted_at is null and c.procedure_text is not null and c.consultant_id is not null
  and not exists (select 1 from crm.admission a where a.admission_case_id = c.id) and not exists (select 1 from crm.ot_booking o where o.admission_case_id = c.id and o.status <> 'cancelled') order by c.advised_at desc limit 1`;
const BOOKING = (at: string, theatre = `(select id from crm.theatre where centre_id = '${SHILAJ}' and active and deleted_at is null order by name limit 1)`) => `insert into crm.ot_booking (centre_id, theatre_id, admission_case_id, person_id, consultant_id, procedure_text, slot_start, duration_minutes, slot_end, status)
  select c.centre_id, ${theatre}, c.id, c.person_id, c.consultant_id, c.procedure_text, ${at}, 90, ${at} + interval '90 minutes', 'booked' from crm.admission_case c where c.id = ${kept('c')};`;

describe.skipIf(!DB)('the work list of a desk', () => {
  it('has one row for each patient, and the command centre counts the same patients', () => {
    const rows = tx(as('93'), `select d ->> 'code', (d ->> 'n')::int - (q -> 'views' ->> 'desk')::int, (d ->> 'late')::int - (q -> 'views' ->> 'late')::int,
        (select count(*) - count(distinct r ->> 'pid') from jsonb_array_elements(q -> 'rows') r where r ->> 'pid' is not null)
      from jsonb_array_elements((select crm.command(null) -> 'desks')) d cross join lateral (select crm.queue(jsonb_build_object('stop', 'mine', 'role', (select id from crm.role where code = d ->> 'code'), 'view', 'desk', 'size', 200)) as q) q;`);
    expect(rows.length).toBeGreaterThan(8); expect(rows.filter((r) => !/\|0\|0\|0$/.test(r))).toEqual([]);
  });
});

describe.skipIf(!DB)('booking a theatre', () => {
  const DAY2 = `(${DAY} + 2)`; const at = (h: string) => `((${DAY2} + time '${h}') at time zone 'Asia/Kolkata')`;
  const start = [keep('c', SURGERY), `update crm.admission_case set planned_admission_on = null where id = ${kept('c')};`, as('70')];
  it('offers only times that are free: for the theatre, and for the surgeon', () => {
    const out = tx(...start, keep('p', `crm.ot_plan(${kept('c')}, null, null, null, ${DAY2})`),
      `select count(*) from jsonb_array_elements(current_setting('t.p')::jsonb -> 'free') f;`,
      `select count(*) from jsonb_array_elements(current_setting('t.p')::jsonb -> 'free') f join crm.ot_booking o on o.theatre_id = (f ->> 'room')::uuid and o.status in ('booked', 'sent_for') and o.deleted_at is null
        and tstzrange(o.slot_start, o.slot_end) && tstzrange((f ->> 'at')::timestamptz, (f ->> 'at')::timestamptz + make_interval(mins => (current_setting('t.p')::jsonb ->> 'minutes')::int));`);
    expect(Number(out[0])).toBeGreaterThan(0); expect(out[1]).toBe('0');
  });
  it('refuses a time that is taken, and lets an emergency through', () => {
    const first = [...start, BOOKING(at('10:00')), keep('b', `select id from crm.ot_booking where admission_case_id = ${kept('c')} order by created_at desc limit 1`),
      keep('o', `select o.id from crm.ot_booking o where o.centre_id = '${SHILAJ}' and o.status = 'booked' and o.deleted_at is null and o.id <> ${kept('b')} and o.slot_start > now() + interval '1 hour' order by o.slot_start limit 1`)];
    const same = (force: boolean) => `select crm.ot_place(${kept('b')}, o.theatre_id, o.slot_start, 60, ${force}) is null from crm.ot_booking o where o.id = ${kept('o')};`;
    expect(refused(...first, same(false))).toMatch(/taken|busy|already/i);
    expect(tx(...first, same(true), `select is_emergency from crm.ot_booking where id = ${kept('b')} and slot_start = (select slot_start from crm.ot_booking where id = ${kept('o')});`)).toEqual([]);
  });
  it('does not take the anaesthetist away when only the implant is saved', () => {
    expect(tx(...start, BOOKING(at('10:00')), keep('b', `select id from crm.ot_booking where admission_case_id = ${kept('c')} order by created_at desc limit 1`), `select crm.ot_details(${kept('b')}, '{"anaesthetist": "Dr Rao"}'::jsonb) is null;`,
      `select crm.ot_details(${kept('b')}, '{"implant_needed": "true", "implant_ready": "true"}'::jsonb) is null;`, `select anaesthetist || ' ' || case when implant_needed and implant_ready then 'implant is here' else 'no implant' end from crm.ot_booking where id = ${kept('b')};`)).toEqual(['Dr Rao implant is here']);
  });
});

describe.skipIf(!DB)('the papers of a surgery patient', () => {
  const OPEN = `select count(*) from crm.task k join crm.checklist_item ci on ci.task_id = k.id join crm.checklist_instance i on i.id = ci.checklist_instance_id where i.admission_case_id = ${kept('c')} and k.status = 'open';`;
  it('rest when the patient did not come, and wake with a new date', () => {
    const [before, rest, woken] = tx(keep('c', `select c.id from crm.admission_case c join crm.checklist_instance i on i.admission_case_id = c.id and i.deleted_at is null join crm.checklist_item ci on ci.checklist_instance_id = i.id and ci.deleted_at is null and ci.status = 'pending' join crm.task k on k.id = ci.task_id and k.status = 'open'
        where c.closed_at is null and c.deleted_at is null and c.planned_admission_on >= ${DAY} and not exists (select 1 from crm.admission a where a.admission_case_id = c.id) group by c.id order by count(*) desc limit 1`), OPEN,
      `update crm.admission_case set planned_admission_on = ${DAY} - 1 where id = ${kept('c')};`, `select crm_private.loops_sweep() is null;`, OPEN,
      `update crm.admission_case set planned_admission_on = ${DAY} + 4 where id = ${kept('c')};`, `select crm_private.papers_wake(${kept('c')}) is null;`, OPEN).map(Number);
    expect(before).toBeGreaterThan(0); expect(rest).toBe(0); expect(woken).toBe(before);
  });
});

describe.skipIf(!DB)('the day of a doctor', () => {
  const VISIT = (doctor: string, reason: string) => `insert into crm.opd_visit (centre_id, person_id, consultant_id, visit_date, token_no, status, arrived_at, reason) select '${SHILAJ}', (select p.id from crm.person p where p.deleted_at is null and not exists (select 1 from crm.opd_visit v where v.person_id = p.id) and p.centre_id = '${SHILAJ}' limit 1), (select id from crm.consultant where full_name like '${doctor}%' limit 1), ${DAY}, 901, 'waiting', now() - interval '20 minutes', '${reason}' returning id`;
  it('says why the patient comes, before the patient walks in', () => {
    const out = tx(`create temporary table t_v as with v as (${VISIT('Dr Arjun Mehta', 'Cannot lift the arm')}) select id from v;`, as('92'), `select x ->> 'why' from jsonb_array_elements(crm.doctor_day() -> 'opd') x where (x ->> 'id')::uuid = (select id from t_v);`,
      `select crm.opd_page((select id from t_v)) -> 'brief' ->> 'reason';`);
    expect(out).toEqual(['Cannot lift the arm', 'Cannot lift the arm']);
  });
  it('never opens the patient of a colleague', () => {
    const out = tx(`create temporary table t_v as with v as (${VISIT('Dr Neha Shah', 'Private matter')}) select id from v;`, as('92'), `select coalesce(crm.opd_page((select id from t_v))::text, 'closed');`,
      `select count(*) from jsonb_array_elements(crm.doctor_day() -> 'opd') x where (x ->> 'id')::uuid = (select id from t_v);`);
    expect(out).toEqual(['closed', '0']);
  });
});

describe.skipIf(!DB)('from the bed to the follow-up call', () => {
  const COMES = [keep('c', SURGERY), `update crm.admission_case set planned_admission_on = ${DAY} where id = ${kept('c')};`, as('90')];
  it('ties the operation to the stay and closes the visit in the OPD when the patient arrives', () => {
    expect(tx(...COMES, BOOKING(`now() + interval '3 hours'`), `insert into crm.opd_visit (centre_id, person_id, consultant_id, visit_date, token_no, status, outcome_id, arrived_at, consult_ended_at, advice)
        select c.centre_id, c.person_id, c.consultant_id, ${DAY}, 902, 'consult_done', (select id from crm.visit_outcome limit 1), now() - interval '1 hour', now(), '{}'::jsonb from crm.admission_case c where c.id = ${kept('c')};`,
      `select crm.admission_arrive(${kept('c')}) is null;`, `select 'tied ' || (o.admission_id = a.id) from crm.ot_booking o join crm.admission a on a.admission_case_id = o.admission_case_id where o.admission_case_id = ${kept('c')};`,
      `select 'visit ' || v.status from crm.opd_visit v where v.token_no = 902 and v.visit_date = ${DAY};`)).toEqual(['tied true', 'visit left']);
  });
  it('tells the ward when the last step is done, and closes that when the patient has left', () => {
    const LEAVE = `select k.status || ' ' || r.code from crm.task k join crm.task_type tt on tt.id = k.task_type_id join crm.role r on r.id = k.owner_role_id where tt.code = 'DISCHARGE_LEAVE' and k.subject_id = ${kept('d')};`;
    expect(tx(keep('d', `select d.id from crm.discharge_case d where d.centre_id = '${SHILAJ}' and d.status = 'in_progress' and d.deleted_at is null and exists (select 1 from crm.discharge_step s where s.discharge_case_id = d.id and s.status = 'pending' and s.deleted_at is null) order by d.fit_at desc limit 1`), as('90'),
      // All but one step is done without the screen; the last one the way a desk does it.
      keep('s', `select s.id from crm.discharge_step s where s.discharge_case_id = ${kept('d')} and s.status = 'pending' and s.deleted_at is null order by s.display_order desc limit 1`),
      `update crm.task set status = 'done', completed_at = now() where status = 'open' and subject_type = 'discharge_step' and subject_id in (select s.id from crm.discharge_step s where s.discharge_case_id = ${kept('d')} and s.id <> ${kept('s')});`,
      `update crm.discharge_step set status = 'done', done_at = now() where discharge_case_id = ${kept('d')} and status = 'pending' and id <> ${kept('s')};`, LEAVE, `select crm.discharge_step_set(${kept('s')}, 'done', null) is null;`, LEAVE,
      `select crm_private.line_refresh(array[d.person_id]) is null from crm.discharge_case d where d.id = ${kept('d')};`, `select stage || ' ' || task_code from crm.line_row where kind = 'home' and subject_id = ${kept('d')};`,
      `select crm.discharge_complete(${kept('d')}) is null;`, LEAVE)).toEqual(['open nursing_incharge', 'ready DISCHARGE_LEAVE', 'done nursing_incharge']);
  });
  it('says on every call after going home what the patient was treated for', () => {
    expect(tx(`select count(*) from crm.line_row where stop = 'followup' and open and kind in ('followup', 'problem', 'unreached') and (what is null or what ~ '^Day \\d+');`)).toEqual(['0']);
    expect(Number(tx(`select count(*) from crm.line_row where stop = 'followup' and open and kind = 'followup';`)[0])).toBeGreaterThan(0);
  });
});

describe.skipIf(!DB)('the check-in desk', () => {
  /** Somebody of Shilaj with a booking for today with a doctor who is not Dr Mehta, and whom Dr Mehta does not know. */
  const BOOKED = [keep('d', `select id from crm.consultant where staff_id = (select id from crm.staff where mobile = '+919000000092')`),
    keep('a', `select a.id from crm.appointment a where a.centre_id = '${SHILAJ}' and a.status = 'booked' and a.deleted_at is null and a.consultant_id <> current_setting('t.d')::uuid and not exists (select 1 from crm.opd_visit v where v.person_id = a.person_id and v.visit_date = ${DAY})
      and not exists (select 1 from crm.appointment b where b.person_id = a.person_id and b.consultant_id = current_setting('t.d')::uuid) and not exists (select 1 from crm.opd_visit v where v.person_id = a.person_id and v.consultant_id = current_setting('t.d')::uuid)
      and not exists (select 1 from crm.admission_case c where c.person_id = a.person_id) and not exists (select 1 from crm.care_order c where c.person_id = a.person_id) and not exists (select 1 from crm.followup_task f where f.person_id = a.person_id) order by a.slot_start desc limit 1`),
    `update crm.appointment set slot_start = now(), slot_end = now() + interval '15 minutes' where id = ${kept('a')};`, keep('p', `select person_id from crm.appointment where id = ${kept('a')}`)];
  const card = (p: string) => `select set_config('t.card', crm.check_in(${p})::text, true) is null;`; const VISIT = `(current_setting('t.card')::jsonb ->> 'visit')::uuid`;
  it('gives a token, takes a wrong one back, and gives the right one for the same booking', () => {
    const out = tx(...BOOKED, as('91'), card(`jsonb_build_object('appointment_id', ${kept('a')}, 'reason', 'Knee pain')`), `select current_setting('t.card')::jsonb ->> 'token' > '0';`,
      `select v.status, v.reason, (select a.status from crm.appointment a where a.id = ${kept('a')}) from crm.opd_visit v where v.id = ${VISIT};`,
      `select crm.check_in_undo(${VISIT});`, `select v.status, (select a.status from crm.appointment a where a.id = ${kept('a')}) from crm.opd_visit v where v.id = ${VISIT};`,
      card(`jsonb_build_object('appointment_id', ${kept('a')})`), `select v.status, (select a.status from crm.appointment a where a.id = ${kept('a')}) from crm.opd_visit v where v.id = ${VISIT};`);
    expect(out).toEqual(['waiting|Knee pain|arrived', 'cancelled|booked', 'waiting|arrived']);
  });
  it('does not leave the patient with the wrong doctor', () => {
    const walk = [...BOOKED, as('91'), card(`jsonb_build_object('centre_id', '${SHILAJ}', 'person_id', ${kept('p')}, 'consultant_id', ${kept('d')})`)];
    expect(tx(...walk, as('92'), `select 'own', count(*) from crm.person where id = ${kept('p')} and crm_private.is_own_patient(${kept('p')});`)).toEqual(['own|1']);
    expect(tx(...walk, `select crm.check_in_undo(${VISIT});`, as('92'), `set local role authenticated;`, `select 'own', count(*) from crm.person where id = ${kept('p')};`, `select 'chart', crm.chart(${kept('p')}) is null;`)).toEqual(['own|0', 'chart|t']);
  });
  it('does not take back a visit the doctor has begun, or one of another day; the same day it can, also an hour later', () => {
    const start = [...BOOKED, as('91'), card(`jsonb_build_object('appointment_id', ${kept('a')})`)];
    expect(refused(...start, `update crm.opd_visit set status = 'in_consult', called_at = now() where id = ${VISIT};`, `select crm.check_in_undo(${VISIT});`)).toBe('The doctor has already seen this patient');
    expect(refused(...start, `update crm.opd_visit set arrived_at = now() - interval '1 hour' where id = ${VISIT};`, `select crm.check_in_undo(${VISIT});`)).toBe('nothing was refused');
    expect(refused(...start, `update crm.opd_visit set visit_date = visit_date - 1, token_no = 900, arrived_at = now() - interval '1 day' where id = ${VISIT};`, `select crm.check_in_undo(${VISIT});`)).toBe('It is too late to take that back');
  });
  it('tells the front desk which desk wants to speak to the patient, and never why', () => {
    const out = tx(keep('p', `select k.person_id from crm.task k join crm.task_type tt on tt.id = k.task_type_id where tt.code = 'CASE_FOLLOW_UP' and k.status = 'open' and k.deleted_at is null and k.centre_id = '${SHILAJ}' and k.due_at < now() + interval '5 days' limit 1`),
      as('91'), `select c ->> 'desk', (select string_agg(x, ',' order by x) from jsonb_object_keys(c) x) from jsonb_array_elements(crm.check_in_person(${kept('p')}, '${SHILAJ}') -> 'calls') c where c ->> 'desk' = 'Counsellor';`);
    expect(out).toEqual(['Counsellor|desk,staff']);
  });
  it('gives one token for each doctor and day', () => {
    const again = `select crm.check_in(jsonb_build_object('centre_id', '${SHILAJ}', 'person_id', ${kept('p')}, 'consultant_id', ${kept('d')}));`;
    expect(refused(...BOOKED, as('91'), again, again)).toBe('This patient is already checked in for this doctor today');
  });
});

describe.skipIf(!DB)('a patient who is in the hospital now', () => {
  const COUNSELLOR = `(select id from crm.role where code = 'counsellor')`;
  /** A surgery patient the counsellor wants to call in the next days, who is not in the house, and a doctor. */
  const start = [keep('k', `select k.id from crm.task k join crm.task_type tt on tt.id = k.task_type_id where tt.code = 'CASE_FOLLOW_UP' and k.status = 'open' and k.deleted_at is null and k.centre_id = '${SHILAJ}'
      and not exists (select 1 from crm.opd_visit v where v.person_id = k.person_id and v.visit_date = ${DAY}) and not exists (select 1 from crm.admission a where a.person_id = k.person_id and a.status = 'admitted') and not exists (select 1 from crm.task o where o.person_id = k.person_id and o.id <> k.id and o.status = 'open' and o.deleted_at is null) order by k.due_at desc limit 1`),
    keep('p', `select person_id from crm.task where id = ${kept('k')}`), `update crm.task set due_at = now() + interval '2 days' where id = ${kept('k')};`, `select crm_private.line_refresh_people(array[${kept('p')}]) is null;`, keep('d', `select consultant_id from crm.consultant_session where centre_id = '${SHILAJ}' and active and deleted_at is null limit 1`)];
  const arrives = [as('91'), `select crm.check_in(jsonb_build_object('centre_id', '${SHILAJ}', 'person_id', ${kept('p')}, 'consultant_id', ${kept('d')})) is null;`];
  const list = (more = '') => `crm.queue(jsonb_build_object('stop', 'mine', 'role', ${COUNSELLOR}, 'size', 50${more}))`; const mine = `(select count(*) from jsonb_array_elements(${list()} -> 'here') h where h ->> 'pid' = ${kept('p')}::text)`;
  it('comes up at the desk that wants to call, with the place, and first in the list of the stop', () => {
    const before = tx(...start, as('64'), `select ${mine};`); expect(before).toEqual(['0']);
    const out = tx(...start, ...arrives, as('64'), `select ${mine}, (${list()} -> 'views' ->> 'here')::int = jsonb_array_length(${list()} -> 'here'), (crm.pulse(${COUNSELLOR}, null) -> 'mine' ->> 'here')::int = jsonb_array_length(${list()} -> 'here');`,
      `select r -> 'here' ->> 'place', r -> 'here' ->> 'spot' ~ '^[0-9]+$' from jsonb_array_elements(crm.queue(jsonb_build_object('stop', 'surgery', 'size', 10)) -> 'rows') r where r ->> 'pid' = ${kept('p')}::text;`,
      `select jsonb_array_length(${list(`, 'view', 'here'`)} -> 'rows') > 0;`);
    expect(out).toEqual(['1|t|t', 'opd|t']); // the last line is only "t", which tx() leaves out
  });
  it('is left alone once the desk has spoken to the patient', () => {
    const out = tx(...start, ...arrives, as('64'), `select crm_private.finish_task(${kept('k')}, 'done', 'Still thinking', 'screen', null, null) is null;`,
      `select crm_private.new_task('CASE_FOLLOW_UP', '${SHILAJ}', ${kept('p')}, 'admission_case', (select subject_id from crm.task where id = ${kept('k')}), 'Call again', ${COUNSELLOR}, null, 3 * 24 * 60) is null;`,
      `select 'here', ${mine};`, as('91'), `select 'desk', jsonb_array_length(crm.check_in_person(${kept('p')}, '${SHILAJ}') -> 'calls') >= 0, (select coalesce((v ->> 'call')::boolean, false) from jsonb_array_elements(crm.opd_flow('${SHILAJ}') -> 'doctors') d, jsonb_array_elements(d -> 'visits') v where v ->> 'pid' = ${kept('p')}::text);`);
    expect(out).toEqual(['here|0', 'desk|t|f']);
  });
  it('gives no advice about calling somebody who is in the house', () => {
    const advice = `select 'advice', count(r ->> 'advice') from jsonb_array_elements(crm.side('task', ${kept('k')}) -> 'row' -> 'reasons') r join crm.risk_rule u on u.code = r ->> 'code' and u.for_callers;`;
    const out = tx(...start, ...arrives, as('64'), advice, `select 'place', crm.side('task', ${kept('k')}) -> 'person' -> 'here' ->> 'place';`); expect(out).toEqual(['advice|0', 'place|opd']);
  });
});

describe.skipIf(!DB)('when a patient leaves', () => {
  /** A patient in bed at Shilaj who is not going home yet and has no operation, and one booked for tomorrow. */
  const inBed = [keep('a', `select a.id from crm.admission a where a.centre_id = '${SHILAJ}' and a.status = 'admitted' and a.deleted_at is null and a.consultant_id is not null
      and not exists (select 1 from crm.ot_booking o where o.admission_id = a.id and o.deleted_at is null) and not exists (select 1 from crm.discharge_case d where d.admission_id = a.id and d.status <> 'planned') order by a.id limit 1`),
    `insert into crm.ot_booking (centre_id, theatre_id, person_id, admission_id, admission_case_id, consultant_id, procedure_text, slot_start, duration_minutes, slot_end) select a.centre_id, (select id from crm.theatre where centre_id = a.centre_id and active and deleted_at is null limit 1), a.person_id, a.id, a.admission_case_id, a.consultant_id, 'Test operation', now() + interval '20 hours', 60, now() + interval '21 hours' from crm.admission a where a.id = ${kept('a')};`];
  const PERSON = `(select person_id from crm.admission where id = ${kept('a')})`; const CASE = `(select id from crm.discharge_case where admission_id = ${kept('a')} and deleted_at is null)`;
  const leave = (type: string) => [`select crm.discharge_mark_fit(${kept('a')}, '${type}') is null;`, ...[1, 2, 3, 4].map(() => `select bool_and(crm.discharge_step_set(s.id, 'skipped', 'Test') is null) from crm.discharge_step s where s.discharge_case_id = ${CASE} and s.status = 'pending' and s.deleted_at is null;`), `select crm.discharge_complete(${CASE}) is null;`];
  const order = (name: string, status: string) => `insert into crm.care_order (centre_id, person_id, admission_id, consultant_id, order_kind, test_name, urgency, status, started_at) select centre_id, person_id, id, consultant_id, 'lab', '${name}', 'routine', '${status}', now() from crm.admission where id = ${kept('a')};`;
  const ORDER = (name: string) => `(select id from crm.care_order where test_name = '${name}' and admission_id = ${kept('a')})`;

  it('gives an operation that was not done back to the counsellor, and frees the theatre', () => {
    expect(tx(...inBed, order('Test not done', 'ordered'), as('90'), ...leave('routine'),
      `select 'theatre ' || string_agg(distinct o.status || ' ' || r.code, ', ') from crm.ot_booking o join crm.ot_reason r on r.id = o.cancel_reason_id where o.admission_id = ${kept('a')};`,
      `select 'case ' || (n.closed_at is null)::text || ' ' || (n.consultant_id = a.consultant_id)::text || ' ' || (n.procedure_text is not distinct from coalesce(nullif(k.procedure_text, ''), n.procedure_text))::text from crm.admission_case n join crm.admission a on a.id = n.from_admission_id left join crm.admission_case k on k.id = a.admission_case_id where a.id = ${kept('a')};`,
      `select 'work ' || r.code from crm.task t join crm.admission_case n on n.id = t.subject_id and n.from_admission_id = ${kept('a')} join crm.role r on r.id = t.owner_role_id where t.status = 'open' and t.title like 'Went home before the operation%';`,
      `select 'test ' || status || ' ' || coalesce(planned_on::text, 'no day') from crm.care_order where id = ${ORDER('Test not done')};`)).toEqual(['theatre cancelled WENT_HOME', 'case true true true', 'work counsellor', 'test advised no day']);
  });
  it('asks for no new date when the patient goes to another hospital', () => {
    expect(tx(...inBed, as('90'), ...leave('referred_out'), `select 'cases ' || count(*) from crm.admission_case where from_admission_id = ${kept('a')};`, `select 'theatre ' || string_agg(distinct status, ',') from crm.ot_booking where admission_id = ${kept('a')};`)).toEqual(['cases 0', 'theatre cancelled']);
  });
  it('calls nobody fit to go home who leaves against the doctor’s advice, neither to the family nor on the timeline', () => {
    const marked = (type: string) => tx(...inBed, `insert into crm.family_contact (centre_id, admission_id, person_id, name, relation, mobile, language) select centre_id, id, person_id, 'Test', 'son', '+919000001235', 'gu' from crm.admission where id = ${kept('a')};`, as('90'), `select crm.discharge_mark_fit(${kept('a')}, '${type}') is null;`, 'reset role;',
      `select 'told ' || coalesce(string_agg(kind, ','), 'nothing') from crm.family_update where admission_id = ${kept('a')} and created_at >= now();`, `select 'line ' || string_agg(x ->> 'kind', ',') from jsonb_array_elements(crm_private.stay_log((select a from crm.admission a where a.id = ${kept('a')}))) x where x ->> 'kind' in ('fit', 'fit_travel', 'leaves_against');`);
    expect(marked('routine')).toEqual(['told fit_to_go', 'line fit']); expect(marked('against_advice')).toEqual(['told nothing', 'line leaves_against']); expect(marked('referred_out')).toEqual(['told nothing', 'line fit_travel']);
  });
  it('calls, books and writes to nobody after a death, until a manager puts it right', () => {
    const VISIT = (h: number) => `insert into crm.appointment (centre_id, person_id, consultant_id, appointment_type_id, slot_start, slot_end, status) select centre_id, person_id, consultant_id, (select id from crm.appointment_type limit 1), now() + interval '${h} hours', now() + interval '${h} hours 15 minutes', 'booked' from crm.admission where id = ${kept('a')};`;
    const dies = [...inBed, VISIT(200), `insert into crm.family_contact (centre_id, admission_id, person_id, name, relation, mobile, language) select centre_id, id, person_id, 'Test', 'son', '+919000001235', 'gu' from crm.admission where id = ${kept('a')};`, as('90'), `select crm.discharge_mark_fit(${kept('a')}, 'death') is null;`];
    expect(tx(...dies, `select 'visits ' || count(*) from crm.appointment where person_id = ${PERSON} and status = 'booked';`, `select 'operations ' || count(*) from crm.ot_booking where person_id = ${PERSON} and status = 'booked' and deleted_at is null;`,
      `select 'calls ' || count(*) from crm.task t join crm.task_type y on y.id = t.task_type_id where t.person_id = ${PERSON} and t.status = 'open' and y.stops_at_death;`, `select 'told the family ' || count(*) from crm.family_update where admission_id = ${kept('a')} and created_at >= now();`,
      `select 'new call ' || coalesce(crm_private.new_task('FOLLOWUP_UNREACHED', '${SHILAJ}', ${PERSON}, 'followup', gen_random_uuid())::text, 'none');`)).toEqual(['visits 0', 'operations 0', 'calls 0', 'told the family 0', 'new call none']);
    expect(refused(...dies, VISIT(300))).toMatch(/written down as having died/);
    expect(refused(...dies, as('69'), `select crm.person_alive(${PERSON});`)).toMatch(/Only a manager/);
    expect(tx(...dies, as('93'), `select crm.person_alive(${PERSON}) is null;`, `select coalesce(died_on::text, 'alive') from crm.person where id = ${PERSON};`, `select status || ' ' || discharge_type from crm.discharge_case where id = ${CASE};`, VISIT(300), `select 'booked ' || count(*) from crm.appointment where person_id = ${PERSON} and status = 'booked';`)).toEqual(['alive', 'planned routine', 'booked 1']);
  });
  it('asks the family for no mark after a death: the page for it stops, and the desk is sent to the grievance register (0202)', () => {
    const LINK = (purpose: string) => `insert into crm.patient_link (centre_id, person_id, admission_id, purpose, moment, token_hash, expires_at) select centre_id, person_id, id, '${purpose}', ${purpose === 'survey' ? "'day30'" : 'null'}, md5(random()::text), now() + interval '9 days' from crm.admission where id = ${kept('a')};`;
    const dies = [...inBed, LINK('survey'), LINK('bedside'), as('90'), `select crm.discharge_mark_fit(${kept('a')}, 'death') is null;`];
    expect(tx(...dies, `select purpose || ' ' || case when revoked_at is null then 'open' else 'stopped' end from crm.patient_link where admission_id = ${kept('a')} and created_at >= now() order by purpose;`,
      `select 'page ' || (crm.stay_links_page(${kept('a')}) ->> 'died');`)).toEqual(['bedside open', 'survey stopped', 'page true']);
    expect(refused(...dies, `select crm.survey_record(jsonb_build_object('admission_id', ${kept('a')}, 'score', 2));`)).toMatch(/write it down as a grievance/);
    expect(refused(...dies, `select crm.patient_link_issue(${kept('a')}, 'survey', 'discharge');`)).toMatch(/write it down as a grievance/);
  });
  it('makes one task for each critical report and closes it when the doctor has seen that report', () => {
    const CRITICAL = `select 'open ' || count(*) from crm.task t join crm.task_type y on y.id = t.task_type_id where y.code = 'CRITICAL_RESULT' and t.subject_id = ${kept('a')} and t.status = 'open';`;
    expect(tx(...inBed, `update crm.task set status = 'cancelled' where subject_id = ${kept('a')} and subject_type = 'critical_result';`, order('Test one', 'taken'), order('Test two', 'taken'), as('60'),
      `select crm.order_step(${ORDER('Test one')}, 'reported', true) is null;`, `select crm.order_step(${ORDER('Test two')}, 'reported', true) is null;`, CRITICAL, `select crm.order_see(${ORDER('Test one')}, 'fine', null) is null;`, CRITICAL,
      `select 'still open: ' || t.title from crm.task t join crm.task_type y on y.id = t.task_type_id where y.code = 'CRITICAL_RESULT' and t.subject_id = ${kept('a')} and t.status = 'open';`)).toEqual(['open 2', 'open 1', expect.stringContaining('Critical result (Test two)')]);
  });
});

describe.skipIf(!DB)('the page of one operation', () => {
  it('shows the theatre desk what to prepare, and not what was said or what it costs', () => {
    const [papers, reasons, cost, talks] = tx(keep('c', `select i.admission_case_id from crm.checklist_instance i join crm.checklist_item ci on ci.checklist_instance_id = i.id join crm.admission_case c on c.id = i.admission_case_id where c.centre_id = '${SHILAJ}' and c.closed_at is null and c.deleted_at is null and i.deleted_at is null
        and exists (select 1 from crm.estimate e where e.admission_case_id = c.id) and exists (select 1 from crm.case_contact x where x.admission_case_id = c.id) group by 1 order by count(*) desc limit 1`), as('70'),
      keep('p', `crm.case_page(${kept('c')})`), `select 'papers ' || (jsonb_array_length(current_setting('t.p')::jsonb -> 'items') > 0)::text;`, `select 'reasons ' || coalesce(jsonb_array_length(current_setting('t.p')::jsonb -> 'row' -> 'reasons'), 0);`,
      `select 'cost ' || (current_setting('t.p')::jsonb::text ~ '_paise": [1-9]')::text;`, `select 'talks ' || count(*) from jsonb_array_elements(current_setting('t.p')::jsonb -> 'log') l where l ->> 'kind' in ('counselling', 'follow_up', 'consultant_callback');`);
    expect([papers, reasons, cost, talks]).toEqual(['papers true', 'reasons 0', 'cost false', 'talks 0']);
  });
  const CASE_WITH = (more: string) => `select c.id from crm.admission_case c where c.centre_id = '${SHILAJ}' and c.closed_at is null and c.deleted_at is null and ${more} order by c.advised_at desc limit 1`;
  it('shows the billing desk the cost and the approval, and not what was said', () => {
    const out = tx(keep('c', CASE_WITH(`exists (select 1 from crm.insurance_request q where q.admission_case_id = c.id and q.requested_paise > 0 and q.deleted_at is null) and exists (select 1 from crm.case_contact x where x.admission_case_id = c.id) and not exists (select 1 from crm.admission a where a.admission_case_id = c.id)`)), as('61'), keep('p', `crm.case_page(${kept('c')})`),
      `select 'asked ' || ((current_setting('t.p')::jsonb -> 'insurance' -> 0 ->> 'asked')::bigint > 0);`, `select 'can work ' || (current_setting('t.p')::jsonb -> 'insurance' -> 0 ->> 'can');`,
      `select 'talks ' || jsonb_array_length(current_setting('t.p')::jsonb -> 'talks') || ', reasons ' || coalesce(jsonb_array_length(current_setting('t.p')::jsonb -> 'row' -> 'reasons'), 0);`);
    expect(out).toEqual(['asked true', 'can work false', 'talks 0, reasons 0']);
  });
  it('opens for the surgeon of the booking when another doctor advised it, and for no other doctor', () => {
    const other = keep('c', CASE_WITH(`c.consultant_id is not null and c.consultant_id <> (select k.id from crm.consultant k join crm.staff s on s.id = k.staff_id where s.mobile = '+919000000092') and not exists (select 1 from crm.ot_booking o where o.admission_case_id = c.id) and c.procedure_text is not null`));
    expect(tx(other, as('92'), `select 'closed ' || (crm.case_page(${kept('c')}) is null);`)).toEqual(['closed true']);
    expect(tx(other, BOOKING(`now() + interval '3 days'`), `update crm.ot_booking set consultant_id = (select k.id from crm.consultant k join crm.staff s on s.id = k.staff_id where s.mobile = '+919000000092') where admission_case_id = ${kept('c')};`, as('92'),
      `select 'surgeon ' || (crm.case_page(${kept('c')}) -> 'op' ->> 'surgeon');`)).toEqual([expect.stringContaining('Arjun Mehta')]);
  });
  it('gives the room desk the patients who come in without a bed', () => {
    expect(Number(tx(as('73'), `select jsonb_array_length(crm.surgery_needs('bed', '${SHILAJ}'));`)[0])).toBeGreaterThan(0);
  });
});
