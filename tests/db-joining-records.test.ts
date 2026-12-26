/**
 * One person, one Health1 ID: two records of the same patient are joined, whatever both of them have, and the undo brings back exactly what was there.
 * Needs the test copy with practice data (docs/LOCAL_TEST_COPY.md); skipped without it. Every try is taken back.
 */
import { execFileSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';

const DB = process.env.TEST_DB ?? ''; const SHILAJ = 'a7a61b81-4fb0-433b-a3d9-7b892ef5a5ea';
const run = (sql: string): string => { try { return execFileSync('psql', [DB, '-At', '-v', 'ON_ERROR_STOP=1', '-q', '-c', sql], { stdio: ['ignore', 'pipe', 'pipe'] }).toString().trim(); } catch (e) { return `ERROR ${(e as { stderr: Buffer }).stderr.toString()}`; } };
const as = (last2: string) => `select set_config('request.jwt.claims', json_build_object('sub', auth_user_id, 'role', 'authenticated')::text, true) is not null from crm.staff where mobile = '+9190000000${last2}';`;
const tx = (...sql: string[]) => run(`begin; ${sql.join(' ')} rollback;`).split('\n').filter((x) => x !== 't' && x !== 'f' && x !== '');

/** Two patients of the hospital with something open each, not in a bed and without a card. */
const TWO = `create temporary table t_two as select (array_agg(z.person_id order by z.person_id))[1] as a, (array_agg(z.person_id order by z.person_id))[2] as b from (select l.person_id from crm.line_row l join crm.person p on p.id = l.person_id and p.deleted_at is null and p.died_on is null where l.centre_id = '${SHILAJ}' and l.open and l.kind in ('order', 'case')
    and not exists (select 1 from crm.admission x where x.person_id = l.person_id and x.status in ('arrived', 'admitted')) and not exists (select 1 from crm.loyalty_card x where x.holder_person_id = l.person_id) group by 1 order by 1 limit 2) z;`;
/** Both write on WhatsApp, both are registered for the same event (the second one was there), and both are on one family card. */
const BOTH = `insert into crm.conversation (centre_id, person_id, last_preview, unread_count) select '${SHILAJ}', x, 'Hello', 1 from t_two, unnest(array[a, b]) x where not exists (select 1 from crm.conversation c where c.person_id = x);
  insert into crm.whatsapp_message (centre_id, conversation_id, person_id, direction, body, status) select '${SHILAJ}', c.id, c.person_id, 'in', 'Is my report ready?', 'received' from crm.conversation c, t_two where c.person_id in (a, b);
  insert into crm.programme_registration (centre_id, programme_id, person_id, status) select '${SHILAJ}', (select id from crm.programme order by created_at limit 1), x, 'registered' from t_two, unnest(array[a, b]) x where not exists (select 1 from crm.programme_registration r where r.person_id = x);
  insert into crm.programme_attendance (centre_id, programme_id, registration_id, day_number) select '${SHILAJ}', r.programme_id, r.id, d from crm.programme_registration r, t_two, generate_series(1, 2) d where (r.person_id = b) or (r.person_id = a and d = 1);
  insert into crm.loyalty_member (centre_id, card_id, person_id) select c.centre_id, c.id, x from (select * from crm.loyalty_card where status = 'active' and deleted_at is null order by id limit 1) c, t_two, unnest(array[a, b]) x;`;
const JOIN = `select crm.person_merge(a, b, 'Same patient, seen twice') is not null from t_two;`;
const UNDO = `select crm.person_unmerge((select id from crm.person_merge_log order by created_at desc limit 1)) is null;`;
/** Every row of every table that names one of the two, with its owner and whether it is there. */
const PRINT = `create or replace function pg_temp.print() returns text language plpgsql as $f$ declare r record; v text; out text := ''; begin
  for r in select c.table_name as t, c.column_name as c from information_schema.columns c join information_schema.columns d on d.table_schema = 'crm' and d.table_name = c.table_name and d.column_name = 'deleted_at' join pg_class z on z.relname = c.table_name and z.relnamespace = 'crm'::regnamespace and z.relkind = 'r' and not z.relispartition
      where c.table_schema = 'crm' and c.column_name in ('person_id', 'holder_person_id') order by 1, 2 loop
    execute format('select string_agg(id::text || %I::text || (deleted_at is null)::text, '','' order by id) from crm.%I where %I in (select a from t_two union select b from t_two)', r.c, r.t, r.c) into v; out := out || r.t || ':' || coalesce(md5(v), '-') || ' '; end loop;
  select string_agg(w.id::text || w.conversation_id::text, ',' order by w.id) into v from crm.whatsapp_message w where w.person_id in (select a from t_two union select b from t_two); out := out || 'messages:' || coalesce(md5(v), '-') || ' ';
  select string_agg(w.id::text || w.registration_id::text, ',' order by w.id) into v from crm.programme_attendance w where w.registration_id in (select id from crm.programme_registration where person_id in (select a from t_two union select b from t_two)); out := out || 'days:' || coalesce(md5(v), '-') || ' ';
  select string_agg(kind || subject_id::text || person_id::text, ',' order by kind, subject_id) into v from crm.line_row where open and person_id in (select a from t_two union select b from t_two); out := out || 'line:' || coalesce(md5(v), '-') || ' ';
  select string_agg(concat_ws('|', id, date_of_birth, gender, city, area, pincode, household_id, deleted_at is null, merged_into_id), ',' order by id) into v from crm.person where id in (select a from t_two union select b from t_two); return out || 'people:' || md5(v); end $f$;`;

describe.skipIf(!DB)('two records of one patient', () => {
  it('are joined by a manager, and the patient line follows at once', () => {
    expect(tx(TWO, as('93'), `create temporary table t_n as select count(*) as n from crm.line_row, t_two where open and person_id in (a, b);`, JOIN, `select (select count(*) from crm.line_row, t_two where open and person_id = b) || ' left, all with the kept one: ' || ((select count(*) from crm.line_row, t_two where open and person_id = a) >= (select n from t_n) - 1);`, `select (deleted_at is not null) || '|' || (merged_into_id = (select a from t_two)) from crm.person where id = (select b from t_two);`))
      .toEqual(['0 left, all with the kept one: true', 'true|true']);
  });
  it('also when both have a chat, the same event and the same family card', () => {
    expect(tx(TWO, BOTH, as('93'), JOIN,
      `select count(*) || ' chat, ' || (select count(*) from crm.whatsapp_message w, t_two where w.conversation_id = (select id from crm.conversation where person_id = a and deleted_at is null) and w.body = 'Is my report ready?') || ' messages, unread ' || min(unread_count) from crm.conversation c, t_two where c.person_id = a and c.deleted_at is null;`,
      `select count(*) || ' registration, days ' || (select string_agg(day_number::text, ',' order by day_number) from crm.programme_attendance x where x.registration_id = (select r.id from crm.programme_registration r, t_two where r.person_id = a and r.deleted_at is null)) from crm.programme_registration r, t_two where r.person_id = a and r.deleted_at is null;`,
      `select count(*) || ' place on the card' from crm.loyalty_member l, t_two where l.person_id = a and l.deleted_at is null and l.removed_at is null;`)).toEqual(['1 chat, 2 messages, unread 2', '1 registration, days 1,2', '1 place on the card']);
  });
  it('the undo brings back exactly what was there', () => {
    const [before, joined, after] = tx(TWO, BOTH, PRINT, as('93'), `select crm_private.line_refresh(array[a, b]) is null from t_two;`, `select pg_temp.print();`, JOIN, `select pg_temp.print();`, UNDO, `select pg_temp.print();`);
    expect(before).toMatch(/people:/); expect(joined).not.toEqual(before); expect(after).toEqual(before);
  });
  it('are not joined when both are in a bed, when each has a card, or by a desk without the right', () => {
    expect(tx(`create temporary table t_two as select (array_agg(person_id order by person_id))[1] as a, (array_agg(person_id order by person_id))[2] as b from crm.admission where status = 'admitted' and deleted_at is null and centre_id = '${SHILAJ}';`, as('93'), JOIN).join()).toMatch(/two people/);
    expect(tx(`create temporary table t_two as select (array_agg(holder_person_id order by id))[1] as a, (array_agg(holder_person_id order by id))[2] as b from crm.loyalty_card c where status = 'active' and deleted_at is null and not exists (select 1 from crm.admission x where x.person_id = c.holder_person_id and x.status = 'admitted');`, as('94'), JOIN).join()).toMatch(/End one of the two cards/);
    expect(tx(TWO, as('91'), JOIN).join()).toMatch(/not allowed to merge/); expect(tx(TWO, as('93'), JOIN, as('91'), UNDO).join()).toMatch(/not allowed to undo/);
  });
});
