/**
 * What the independent security review of 26 Dec 2026 found stays closed (0191), and a death that was written down by mistake can be taken back with everything it cancelled.
 * Needs the test copy with practice data (docs/LOCAL_TEST_COPY.md); skipped without it. Every try is taken back.
 */
import { execFileSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';

const DB = process.env.TEST_DB ?? ''; const SHILAJ = 'a7a61b81-4fb0-433b-a3d9-7b892ef5a5ea'; const VASTRAL = 'a407f740-eee1-4928-a7fa-33d5f66ba3e5';
const run = (sql: string): string => { try { return execFileSync('psql', [DB, '-At', '-v', 'ON_ERROR_STOP=1', '-q', '-c', sql], { stdio: ['ignore', 'pipe', 'pipe'] }).toString().trim(); } catch (e) { return `ERROR ${(e as { stderr: Buffer }).stderr.toString().trim()}`; } };
const as = (last2: string) => `reset role; select set_config('request.jwt.claims', json_build_object('sub', auth_user_id, 'role', 'authenticated')::text, true) is not null from crm.staff where mobile = '+9190000000${last2}'; set local role authenticated;`;
const tx = (...sql: string[]) => run(`begin; ${sql.join(' ')} rollback;`).split('\n').filter((x) => x !== 't' && x !== 'f' && x !== '');
const id = (last2: string) => `(select id from crm.staff where mobile = '+9190000000${last2}')`;

describe.skipIf(!DB)('the accounts of the staff', () => {
  it('nobody moves a sign-in to another person through the API', () => {
    for (const who of ['93', '94', '60']) expect(tx(as(who), `update crm.staff set auth_user_id = null where id = ${id(who)};`).join()).toMatch(/permission denied/);
    expect(tx(as('93'), `insert into crm.staff (full_name, mobile, centre_id, auth_user_id) values ('Zz Probe', '+919812345678', '${SHILAJ}', gen_random_uuid());`).join()).toMatch(/permission denied/);
  });
  it('the manager of one hospital leaves the account of somebody who works for all hospitals, or for another one, alone', () => {
    expect(tx(as('93'), `with x as (update crm.staff set active = false where id = ${id('94')} returning 1) select 'changed ' || count(*) from x;`)).toEqual(['changed 0']);
    expect(tx(as('93'), `select crm.staff_issue_pin_link(${id('94')});`).join()).toMatch(/app admin or the CMD makes the link/);
    const both = `insert into crm.staff_role (staff_id, role_id, centre_id, active) select ${id('95')}, (select id from crm.role where code = 'front_desk'), '${VASTRAL}', true;`;
    expect(tx(as('93'), `select 'before ' || crm.staff_may_change(${id('95')});`)).toEqual(['before true']);
    expect(tx(both, as('93'), `select 'after ' || crm.staff_may_change(${id('95')});`, `select crm.staff_issue_pin_link(${id('95')});`).join()).toMatch(/^ERROR.*app admin or the CMD makes the link/);
    expect(tx(both, as('94'), `select 'cmd ' || crm.staff_may_change(${id('95')}) || ' ' || (length(crm.staff_issue_pin_link(${id('95')})) > 20);`)).toEqual(['cmd true true']);
  });
  it('own colleagues can still be added and changed', () => {
    expect(tx(as('93'), `with x as (insert into crm.staff (full_name, mobile, centre_id, preferred_language, active) values ('Zz Probe', '+919812345678', '${SHILAJ}', 'gu', true) returning id) select 'added ' || count(*) from x;`,
      `with x as (update crm.staff set preferred_language = 'hi' where mobile = '+919812345678' returning 1) select 'changed ' || count(*) from x;`)).toEqual(['added 1', 'changed 1']);
  });
});

describe.skipIf(!DB)('the history of a patient', () => {
  const PICK = `create temporary table t_p as select person_id as id from crm.event where centre_id = '${SHILAJ}' and name like 'daycare.%' and person_id is not null order by occurred_at desc limit 1; grant select on t_p to authenticated;`;
  const N = `select count(*) from crm.timeline((select id from t_p), null, null, 200)`;
  it('is closed to a desk that does not see patients, and shows nothing that somebody typed', () => {
    expect(tx(PICK, as('74'), `${N};`, `select count(*) from crm.timeline_milestones((select id from t_p), 100);`)).toEqual(['0', '0']);
    expect(tx(PICK, as('90'), `select (${N}) > 0;`, `select 'typed ' || count(*) from crm.timeline((select id from t_p), null, null, 200) x where x.payload ?| array['note', 'purpose', 'reason', 'amount_paise', 'detail'];`)).toEqual(['typed 0']);
  });
  it('shows a desk only the steps of the screens it works on', () => {
    expect(tx(PICK, as('72'), `select 'day-care ' || count(*) from crm.timeline((select id from t_p), null, null, 200) x where x.name like 'daycare.%';`)).toEqual(['day-care 0']);
  });
  it('the raw log is not read through the API', { timeout: 60_000 }, () => {
    for (const t of ['event', 'audit_log', 'event_2026_12']) expect(tx(as('60'), `select count(*) from crm.${t};`).join()).toMatch(/permission denied/);
    // A new month takes hard locks on the log and on the people. Beside the other tests it is made only when all of them are free at once: then nobody waits for anybody.
    const free = 'lock table crm.event, crm.centre, crm.person, crm.consultant, crm.speciality in access exclusive mode nowait;'; const month = () => tx(free, `select crm_private.ensure_event_partition('2031-05-01');`, as('60'), 'select count(*) from crm.event_2031_05;').join();
    let out = month(); for (let i = 0; i < 200 && /could not obtain lock/.test(out); i++) { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 100); out = month(); }
    expect(out).toMatch(/permission denied/);
  });
});

