/**
 * Takes everything out of a text that could point to a person before it leaves the hospital's own server, and puts it back afterwards.
 * Only words from the app's own word list stay (scripts/known-words.mjs). Every other word, every number, link and address becomes a mark
 * like [[3]]. The language model sees the marks and has to give each of them back; if one is missing, doubled or changed, the answer is thrown away.
 */
import words from './known-words.json';

let list: Set<string> | null = null; let roots: Set<string> | null = null;
/** Gujarati writes "to the patients" as one word; Hindi changes the end of a word. The word counts as known when it is a known word with such an ending. */
const GU_END = ['ઓમાંથી', 'માંથી', 'ઓને', 'ઓના', 'ઓની', 'ઓનો', 'ઓનું', 'ઓથી', 'ઓમાં', 'વાળા', 'વાળી', 'વાળું', 'નાં', 'નું', 'માં', 'ને', 'ના', 'ની', 'નો', 'થી', 'ઓ', 'એ', 'ો', 'ી', 'ા', 'ું', 'ે'];
const HI_END = /(ियों|ियाँ|ाओं|ुओं|ों|ें|ीं|ाँ|ी|े|ा|ो|ू)$/u;
export function isKnown(word: string): boolean {
  if (!list || !roots) { list = new Set(Object.values(words).join(' ').split(' ')); roots = new Set(Array.from(list).filter((w) => /[\u0900-\u097F]/.test(w)).map((w) => w.replace(HI_END, '')).filter((w) => w.length > 2)); }
  const w = word.normalize('NFC').toLowerCase(); if (list.has(w)) return true;
  if (/[\u0A80-\u0AFF]/.test(w)) return GU_END.some((e) => { if (!w.endsWith(e) || w.length - e.length < 3) return false; const stem = w.slice(0, -e.length); return list!.has(stem) || ['ો', 'ું', 'ી', 'ા', 'ું'].some((x) => list!.has(stem + x)) || ['ા', 'ી'].some((x) => stem.endsWith(x) && stem.length > 3 && (list!.has(stem.slice(0, -1) + 'ો') || list!.has(stem.slice(0, -1) + 'ું'))); });
  if (/[\u0900-\u097F]/.test(w)) { const root = w.replace(HI_END, ''); return root !== w && root.length > 2 && roots.has(root); }
  return false;
}
export type Masked = { text: string; kept: string[] };

const PIECE = /(https?:\/\/\S+|\S+@\S+\.\S+|www\.\S+)|(?:Health1(?!\p{Nd}))|([+₹]?\p{Nd}[\p{Nd}.,:/%+-]*\p{Nd}|[+₹]?\p{Nd})|([\p{L}\p{M}\u200c\u200d]+)|(\s+)|([\s\S])/gu;

/** Words in names that name nobody. */
const TITLE = new Set(['dr', 'mr', 'mrs', 'ms', 'health', 'demo', 'hospital', 'hospitals']);

/**
 * `hide` holds words that must never go out even when they are in the word list, such as the parts of this patient's name.
 * `small` lets numbers up to three digits through; a question needs them ("quiet for 5 days").
 */
export function mask(text: string, hide: string[] = [], small = false): Masked {
  const never = new Set(hide.flatMap((h) => h.toLowerCase().normalize('NFC').split(/[^\p{L}\p{M}]+/u)).filter((w) => w.length > 1 && !TITLE.has(w)));
  const kept: string[] = []; const out: { hidden: boolean; s: string }[] = [];
  for (const m of text.normalize('NFC').matchAll(PIECE)) {
    const [s, link, number, word, space] = m;
    const hidden = Boolean(link) || (Boolean(number) && !(small && /^\p{Nd}{1,3}$/u.test(s))) || (Boolean(word) && (never.has(s.toLowerCase()) || !isKnown(s)));
    const last = out.at(-1); const before = out.at(-2);
    // "Neha Shah" is one mark, not two: a space between two hidden words belongs to the name.
    if (hidden && last?.hidden) last.s += s;
    else if (hidden && !number && last && !last.hidden && /^ +$/.test(last.s) && before?.hidden && !/\p{Nd}$/u.test(before.s)) { before.s += last.s + s; out.pop(); }
    else out.push({ hidden, s: s });
    void space;
  }
  const mark = (s: string) => { let i = kept.indexOf(s); if (i < 0) { kept.push(s); i = kept.length - 1; } return `[[${i + 1}]]`; };
  return { text: out.map((p) => (p.hidden ? mark(p.s) : p.s)).join(''), kept };
}

const MARK = /\[\[(\d{1,3})\]\]/g;
const count = (s: string) => { const c = new Map<string, number>(); for (const m of s.matchAll(MARK)) c.set(m[1], (c.get(m[1]) ?? 0) + 1); return c; };

/** The answer with the names and numbers back in their places, or null when the model lost, doubled or added something. */
export function unmask(answer: string, m: Masked): string | null {
  const was = count(m.text); const is = count(answer);
  if (was.size !== is.size || Array.from(was).some(([k, n]) => is.get(k) !== n)) return null;
  const rest = answer.replace(MARK, ' ').replace(/Health1(?!\p{Nd})/gu, ' ');
  // No number, amount or link may appear that was not in the text before.
  if (/[\p{Nd}₹]|\[\[|\]\]|https?:|www\./u.test(rest)) return null;
  return answer.replace(MARK, (_, n: string) => m.kept[Number(n) - 1]);
}
