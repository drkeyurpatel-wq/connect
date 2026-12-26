/**
 * One computer cannot close a form for everybody (0217): requests count for the address they come from, not for all visitors of a page together.
 * Needs the test copy with practice data (docs/LOCAL_TEST_COPY.md); skipped without it. Every try is taken back.
 */
import { execFileSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';

const DB = process.env.TEST_DB ?? ''; const SHILAJ = 'a7a61b81-4fb0-433b-a3d9-7b892ef5a5ea';
const run = (sql: string): string => { try { return execFileSync('psql', [DB, '-At', '-v', 'ON_ERROR_STOP=1', '-q', '-c', sql], { stdio: ['ignore', 'pipe', 'pipe'] }).toString().trim(); } catch (e) { return `ERROR ${(e as { stderr: Buffer }).stderr.toString().trim()}`; } };
const tx = (...sql: string[]) => run(`begin; ${sql.join(' ')} rollback;`).split('\n').filter((x) => x !== 't' && x !== '');
/** The address the app says, and the server the request really comes through. */
const from = (said: string | null, via: string | null = '198.51.100.7') => `reset role; select set_config('request.headers', '${JSON.stringify({ ...(said ? { 'x-h1-from': said } : {}), ...(via ? { 'cf-connecting-ip': via } : {}) })}', true) is not null; set local role anon;`;
let n = 0;
const ask = () => `select coalesce(j ->> 'error', 'taken') from (select crm.api_enquiry(jsonb_build_object('full_name', 'Zz Door ${(n += 1)}', 'mobile', '+9198123${String(10000 + n)}', 'consent', 'true', 'centre', '${SHILAJ}')) as j) z;`;
const often = (what: string, who: string, k: number, ago = '1 minute') => `reset role; insert into crm_private.asked_lately (what, who, n, since) values ('${what}', '${who}', ${k}, now() - interval '${ago}') on conflict (what, who) do update set n = excluded.n, since = excluded.since;`;

describe.skipIf(!DB)('the enquiry form', () => {
  it('counts for one address and not for everybody: the next patient gets through', () => {
    expect(tx(often('enquiry 10m', '203.0.113.9', 29), from('203.0.113.9'), ask(), ask(), from('203.0.113.10'), ask())).toEqual(['taken', 'busy', 'taken']);
    expect(tx(often('enquiry day', '203.0.113.9', 200, '3 hours'), from('203.0.113.9'), ask())).toEqual(['busy']);
  });
  it('opens again when the ten minutes are over', () => { expect(tx(often('enquiry 10m', '203.0.113.9', 500, '11 minutes'), from('203.0.113.9'), ask(), ask())).toEqual(['taken', 'taken']); });
  it('counts a home or an office with its block of long addresses as one', () => { expect(tx(often('enquiry 10m', '2001:db8:1:1::/64', 30), from('2001:db8:1:1::abcd'), ask(), from('2001:db8:1:2::abcd'), ask())).toEqual(['busy', 'taken']); });
  it('counts the server too, so that made-up addresses do not help', () => {
    expect(tx(often('enquiry 10m via', '198.51.100.7', 300), from('203.0.113.77'), ask(), from('203.0.113.77', '198.51.100.8'), ask())).toEqual(['busy', 'taken']);
  });
  it('the version before says no address: all its visitors come through one server, and are not taken for one computer', () => {
    expect(tx(often('enquiry 10m', '198.51.100.7', 100), often('enquiry 10m via', '198.51.100.7', 100), from(null), ask())).toEqual(['taken']); expect(tx(from(null, null), ask())).toEqual(['taken']);
    expect(tx(from('not an address'), ask())).toEqual(['taken']);
  });
  it('keeps a number for an address, and nobody can read it from outside', () => {
    expect(tx(from('203.0.113.9'), ask(), ask(), `reset role; select what || ' ' || who || ' ' || n from crm_private.asked_lately where who in ('203.0.113.9', '198.51.100.7') and what like 'enquiry%' order by 1;`)).toEqual(['taken', 'taken', 'enquiry 10m 203.0.113.9 2', 'enquiry 10m via 198.51.100.7 2', 'enquiry day 203.0.113.9 2', 'enquiry day via 198.51.100.7 2']);
    for (const role of ['anon', 'authenticated']) { expect(run(`select has_table_privilege('${role}', 'crm_private.asked_lately', 'select')`)).toBe('f'); expect(run(`select has_function_privilege('${role}', 'crm_private.too_often(text)', 'execute')`)).toBe('f'); }
  });
  it('the registration to an event has the same limit', () => {
    const page = `update crm.programme set registration_open = true, capacity = null where id = (select id from crm.programme where deleted_at is null order by id limit 1); update crm.programme_category set active = false where programme_id = (select id from crm.programme where deleted_at is null order by id limit 1); update crm.landing_page set status = 'published', programme_id = (select id from crm.programme where deleted_at is null order by id limit 1) where slug = 'demo-heart-check';`;
    const register = `select coalesce(j ->> 'error', 'in') from (select crm.api_public_programme_register(p_slug => 'demo-heart-check', p_name => 'Zz Door', p_mobile => '+919812309999', p_organisation => null, p_city => null, p_category => null, p_consent => true) as j) z;`;
    expect(tx(page, often('programme 10m', '203.0.113.9', 30), from('203.0.113.9'), register, from('203.0.113.10'), register)).toEqual(['We are receiving many requests. Please try again in a minute.', 'in']);
  });
});
