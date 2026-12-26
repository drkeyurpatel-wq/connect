/**
 * What an enquiry is about (0200): somebody who only left a name and a number on the page of an advertisement still answered to something, and the desk reads it.
 * Needs the test copy with practice data (docs/LOCAL_TEST_COPY.md); skipped without it. Every try is taken back.
 */
import { execFileSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';

const DB = process.env.TEST_DB ?? ''; const SHILAJ = 'a7a61b81-4fb0-433b-a3d9-7b892ef5a5ea';
const run = (sql: string): string => { try { return execFileSync('psql', [DB, '-At', '-v', 'ON_ERROR_STOP=1', '-q', '-c', sql], { stdio: ['ignore', 'pipe', 'pipe'] }).toString().trim(); } catch (e) { return `ERROR ${(e as { stderr: Buffer }).stderr.toString().trim()}`; } };
const tx = (...sql: string[]) => run(`begin; ${sql.join(' ')} rollback;`).split('\n').filter((x) => x !== '' && x !== 't' && x !== 'f');
const as = (last2: string) => `select set_config('request.jwt.claims', json_build_object('sub', auth_user_id, 'role', 'authenticated')::text, true) is not null from crm.staff where mobile = '+9190000000${last2}';`;
/** A campaign with a page, and an enquiry through it, as the public form sends it. */
const comes = (more: string, campaign = 'true') => `
  create temporary table t_c as select gen_random_uuid() as id;
  insert into crm.campaign (id, centre_id, source_id, code, name, kind, short_code, active, starts_on) select id, '${SHILAJ}', (select id from crm.source where code = 'SOCIAL'), 'TRY-KNEE', 'Instagram: try', 'online', 'tryknee', true, current_date from t_c;
  insert into crm.landing_page (slug, title, template, language, status, blocks, centre_id, campaign_id) select 'try-knee', 'Knee pain? Walk again', 'specialty', 'en', 'draft', '[]', '${SHILAJ}', id from t_c;
  create temporary table t_l as select (crm_private.lead_intake(jsonb_build_object('full_name', 'Zz Asks Nothing', 'mobile', '9000088001', 'centre_id', '${SHILAJ}', 'source_code', 'SOCIAL', 'campaign_code', case when ${campaign} then 'TRY-KNEE' end,
    'kind', 'form', 'landing_page_url', 'https://example.org/p/try-knee?utm_source=ig') || '${more}'::jsonb) ->> 'lead_id')::uuid as id;
  select crm_private.line_refresh_people(array(select person_id from crm.lead where id = (select id from t_l))) is not null;`;
const LINE = `select 'what ' || coalesce(what, '-') from crm.line_row where subject_id = (select id from t_l);`;

describe.skipIf(!DB)('an enquiry without a word of its own', () => {
  it('reads what the patient answered to: the title of the page', () => { expect(tx(comes('{}'), LINE)).toEqual(['what Knee pain? Walk again']); });
  it('reads the campaign when no page is known, and stays empty when nothing is', () => {
    expect(tx(comes('{"landing_page_url": null}'), LINE)).toEqual(['what Instagram: try']); expect(tx(comes('{"landing_page_url": null}', 'false'), LINE)).toEqual(['what -']);
  });
  it('the words of the patient go first', () => { expect(tx(comes('{"concern": "Swelling after a fall"}'), LINE)).toEqual(['what Swelling after a fall']); });
  it('the chart says which advertisement brought the patient', () => {
    const out = tx(comes('{}'), as('95'), `select x ->> 'kind' || ' ' || (x ->> 'what') || ' / ' || coalesce(x ->> 'note', '-') from jsonb_array_elements(crm_private.chart_log((select person_id from crm.lead where id = (select id from t_l)), 20)) x where x ->> 'kind' = 'enquiry';`);
    expect(out).toEqual(['enquiry Instagram: try / Knee pain? Walk again']);
  });
  it('nobody reads it past the rules: the helper is not open to signed-in staff', () => { expect(run(`select has_function_privilege('authenticated', 'crm_private.lead_brought_by(uuid)', 'execute');`)).toBe('f'); });
});
