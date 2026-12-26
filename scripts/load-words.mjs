/**
 * Puts the words of supabase/seed/translations.tsv into the database, the same way Settings > Screen labels saves them: signed in as a
 * person who may change settings for all hospitals, with that person's own rights.
 *
 *   MOBILE=9000000000 PIN=000000 node scripts/load-words.mjs <address of the project> <publishable key> [--change "English text"]… [--change-all]
 *
 * Words that are not there yet are added. A word that is there already is left alone, so wording corrected on the screen is never lost.
 * With --change the wording of that one label is taken from the file, with --change-all that of every label; never of one that somebody
 * who speaks the language has ticked as checked.
 */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

const [api, key, ...rest] = process.argv.slice(2);
const { MOBILE, PIN } = process.env;
if (!api || !key || !MOBILE || !PIN) { console.error('Give the address and the key, and set MOBILE and PIN.'); process.exit(2); }
const all = rest.includes('--change-all');
const change = new Set(rest.flatMap((a, i) => (a === '--change' ? [rest[i + 1]] : [])).filter(Boolean));

async function ask(path, { method = 'GET', body, headers = {} } = {}, token = key) {
  const r = await fetch(`${api}${path}`, {
    method, body: body === undefined ? undefined : JSON.stringify(body),
    headers: { apikey: key, authorization: `Bearer ${token}`, 'content-type': 'application/json', 'accept-profile': 'crm', 'content-profile': 'crm', ...headers },
  });
  const text = await r.text();
  if (!r.ok) throw new Error(`${method} ${path.split('?')[0]}: ${r.status} ${text.slice(0, 300)}`);
  return text ? JSON.parse(text) : null;
}

const rows = readFileSync(new URL('../supabase/seed/translations.tsv', import.meta.url), 'utf8').split('\n')
  .filter((l) => l && !l.startsWith('#')).map((l) => l.split('\t'))
  .map(([k, en, gu, hi]) => ({ key: k || `w.${createHash('md5').update(en).digest('hex').slice(0, 14)}`, en, gu, hi, reviewed: false }));

const first = await ask('/rest/v1/rpc/staff_sign_in', { method: 'POST', body: { p_mobile: `+91${MOBILE.replace(/\D/g, '').slice(-10)}`, p_pin: PIN } });
if (!first?.ok) { console.error('Sign-in was refused.'); process.exit(1); }
const { access_token: token } = await ask('/auth/v1/token?grant_type=password', { method: 'POST', body: { email: first.email, password: first.secret } });

try {
  const have = new Map();
  for (let from = 0; ; from += 1000) {
    const part = await ask(`/rest/v1/translation?select=id,key,en,gu,hi,reviewed&order=key&offset=${from}&limit=1000`, {}, token);
    for (const r of part) have.set(r.key, r);
    if (part.length < 1000) break;
  }
  const add = rows.filter((r) => !have.has(r.key));
  for (let i = 0; i < add.length; i += 250) {
    await ask('/rest/v1/translation?on_conflict=key', { method: 'POST', body: add.slice(i, i + 250), headers: { prefer: 'resolution=ignore-duplicates,return=minimal' } }, token);
  }
  let changed = 0;
  for (const r of rows.filter((x) => all || change.has(x.en))) {
    const old = have.get(r.key);
    if (!old || old.reviewed || (old.gu === r.gu && old.hi === r.hi)) continue;
    const got = await ask(`/rest/v1/translation?id=eq.${old.id}&select=id`, { method: 'PATCH', body: { gu: r.gu, hi: r.hi }, headers: { prefer: 'return=representation' } }, token);
    if (!got?.length) throw new Error(`The change of "${r.en}" was not saved.`);
    changed += 1;
  }
  const other = rows.filter((r) => { const o = have.get(r.key); return o && !(all && !o.reviewed) && !change.has(r.en) && (o.gu !== r.gu || o.hi !== r.hi); });
  console.log(`${rows.length} words in the file, ${have.size} were there, ${add.length} added, ${changed} changed.`);
  if (other.length) console.log(`Left as they are, although the file differs: ${other.map((r) => r.en).join(' | ').slice(0, 600)}`);
} finally {
  await ask('/auth/v1/logout?scope=local', { method: 'POST' }, token).catch(() => null);
}
