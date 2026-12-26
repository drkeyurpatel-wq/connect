import { z } from 'zod';
import { mask, type Masked } from './ai-mask';
import { inWords, type Asked, type AskNames } from './ask';
import { AD_LANGUAGES, adCheck, letters, PLACES, type AdLanguage, type AdPlace, type AdWord } from './ad-words';
import type { How } from './how';
import { ARRIVALS, NO_FILTER, place, plain, STOPS, type ListKey } from './line';

/**
 * The same questions as src/lib/ask.ts, for the ones its rules cannot read: longer sentences, spelling mistakes, Gujarati and Hindi.
 * The language model gets the question without names and may only pick filters that the lists already have. The app checks each of them again.
 */
const OPEN: Partial<Record<ListKey, [string, string, string]>> = { tests: ['open', 'no_plan,planned,to_do', 'not done yet'], surgery: ['no_date', 'advised,told,missed', 'no admission date yet'] };
const LISTS: [ListKey, string][] = [
  ['enquiry', 'people who asked about treatment and have no appointment yet'], ['appointment', 'appointments that are booked'], ['opd', 'patients in the outpatient clinic today'], ['tests', 'tests and scans a doctor advised'],
  ['surgery', 'patients advised an operation or an admission who are not admitted yet'], ['insurance', 'requests to an insurer or a scheme such as PMJAY for approval'], ['bed', 'patients in a hospital bed now'], ['theatre', 'operations booked or running'],
  ['home', 'patients going home from the ward'], ['followup', 'patients at home after a stay: calls, visits, problems'], ['arrivals', 'patients expected to come in for admission now or in the next days'],
  ['mine', 'the work of the person who asks'], ['late', 'patients of every list whose next step is late or belongs to nobody; use it when no list is meant'], ['risk', 'patients of every list who are most likely to be lost'],
];
const stagesOf = (k: ListKey) => [...(k === 'arrivals' ? ARRIVALS.stages : STOPS.find((s) => s.key === k)?.stages ?? []).map((s) => [s.code, s.label.toLowerCase()]), ...(OPEN[k] ? [[OPEN[k]![0], OPEN[k]![2]]] : [])];

export const QUESTION = `You turn one question from hospital staff into the settings of one list of patients. The question may be in English, Gujarati, Hindi or a mix, and may have spelling mistakes.
Marks such as [[1]] stand for words that were taken out for privacy, often a name. [[hospital]] and [[doctor]] stand for a hospital or a doctor the app has already found: leave them out of your answer.

Lists, with the stages a patient can be in:
${LISTS.map(([k, what]) => `- ${k}: ${what}${stagesOf(k).length ? `. Stages: ${stagesOf(k).map(([c, l]) => `${k}.${c} (${l})`).join(', ')}` : ''}`).join('\n')}

Settings:
- list: the one list that answers the question.
- stage: one stage of that list, or "" for all of them.
- view: "late" when the next step is overdue, "high" for a high risk of losing the patient, "nobody" when no person is responsible, "me" for the asker's own patients, or "".
- payer: who pays, or "".
- quiet_days: at least this many days since anybody spoke to the patient, else 0. A week is 7, a month is 30.
- day: when the next planned step is: "today", "tomorrow", "week" for the next 7 days, "past" for before today, or "".
- speciality: only when the question names a speciality or a part of the body that belongs to one, else "".
- search: one operation, test or illness to look for, written in English as it would stand in a hospital list, or a mark such as [[1]] that stands for a name. "" when the settings above already say everything.
- clear: false when no list can answer the question, for example questions about money, medical advice, staff, or comparisons. Do not guess.`;

