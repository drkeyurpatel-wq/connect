/**
 * What desks see of each other: what is open for a patient beside a chat or a booking, names of colleagues, and the free times of all doctors.
 * Needs the test copy with practice data (docs/LOCAL_TEST_COPY.md); skipped without it. Every try is taken back.
 */
import { execFileSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';

const DB = process.env.TEST_DB ?? ''; const SHILAJ = 'a7a61b81-4fb0-433b-a3d9-7b892ef5a5ea'; const VASTRAL = 'a407f740-eee1-4928-a7fa-33d5f66ba3e5';
const run = (sql: string): string => { try { return execFileSync('psql', [DB, '-At', '-v', 'ON_ERROR_STOP=1', '-q', '-c', sql], { stdio: ['ignore', 'pipe', 'pipe'] }).toString().trim(); } catch (e) { return `ERROR ${(e as { stderr: Buffer }).stderr.toString()}`; } };
const as = (last2: string) => `select set_config('request.jwt.claims', json_build_object('sub', auth_user_id, 'role', 'authenticated')::text, true) is not null from crm.staff where mobile = '+9190000000${last2}';`;
const tx = (...sql: string[]) => run(`begin; ${sql.join(' ')} rollback;`).split('\n').filter((x) => x !== 't' && x !== 'f' && x !== '');
const USER = 'set local role authenticated;'; const DOC = `(select id from crm.consultant where staff_id = (select id from crm.staff where mobile = '+919000000092') limit 1)`;
/** A surgery case of another doctor, and one of the doctor of login 92. */
const TWO = `create temporary table t_p as select (select person_id from crm.line_row where centre_id = '${SHILAJ}' and open and kind = 'case' and consultant_id <> ${DOC} and not exists (select 1 from crm.line_row o where o.person_id = line_row.person_id and o.consultant_id = ${DOC}) and not exists (select 1 from crm.opd_visit v where v.person_id = line_row.person_id and v.consultant_id = ${DOC})
      and not exists (select 1 from crm.appointment v where v.person_id = line_row.person_id and v.consultant_id = ${DOC}) and not exists (select 1 from crm.second_opinion v where v.person_id = line_row.person_id) and not exists (select 1 from crm.admission v where v.person_id = line_row.person_id) and not exists (select 1 from crm.care_order v where v.person_id = line_row.person_id and v.consultant_id = ${DOC}) order by person_id limit 1) as other, (select person_id from crm.line_row where centre_id = '${SHILAJ}' and open and kind = 'case' and consultant_id = ${DOC} order by person_id limit 1) as own; grant select on t_p to authenticated;`;
const aside = (who: 'own' | 'other') => `crm.patient_aside((select ${who} from t_p), '${SHILAJ}')`;

describe.skipIf(!DB)('what is open beside a patient', () => {
  it('nothing at all for the guard, and for a doctor only his own patients', () => {
    expect(tx(TWO, as('74'), USER, `select coalesce(${aside('own')}::text, 'nothing');`)).toEqual(['nothing']);
    expect(tx(TWO, as('92'), USER, `select coalesce(${aside('other')}::text, 'nothing');`, `select ${aside('own')} -> 'person' ->> 'id' = (select own::text from t_p), 'x';`)).toEqual(['nothing', 't|x']);
  });
  it('every desk reads that something is open; the words only where the desk works', () => {
    const words = `select string_agg(distinct (o ->> 'kind') || ' ' || (o ->> 'may') || ' ' || ((o ->> 'what') is not null), ', ') from jsonb_array_elements(${aside('own')} -> 'open') o where o ->> 'kind' = 'case';`;
    expect(tx(TWO, as('95'), USER, words)).toEqual(['case false false']); expect(tx(TWO, as('64'), USER, words)).toEqual(['case true true']);
  });
  it('the number only for desks that call', () => { expect(tx(TWO, as('70'), USER, `select ${aside('own')} -> 'person' ->> 'phones';`)).toEqual(['[]']); });
});

describe.skipIf(!DB)('names of colleagues', () => {
  it('are read by every desk, and nothing else of the staff list', () => {
    expect(tx(as('95'), USER, `select crm.staff_names(array(select owner_staff_id from crm.lead where owner_staff_id is not null and centre_id = '${SHILAJ}' limit 1)) <> '{}'::jsonb, 'x';`, `select count(*) from crm.staff where mobile <> '+919000000095';`)).toEqual(['t|x', '0']);
    expect(run(`begin; select set_config('request.jwt.claims', '', true); set local role authenticated; select coalesce(crm.staff_names(array(select id from crm.staff limit 1))::text, 'nothing'); rollback;`).split('\n').pop()).toMatch(/^(\{\}|nothing)$/);
  });
  it('stand in the lists of desks that may not read the staff list', () => {
    expect(tx(as('95'), USER, `select count(*) filter (where assigned_name is not null) > 0, 'x' from (select assigned_name from crm.conversation_live where assigned_staff_id is not null limit 50) x;`)).toEqual(['t|x']);
  });
  it('a chat goes only to somebody who may answer chats at that hospital', () => {
    const chat = `(select id from crm.conversation where centre_id = '${SHILAJ}' and status = 'open' and deleted_at is null order by id limit 1)`; const give = (last2: string) => `select crm.conversation_assign(${chat}, (select id from crm.staff where mobile = '+9190000000${last2}'));`;
    expect(tx(as('62'), give('74')).join()).toMatch(/ERROR/); expect(tx(as('62'), give('95'), `select s.mobile from crm.conversation c join crm.staff s on s.id = c.assigned_staff_id where c.id = ${chat};`)).toEqual(['+919000000095']);
    expect(tx(as('62'), USER, `select bool_and(x ->> 'name' is not null and x ->> 'desk' is not null) and jsonb_array_length(crm.chat_people('${SHILAJ}')) > 0, 'x' from jsonb_array_elements(crm.chat_people('${SHILAJ}')) x;`)).toEqual(['t|x']);
  });
});

describe.skipIf(!DB)('the free times of all doctors', () => {
  it('are the same as asked doctor by doctor', () => {
    expect(tx(as('95'), `select string_agg(x ->> 'name', ', ') from jsonb_array_elements(crm.booking_week('${SHILAJ}', crm_private.today_ist() + 1, 8) -> 'doctors') x cross join lateral (select jsonb_agg(jsonb_array_length(y -> 'free') order by y ->> 'day') as n, jsonb_agg(y -> 'free' -> 0 order by y ->> 'day') as f from jsonb_array_elements(crm.slots_ahead((x ->> 'id')::uuid, '${SHILAJ}', crm_private.today_ist() + 1, 8)) y) z
      where (select jsonb_agg(coalesce(nullif(v, 'null'::jsonb), '0'::jsonb) order by i) from jsonb_array_elements(x -> 'free') with ordinality q(v, i)) <> z.n or (select jsonb_agg(coalesce((v #>> '{}')::timestamptz::text, '-') order by i) from jsonb_array_elements(x -> 'at') with ordinality q(v, i)) <> (select jsonb_agg(coalesce((v #>> '{}')::timestamptz::text, '-') order by i) from jsonb_array_elements(z.f) with ordinality q(v, i));`)).toEqual([]);
  });
  it('a doctor sees only himself, a desk without appointments and another hospital nothing', () => {
    expect(tx(as('92'), USER, `select jsonb_array_length(crm.booking_week('${SHILAJ}') -> 'doctors');`)).toEqual(['1']);
    expect(tx(as('74'), USER, `select coalesce(crm.booking_week('${SHILAJ}')::text, 'nothing');`)).toEqual(['nothing']); expect(tx(as('95'), USER, `select coalesce(crm.booking_week('${VASTRAL}')::text, 'nothing');`)).toEqual(['nothing']);
  });
});
