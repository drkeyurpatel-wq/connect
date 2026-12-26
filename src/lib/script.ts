import type { Card } from './answers';
import { clock, dayMonth, dayWord } from './due';
import { plain } from './line';

/** What is known about a call. Whatever is missing stays a marked gap in the script, so that the caller knows what to say there. */
export type ScriptFacts = { me?: string | null; patient?: string | null; doctor?: string | null; hospital?: string | null; number?: string | null; time?: string | null; day?: string | null; when?: string | null; concern?: string | null; insurer?: string | null };

/** Puts the names, the day and the time of this call into the gaps of its script. "Dr <name>" is the doctor, "<name>" alone the patient. */
export function fillScript(body: string, f: ScriptFacts): string {
  const put = (text: string, gap: RegExp, value?: string | null) => (value ? text.replace(gap, () => value) : text); const doctor = f.doctor ? plain(f.doctor) : null;
  return [
    [/(?:Dr\.?\s+)?<doctor(?:['’]s name)?>/gi, doctor], [/Dr\.?\s+<name>/gi, doctor], [/<your name>/gi, f.me], [/<(?:patient(?:['’]s name)?|name)>/gi, f.patient], [/(?:Health1\s+)?<(?:centre|hospital)>/gi, f.hospital ? (/^Health1\b/i.test(f.hospital) ? f.hospital : `Health1 ${f.hospital}`) : null],
    [/<time>/gi, f.time], [/(?:on\s+)?<day>/gi, f.day], [/<when>/gi, f.when], [/<their concern>/gi, f.concern], [/<insurer>/gi, f.insurer], [/<hospital(?:['’]s)? number>/gi, f.number],
  ].reduce((text, [gap, value]) => put(text, gap as RegExp, value as string | null), doctor ? body : body.replace(/(Dr\.?\s+)<name>/gi, "$1<doctor's name>"));
}

/** "Tomorrow" or "on 29 Dec", as it is said in a sentence. */
export const onDay = (iso: string) => { const w = dayWord(iso); return /^(today|tomorrow|yesterday)$/.test(w) ? w : `on ${dayMonth(iso)}`; };
/** "Knee pain" inside a sentence is "knee pain"; "MRI report" stays as it is. A long story is not read out. */
const said = (c: string | null | undefined) => (!c || c.length > 60 ? null : /^[A-Z][a-z]/.test(c) ? c[0].toLowerCase() + c.slice(1) : c);

/** The script of a call with everything we know about it. */
export function scriptOf(card: Card): string {
  const s = card.script; if (!s) return ''; const { appointment: a, followup: f, case: c, lead: l, tests: t, opinion: o, insurance: q } = card;
  return fillScript(s.body, { me: plain(s.me), patient: plain(card.person?.name), hospital: s.hospital, number: s.number, doctor: a?.doctor ?? f?.doctor ?? c?.doctor ?? t?.find((x) => x.doctor)?.doctor ?? o?.doctor ?? null, time: a ? clock(a.at) : null, day: a ? onDay(a.at) : null, when: f?.home ? onDay(f.home.on) : null, concern: said(l?.concern), insurer: q?.payer ?? null });
}

/** A text cut at its open gaps: "at <time>" gives "at " and the gap "time". */
export function gapsOf(text: string): { text: string; gap?: boolean }[] {
  return text.split(/(<[^<>]{1,40}>)/).filter(Boolean).map((x) => (/^<[^<>]+>$/.test(x) ? { text: x.slice(1, -1), gap: true } : { text: x }));
}