export const schemaFor = (n: AskNames): Record<string, unknown> => {
  const props = {
    clear: { type: 'boolean' }, list: { type: 'string', enum: LISTS.map(([k]) => k) }, stage: { type: 'string', enum: ['', ...LISTS.flatMap(([k]) => stagesOf(k).map(([c]) => `${k}.${c}`))] },
    view: { type: 'string', enum: ['', 'late', 'high', 'nobody', 'me'] }, payer: { type: 'string', enum: ['', 'cash', 'insurance', 'corporate', 'pmjay', 'other_scheme'] }, quiet_days: { type: 'integer' },
    day: { type: 'string', enum: ['', 'today', 'tomorrow', 'week', 'past'] }, speciality: { type: 'string', enum: ['', ...n.specialities.map((s) => s.name)] }, search: { type: 'string' },
  };
  return { type: 'object', additionalProperties: false, required: Object.keys(props), properties: props };
};
const Answer = z.object({ clear: z.boolean(), list: z.string(), stage: z.string(), view: z.enum(['', 'late', 'high', 'nobody', 'me']), payer: z.enum(['', 'cash', 'insurance', 'corporate', 'pmjay', 'other_scheme']), quiet_days: z.number(), day: z.enum(['', 'today', 'tomorrow', 'week', 'past']), speciality: z.string(), search: z.string().max(80) });

