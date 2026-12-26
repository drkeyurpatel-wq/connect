/**
 * Every table column and every function call in the code exists, and staff may use it (scripts/check-queries.mjs). On 26 Dec 2026 a column was closed to the browser (0191) and the home-care list, which still asked for
 * it, showed nothing but "could not be loaded". Needs the API of the test copy: TEST_API and TEST_KEY (docs/LOCAL_TEST_COPY.md); skipped without them. Only reads.
 */
import { execFileSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';

const API = process.env.TEST_API ?? ''; const KEY = process.env.TEST_KEY ?? '';
const post = async (path: string, body: object) => (await fetch(`${API}${path}`, { method: 'POST', headers: { apikey: KEY, authorization: `Bearer ${KEY}`, 'content-type': 'application/json', 'content-profile': 'crm' }, body: JSON.stringify(body) })).json();

describe.skipIf(!API || !KEY)('what the code asks the database', () => {
  it('is answered for somebody who is signed in', { timeout: 60_000 }, async () => {
    const once = (await post('/rest/v1/rpc/staff_sign_in', { p_mobile: '+919000000094', p_pin: process.env.TEST_PIN ?? '424242' })) as { email: string; secret: string };
    const { access_token: token } = (await post('/auth/v1/token?grant_type=password', { email: once.email, password: once.secret })) as { access_token: string };
    let out = ''; try { out = execFileSync('node', ['scripts/check-queries.mjs', API, KEY, token]).toString(); } catch (e) { out = (e as { stdout: Buffer }).stdout.toString(); }
    expect(out).toMatch(/different queries/);
    // The tables of the website are not on the test copy.
    const lines = out.split('\n'); expect(lines.flatMap((l, i) => (/^ {2}\S/.test(l) && !l.includes("'public.") ? [`${l.trim()} at ${lines[i + 1]?.trim()}`] : []))).toEqual([]);
  });
});
