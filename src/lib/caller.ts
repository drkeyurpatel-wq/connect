import type { Week } from './booking';

/** A word of a patient: the speciality it points to, how many patients said it, how many in ten went there, set by hand, and whether the desk has to ask if it is an emergency. */
export type Word = [speciality: string | null, seen: number | null, inTen: number | null, fixed: boolean, urgent: boolean];
export type CallDesk = {
  centre: string; centres: { id: string; name: string }[]; sources: { code: string; name: string }[]; specialities: { id: string; name: string }[]; reasons: { code: string; name: string; needs_date: boolean }[];
  words: Record<string, Word>; /** Null for a desk that may not book. */ week: Week | null; script: { title: string; body: string; me?: string | null } | null;
};
/** A patient found while the desk is typing. */
export type FoundPatient = {
  person_id: string; name: string; h1: string; age: number | null; sex: string | null; city: string | null; mobile_masked: string | null; practice: boolean; died_on: string | null; ticket: string | null;
  now: { stop: string; kind: string; state: string; state_on: string | null; doctor: string | null; desk: string | null; late: boolean } | null;
};
export type Look = { rows: FoundPatient[]; total: number; recent?: boolean; by?: { age?: number; end?: string; sex?: string } };

export type Suggestion = { speciality: string; word: string; seen: number | null; inTen: number | null; fixed: boolean };
/** The words of a text. A vowel sign (\p{M}) belongs to its letter: without it a Gujarati or Hindi word falls into pieces. */
const letters = (text: string) => text.normalize('NFC').toLowerCase().split(/[^\p{L}\p{M}]+/u).filter(Boolean);
/** In Gujarati "in", "of" and "from" are written onto the word: ઘૂંટણમાં is in the knee. The word without them. */
const bare = (word: string) => (/[\u0A80-\u0AFF]/.test(word) ? word.replace(/^(.{2,}?)(?:ઓ)?(?:માં|નો|ની|નું|ના|નાં|થી|ને)$/u, '$1') : word);

/** The words of the list that are in this text. A phrase ("chest pain") counts for more than a word, and its words do not count a second time. */
function hits(text: string, words: Record<string, Word>): { word: string; at: number; w: Word }[] {
  const parts = letters(text); const used = new Set<number>(); const out: { word: string; at: number; w: Word }[] = [];
  for (let size = Math.min(4, parts.length); size >= 1; size--) for (let i = 0; i + size <= parts.length; i++) {
    const said = parts.slice(i, i + size); const key = [said.join(' '), said.map(bare).join(' ')].find((k) => Object.prototype.hasOwnProperty.call(words, k)); const w = key === undefined ? undefined : words[key];
    if (!w || Array.from({ length: size }, (_, k) => i + k).some((k) => used.has(k))) continue;
    for (let k = i; k < i + size; k++) used.add(k); out.push({ word: key as string, at: i, w });
  }
  return out;
}
/** What cannot wait leads: a fall counts for more than the two hours nobody came. */
const weight = (h: { word: string; w: Word }) => (h.word.includes(' ') ? 5 : h.w[3] ? 3 : ((h.w[2] ?? 7) / 10) * 2) + (h.w[4] ? 6 : 0);

/** Which speciality fits what the patient says, with the word that says so. Only a proposal: the desk sees it and can change it. */
export function suggest(text: string, words: Record<string, Word>): Suggestion | null {
  const sum = new Map<string, { score: number; at: number; best: { word: string; w: Word; at: number } }>();
  for (const h of hits(text, words)) { const s = h.w[0]; if (!s) continue; const x = sum.get(s); if (!x) sum.set(s, { score: weight(h), at: h.at, best: h }); else { x.score += weight(h); x.at = Math.min(x.at, h.at); if (weight(h) > weight(x.best)) x.best = h; } }
  const top = Array.from(sum.entries()).sort((a, b) => b[1].score - a[1].score || a[1].at - b[1].at)[0];
  return top ? { speciality: top[0], word: top[1].best.word, seen: top[1].best.w[1], inTen: top[1].best.w[2], fixed: top[1].best.w[3] } : null;
}
/** The words that make the desk ask whether it is an emergency, in the order the patient said them. */
export const urgentWords = (text: string, words: Record<string, Word>): string[] => hits(text, words).filter((h) => h.w[4]).sort((a, b) => a.at - b.at).map((h) => h.word);

/** What the desk typed to find somebody: a number still being typed is not searched before it is whole. */
export function lookable(typed: string): string {
  const t = typed.trim(); const digits = t.replace(/\D/g, ''); if (/^h1[-\s]*\d+$/i.test(t)) return digits.length > 1 ? t : '';
  if (digits && !/\p{L}/u.test(t)) return digits.length === 4 || digits.length >= 10 ? t : ''; return t.length >= 3 ? t : '';
}
export const onlyDigits = (typed: string): boolean => /\d/.test(typed) && !/\p{L}/u.test(typed);
