/**
 * Every step a signed-in person may call can also write what it says it writes. Two steps were refused for every desk for days, because the right to write
 * the table had been taken away while the step still wrote with the rights of the person: adding a patient, and writing down a consent.
 * Needs the test copy with practice data (docs/LOCAL_TEST_COPY.md); skipped without it. Every try is taken back.
 */
import { execFileSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';

const DB = process.env.TEST_DB ?? ''; const SHILAJ = 'a7a61b81-4fb0-433b-a3d9-7b892ef5a5ea';
const run = (sql: string): string => { try { return execFileSync('psql', [DB, '-At', '-v', 'ON_ERROR_STOP=1', '-q', '-c', sql], { stdio: ['ignore', 'pipe', 'pipe'] }).toString().trim(); } catch (e) { return `ERROR ${(e as { stderr: Buffer }).stderr.toString()}`; } };
const as = (last2: string) => `select set_config('request.jwt.claims', json_build_object('sub', auth_user_id, 'role', 'authenticated')::text, true) is not null from crm.staff where mobile = '+9190000000${last2}'; set local role authenticated;`;
const tx = (...sql: string[]) => run(`begin; ${sql.join(' ')} rollback;`).split('\n').filter((x) => x !== 't' && x !== 'f' && x !== '');

describe.skipIf(!DB)('steps that write', () => {
  it('none of them writes a table that the signed-in person may not write', () => {
    expect(run(`with f as (select p.oid::regprocedure::text as fn, p.prosrc from pg_proc p where p.pronamespace in ('crm'::regnamespace, 'crm_private'::regnamespace) and p.prokind = 'f' and not p.prosecdef and has_function_privilege('authenticated', p.oid, 'execute')),
        w as (select f.fn, lower(m[1]) as verb, ('crm.' || m[2]) as tab from f cross join lateral regexp_matches(f.prosrc, '(insert into|update|delete from)\\s+crm\\.([a-z_]+)', 'gi') m)
      select coalesce(string_agg(distinct fn || ' ' || verb || ' ' || tab, '; '), 'none') from w where to_regclass(tab) is not null and not (case when verb like 'insert%' then has_any_column_privilege('authenticated', tab, 'INSERT') when verb = 'update' then has_any_column_privilege('authenticated', tab, 'UPDATE') else has_table_privilege('authenticated', tab, 'DELETE') end)`)).toBe('none');
  });
  const add = `select crm.person_create(p_centre_id => '${SHILAJ}', p_full_name => 'Zz Added By Hand', p_mobile => '9000088877', p_gender => 'female', p_city => 'Bopal', p_preferred_language => 'gu', p_is_training => true) ->> 'status';`;
  it.each(['91', '95', '96', '93', '64', '66', '71'])('the desk of login %s adds a patient', (who) => { expect(tx(as(who), add)).toEqual(['created']); });
  it.each(['92', '61', '72', '74', '67'])('the desk of login %s may not', (who) => { expect(tx(as(who), add).join()).toMatch(/not allowed to add patients/); });
  it('a second record of the same person is asked about first', () => { expect(tx(as('91'), add, add)).toEqual(['created', 'duplicate_suspected']); });
  it('what a patient agrees to is written down, by the desks that keep the record', () => {
    const say = `select crm.consent_record((select id from crm.person where health1_id = 'H1-90000556'), '${SHILAJ}', 'reminders', 'whatsapp', true, 'v1', 'staff')::text ~ '^[0-9a-f-]{36}$' as saved;`;
    expect(run(`begin; ${as('91')} ${say} rollback;`)).toMatch(/t$/); expect(tx(as('61'), say).join()).toMatch(/not allowed/);
  });
});
