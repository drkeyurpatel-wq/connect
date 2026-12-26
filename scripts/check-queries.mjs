/**
 * Asks the database for the columns of every `.from('table')…` query in the code, with the rights of a signed-in person, and lists those it refuses.
 * Also compares every `.rpc('name', { … })` with the functions that person may call: the name, the parts it needs, and parts it does not know.
 * A screen that asks for a column that does not exist, or that staff may not read, gets nothing back and says nothing, so people see an empty page.
 *
 *   node scripts/check-queries.mjs <address of the API> <publishable key> <access token of a signed-in person>
 *
 * Only reads, and asks for no rows. Meant for the test copy (docs/LOCAL_TEST_COPY.md).
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const [api, key, token] = process.argv.slice(2);
if (!api || !key || !token) { console.error('Give the address, the key and an access token.'); process.exit(2); }

const files = []; (function walk(d) { for (const f of readdirSync(d)) { const p = join(d, f); if (statSync(p).isDirectory()) walk(p); else if (/\.tsx?$/.test(f)) files.push(p); } })('src');

/** The text between the bracket at `i` and its partner. */
function inside(s, i) {
  let depth = 0, quote = null;
  for (let k = i; k < s.length; k += 1) {
    const c = s[k];
    if (quote) { if (c === '\\') k += 1; else if (c === quote) quote = null; continue; }
    if (c === "'" || c === '"' || c === '`') { quote = c; continue; }
    if (c === '(' || c === '[' || c === '{') depth += 1;
    if (c === ')' || c === ']' || c === '}') { depth -= 1; if (depth === 0) return [s.slice(i + 1, k), k + 1]; }
  }
  return ['', s.length];
}
const word = (a) => a.trim().match(/^'([^']*)'|^"([^"]*)"|^`([^`$]*)`/); const first = (a) => { const m = word(a); return m ? m[1] ?? m[2] ?? m[3] : null; };
const FILTERS = new Set(['eq', 'neq', 'gt', 'gte', 'lt', 'lte', 'like', 'ilike', 'is', 'in', 'contains', 'containedBy', 'overlaps', 'not', 'order', 'filter']);

