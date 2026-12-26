// Builds src/lib/known-words.json: the only words that may leave the hospital's server for the language model.
// They come from the app's own texts (labels, staff guides, message templates, leaflets), never from patient data. English words count only
// when they also occur in small letters, so names of people and places in the guides stay out. Run it again after new labels are added:
//   node scripts/known-words.mjs
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const files = (dir, ends) => readdirSync(dir).flatMap((f) => { const p = join(dir, f); return statSync(p).isDirectory() ? (f === 'demo' ? [] : files(p, ends)) : ends.some((e) => p.endsWith(e)) ? [p] : []; });
const read = (list) => list.map((p) => readFileSync(p, 'utf8')).join('\n');
const tsv = readFileSync('supabase/seed/translations.tsv', 'utf8');
const base = readFileSync('scripts/plain-words.txt', 'utf8');
const names = new Set((read(readdirSync('supabase/seed/demo').map((f) => join('supabase/seed/demo', f))).match(/'[A-Z][a-z]+'/g) ?? []).map((x) => x.slice(1, -1).toLowerCase()));
for (const w of readFileSync('scripts/names.txt', 'utf8').split(/\s+/)) if (w) names.add(w.toLowerCase());

const english = tsv.split('\n').map((l) => l.split('\t')[1] ?? '').join('\n') + '\n' + read(files('docs/guides', ['.md'])).replace(/`[^`]*`|\]\([^)]*\)/g, ' ');
const en = new Set(base.split('\n').filter((l) => !l.startsWith('#')).join(' ').toLowerCase().match(/[a-z]+/g));
for (const w of english.match(/(?<![A-Za-z])[a-z]{2,}(?![A-Za-z])/g) ?? []) en.add(w);
for (const n of names) en.delete(n);

const own = tsv + '\n' + base + '\n' + read(files('src', ['.ts', '.tsx'])) + '\n' + read(files('supabase', ['.sql']));
const script = (re) => new Set((own.match(re) ?? []).filter((w) => !/^\p{Nd}+$/u.test(w)).filter((w) => !names.has(w)));
const gu = script(/[\u0A80-\u0AFF\u200C\u200D]+/g); const hi = script(/[\u0900-\u097F\u200C\u200D]+/g);
const line = (s) => Array.from(new Set(Array.from(s).map((w) => w.normalize('NFC').replace(/[\u0964\u0965\u0970]/g, '')))).filter(Boolean).sort().join(' ');
writeFileSync('src/lib/known-words.json', JSON.stringify({ en: line(en), gu: line(gu), hi: line(hi) }, null, 1) + '\n');
console.log('words: English', en.size, 'Gujarati', gu.size, 'Hindi', hi.size);
