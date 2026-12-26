/**
 * Day-care and health checks: nobody is lost after a missed or cancelled day, a chair holds one patient, a course is moved as a whole.
 * Needs the test copy with practice data (docs/LOCAL_TEST_COPY.md); skipped without it. Every try is taken back.
 */
import { execFileSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';

const DB = process.env.TEST_DB ?? ''; const SHILAJ = 'a7a61b81-4fb0-433b-a3d9-7b892ef5a5ea';
const run = (sql: string): string => { try { return execFileSync('psql', [DB, '-At', '-v', 'ON_ERROR_STOP=1', '-q', '-c', sql], { stdio: ['ignore', 'pipe', 'pipe'] }).toString().trim(); } catch (e) { return `ERROR ${(e as { stderr: Buffer }).stderr.toString().split('\n').find((l) => l.includes('ERROR')) ?? ''}`; } };
const as = (last2: string) => `select set_config('request.jwt.claims', json_build_object('sub', auth_user_id, 'role', 'authenticated')::text, true) is not null from crm.staff where mobile = '+9190000000${last2}';`;
const tx = (...sql: string[]) => run(`begin; ${sql.join(' ')} rollback;`).split('\n').filter((x) => x !== 't' && x !== 'f' && x !== '');
/** A chair of its own and a course of three on it, 7 days apart, beginning tomorrow. The ids stand in t_x. */
const COURSE = `create temporary table t_x as select (crm.daycare_book(jsonb_build_object('person_id', p.id, 'chair_id', c.id, 'purpose', 'Practice course', 'day', crm_private.today_ist() + 1, 'start', '10:00', 'minutes', 120, 'cycles', 3, 'every_days', 7)) ->> 'series_id')::uuid as series, p.id as person, c.id as chair
  from (select id from crm.person where centre_id = '${SHILAJ}' and deleted_at is null and died_on is null order by id limit 1) p, (select id from crm.daycare_chair where code = 'ZZT') c;`;
const CHAIRS = `insert into crm.daycare_chair (centre_id, code, name) values ('${SHILAJ}', 'ZZT', 'Test chair'), ('${SHILAJ}', 'ZZU', 'Second test chair') on conflict do nothing;`;
const nth = (n: number) => `(select id from crm.daycare_session where series_id = (select series from t_x) and cycle_no = ${n} and status <> 'cancelled' and status <> 'no_show' limit 1)`;
const task = (code: string, subject: string) => `(select count(*) from crm.task k join crm.task_type tt on tt.id = k.task_type_id where tt.code = '${code}' and k.status = 'open' and k.subject_id = ${subject})`;
const days = `(select string_agg(((starts_at at time zone 'Asia/Kolkata')::date - crm_private.today_ist())::text, ',' order by starts_at) from crm.daycare_session where series_id = (select series from t_x) and status = 'booked')`;

describe.skipIf(!DB)('day-care', () => {
  it('booked for tomorrow counts as confirmed; the later sessions do not, and no confirmation is asked for twice', () => {
    expect(tx(CHAIRS, as('91'), COURSE, `select string_agg((confirmed_at is not null)::text, ',' order by cycle_no) from crm.daycare_session where series_id = (select series from t_x);`, 'select crm_private.daycare_daily() is not null;', `select ${task('DAYCARE_CONFIRM', nth(1))};`)).toEqual(['true,false,false', '0']);
  });
  it('a cancelled session asks for a new day, and is booked again as the same session of the course', () => {
    const out = tx(CHAIRS, as('91'), COURSE, `create temporary table t_c as select ${nth(2)} as id;`, `select crm.daycare_step((select id from t_c), 'cancel', 'Fever');`, `select ${task('DAYCARE_MISSED', '(select id from t_c)')};`,
      `select crm.daycare_book(jsonb_build_object('person_id', person, 'chair_id', chair, 'purpose', 'Practice course', 'day', crm_private.today_ist() + 9, 'start', '10:00', 'minutes', 120, 'cycles', 1, 'again', (select id from t_c))) is not null from t_x;`,
      `select ${task('DAYCARE_MISSED', '(select id from t_c)')} || '|' || ${days} || '|' || (select cycle_no || ' of ' || cycles_total from crm.daycare_session where id = ${nth(2)});`);
    expect(out).toEqual(['1', '0|1,9,15|2 of 3']);
  });
  it('the same session cannot be booked twice', () => {
    const again = (d: number) => `select crm.daycare_book(jsonb_build_object('person_id', person, 'chair_id', chair, 'purpose', 'Practice course', 'day', crm_private.today_ist() + ${d}, 'start', '14:00', 'minutes', 60, 'cycles', 1, 'again', (select id from t_c))) is not null from t_x;`;
    expect(tx(CHAIRS, as('91'), COURSE, `create temporary table t_c as select ${nth(2)} as id;`, `select crm.daycare_step((select id from t_c), 'cancel', 'Fever');`, again(9), again(10)).join()).toMatch(/booked again already/);
  });
  it('a session nobody came to leaves one piece of work: a new day, not also the call to confirm the day that is over (0202)', () => {
    expect(tx(CHAIRS, as('91'), COURSE, `create temporary table t_c as select ${nth(2)} as id;`, `update crm.daycare_session set starts_at = starts_at - interval '9 days', ends_at = ends_at - interval '9 days' where id = (select id from t_c);`,
      `select crm_private.create_task((select id from crm.task_type where code = 'DAYCARE_CONFIRM'), centre_id, person_id, null, 'daycare_session', id, null, null) is not null from crm.daycare_session where id = (select id from t_c);`, `select ${task('DAYCARE_CONFIRM', '(select id from t_c)')};`,
      'select crm_private.daycare_daily() is not null;', `select ${task('DAYCARE_CONFIRM', '(select id from t_c)')} || '|' || ${task('DAYCARE_MISSED', '(select id from t_c)')} || '|' || (select status from crm.daycare_session where id = (select id from t_c));`)).toEqual(['1', '0|1|no_show']);
  });
  it('stopping the course calls nobody', () => {
    expect(tx(CHAIRS, as('91'), COURSE, `create temporary table t_c as select ${nth(2)} as id;`, `select crm.daycare_step((select id from t_c), 'cancel_rest', 'Treatment changed');`, `select ${task('DAYCARE_MISSED', '(select id from t_c)')} || '|' || ${days};`)).toEqual(['0|1']);
  });
  it('a session moves alone only between its neighbours, or with the ones after it', () => {
    expect(tx(CHAIRS, as('91'), COURSE, `select crm.daycare_move(${nth(2)}, jsonb_build_object('day', crm_private.today_ist() + 10)) is not null;`, `select ${days};`)).toEqual(['1,10,15']);
    expect(tx(CHAIRS, as('91'), COURSE, `select crm.daycare_move(${nth(2)}, jsonb_build_object('day', crm_private.today_ist() + 16));`).join()).toMatch(/Move the rest of the course too/);
    expect(tx(CHAIRS, as('91'), COURSE, `select crm.daycare_move(${nth(2)}, jsonb_build_object('day', crm_private.today_ist() + 16, 'rest', true)) is not null;`, `select ${days};`)).toEqual(['1,16,23']);
  });
  it('two bookings on one chair at one time are refused, with the days named', () => {
    expect(tx(CHAIRS, as('91'), COURSE, `select crm.daycare_book(jsonb_build_object('person_id', person, 'chair_id', chair, 'purpose', 'Another one', 'day', crm_private.today_ist() + 8, 'start', '11:00', 'minutes', 60, 'cycles', 1)) from t_x;`).join()).toMatch(/already booked at that time on/);
  });
  const now2 = `update crm.daycare_session set starts_at = now() - interval '5 minutes', ends_at = now() + interval '1 hour' where id in (${nth(1)}, (select id from t_b));`;
  const second = `create temporary table t_b as select (crm.daycare_book(jsonb_build_object('person_id', person, 'chair_id', chair, 'purpose', 'Next patient', 'day', crm_private.today_ist() + 1, 'start', '15:00', 'minutes', 60, 'cycles', 1)) ->> 'session_id')::uuid as id from t_x;`;
  it('one patient on a chair at a time; the next one sits on another free chair', () => {
    expect(tx(CHAIRS, as('91'), COURSE, second, now2, `select crm.daycare_step(${nth(1)}, 'in_chair');`, `select crm.daycare_step((select id from t_b), 'in_chair');`).join()).toMatch(/still taken by another patient/);
    expect(tx(CHAIRS, as('91'), COURSE, second, now2, `select crm.daycare_step(${nth(1)}, 'in_chair');`, `select crm.daycare_seat((select id from t_b), (select id from crm.daycare_chair where code = 'ZZU'));`, `select s.status || ' ' || c.name from crm.daycare_session s join crm.daycare_chair c on c.id = s.chair_id where s.id = (select id from t_b);`)).toEqual(['in_chair Second test chair']);
  });
  it('a done session gives the chair free before its planned end', () => {
    expect(tx(CHAIRS, as('91'), COURSE, second, now2, `select crm.daycare_step(${nth(1)}, 'in_chair');`, `create temporary table t_d as select ${nth(1)} as id; update crm.daycare_session set started_at = now() - interval '30 minutes' where id = (select id from t_d);`, `select crm.daycare_step((select id from t_d), 'done');`, `select crm.daycare_step((select id from t_b), 'cancel', 'Test');`,
      `select jsonb_array_length(crm.daycare_busy('${SHILAJ}', array[crm_private.today_ist()]) -> (select chair from t_x)::text), (crm.daycare_busy('${SHILAJ}', array[crm_private.today_ist()]) -> (select chair from t_x)::text -> 0 ->> 't')::numeric <= round((extract(epoch from now() at time zone 'Asia/Kolkata')::numeric % 86400) / 3600, 2) + 0.02;`)).toEqual(['1|t']);
  });
  it('a session done long before its planned start does not hold the chair, and one that runs over still does', () => {
    const early = `update crm.daycare_session set status = 'done', started_at = now() - interval '20 minutes', ended_at = now() - interval '5 minutes', starts_at = now() + interval '1 hour', ends_at = now() + interval '3 hours' where id = ${nth(1)};`;
    expect(tx(CHAIRS, as('91'), COURSE, early, `select upper(crm_private.chair_span(s)) <= now() and not isempty(crm_private.chair_span(s)), 'x' from crm.daycare_session s where s.series_id = (select series from t_x) and s.cycle_no = 1;`)).toEqual(['t|x']);
    const over = `update crm.daycare_session set status = 'in_chair', started_at = now() - interval '3 hours', starts_at = now() - interval '3 hours', ends_at = now() - interval '1 hour' where id = ${nth(1)};`;
    expect(tx(CHAIRS, as('91'), COURSE, over, `select upper(crm_private.chair_span(s)) >= now(), 'x' from crm.daycare_session s where s.series_id = (select series from t_x) and s.cycle_no = 1;`)).toEqual(['t|x']);
  });
  it('desks without the right cannot book, move, seat or look', () => {
    for (const sql of [`select crm.daycare_seat((select id from crm.daycare_session limit 1), null)`, `select crm.daycare_busy('${SHILAJ}', array[current_date])`, `select crm.daycare_move((select id from crm.daycare_session where status = 'booked' limit 1), '{}')`]) expect(tx(as('95'), `${sql};`).join(), sql).toMatch(/not allowed/);
    expect(tx(as('95'), `select coalesce(crm.daycare_plan('{}')::text, 'nothing');`)).toEqual(['nothing']); expect(tx(as('66'), `select coalesce(crm.check_plan('{}') ->> 'centre', 'nothing') <> 'nothing';`)).toEqual([]);
  });
});

describe.skipIf(!DB)('health checks', () => {
  const MADE = `create temporary table t_h as select crm.health_check_book(jsonb_build_object('person_id', p.id, 'plan_id', l.id, 'booked_for', crm_private.today_ist() + 4, 'arrive_at', '08:30')) as id, p.id as person, l.id as plan from (select id, gender from crm.person where centre_id = '${SHILAJ}' and deleted_at is null and died_on is null order by id limit 1) p, lateral (select id from crm.health_plan where active and deleted_at is null and centre_id is null and for_gender in ('any', p.gender) order by display_order limit 1) l;`;
  it('a missed check is called by the call centre, and booked again closes the call', () => {
    const out = tx(as('91'), MADE, `update crm.health_check set booked_for = crm_private.today_ist() where id = (select id from t_h);`, `select crm.health_check_step((select id from t_h), 'no_show');`, `select ${task('HC_MISSED', '(select id from t_h)')} || '|' || (select r.code from crm.task k join crm.task_type tt on tt.id = k.task_type_id join crm.role r on r.id = k.owner_role_id where tt.code = 'HC_MISSED' and k.subject_id = (select id from t_h));`,
      `select crm.health_check_book(jsonb_build_object('person_id', person, 'plan_id', plan, 'booked_for', crm_private.today_ist() + 5, 'arrive_at', '09:00')) is not null from t_h;`, `select ${task('HC_MISSED', '(select id from t_h)')};`);
    expect(out).toEqual(['1|call_centre_agent', '0']);
  });
  it('a check that is moved is asked for again only when the new day is further away than tomorrow', () => {
    const said = `select (confirmed_at is not null)::text || ' ' || (booked_for - crm_private.today_ist()) from crm.health_check where id = (select id from t_h);`;
    expect(tx(as('91'), MADE, `select crm.health_check_move((select id from t_h), crm_private.today_ist() + 1, '09:15');`, said)).toEqual(['true 1']); expect(tx(as('91'), MADE, `select crm.health_check_move((select id from t_h), crm_private.today_ist() + 6, null);`, said)).toEqual(['false 6']);
  });
  it('the front desk sees which company pays, but not the company’s own record', () => {
    const [id] = run(`select h.id from crm.health_check h where h.corporate_account_id is not null and h.centre_id = '${SHILAJ}' and h.deleted_at is null limit 1`).split('\n');
    expect(tx(as('91'), `select length(crm.beside('health_check', '${id}') ->> 'payer') > 3 as x where false; select case when length(crm.beside('health_check', '${id}') ->> 'payer') > 3 then 'named' end; set local role authenticated; select count(*) from crm.corporate_account;`)).toEqual(['named', '0']);
  });
});