describe.skipIf(!DB)('one hospital does not reach into another', () => {
  const FAR = `create temporary table t_v as select k.person_id as id, k.id as kase from crm.admission_case k where k.centre_id = '${VASTRAL}' and k.closed_at is null and k.deleted_at is null and k.procedure_text is not null
    and not crm_private.person_at(k.person_id, array['${SHILAJ}'::uuid]) and exists (select 1 from crm.ot_booking o where o.admission_case_id = k.id and o.status = 'booked') limit 1; grant select on t_v to authenticated;`;
  it('a death is written down only where the patient is known', () => {
    expect(tx(FAR, as('91'), `select crm.person_died((select id from t_v), crm_private.today_ist());`).join()).toMatch(/not known at your hospital/);
    expect(tx(FAR, as('94'), `select crm.person_died((select id from t_v), crm_private.today_ist()) is null;`, 'reset role;', `select 'open ' || count(*) from crm.admission_case where id = (select kase from t_v) and closed_at is null;`)).toEqual(['open 0']);
  });
  it('the old journey page shows no step of a hospital where the reader does not see patients', () => {
    expect(tx(FAR, as('91'), `select 'steps ' || count(*) from jsonb_array_elements(crm.journey_map((select id from t_v))) x where x ->> 'at' is not null or x ->> 'detail' is not null;`)).toEqual(['steps 0']);
  });
  it('an emergency closes no enquiry of another patient', () => {
    expect(tx(`create temporary table t_e as select l.id as lead, (select v.person_id from crm.opd_visit v join crm.person p on p.id = v.person_id and p.died_on is null and p.deleted_at is null where v.centre_id = '${SHILAJ}' and v.deleted_at is null
        and not exists (select 1 from crm.admission a where a.person_id = v.person_id and a.status in ('arrived', 'admitted')) order by v.arrived_at desc limit 1) as person from crm.lead l join crm.task k on k.subject_id = l.id and k.status = 'open' and k.deleted_at is null
        where l.centre_id = '${VASTRAL}' and l.closed_at is null and l.deleted_at is null limit 1; grant select on t_e to authenticated;`, as('96'),
    `select crm.emergency_announce(jsonb_build_object('centre_id', '${SHILAJ}', 'person_id', (select person from t_e), 'what', 'Fall at home', 'minutes', 20, 'came_by', 'own', 'lead_id', (select lead from t_e))) is null;`,
    'reset role;', `select 'open ' || least(count(*), 1) from crm.task where subject_id = (select lead from t_e) and status = 'open';`)).toEqual(['open 1']);
  });
});

