/**
 * A patient who asks again before anyone has called (0209), and the warnings about something unusual: a source that is silent or brings far more than usual, a doctor who has not started, patients who went home unseen.
 * Needs the test copy with practice data (docs/LOCAL_TEST_COPY.md); skipped without it. Every try is taken back.
 */
import { execFileSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';

const DB = process.env.TEST_DB ?? ''; const SHILAJ = 'a7a61b81-4fb0-433b-a3d9-7b892ef5a5ea';
const run = (sql: string): string => { try { return execFileSync('psql', [DB, '-At', '-v', 'ON_ERROR_STOP=1', '-q', '-c', sql], { stdio: ['ignore', 'pipe', 'pipe'] }).toString().trim(); } catch (e) { return `ERROR ${(e as { stderr: Buffer }).stderr.toString().trim()}`; } };
const tx = (...sql: string[]) => run(`begin; ${sql.join(' ')} rollback;`).split('\n').filter((x) => x !== 't' && x !== 'f' && x !== '');
const as = (last2: string) => `reset role; select set_config('request.jwt.claims', json_build_object('sub', auth_user_id, 'role', 'authenticated')::text, true) is not null from crm.staff where mobile = '+9190000000${last2}'; set local role authenticated;`;

const MOBILE = '+919812300471';
/** An enquiry through a form of the web, some hours ago. */
const ask = (concern: string, source = 'WEBSITE', kind = 'form') => `reset role; insert into t_a select (crm_private.lead_intake(jsonb_build_object('full_name', 'Zz Asks Twice', 'mobile', '${MOBILE}', 'centre_id', '${SHILAJ}', 'source_code', '${source}', 'kind', '${kind}', 'concern', '${concern}', 'entry_point', 'test')) ->> 'lead_id')::uuid, clock_timestamp();`;
const TABLE = `create temporary table t_a (lead uuid, at timestamptz); grant all on t_a to authenticated;`;
const older = (hours: number) => `update crm.lead set created_at = created_at - interval '${hours} hours' where id = (select lead from t_a limit 1); update crm.touch set created_at = created_at - interval '${hours} hours' where lead_id = (select lead from t_a limit 1);`;
const later = `update crm.task set due_at = now() + interval '3 days', title = 'Try the enquiry again' where subject_id = (select lead from t_a limit 1) and status = 'open'; update crm.lead set callback_at = now() + interval '3 days', first_response_at = now() - interval '2 hours' where id = (select lead from t_a limit 1);`;
const task = `select concat_ws(' | ', 'call', k.title, k.due_at < now() + interval '15 minutes' or k.due_at < crm_private.work_time(k.owner_role_id, k.centre_id, now(), 15), k.running) from crm.task k where k.subject_id = (select lead from t_a limit 1) and k.status = 'open' and k.deleted_at is null;`;
const lead = `select concat_ws(' | ', 'enquiry', (select count(distinct lead) from t_a), l.concern_text, l.callback_at is null) from crm.lead l where l.id = (select lead from t_a limit 1);`;
const risk = `select 'reasons ' || coalesce((select string_agg(x ->> 'text', '; ') from jsonb_array_elements(r.reasons) x where x ->> 'code' = 'ASKED_AGAIN'), 'none') from (select crm_private.line_refresh_people(array[(select person_id from crm.lead where id = (select lead from t_a limit 1))]) is not null) z, crm.line_row r where r.subject_id = (select lead from t_a limit 1) and r.open;`;
const refresh = `select crm_private.line_refresh_people(array[(select person_id from crm.lead where id = (select lead from t_a limit 1))]) is not null;`;

describe.skipIf(!DB)('a patient who asks again', () => {
  it('brings the call that was days away to now, keeps the new words, and says so', () => {
    const out = tx(TABLE, ask('Knee pain'), older(5), later, ask('Now it is swollen and hot', 'META_LEAD_FORM'), task, lead, refresh, risk);
    expect(out[0]).toBe('call | Asked again: call now | t | t'); expect(out[1]).toBe('enquiry | 1 | Knee pain. Now it is swollen and hot | t'); expect(out[2]).toBe('reasons Asked us again and is still waiting for a call');
  });
  it('makes a call when none was open', () => {
    expect(tx(TABLE, ask('Knee pain'), older(5), `update crm.task set status = 'done' where subject_id = (select lead from t_a limit 1);`, ask('Please call me'), task)).toEqual(['call | Asked again: call now | t | t']);
  });
  it('takes the same form sent twice as one question', () => {
    const out = tx(TABLE, ask('Knee pain'), ask('Knee pain'), `select k.title from crm.task k where k.subject_id = (select lead from t_a limit 1) and k.status = 'open';`, lead);
    expect(out[0]).not.toMatch(/Asked again/); expect(out[1]).toMatch(/^enquiry \| 1 \| Knee pain \|/);
  });
  it('is quiet when the patient is on the phone or at the desk, or a list is read in', () => {
    for (const kind of ['manual', 'walk_in', 'import', 'call']) expect(tx(TABLE, ask('Knee pain'), older(5), later, ask('Asks at the desk', 'WALK_IN', kind), task)[0]).toMatch(/^call \| Try the enquiry again \| f/);
  });
  it('counts only what was asked since we last spoke', () => {
    const spoke = `insert into crm.call (centre_id, person_id, lead_id, direction, status, disposition_code, started_at, created_at) select l.centre_id, l.person_id, l.id, 'out', 'answered', 'spoke', now() + interval '1 second', now() from crm.lead l where l.id = (select lead from t_a limit 1);`;
    const was = tx(TABLE, ask('Knee pain'), older(5), ask('Please call me'), refresh, risk); expect(was).toEqual(['reasons Asked us again and is still waiting for a call']);
    const now = tx(TABLE, ask('Knee pain'), older(5), ask('Please call me'), spoke, refresh, risk); expect(now.join()).toMatch(/reasons none|ERROR/); if (now.join().includes('ERROR')) throw new Error(now.join());
  });
  it('shows in the history with its words', () => {
    expect(tx(TABLE, ask('Knee pain'), older(5), ask('Now it is swollen', 'META_LEAD_FORM'), `${as('95').replace(' set local role authenticated;', '')} select concat_ws(' | ', x ->> 'kind', x ->> 'what', x ->> 'note') from jsonb_array_elements(crm_private.chart_log((select person_id from crm.lead where id = (select lead from t_a limit 1)), 20)) x where x ->> 'kind' in ('enquiry', 'asked_again');`)).toEqual(['asked_again | Facebook or Instagram lead form | Now it is swollen', 'enquiry | Website form | Knee pain. Now it is swollen']);
  });
});

describe.skipIf(!DB)('warnings about something unusual', () => {
  const all = `(select array_agg(id) from crm.centre)`; const watch = (code: string, hospital = SHILAJ) => `reset role; select code || ' ' || n from crm_private.watch_now(array['${hospital}'::uuid]) where code like '${code}%';`;
  /** Nobody else's enquiries: four weeks of one source, `each` a day at the hospitals named, until some hours ago. */
  const source = (each: number, silent: number, hospitals = [SHILAJ]) => `set local session_replication_role = replica; update crm.lead set is_training = true; insert into crm.lead (centre_id, person_id, source_id, created_at) select h::uuid, (select id from crm.person where deleted_at is null limit 1), (select id from crm.source where code = 'WEBSITE'), now() - make_interval(hours => ${silent}) - make_interval(secs => i * 86400.0 / ${each}) from unnest(array[${hospitals.map((h) => `'${h}'`).join(',')}]) h, generate_series(0, ${each} * 27) i; set local session_replication_role = origin;`;
  it('says that a form is silent when chance does not explain it, and not before', () => {
    expect(tx(source(48, 3), watch('SOURCE_SILENT'))).toEqual([]); expect(tx(source(48, 6), watch('SOURCE_SILENT'))).toEqual(['SOURCE_SILENT:Website form 6']);
    expect(tx(source(4, 20), watch('SOURCE_SILENT'))).toEqual([]); expect(tx(source(4, 60), watch('SOURCE_SILENT'))).toEqual(['SOURCE_SILENT:Website form 60']);
  });
  it('sees at every hospital what is silent at all of them, long before one hospital alone could tell', () => {
    const six = run('select id from crm.centre order by id').split('\n'); expect(tx(source(4, 14, six), watch('SOURCE_SILENT'))).toEqual(['SOURCE_SILENT:Website form 14']); expect(tx(source(4, 14), watch('SOURCE_SILENT'))).toEqual([]);
  });
  it('stops after three days: then it is meant', () => { expect(tx(source(48, 80), watch('SOURCE_SILENT'))).toEqual([]); });
  it('says when one source brings several times its usual number', () => {
    const rush = (n: number) => `insert into crm.lead (centre_id, person_id, source_id, created_at) select '${SHILAJ}', (select id from crm.person where deleted_at is null limit 1), (select id from crm.source where code = 'WEBSITE'), greatest(now() - interval '1 minute' * i, crm_private.today_ist()::timestamp at time zone 'Asia/Kolkata') from generate_series(1, ${n}) i;`;
    expect(tx(source(4, 24), rush(11), watch('SOURCE_JUMP'))).toEqual([]); expect(tx(source(4, 24), rush(20), watch('SOURCE_JUMP'))).toEqual(['SOURCE_JUMP:Website form 20']);
  });
  const doc = `create temporary table t_d as select c.id as doc, c.full_name as name from crm.consultant c where c.centre_id = '${SHILAJ}' and c.active and c.deleted_at is null and not exists (select 1 from crm.opd_visit v where v.consultant_id = c.id and v.visit_date = crm_private.today_ist()) order by c.full_name limit 1; update crm.consultant_session set active = false where centre_id = '${SHILAJ}';`;
  const hours = (from: number) => `insert into crm.consultant_session (centre_id, consultant_id, weekday, start_time, end_time) select '${SHILAJ}', doc, extract(dow from crm_private.today_ist())::int, greatest((now() at time zone 'Asia/Kolkata') - interval '${from} minutes', crm_private.today_ist()::timestamp)::time, '23:59' from t_d;`;
  const waits = (n: number, status = 'waiting') => `insert into crm.opd_visit (centre_id, person_id, consultant_id, visit_date, token_no, is_walk_in, status, arrived_at, called_at) select '${SHILAJ}', p.id, t.doc, crm_private.today_ist(), 700 + row_number() over () + case when '${status}' = 'waiting' then 0 else 50 end, true, '${status}', now() - interval '50 minutes', case when '${status}' = 'in_consult' then now() end from t_d t, (select id from crm.person where deleted_at is null and died_on is null order by id limit ${n}) p;`;
  it('says that a doctor has not started while patients wait, with the name', () => {
    const name = `select 'OPD_NOT_STARTED:' || replace(name, ' (demo)', '') || ' 3' from t_d;`; const [is, want] = tx(doc, hours(45), waits(3), watch('OPD_NOT_STARTED'), name); expect(is).toBe(want);
    expect(tx(doc, hours(10), waits(3), watch('OPD_NOT_STARTED'))).toEqual([]); expect(tx(doc, hours(45), waits(1), watch('OPD_NOT_STARTED'))).toEqual([]); expect(tx(doc, hours(45), waits(3), waits(1, 'in_consult'), watch('OPD_NOT_STARTED'))).toEqual([]);
  });
  it('practice patients raise no warning', () => {
    const practice = `update crm.opd_visit set is_training = true where token_no between 701 and 709 and visit_date = crm_private.today_ist();`; const long = (code: string) => `select '${code} ' || coalesce(sum(n), 0) from crm_private.watch_now(array['${SHILAJ}'::uuid]) where code = '${code}';`;
    expect(tx(doc, hours(45), waits(3), practice, watch('OPD_NOT_STARTED'))).toEqual([]);
    const wait = tx(doc, long('OPD_WAITING'), waits(6), long('OPD_WAITING'), practice, long('OPD_WAITING')).map((x) => Number(x.split(' ')[1])); expect(wait[1]).toBeGreaterThan(wait[0]); expect(wait[2]).toBe(wait[0]);
    const all5 = (code: string, table: string) => tx(`update crm.${table} set is_training = true where centre_id = '${SHILAJ}';`, long(code)); expect(all5('CRITICAL_UNSEEN', 'care_order')).toEqual(['CRITICAL_UNSEEN 0']); expect(all5('THEATRE_LATE', 'ot_booking')).toEqual(['THEATRE_LATE 0']); expect(all5('HOME_STUCK', 'discharge_case')).toEqual(['HOME_STUCK 0']);
  });
  it('counts the patients who went home unseen after a long wait', () => {
    const gone = (n: number, minutes: number) => `update crm.opd_visit set unseen_at = null where visit_date = crm_private.today_ist(); update crm.opd_visit set status = 'cancelled', unseen_at = arrived_at + interval '${minutes} minutes' where token_no between 701 and ${700 + n};`;
    expect(tx(doc, waits(3), gone(3, 45), watch('OPD_LEFT'))).toEqual(['OPD_LEFT 3']); expect(tx(doc, waits(3), gone(3, 5), watch('OPD_LEFT'))).toEqual([]);
  });
  it('puts the name into the words on the command centre, the huddle and the TV, and an action can be given for it', () => {
    const words = (j: string) => `select x ->> 'text' from jsonb_array_elements(${j} -> 'watch') x where x ->> 'code' like 'SOURCE_SILENT%' limit 1;`; const said = 'Website form: no enquiry for 6 hours, when 8 or more are usual in that time';
    expect(tx(source(48, 6), as('93'), words('crm.command(null)'), words(`crm.huddle('${SHILAJ}')`), words(`crm.wall_now('command', '${SHILAJ}')`))).toEqual([said, said, said]);
    const give = `${as('93')} reset role; create temporary table t_g as select h.staff_id, null::uuid as task from crm_private.huddle_people('${SHILAJ}') h limit 1; grant all on t_g to authenticated; set local role authenticated; update t_g set task = crm.action_give('${SHILAJ}', 'Try the form', staff_id, now() + interval '2 hours', 'SOURCE_SILENT:Website form'); reset role; select 'about ' || k.about from crm.task k join t_g g on g.task = k.id;`;
    expect(tx(give)).toEqual(['about SOURCE_SILENT:Website form']);
  });
  it('is quick for all hospitals', () => { const t = Date.now(); run(`select count(*) from crm_private.watch_now(${all})`); expect(Date.now() - t).toBeLessThan(700); });
});
