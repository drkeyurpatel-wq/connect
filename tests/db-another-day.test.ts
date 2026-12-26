/**
 * A patient who comes on another day than the booked one (0197): the booking becomes this visit. Nobody is called for it any more, nobody is counted as "did not come", and the doctor's old time is free again.
 * Needs the test copy with practice data (docs/LOCAL_TEST_COPY.md); skipped without it. Every try is taken back.
 */
import { execFileSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';

const DB = process.env.TEST_DB ?? ''; const SHILAJ = 'a7a61b81-4fb0-433b-a3d9-7b892ef5a5ea';
const run = (sql: string): string => { try { return execFileSync('psql', [DB, '-At', '-v', 'ON_ERROR_STOP=1', '-q', '-c', sql], { stdio: ['ignore', 'pipe', 'pipe'] }).toString().trim(); } catch (e) { return `ERROR ${(e as { stderr: Buffer }).stderr.toString().trim()}`; } };
const as = (last2: string) => `reset role; select set_config('request.jwt.claims', json_build_object('sub', auth_user_id, 'role', 'authenticated')::text, true) is not null from crm.staff where mobile = '+9190000000${last2}'; set local role authenticated;`;
const tx = (...sql: string[]) => run(`begin; ${sql.join(' ')} rollback;`).split('\n').filter((x) => x !== 't' && x !== 'f' && x !== '');

/** Two patients of Shilaj without a booking or a visit of today, two doctors, and a time of the first doctor two days from now that is free. */
const START = `create temporary table t_w as select (select c.id from crm.consultant c join crm.staff s on s.id = c.staff_id where s.mobile = '+919000000092') as doc,
    (select c.id from crm.consultant c where c.centre_id = '${SHILAJ}' and c.active and c.deleted_at is null and c.staff_id is distinct from (select id from crm.staff where mobile = '+919000000092') order by c.full_name limit 1) as doc2,
    p.ids[1] as pid, p.ids[2] as pid2, null::uuid as ap, null::uuid as visit, (((crm_private.today_ist() + 2)::text || ' 11:00')::timestamp at time zone 'Asia/Kolkata') as slot
  from (select array_agg(x.id order by x.id) as ids from (select p.id from crm.person p where p.centre_id = '${SHILAJ}' and p.deleted_at is null and p.merged_into_id is null and p.died_on is null
    and not exists (select 1 from crm.appointment a where a.person_id = p.id and a.status = 'booked') and not exists (select 1 from crm.opd_visit v where v.person_id = p.id and v.visit_date >= crm_private.today_ist() - 1)
    and not exists (select 1 from crm.followup_task f where f.person_id = p.id and f.status = 'due') order by p.id limit 2) x) p; grant all on t_w to authenticated;`;
const BOOK = `${as('95')} update t_w set ap = crm.appointment_book(pid, null, doc, '${SHILAJ}', slot, null, null); reset role;`;
const checkIn = (more: string) => `${as('91')} update t_w set visit = (crm.check_in(jsonb_build_object('centre_id', '${SHILAJ}', 'person_id', pid, 'consultant_id', doc) || ${more}) ->> 'visit')::uuid; reset role;`;
const booking = `select concat_ws(' | ', 'booking', a.status, (a.slot_start at time zone 'Asia/Kolkata')::date - crm_private.today_ist(), a.slot_start = t.slot, a.consultant_id = t.doc) from crm.appointment a, t_w t where a.id = t.ap;`;
const visit = `select concat_ws(' | ', 'visit', v.status, v.appointment_id is not distinct from t.ap, v.is_walk_in, v.consultant_id = t.doc) from crm.opd_visit v, t_w t where v.id = t.visit;`;
const EARLY = `(select jsonb_build_object('instead_of', ap) from t_w)`;

describe.skipIf(!DB)('a patient who is booked for another day and comes today', () => {
  it('keeps the booking open when nobody says that it is this visit', () => {
    expect(tx(START, BOOK, checkIn(`'{}'::jsonb`), booking, visit)).toEqual(['booking | booked | 2 | t | t', 'visit | waiting | f | t | t']);
  });
  it('the booking becomes this visit: it moves to now, its messages stop, and the call to confirm it is done', () => {
    const call = `select 'call ' || (crm_private.new_task('APPT_CONFIRM', '${SHILAJ}', pid, 'appointment', ap, 'Confirm the appointment', null, null, null) is not null) from t_w;`;
    const after = `select 'call ' || k.status from crm.task k join crm.task_type tt on tt.id = k.task_type_id, t_w t where tt.code = 'APPT_CONFIRM' and k.subject_id = t.ap;`; const waiting = `select 'messages ' || count(*) from crm.notification n, t_w t where n.payload ->> 'appointment_id' = t.ap::text and n.status = 'queued';`;
    const free = `select 'free ' || (crm_private.appointment_check_slot(doc, '${SHILAJ}', slot) is not null) from t_w;`;
    const out = tx(START, BOOK, call, waiting, checkIn(EARLY), booking, visit, after, waiting, free);
    expect(out[0]).toBe('call true'); expect(Number(out[1].split(' ')[1])).toBeGreaterThan(0); expect(out.slice(2)).toEqual(['booking | arrived | 0 | f | t', 'visit | waiting | t | f | t', 'call done', 'messages 0', 'free true']);
  });
  it('the history says from when it was moved', () => {
    expect(tx(START, BOOK, checkIn(EARLY), `select 'moved ' || ((e.payload ->> 'from_slot_start')::timestamptz = t.slot) || ' ' || ((e.payload ->> 'to_slot_start')::timestamptz <= clock_timestamp()) from crm.event e, t_w t where e.name = 'appointment.rescheduled' and e.subject_id = t.ap;`)).toEqual(['moved true true']);
  });
  it('another doctor can see the patient instead', () => {
    expect(tx(START, BOOK, checkIn(`${EARLY} || (select jsonb_build_object('consultant_id', doc2) from t_w)`), booking, visit)).toEqual(['booking | arrived | 0 | f | f', 'visit | waiting | t | f | f']);
  });
  it('a return visit the doctor asked for counts as come', () => {
    const due = `insert into crm.followup_task (centre_id, person_id, step_code, title, day_offset, owner_role_id, kind, due_on, status, appointment_id, consultant_id, visit_on) select '${SHILAJ}', pid, 'RETURN_VISIT', 'Return visit', 0, (select id from crm.role where code = 'front_desk'), 'visit', crm_private.today_ist() + 2, 'due', ap, doc, crm_private.today_ist() + 2 from t_w;`;
    expect(tx(START, BOOK, due, checkIn(EARLY), `select 'return ' || f.status from crm.followup_task f, t_w t where f.person_id = t.pid and f.appointment_id = t.ap;`)).toEqual(['return done']);
  });
  it('taken back, the booking stands at its old time with its old doctor, and its messages wait again', () => {
    const waiting = `select 'messages ' || count(*) from crm.notification n, t_w t where n.payload ->> 'appointment_id' = t.ap::text and n.status = 'queued' and n.next_attempt_at > now();`;
    const out = tx(START, BOOK, waiting, checkIn(`${EARLY} || (select jsonb_build_object('consultant_id', doc2) from t_w)`), `${as('91')} select crm.check_in_undo(visit) from t_w; reset role;`, booking, waiting);
    expect(out[1]).toBe('booking | booked | 2 | t | t'); expect(out[2]).toBe(out[0]);
  });
  it('the booking of somebody else, a cancelled one, and one of another hospital are refused', () => {
    expect(tx(START, BOOK, checkIn(`${EARLY} || (select jsonb_build_object('person_id', pid2) from t_w)`)).join()).toMatch(/belongs to another patient/);
    expect(tx(START, BOOK, `update crm.appointment set status = 'cancelled' where id = (select ap from t_w);`, checkIn(EARLY)).join()).toMatch(/already checked in, cancelled or closed/);
    expect(tx(START, BOOK, `update crm.appointment set centre_id = 'a407f740-eee1-4928-a7fa-33d5f66ba3e5' where id = (select ap from t_w);`, checkIn(EARLY)).join()).toMatch(/at another hospital/);
  });
  it('a desk that may not check in cannot do it this way either', () => { expect(tx(START, BOOK, checkIn(EARLY).replace(as('91'), as('95'))).join()).toMatch(/not allowed/); });
});

describe.skipIf(!DB)('a patient who comes twice on one day (0201)', () => {
  const list = `select 'last ' || coalesce((select ((x ->> 'last_on')::date - crm_private.today_ist())::text from jsonb_array_elements(crm_private.doctor_day() -> 'opd') x where x ->> 'person_id' = (select pid::text from t_w) order by (x ->> 'since') desc limit 1), 'none');`;
  const doctor = as('92').replace(' set local role authenticated;', ''); const FIRST = `update crm.opd_visit set status = 'left', left_at = now() - interval '1 hour', arrived_at = now() - interval '3 hours' where id = (select visit from t_w);`;
  const NEW = `update t_w set pid = (select p.id from crm.person p where p.centre_id = '${SHILAJ}' and p.deleted_at is null and p.merged_into_id is null and p.died_on is null and not exists (select 1 from crm.opd_visit v where v.person_id = p.id) and not exists (select 1 from crm.appointment a where a.person_id = p.id) order by p.id limit 1);`;
  it('is new the first time, and was here today the second time', () => {
    expect(tx(START, NEW, checkIn(`'{}'::jsonb`), doctor, list)).toEqual(['last none']);
    expect(tx(START, NEW, checkIn(`'{}'::jsonb`), FIRST, checkIn(`'{}'::jsonb`), doctor, list)).toEqual(['last 0']);
  });
});