describe.skipIf(!DB)('numbers and addresses', () => {
  it('are left out for a desk that may not see numbers and does not do that work', () => {
    const show = `select 'numbers ' || count(*) from crm.home_care_live where contact_mobile is not null or address is not null;`;
    expect(tx(as('61'), show, `select 'requests ' || (count(*) > 0) from crm.home_care_live;`)).toEqual(['numbers 0', 'requests true']);
    expect(tx(as('66'), `select 'numbers ' || (count(*) > 0) from crm.home_care_live where contact_mobile is not null and address is not null;`)).toEqual(['numbers true']);
    expect(tx(as('61'), `select 'numbers ' || count(*) from crm.grievance_live where complainant_phone is not null;`)).toEqual(['numbers 0']);
    for (const c of ['home_care_request.contact_mobile', 'home_care_request.address', 'grievance.complainant_phone']) { const [t, f] = c.split('.'); expect(tx(as('94'), `select ${f} from crm.${t} limit 1;`).join()).toMatch(/permission denied/); }
  });
});

describe.skipIf(!DB)('a visitor pass that has ended', () => {
  it('no longer says who lies where', () => {
    const PASS = `create temporary table t_g as select encode(extensions.gen_random_bytes(18), 'hex') as token; grant select on t_g to anon; update crm.visitor_pass set token_hash = encode(extensions.digest((select token from t_g), 'sha256'), 'hex'), stopped_at = null, expires_at = now() + interval '1 day'
      where id = (select v.id from crm.visitor_pass v join crm.admission a on a.id = v.admission_id and a.status = 'admitted' and a.current_bed_id is not null where v.deleted_at is null limit 1);`;
    const look = `set local role anon; select (x ->> 'works') || '|' || (x ->> 'ward' is not null)::text || '|' || (x ->> 'bed' is not null)::text || '|' || (x ->> 'patient' is not null)::text from (select to_jsonb(crm.api_visitor_pass((select token from t_g))) as x) z; reset role;`;
    expect(tx(PASS, look, `update crm.visitor_pass set stopped_at = now() where token_hash = encode(extensions.digest((select token from t_g), 'sha256'), 'hex');`, look)).toEqual(['true|true|true|true', 'false|false|false|false']);
  });
});

describe.skipIf(!DB)('a death written down by mistake', () => {
  /** A surgery patient with a day and a theatre, who also has a visit booked, a follow-up due and a test advised. */
  const PICK = `create temporary table t_d as select k.person_id as id, k.id as kase, null::uuid as appt from crm.admission_case k where k.centre_id = '${SHILAJ}' and k.closed_at is null and k.deleted_at is null and k.planned_admission_on > crm_private.today_ist()
      and exists (select 1 from crm.ot_booking o where o.admission_case_id = k.id and o.status = 'booked') and not exists (select 1 from crm.admission a where a.admission_case_id = k.id and a.deleted_at is null) limit 1; grant all on t_d to authenticated;
    insert into crm.appointment (centre_id, person_id, consultant_id, slot_start, slot_end, status, appointment_type_id) select k.centre_id, k.person_id, k.consultant_id, now() + interval '5 days', now() + interval '5 days 15 minutes', 'booked', (select id from crm.appointment_type where code = 'FOLLOW_UP' and deleted_at is null limit 1) from crm.admission_case k where k.id = (select kase from t_d); update t_d set appt = (select id from crm.appointment where person_id = t_d.id order by created_at desc limit 1);
    insert into crm.followup_task (centre_id, person_id, step_code, day_offset, owner_role_id, kind, title, due_on, status) select '${SHILAJ}', id, 'DAY7', 7, (select id from crm.role where code = 'followup_desk'), 'call', 'Zz call', crm_private.today_ist() + 9, 'due' from t_d;
    insert into crm.care_order (centre_id, person_id, order_kind, test_name, status) select '${SHILAJ}', id, 'lab', 'Zz test', 'advised' from t_d;`;
  const open = (code: string) => `(select count(*) from crm.task k join crm.task_type y on y.id = k.task_type_id where k.person_id = (select id from t_d) and k.status = 'open' and y.code = '${code}')`;
  const state = `reset role; select concat_ws('|', (select case when closed_at is null then 'case open' else 'case closed' end from crm.admission_case where id = (select kase from t_d)), (select status from crm.appointment where id = (select appt from t_d)),
    (select status from crm.followup_task where title = 'Zz call' and person_id = (select id from t_d)), (select status from crm.care_order where test_name = 'Zz test' and person_id = (select id from t_d)), ${open('SURGERY_REDATE')}, ${open('NO_SHOW_CALLBACK')});`;
  it('is taken back by a manager: the case, the follow-up and the test are open again, and the desks are told what to book', () => {
    expect(tx(PICK, as('91'), `select crm.person_died((select id from t_d), crm_private.today_ist()) is null;`, state, as('93'), `select crm.person_alive((select id from t_d)) is null;`, state)).toEqual(['case closed|cancelled|cancelled|cancelled|0|0', 'case open|cancelled|due|advised|1|1']);
  });
});