const seen = new Map(); let skipped = 0;
for (const f of files) {
  const s = readFileSync(f, 'utf8');
  for (const m of s.matchAll(/\.from\(\s*'([a-z_0-9]+)'\s*\)/g)) {
    const schema = /schema\('(\w+)'\)\s*$/.exec(s.slice(Math.max(0, m.index - 40), m.index))?.[1] ?? (/\bcrm\s*$/.test(s.slice(Math.max(0, m.index - 6), m.index)) || /schema\('crm'\)/.test(s) ? 'crm' : 'public');
    let i = m.index + m[0].length; let select = null; const cols = new Set(); let writes = false; let part = false;
    for (;;) {
      const n = /^\s*\??\.(\w+)(?:<[^(]*>)?\(/.exec(s.slice(i, i + 400)); if (!n) break;
      const [args, end] = inside(s, i + n[0].length - 1); i = end;
      if (n[1] === 'select') { select = args.trim() ? first(args) : '*'; if (args.trim() && select === null) part = true; }
      else if (FILTERS.has(n[1])) { const c = first(args); if (c && !c.includes('.')) cols.add(c.replace(/->.*$/, '')); }
      else if (n[1] === 'or') { const c = first(args); if (c) for (const x of c.matchAll(/(?:^|[,(])([a-z_0-9]+)\.(?:eq|neq|is|in|gt|gte|lt|lte|ilike|like|not|cs)\b/g)) cols.add(x[1]); }
      else if (['insert', 'update', 'upsert'].includes(n[1])) writes = true;
    }
    if (part) skipped += 1;
    if (select === null && cols.size === 0) continue;
    const id = `${schema}|${m[1]}|${select ?? ''}|${[...cols].sort()}`; const line = s.slice(0, m.index).split('\n').length;
    if (!seen.has(id)) seen.set(id, { schema, table: m[1], select, cols: [...cols], writes, at: [] }); seen.get(id).at.push(`${f}:${line}`);
  }
}

/** The names of the parts in `{ a: 1, b, ...(x ? { c } : {}) }`; `open` is true when more may be added while running. */
function keysOf(a) {
  const t = a.trim(); if (!t.startsWith('{')) return { keys: [], open: true };
  const body = inside(t, 0)[0]; const keys = []; let open = false; let i = 0;
  while (i < body.length) {
    const m = /^[\s,]*(?:(\.\.\.)|'?([A-Za-z_]\w*)'?\s*(:|(?=\s*(?:,|$))))/.exec(body.slice(i)); if (!m) break;
    i += m[0].length; if (m[1]) open = true; else keys.push(m[2]);
    let depth = 0, quote = null;
    for (; i < body.length; i += 1) { const c = body[i]; if (quote) { if (c === '\\') i += 1; else if (c === quote) quote = null; continue; } if ("'\"`".includes(c)) quote = c; else if ('([{'.includes(c)) depth += 1; else if (')]}'.includes(c)) depth -= 1; else if (c === ',' && depth === 0) break; }
  }
  return { keys, open };
}
const calls = new Map();
for (const f of files) {
  const s = readFileSync(f, 'utf8');
  for (const m of s.matchAll(/\.rpc\(/g)) {
    const [args] = inside(s, m.index + m[0].length - 1); const name = first(args); const at = `${f}:${s.slice(0, m.index).split('\n').length}`;
    if (!name) { skipped += 1; continue; }
    const rest = args.slice(args.indexOf(name) + name.length + 1).replace(/^\s*,/, ''); const k = rest.trim() ? keysOf(rest) : { keys: [], open: false };
    const id = `${name}|${k.keys.sort()}|${k.open}`; if (!calls.has(id)) calls.set(id, { name, ...k, at: [] }); calls.get(id).at.push(at);
  }
}

const bad = []; const list = [...seen.values()];
async function ask(q) {
  const u = new URL(`${api}/rest/v1/${q.table}`); u.searchParams.set('select', (q.select ?? '').replace(/\s+/g, '') || q.cols[0] || '*'); for (const c of q.cols) u.searchParams.append(c, 'not.is.null'); u.searchParams.set('limit', '0');
  const r = await fetch(u, { headers: { apikey: key, authorization: `Bearer ${token}`, 'accept-profile': q.schema } });
  if (!r.ok) { const b = await r.json().catch(() => ({})); bad.push({ ...q, why: b.message ?? String(r.status) }); }
}
for (let i = 0; i < list.length; i += 8) await Promise.all(list.slice(i, i + 8).map(ask));
// Two functions share this name; the list of the API shows only one of them, the server picks by the parts it is given.
const TWO = new Set(['referral_add']);
const known = await (await fetch(`${api}/rest/v1/`, { headers: { apikey: key, authorization: `Bearer ${token}`, 'accept-profile': 'crm' } })).json();
for (const c of calls.values()) {
  if (TWO.has(c.name)) continue;
  const post = known.paths?.[`/rpc/${c.name}`]?.post; if (!post) { bad.push({ table: `function ${c.name}`, why: 'does not exist, or staff may not call it', at: c.at }); continue; }
  const body = post.parameters?.find((x) => x.in === 'body')?.schema ?? {}; const has = Object.keys(body.properties ?? {}); const needs = body.required ?? [];
  const odd = c.keys.filter((x) => !has.includes(x)); const gone = c.open ? [] : needs.filter((x) => !c.keys.includes(x));
  if (odd.length > 0 || gone.length > 0) bad.push({ table: `function ${c.name}`, why: [odd.length > 0 ? `does not know ${odd.join(', ')}` : '', gone.length > 0 ? `misses ${gone.join(', ')}` : ''].filter(Boolean).join('; '), at: c.at });
}
console.log(`${calls.size} different function calls and ${list.length} different queries in ${files.length} files, ${skipped} with columns worked out while running (not checked), ${bad.length} refused`);
for (const b of bad) console.log(`  ${b.table}: ${b.why}\n     ${b.at.join(', ')}`);
process.exit(bad.length > 0 ? 1 : 0);
