/**
 * An emergency that is on its way: announced on the phone, seen by the hospital at once, called back when it does not come.
 * Needs the test copy with practice data (docs/LOCAL_TEST_COPY.md); skipped without it. Every try is taken back.
 */
import { execFileSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';

const DB = process.env.TEST_DB ?? ''; const SHILAJ = 'a7a61b81-4fb0-433b-a3d9-7b892ef5a5ea'; const VASTRAL = 'a407f740-eee1-4928-a7fa-33d5f66ba3e5';
const run = (sql: string): string => { try { return execFileSync('psql', [DB, '-At', '-v', 'ON_ERROR_STOP=1', '-q', '-c', sql], { stdio: ['ignore', 'pipe', 'pipe'] }).toString().trim(); } catch (e) { return `ERROR ${(e as { stderr: Buffer }).stderr.toString()}`; } };
const as = (last2: string) => `select set_config('request.jwt.claims', json_build_object('sub', auth_user_id, 'role', 'authenticated')::text, true) is not null from crm.staff where mobile = '+9190000000${last2}';`;
const tx = (...sql: string[]) => run(`begin; ${sql.join(' ')} rollback;`).split('\n').filter((x) => x !== 't' && x !== 'f' && x !== '');

/** A caller whose enquiry is open: the call centre has just written it down. */
const CALLER = `${as('95')} create temporary table t_e as select (r ->> 'person_id')::uuid as person, (r ->> 'lead_id')::uuid as lead, null::uuid as id from (select crm.enquiry_take(jsonb_build_object('full_name', 'Zz Emergency Test', 'mobile', '9000022233', 'centre_id', '${SHILAJ}', 'source_code', 'INBOUND_CALL', 'kind', 'call', 'concern', 'Chest pain since morning')) r) x;`;
const COMES = (extra = '') => `update t_e set id = crm.emergency_announce(jsonb_build_object('person_id', person, 'lead_id', lead, 'centre_id', '${SHILAJ}', 'what', 'Chest pain since morning', 'minutes', 30, 'came_by', 'ambulance')${extra ? ` || '${extra}'::jsonb` : ''});`;
const LINE = `select crm_private.line_refresh(array[person]) is null from t_e;`;
const state = `select e.status || '|' || coalesce(e.came_by, '-') || '|' || e.what || '|' || round(extract(epoch from e.expected_at - now()) / 60) from crm.emergency_coming e where e.id = (select id from t_e);`;
const tasks = `select coalesce(string_agg(tt.code || ' ' || k.status, ', ' order by k.created_at, tt.code), 'none') from crm.task k join crm.task_type tt on tt.id = k.task_type_id and tt.code like 'EMERGENCY%' where k.person_id = (select person from t_e);`;
const onLine = `select coalesce(string_agg(l.kind || ' ' || l.stop || ' ' || l.stage, ', ' order by l.kind), 'nothing') from crm.line_row l where l.person_id = (select person from t_e) and l.open;`;
const task = (code: string) => `(select k.id from crm.task k join crm.task_type tt on tt.id = k.task_type_id where tt.code = '${code}' and k.person_id = (select person from t_e) and k.status = 'open' limit 1)`;
const BED = `(select id from crm.bed where centre_id = '${SHILAJ}' and status = 'ready' and active and deleted_at is null order by id limit 1)`; const DOC = `(select id from crm.consultant where centre_id = '${SHILAJ}' and active and deleted_at is null order by id limit 1)`;

describe.skipIf(!DB)('an emergency is announced', () => {
  it('the hospital has it at once: a task for the admission desk, first in "Coming in", and the enquiry waits behind it', () => {
    expect(tx(CALLER, COMES(), LINE, state, tasks, onLine,
      `select r.code || '|' || k.title || '|' || round(extract(epoch from k.due_at - now()) / 60) from crm.task k join crm.role r on r.id = k.owner_role_id where k.id = ${task('EMERGENCY_COMING')};`,
      as('96'), `select (count(*) filter (where z ->> 'name' = 'Zz Emergency Test' and z ->> 'stage' = 'coming') = 1 and min(n) filter (where z ->> 'stage' <> 'coming') > max(n) filter (where z ->> 'stage' = 'coming'))::text from jsonb_array_elements((select crm.queue(jsonb_build_object('stop', 'arrivals', 'centre', '${SHILAJ}', 'sort', 'flow', 'size', 100)) -> 'rows')) with ordinality x(z, n);`))
      .toEqual(['coming|ambulance|Chest pain since morning|30', 'EMERGENCY_COMING open', 'emergency bed coming', 'admission_desk|Emergency on the way: Chest pain since morning|45', 'true']);
  });
  it('of several with the same risk the one who arrives first stands first (0203)', () => {
    const FOUR = `create temporary table t_m as select id, n, (array[34, 6, 20, 12])[n] as minutes from (select id, row_number() over (order by id)::int as n from (select p.id from crm.person p where p.centre_id = '${SHILAJ}' and p.health1_id like 'H1-9%' and p.deleted_at is null and p.died_on is null and p.merged_into_id is null
      and not exists (select 1 from crm.admission a where a.person_id = p.id and a.status in ('arrived', 'admitted')) and not exists (select 1 from crm.task k where k.person_id = p.id and k.status = 'open') and not exists (select 1 from crm.line_row l where l.person_id = p.id and l.open) order by p.id limit 4) x) y;`;
    const out = tx(FOUR, as('95'), `select crm.emergency_announce(jsonb_build_object('person_id', id, 'centre_id', '${SHILAJ}', 'what', 'Chest pain', 'minutes', minutes, 'came_by', 'own')) is not null from t_m;`, `select crm_private.line_refresh((select array_agg(id) from t_m)) is null;`, as('96'),
      `select 'minutes ' || string_agg(m.minutes::text, ',' order by x.n) from jsonb_array_elements(crm.queue(jsonb_build_object('stop', 'mine', 'role', (select id from crm.role where code = 'admission_desk'), 'size', 50)) -> 'rows') with ordinality x(r, n) join t_m m on m.id = (x.r ->> 'pid')::uuid;`);
    expect(out[out.length - 1]).toBe('minutes 6,12,20,34');
  });
  it('announced again, the new time and the new words count, and it stays one patient', () => {
    expect(tx(CALLER, COMES(), COMES('{"minutes": 90, "what": "Chest pain, sweating"}'), state, tasks, `select count(*) from crm.emergency_coming where person_id = (select person from t_e);`)).toEqual(['coming|ambulance|Chest pain, sweating|90', 'EMERGENCY_COMING open', '1']);
  });
  it('for another of our hospitals, the first one stops waiting', () => {
    const cmd = `create temporary table t_f as select id from t_e;`;
    expect(tx(CALLER, COMES(), cmd, as('94'), COMES(`{"centre_id": "${VASTRAL}"}`), `select string_agg(e.status || ' ' || (e.centre_id = '${VASTRAL}'), ', ' order by e.created_at, e.status desc) from crm.emergency_coming e where e.person_id = (select person from t_e);`, tasks)[0].split(', ').sort()).toEqual(['cancelled false', 'coming true']);
  });
  it('is refused without words, without a time, for somebody who died or is in a bed, and at a hospital the desk does not work for', () => {
    expect(tx(CALLER, COMES('{"what": " "}'))[0]).toContain('Write what happened'); expect(tx(CALLER, COMES('{"minutes": 5000}'))[0]).toContain('in how many minutes'); expect(tx(CALLER, COMES('{"came_by": "helicopter"}'))[0]).toContain('Pick how the patient comes');
    expect(tx(CALLER, `update crm.person set died_on = current_date where id = (select person from t_e);`, COMES())[0]).toContain('recorded as died');
    expect(tx(CALLER, as('95'), `select crm.emergency_announce(jsonb_build_object('person_id', (select person_id from crm.admission where status = 'admitted' and deleted_at is null and centre_id = '${SHILAJ}' limit 1), 'centre_id', '${SHILAJ}', 'what', 'Fever', 'minutes', 10));`)[0]).toContain('in the hospital already');
    expect(tx(CALLER, COMES(`{"centre_id": "${VASTRAL}"}`))[0]).toContain('not allowed'); expect(tx(CALLER, as('72'), COMES())[0]).toContain('not allowed'); expect(tx(CALLER, as('74'), COMES())[0]).toContain('not allowed');
  });
});

describe.skipIf(!DB)('and it comes to an end', () => {
  it('a bed for the patient ends it by itself, and how the patient came stays with the stay', () => {
    expect(tx(CALLER, COMES(), as('96'), `select crm.admission_direct(jsonb_build_object('centre_id', '${SHILAJ}', 'person_id', person, 'consultant_id', ${DOC}, 'bed_id', ${BED}, 'admission_type', 'emergency', 'what', 'Chest pain')) is null from t_e;`, tasks,
      `select e.status || '|' || a.came_by || '|' || a.status from crm.emergency_coming e join crm.admission a on a.id = e.admission_id where e.id = (select id from t_e);`, LINE, onLine)).toEqual(['EMERGENCY_COMING done', 'arrived|ambulance|admitted', 'stay bed to_ward']);
  });
  it('so does a token in the OPD', () => {
    expect(tx(CALLER, COMES(), as('91'), `select crm.check_in(jsonb_build_object('person_id', person, 'centre_id', '${SHILAJ}', 'consultant_id', ${DOC})) is null from t_e;`, tasks, `select status || '|' || (opd_visit_id is not null) from crm.emergency_coming where id = (select id from t_e);`)).toEqual(['EMERGENCY_COMING done', 'arrived|true']);
  });
  it('"Came, no bed needed" wants a word on what was done', () => {
    expect(tx(CALLER, COMES(), as('96'), `select crm.emergency_step((select id from t_e), 'seen', '{}');`)[0]).toContain('Write what was done');
    expect(tx(CALLER, COMES(), as('96'), `select crm.emergency_step((select id from t_e), 'seen', '{"note": "ECG normal, sent home"}');`, `select status || '|' || note from crm.emergency_coming where id = (select id from t_e);`, tasks)).toEqual(['seen|ECG normal, sent home', 'EMERGENCY_COMING done']);
  });
  it('"Comes later" moves the time, and nothing is late before it', () => {
    expect(tx(CALLER, COMES(), as('96'), `select crm.emergency_step((select id from t_e), 'later', '{"minutes": 120}');`, state, `select round(extract(epoch from due_at - now()) / 60) from crm.task where id = ${task('EMERGENCY_COMING')};`)).toEqual(['coming|ambulance|Chest pain since morning|120', '135']);
  });
  it('the patient who says "we went elsewhere" is not waited for; one we could not reach, or who only asks something, still is', () => {
    const close = (reason: string) => `select crm_private.lead_close(lead, '${reason}', 'Test', null) is null from t_e;`; const how = `select status from crm.emergency_coming where id = (select id from t_e);`;
    expect(tx(CALLER, COMES(), as('95'), close('WENT_ELSEWHERE'), how, tasks)).toEqual(['cancelled', 'EMERGENCY_COMING cancelled']);
    expect(tx(CALLER, COMES(), as('95'), close('NOT_REACHABLE'), how, tasks)).toEqual(['coming', 'EMERGENCY_COMING open']);
    expect(tx(CALLER, COMES(), as('95'), `select r ->> 'stays' from (select crm.enquiry_take(jsonb_build_object('person_id', person, 'centre_id', '${SHILAJ}', 'source_code', 'INBOUND_CALL', 'kind', 'call', 'concern', 'Which gate?', 'answer', 'not_interested', 'a', '{"reason": "QUESTION_ONLY"}'::jsonb)) r from t_e) x;`, how, `select (closed_at is null)::text from crm.lead where id = (select lead from t_e);`)).toEqual(['true', 'coming', 'true']);
  });
});

describe.skipIf(!DB)('and when the patient does not come', () => {
  const NOT = `${CALLER} ${COMES()} ${as('96')} select crm.emergency_step((select id from t_e), 'no_show', '{}');`;
  it('the call centre rings within ten minutes', () => {
    expect(tx(NOT, tasks, LINE, onLine, `select r.code || '|' || round(extract(epoch from k.due_at - now()) / 60) || '|' || k.title from crm.task k join crm.role r on r.id = k.owner_role_id where k.id = ${task('EMERGENCY_MISSED')};`))
      .toEqual(['EMERGENCY_COMING done, EMERGENCY_MISSED open', 'missed_visit appointment missed', 'call_centre_agent|10|Did not come as an emergency: Chest pain since morning']);
  });
  it('the desk that says nothing for an hour is answered for by the app; before that it only keeps its work', () => {
    const sweep = `select crm_private.loops_sweep() ->> 'emergencies_not_here';`;
    expect(tx(CALLER, COMES(), `update crm.emergency_coming set expected_at = now() - interval '50 minutes' where id = (select id from t_e);`, sweep, tasks)).toEqual(['0', 'EMERGENCY_COMING open']);
    expect(tx(CALLER, COMES(), `update crm.emergency_coming set expected_at = now() - interval '61 minutes' where id = (select id from t_e);`, sweep, tasks)).toEqual(['1', 'EMERGENCY_COMING done, EMERGENCY_MISSED open']);
    expect(tx(CALLER, COMES(), `update crm.task set status = 'cancelled' where id = ${task('EMERGENCY_COMING')};`, sweep, tasks)).toEqual(['0', 'EMERGENCY_COMING cancelled, EMERGENCY_COMING open']);
  });
  it('on that call: on the way now, a visit booked, not coming, or no answer', () => {
    const call = (answer: string, p = '{}') => `${as('95')} select crm.call_save(${task('EMERGENCY_MISSED')}, '${answer}', ${p.startsWith('(') ? p : `'${p}'`});`;
    expect(tx(NOT, call('emergency', '{"what": "Pain is worse", "minutes": 20, "came_by": "108"}'), tasks, `select string_agg(status || ' ' || what, ', ' order by created_at, status desc) from crm.emergency_coming where person_id = (select person from t_e);`)[0]).toBe('EMERGENCY_COMING done, EMERGENCY_COMING open, EMERGENCY_MISSED done');
    expect(tx(NOT, call('emergency', '{"minutes": 20}'))[0]).toContain('Write what happened');
    const slot = `(select jsonb_build_object('slot', s.slot_start, 'consultant_id', c.id) from crm.consultant c, generate_series(1, 6) d, crm.appointment_slots(c.id, '${SHILAJ}', crm_private.today_ist() + d) s where c.staff_id = (select id from crm.staff where mobile = '+919000000092') and s.booked < s.capacity order by s.slot_start limit 1)`;
    expect(tx(NOT, call('book', slot), tasks, `select count(*) from crm.appointment where person_id = (select person from t_e) and status = 'booked';`)).toEqual(['EMERGENCY_COMING done, EMERGENCY_MISSED done', '1']);
    expect(tx(NOT, call('declined', '{"reason": "ELSEWHERE", "note": "Admitted near home"}'), tasks, `select (closed_at is not null)::text from crm.lead where id = (select lead from t_e);`)).toEqual(['EMERGENCY_COMING done, EMERGENCY_MISSED done', 'true']);
    expect(tx(NOT, call('no_answer'), tasks)).toEqual(['EMERGENCY_COMING done, EMERGENCY_MISSED open']);
  });
  it('no second call about the enquiry while the emergency is open', () => {
    const old = `update crm.lead set created_at = now() - interval '3 days', first_response_at = now() - interval '2 days', contacted_at = now() - interval '2 days' where id = (select lead from t_e);`; const lead = `select coalesce(string_agg(tt.code, ', '), 'none') from crm.task k join crm.task_type tt on tt.id = k.task_type_id where k.person_id = (select person from t_e) and k.status = 'open' and tt.code like 'LEAD%';`;
    expect(tx(CALLER, COMES(), lead, old, `select crm_private.loops_sweep() is null;`, lead)).toEqual(['none', 'none']); expect(tx(NOT, old, `select crm_private.loops_sweep() is null;`, lead)).toEqual(['none']);
  });
  it('and when the patient comes after all, nobody has to ring', () => {
    expect(tx(NOT, `select crm.admission_direct(jsonb_build_object('centre_id', '${SHILAJ}', 'person_id', person, 'consultant_id', ${DOC}, 'bed_id', ${BED}, 'admission_type', 'emergency', 'what', 'Chest pain')) is null from t_e;`, tasks)).toEqual(['EMERGENCY_COMING done, EMERGENCY_MISSED done']);
  });
});

describe.skipIf(!DB)('"Needs help now" on every call', () => {
  const answer = (id: string) => `select crm.call_save(${id}, 'emergency', '{"what": "Bleeding from the wound", "minutes": 25}');`;
  it('while an enquiry is taken, in the same step', () => {
    expect(tx(as('95'), `create temporary table t_e as select (r ->> 'person_id')::uuid as person, (r ->> 'lead_id')::uuid as lead, null::uuid as id from (select crm.enquiry_take(jsonb_build_object('full_name', 'Zz Emergency Test', 'mobile', '9000022233', 'centre_id', '${SHILAJ}', 'source_code', 'INBOUND_CALL', 'kind', 'call', 'concern', 'Cannot breathe well', 'answer', 'emergency', 'a', '{"minutes": 15, "came_by": "own", "note": "awake, very pale"}'::jsonb)) r) x;`,
      tasks, `select status || '|' || what || '|' || came_by from crm.emergency_coming where person_id = (select person from t_e);`, `select (l.contacted_at is not null) || '|' || (select count(*) from crm.task k where k.subject_id = l.id and k.status = 'open') || '|' || (select c.direction || ' ' || c.disposition_code from crm.call c where c.lead_id = l.id order by c.created_at desc limit 1) from crm.lead l where l.id = (select lead from t_e);`))
      .toEqual(['EMERGENCY_COMING open', 'coming|Cannot breathe well. awake, very pale|own', 'true|0|in spoke']);
  });
  it('on the call to an enquiry', () => {
    expect(tx(CALLER, answer(`(select id from crm.task where subject_id = (select lead from t_e) and status = 'open' limit 1)`), tasks, `select count(*) from crm.task where subject_id = (select lead from t_e) and status = 'open';`)).toEqual(['EMERGENCY_COMING open', '0']);
  });
  it('on the call after going home: the doctor hears of it as well', () => {
    const call = `create temporary table t_e as select k.person_id as person, null::uuid as lead, null::uuid as id, k.id as task, k.subject_id as fu from crm.task k join crm.task_type tt on tt.id = k.task_type_id and tt.code = 'FOLLOWUP' join crm.followup_task f on f.id = k.subject_id and f.kind = 'call' and f.status = 'due' where k.status = 'open' and k.centre_id = '${SHILAJ}' and k.owner_role_id = (select id from crm.role where code = 'followup_desk') and not exists (select 1 from crm.admission a where a.person_id = k.person_id and a.status in ('arrived', 'admitted')) order by k.due_at limit 1;`;
    expect(tx(call, as('66'), answer('(select task from t_e)'), tasks, `select status || '|' || outcome || '|' || red_flag from crm.followup_task where id = (select fu from t_e);`, `select count(*) from crm.task k join crm.task_type tt on tt.id = k.task_type_id and tt.code = 'FOLLOWUP_CONCERN' where k.person_id = (select person from t_e) and k.status = 'open';`)).toEqual(['EMERGENCY_COMING open', 'done|concern|true', '1']);
  });
  it('on any other call, what the call was about comes back the next day', () => {
    const call = `create temporary table t_e as select k.person_id as person, null::uuid as lead, null::uuid as id, k.id as task from crm.task k join crm.task_type tt on tt.id = k.task_type_id and tt.code = 'APPT_CONFIRM' where k.status = 'open' and k.centre_id = '${SHILAJ}' and not exists (select 1 from crm.admission a where a.person_id = k.person_id and a.status in ('arrived', 'admitted')) order by k.due_at limit 1;`;
    expect(tx(call, as('95'), answer('(select task from t_e)'), tasks, `select status || '|' || (due_at > now() + interval '23 hours') from crm.task where id = (select task from t_e);`)).toEqual(['EMERGENCY_COMING open', 'open|true']);
  });
});

describe.skipIf(!DB)('which hospital', () => {
  it('whoever works for several hospitals can pick any of them, a desk only its own, other desks none', () => {
    const n = `select jsonb_array_length(crm.emergency_hospitals());`; expect(tx(as('94'), n, as('95'), n, as('92'), n, as('74'), n, as('72'), n)).toEqual(['6', '1', '1', '0', '0']);
  });
  it('the call of one hospital can send the patient to a closer one', () => {
    expect(tx(CALLER, as('94'), `update crm.task set owner_staff_id = (select id from crm.staff where mobile = '+919000000094') where subject_id = (select lead from t_e) and status = 'open'; select crm.call_save((select id from crm.task where subject_id = (select lead from t_e) and status = 'open' limit 1), 'emergency', '{"what": "Fall from a height", "minutes": 20, "centre_id": "${VASTRAL}"}');`, `select (centre_id = '${VASTRAL}') || '|' || what from crm.emergency_coming where person_id = (select person from t_e);`)).toEqual(['true|Fall from a height']);
  });
});

describe.skipIf(!DB)('who sees it', () => {
  const alerts = (who: string, role: string, centre = `'${SHILAJ}'`) => `${as(who)} select coalesce((select string_agg(a ->> 'code' || ' ' || (a ->> 'name'), ', ') from jsonb_array_elements(crm.pulse((select id from crm.role where code = '${role}'), ${centre}) -> 'alerts') a where a ->> 'name' = 'Zz Emergency Test'), 'nothing');`;
  it('a red line for every desk that may give a bed, and for no other', () => {
    expect(tx(CALLER, COMES(), alerts('96', 'admission_desk'), alerts('91', 'front_desk'), alerts('69', 'nursing_incharge'), alerts('73', 'room_coordinator'))).toEqual(Array(4).fill('EMERGENCY_COMING Zz Emergency Test'));
    expect(tx(CALLER, COMES(), alerts('95', 'call_centre_agent'), alerts('63', 'cashless_desk'), alerts('72', 'pharmacy'), alerts('92', 'consultant'))).toEqual(Array(4).fill('nothing'));
  });
  it('the call centre has the red line when the patient did not come', () => {
    expect(tx(CALLER, COMES(), as('96'), `select crm.emergency_step((select id from t_e), 'no_show', '{}');`, alerts('95', 'call_centre_agent'), alerts('96', 'admission_desk'))).toEqual(['EMERGENCY_MISSED Zz Emergency Test', 'nothing']);
  });
  it('the bed board and the emergency page list it, and it is out of the list once the patient is there', () => {
    const board = `select (select count(*) from jsonb_array_elements(crm.bed_board('${SHILAJ}') -> 'on_the_way') x where x ->> 'name' = 'Zz Emergency Test') || '|' || (select count(*) from jsonb_array_elements(crm.direct_desk('${SHILAJ}') -> 'coming') x where x ->> 'name' = 'Zz Emergency Test' and x ->> 'came_by' = 'ambulance');`;
    expect(tx(CALLER, COMES(), as('96'), board, `select crm.emergency_step((select id from t_e), 'seen', '{"note": "Better"}');`, board)).toEqual(['1|1', '0|0']);
  });
  it('the reason beside it is the emergency, never how far away the patient lives', () => {
    const why = `select l.risk >= 60, (select string_agg(r ->> 'code', ',') from jsonb_array_elements(l.reasons) r) from crm.line_row l where l.person_id = (select person from t_e) and l.open;`; const far = `update crm.person set city = 'Kadi' where id = (select person from t_e);`;
    expect(tx(CALLER, far, COMES(), LINE, why)).toEqual(['t|EMERGENCY_COMING']); expect(tx(CALLER, far, COMES(), as('96'), `select crm.emergency_step((select id from t_e), 'no_show', '{}');`, LINE, why)).toEqual(['t|EMERGENCY_MISSED']);
  });
  it('the panel shows who said so and offers the steps', () => {
    expect(tx(CALLER, COMES(), LINE, as('96'), `select (s -> 'coming' ->> 'what') || '|' || (s -> 'coming' ->> 'can_admit') || '|' || (s -> 'coming' ->> 'said_by' is not null) from (select crm.side('emergency', (select id from t_e)) s) x;`)).toEqual(['Chest pain since morning|true|true']);
  });
  it('the table itself is read with the rights of the hospital, by a doctor only for own patients, and written by nobody', () => {
    const on = 'grant select on t_e to authenticated; set local role authenticated;'; const n = `select count(*) from crm.emergency_coming where id = (select id from t_e);`;
    expect(tx(CALLER, COMES(), as('96'), on, n)).toEqual(['1']); expect(tx(CALLER, COMES(), as('92'), on, n)).toEqual(['0']); expect(tx(CALLER, COMES(), as('74'), on, n)).toEqual(['0']);
    expect(tx(CALLER, COMES(), as('96'), on, `update crm.emergency_coming set what = 'x' where true;`)[0]).toContain('permission denied');
  });
});