describe.skipIf(!DB)('the screen for the log', () => {
  const PUT = (what: string, action: string, diff: string) => `insert into crm.audit_log (centre_id, actor_staff_id, action, table_name, occurred_at, diff) values ('${SHILAJ}', ${id('91')}, '${action}', '${what}', now(), '${diff}'::jsonb);`;
  const CHANGES = (who: string, table: string) => `select x ->> 'changes' from jsonb_array_elements(crm.audit_look('{"what":"change"}'::jsonb) -> 'rows') x where x ->> 'what' = '${table}' and x ->> 'who_id' = (select id::text from crm.staff where mobile = '+919000000091') limit 1;`;
  it('is for those who may see the log, for their own hospital', () => {
    for (const who of ['91', '92', '61', '68']) expect(tx(as(who), `select crm.audit_look('{}'::jsonb);`).join()).toMatch(/not allowed/);
    expect(tx(as('93'), `select crm.audit_look('{"centre":"${VASTRAL}"}'::jsonb);`).join()).toMatch(/not allowed/);
    expect(tx(as('94'), `select 'rows ' || (jsonb_array_length(crm.audit_look('{"centre":"${VASTRAL}","days":"7"}'::jsonb) -> 'rows') >= 0);`)).toEqual(['rows true']);
  });
  it('leaves out amounts, notes and codes for a role that may not see them, and keeps the line', () => {
    const MONEY = PUT('estimate_version', 'update', '{"total_paise": {"from": 100000, "to": 200000}}'); const NOTE = PUT('grievance', 'update', '{"detail": {"from": "The bill was wrong", "to": "The bill is right"}, "status": {"from": "open", "to": "closed"}}'); const CODE = PUT('visitor_pass', 'update', '{"token_hash": {"from": "aa", "to": "bb"}}');
    expect(tx(MONEY, as('94'), CHANGES('94', 'estimate_version'))).toEqual(['[{"f": "total_paise", "to": "200000", "from": "100000"}]']);
    expect(tx(MONEY, as('60'), CHANGES('60', 'estimate_version'))).toEqual(['[{"f": "total_paise", "hidden": true}]']);
    expect(tx(NOTE, as('60'), CHANGES('60', 'grievance'))).toEqual(['[{"f": "detail", "hidden": true}, {"f": "status", "to": "closed", "from": "open"}]']);
    expect(tx(CODE, as('94'), CHANGES('94', 'visitor_pass'))).toEqual(['[{"f": "token_hash", "hidden": true}]']);
  });
  it('the unit head gets one line of work a week for the downloads, not one per list', () => {
    const load = PUT('report:opd', 'export', '{}').replace('now()', "now() - interval '2 days'");
    expect(tx(`update crm.task set status = 'cancelled' where task_type_id = (select id from crm.task_type where code = 'DOWNLOADS_REVIEW') and status = 'open';`, load, load, load, `select crm_private.downloads_weekly() > 0;`, `select crm_private.downloads_weekly() > 0;`,
      `select 'lines ' || count(*) || ' ' || bool_and(k.title ~ '^\\d+ lists were downloaded') from crm.task k join crm.task_type y on y.id = k.task_type_id where y.code = 'DOWNLOADS_REVIEW' and k.status = 'open' and k.centre_id = '${SHILAJ}';`)).toEqual(['lines 1 true']);
  });
});