export type Prepared = { m: Masked; centre: string | null; doctor: string; facts: string[] };
/** Finds the hospital and the doctor on our own server, then hides everything that may be a name. */
export function prepare(text: string, n: AskNames): Prepared {
  let s = ` ${text.replace(/[’`]/g, "'").replace(/\s+/g, ' ').trim().slice(0, 300)} `; let centre: string | null = null; let doctor = ''; const facts: string[] = []; const esc = (x: string) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  for (const h of n.hospitals) { const re = new RegExp(`(?<![\\p{L}])(?:health1 )?${esc(place(h.name))}(?![\\p{L}])`, 'iu'); if (place(h.name) && re.test(s)) { s = s.replace(re, '[[hospital]]'); centre = h.id; facts.push(place(h.name)); break; } }
  const bare = (d: { name: string }) => plain(d.name).replace(/^dr\.? /i, ''); const full = n.doctors.find((d) => new RegExp(`(?<![\\p{L}])${esc(bare(d))}(?![\\p{L}])`, 'iu').test(s));
  const by = s.match(/\b(?:dr|doctor)\.? ([a-z]{3,})/i); const near = by ? n.doctors.filter((d) => bare(d).toLowerCase().split(' ').includes(by[1].toLowerCase())) : []; const who = full ?? (near.length === 1 ? near[0] : null);
  if (who) { doctor = who.id; facts.push(plain(who.name)); s = full ? s.replace(new RegExp(`(?:\\b(?:dr|doctor)\\.? )?${esc(bare(who))}`, 'iu'), '[[doctor]]') : s.replace(by![0], '[[doctor]]'); }
  return { m: mask(s.trim(), [], true), centre, doctor, facts };
}

/** The model's settings as a list the person can open, or null when they make no sense or name a list this person does not have. */
export function fromAnswer(text: string, p: Prepared, n: AskNames): Asked | null {
  let j: unknown; try { j = JSON.parse(text); } catch { return null; }
  const r = Answer.safeParse(j); if (!r.success || !r.data.clear) return null; const a = r.data;
  const list = LISTS.find(([k]) => k === a.list)?.[0]; if (!list) return null;
  if ((STOPS.some((s) => s.key === list) && !n.stops.includes(list)) || (list === 'arrivals' && !n.stops.includes('bed'))) return null;
  const q = { ...NO_FILTER }; const [of, code] = a.stage.split('.'); const words: string[] = [];
  if (of === list && code) q.stage = OPEN[list]?.[0] === code ? OPEN[list]![1] : stagesOf(list).some(([c]) => c === code) ? code : '';
  q.view = (list === 'late' || list === 'risk' || list === 'mine') && a.view !== 'nobody' ? '' : a.view; q.payer = a.payer; q.day = a.day; q.doctor = p.doctor;
  if (a.quiet_days >= 1) q.quiet = String(Math.min(180, Math.round(a.quiet_days)));
  const sp = n.specialities.find((s) => s.name === a.speciality); if (sp) { q.speciality = sp.id; words.push(sp.name); }
  const m = a.search.trim().match(/^\[\[(\d{1,3})\]\]$/); const found = m ? p.m.kept[Number(m[1]) - 1] : a.search.trim();
  if (found && !/\[\[|\]\]/.test(found) && found.length <= 60 && found.toLowerCase() !== sp?.name.toLowerCase()) q.q = found;
  return inWords(list, q, p.centre, words, p.facts);
}

const TASK: Record<How, string> = {
  simpler: 'Write it in simpler words, for somebody who reads little.', shorter: 'Make it shorter without losing anything the reader has to know or do.', warmer: 'Make it warmer and more respectful, without becoming longer than needed.',
  gu: 'Write it in Gujarati, in everyday spoken words and Gujarati letters.', hi: 'Write it in Hindi, in everyday spoken words and Devanagari letters.', en: 'Write it in simple English.',
};
export const messageFor = (how: How, m: Masked) => `${TASK[how]}\n\n<message>\n${m.text}\n</message>`;
export const WRITING = `You help hospital staff in Gujarat with a short WhatsApp message to a patient or the family. The staff member reads your version and decides.
Marks such as [[1]] stand for names, dates, times and numbers. Put every mark back exactly as it is written and exactly as often as it occurs, in the place where it belongs in your sentence.
Say only what the message says. Add no fact, promise, advice, date, number, price, diagnosis, medicine or link, and leave nothing out that the reader has to know or do. Write "you" politely (તમે, आप). Keep the language of the message unless the task names another one.
Answer with the message alone, without quotation marks or remarks.`;

/** Texts for an advertisement. The model knows nothing but what the campaign itself says; a person reads, changes and decides. */
export const ADVERT = `You write short advertising texts for Health1, a group of hospitals in Gujarat, India. A person of the marketing team reads what you write, changes it and decides.
Use only the facts you are given. Add no price, discount, number, name, award, place, link or fact of your own. When a fact is missing, write the text without it.
Never promise a result, a cure, safety or freedom from pain. Never call the hospital or its doctors the best, the first, the leading or the cheapest, and never compare them with others. Do not frighten. Do not tell the reader that they have an illness, as in "your knee pain" or "do you have diabetes": speak about the treatment, the doctor or the visit instead.
Write the way polite people speak, in plain words (તમે, आप), without exclamation marks, emoji or words in capitals. Say what the reader can do now when there is room for it. The three texts must differ in what they put first.`;
const LETTERS: Record<AdLanguage, string> = { en: 'simple English', gu: 'Gujarati, in Gujarati letters', hi: 'Hindi, in Devanagari letters' };
export type AdFacts = { place: AdPlace; language: AdLanguage; speciality: string | null; hospital: string | null; say: string; page: string };
export const adAsk = (f: AdFacts): string => [
  `Write three texts for: ${PLACES[f.place].label}.`, `Room: at most ${PLACES[f.place].max} letters each, spaces included.${PLACES[f.place].max > 200 ? ' Aim for 250 to 400.' : ''}`, `Language: ${LETTERS[f.language]}.`,
  f.speciality ? `Speciality: ${f.speciality}` : 'Speciality: none in particular', `Hospital: ${f.hospital ? `Health1 ${f.hospital}` : 'all hospitals of Health1'}`,
  `<what_to_say>\n${f.say.trim() || 'Nothing in particular.'}\n</what_to_say>`, ...(f.page.trim() ? [`The page the advertisement opens says:\n<page>\n${f.page.trim().slice(0, 1500)}\n</page>`] : []),
].join('\n');
export const AD_SCHEMA: Record<string, unknown> = { type: 'object', additionalProperties: false, required: ['texts'], properties: { texts: { type: 'array', items: { type: 'string' } } } };
/** The texts that may be shown: short enough, without a forbidden word, each one once. */
export function adTexts(answer: string, f: Pick<AdFacts, 'place'>, words: AdWord[]): string[] {
  let j: unknown; try { j = JSON.parse(answer); } catch { return []; }
  const r = z.object({ texts: z.array(z.string()) }).safeParse(j); if (!r.success) return [];
  const { max, hard } = PLACES[f.place]; const seen = new Set<string>();
  return r.data.texts.map((t) => t.trim()).filter((t) => { const n = letters(t); const ok = n >= 3 && n <= (hard ? max : Math.round(max * 1.3)) && !adCheck(t, words).some((w) => w.stop) && !seen.has(t); seen.add(t); return ok; }).slice(0, 3);
}
export const adHow = (f: Pick<AdFacts, 'place' | 'language'>): string => `advertisement, ${PLACES[f.place].short}, ${AD_LANGUAGES[f.language]}`.slice(0, 40);
