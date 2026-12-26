/**
 * The grievance desk (0183): recorded and acknowledged in one step or not at all, linked to the stay, and seen on the chart.
 * Needs the test copy with practice data (docs/LOCAL_TEST_COPY.md); skipped without it. Every try is taken back.
 */
import { execFileSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';

const DB = process.env.TEST_DB ?? ''; const SHILAJ = 'a7a61b81-4fb0-433b-a3d9-7b892ef5a5ea'; const VASTRAL = 'a407f740-eee1-4928-a7fa-33d5f66ba3e5';
const as = (n: string) => `reset role; select set_config('request.jwt.claims', json_build_object('sub', (select auth_user_id from crm.staff where mobile = '+9190000000${n}'), 'role', 'authenticated')::text, true) is null; set local role authenticated;`;
const tx = (...sql: string[]) => { try { return execFileSync('psql', [DB, '-At', '-q', '-v', 'ON_ERROR_STOP=1', '-c', `begin; ${sql.join(' ')} rollback;`], { stdio: ['ignore', 'pipe', 'pipe'] }).toString().trim().split('\n').filter((l) => l !== 'f' && l !== ''); } catch (e) { return ['ERROR ' + ((e as { stderr: Buffer }).stderr.toString().split('\n').find((l) => l.includes('ERROR')) ?? '').replace(/^.*ERROR:\s*/, '')]; } };
const INBED = `create temporary table t_g as select a.id as stay, a.person_id as person, null::uuid as id from crm.admission a join crm.person p on p.id = a.person_id and p.deleted_at is null where a.status = 'admitted' and a.centre_id = '${SHILAJ}' and a.deleted_at is null and not exists (select 1 from crm.grievance g where g.person_id = a.person_id) order by a.id limit 1; grant all on t_g to authenticated;`;
const TAKE = (extra: string) => `update t_g set id = (crm.grievance_take(jsonb_build_object('person_id', person, 'centre_id', '${SHILAJ}', 'complainant_relation', 'patient', 'channel', 'desk', 'category', 'waiting', 'severity', 'minor', 'detail', 'Waited two hours for the report') || '${extra}'::jsonb) ->> 'id')::uuid;`;
const row = `reset role; select g.status || '|' || (g.admission_id is not distinct from (select stay from t_g)) || '|' || coalesce((select mobile from crm.staff s where s.id = g.owner_staff_id), '-') || '|' || coalesce(round(extract(epoch from g.target_at - g.received_at) / 86400)::text, '-') || '|' || (select string_agg(tt.code || ' ' || k.status, ', ' order by k.created_at, tt.code) from crm.task k join crm.task_type tt on tt.id = k.task_type_id where k.subject_id = g.id) from crm.grievance g where g.id = (select id from t_g);`;

describe.skipIf(!DB)('a grievance is recorded', () => {
  it('a patient in a bed: it belongs to the stay, and the coordinator has to tell them', () => { expect(tx(INBED, as('71'), TAKE('{}'), row)).toEqual(['open|true|-|-|GRIEVANCE_ACK open']); });
  it('not about the stay when the desk says so', () => { expect(tx(INBED, as('71'), TAKE('{"stay": false}'), row)[0]).toContain('open|false|'); });
  it('told at once: acknowledged in the same step, with the time limit from Settings', () => {
    expect(tx(INBED, as('71'), TAKE('{"told": true}'), row)).toEqual(['acknowledged|true|+919000000071|3|GRIEVANCE_ACK done, GRIEVANCE_RESOLVE_MINOR open']);
    expect(tx(INBED, `update crm.sla_policy set target_minutes = 1440 where code = 'GRIEVANCE_MINOR_3D';`, as('71'), `select crm.grievance_desk(null) -> 'limits' ->> 'minor';`, TAKE('{"told": true}'), row).map((x) => x.split('|')[3] ?? x)).toEqual(['1440', '1']);
  });
  it('given to somebody of another hospital: nothing is saved at all', () => {
    const other = `(select s.id from crm.staff s join crm.staff_role sr on sr.staff_id = s.id and sr.active and sr.deleted_at is null where s.active and s.deleted_at is null and not exists (select 1 from crm.staff_role x where x.staff_id = s.id and x.active and x.deleted_at is null and (x.centre_id is null or x.centre_id = '${SHILAJ}')) limit 1)`;
    const out = tx(INBED, `alter table t_g add column n int, add column other uuid; update t_g set n = (select count(*) from crm.grievance), other = ${other};`, `do $x$ declare v jsonb; begin perform set_config('request.jwt.claims', json_build_object('sub', (select auth_user_id from crm.staff where mobile = '+919000000071'), 'role', 'authenticated')::text, true); begin select crm.grievance_take(jsonb_build_object('person_id', person, 'centre_id', '${SHILAJ}', 'complainant_relation', 'patient', 'channel', 'desk', 'category', 'food', 'severity', 'minor', 'detail', 'The food was cold', 'told', true, 'owner_staff_id', other)) into v from t_g; exception when others then perform set_config('test.said', sqlerrm, true); end; end $x$;`, `select current_setting('test.said') || '|' || ((select count(*) from crm.grievance) = (select n from t_g));`);
    expect(out).toEqual(['Pick someone who works at this centre|true']);
  });
  it('somebody who is no patient, by name; and refused without a name or without words', () => {
    const take = (p: string) => `select coalesce(crm.grievance_take('${p}'::jsonb) ->> 'status', '-');`; const base = `"centre_id": "${SHILAJ}", "complainant_relation": "visitor", "channel": "phone", "category": "facility", "severity": "minor"`;
    expect(tx(as('71'), take(`{${base}, "complainant_name": "Zz Visitor", "detail": "The lift did not work"}`))).toEqual(['open']); expect(tx(as('71'), take(`{${base}, "detail": "The lift did not work"}`))[0]).toContain('write the name'); expect(tx(as('71'), take(`{${base}, "complainant_name": "Zz Visitor", "detail": "no"}`))[0]).toContain('Write what the grievance is');
  });
  it('desks without the right can neither open the screen nor save', () => {
    for (const n of ['74', '72', '95']) expect(tx(as(n), `select crm.grievance_desk(null);`)[0]).toContain('not allowed'); expect(tx(as('71'), `select crm.grievance_desk('${VASTRAL}') ->> 'centre';`)).toEqual([SHILAJ]); expect(tx(as('71'), `select crm.grievance_take('{"centre_id": "${VASTRAL}", "complainant_name": "Zz Visitor", "detail": "The lift did not work"}'::jsonb);`)[0]).toContain('not allowed');
  });
});

describe.skipIf(!DB)('one grievance and the chart', () => {
  it('the page knows the patient, what they said before and what was found for the same kind', () => {
    expect(tx(INBED, as('71'), TAKE('{}'), `insert into t_g (person) select person from t_g; select (j -> 'person' ->> 'id' = (select person::text from t_g limit 1)) || '|' || (j ->> 'manage') || '|' || (j ->> 'close') || '|' || jsonb_array_length(j -> 'before') || '|' || ((j -> 'same' ->> 'n')::int > 0) || '|' || (jsonb_array_length(j -> 'people') > 5) from (select crm.grievance_page((select id from t_g where id is not null)) j) x;`)).toEqual(['true|true|false|0|true|true']);
    expect(tx(INBED, as('71'), TAKE('{}'), TAKE('{"category": "food", "detail": "The food was cold again"}'), `select jsonb_array_length(j -> 'before') || '|' || (j -> 'before' -> 0 ->> 'category') from (select crm.grievance_page((select id from t_g)) j) x;`)).toEqual(['1|waiting']);
  });
  it('who may not read grievances gets nothing, also not from the chart', () => {
    const page = `select coalesce(crm.grievance_page((select id from t_g))::text, 'nothing');`; const chart = `select coalesce(crm.chart((select person from t_g)) -> 'facts' -> 'complaint' ->> 'what', 'nothing');`;
    expect(tx(INBED, as('71'), TAKE('{}'), chart, as('95'), page, chart, as('93'), chart)).toEqual(['waiting', 'nothing', 'nothing', 'waiting']);
  });
  it('on the chart it leads to the register, and is gone when it is resolved', () => {
    const c = `select coalesce(crm.chart((select person from t_g)) -> 'facts' -> 'complaint' ->> 'href', 'nothing') = '/grievances/' || (select id from t_g);`; const log = `select count(*) from jsonb_array_elements(crm.chart((select person from t_g)) -> 'log') l where l ->> 'kind' = 'complaint' and l ->> 'href' = '/grievances/' || (select id from t_g);`;
    expect(tx(INBED, as('71'), TAKE('{"told": true}'), c, log, `select 'resolved' from (select crm.grievance_step((select id from t_g), 'resolve', '{"resolution_note": "Said sorry, the report was given", "complainant_informed": true}'::jsonb)) x;`, c, log)).toEqual(['t', '1', 'resolved', '1']);
  });
});
