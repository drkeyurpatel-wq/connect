import { dueOf } from './due';
import { place } from './line';
import { topicOf } from './topics';

/** Who has a warning in hand, and until when. */
export type Given = { who: string | null; due: string | null } | null;
export type Watch = { code: string; name: string; n: number; x: number | null; value?: number | null; text: string; advice: string | null; centre: string; centre_id: string; serious: boolean; given?: Given };
export type Warning = { code: string; text: string; advice: string | null; serious: boolean; value: number | null; places: { id: string; name: string; n: number; /** The number behind the name, with its unit; nothing for a shortage that is the same everywhere. */ says: string | null; given: Given }[]; low: boolean; n: number };

/** Until when somebody has something, in words that fit behind the name. */
export function untilWhen(due: string | null, now: number): string {
  const d = dueOf(due, null, now);
  return !d ? '' : d.tone === 'late' ? `${d.time} late` : d.tone === 'soon' ? `in ${d.time}` : d.word === 'Tomorrow' ? `tomorrow ${d.time}` : `until ${d.time}`;
}

/** Where a warning is dealt with. */
const AT: Record<string, string> = {
  CRITICAL_UNSEEN: '/diagnostics?stage=doctor', PROBLEM_AT_HOME: '/followups?stage=problem', ICU_FULL: '/beds', THEATRE_LATE: '/ot', HOME_STUCK: '/discharge?view=late', SURGERY_QUIET: '/cases?view=high', INSURER_SLOW: '/cashless?stage=sent&view=late', TEST_WAITING: '/diagnostics?view=late',
  OPD_WAITING: '/opd', OPD_LEFT: '/opd', OPD_NOT_STARTED: '/opd', SOURCE_SILENT: '/marketing', SOURCE_JUMP: '/leads?stage=new', FIRST_CALL_SLOW: '/leads?stage=new&view=late', BED_DIRTY: '/beds',
  downloads: '/settings/audit?what=download&days=7',
};
/** The list behind a warning. A warning about somebody or something with a name has the name behind its code: "OPD_NOT_STARTED:Dr Shah". */
export function watchAt(code: string | null | undefined): string | null {
  const [kind, name] = (code ?? '').split(':');
  return kind === 'TOPIC_JUMP' ? `/cockpit/list?of=voices&about=${topicOf(name) ?? ''}&days=7&tab=command` : AT[kind] ?? null;
}

/** Long waits are easier to grasp in hours. */
export const inHours = (text: string) => text.replace(/\b(\d[\d,]*) minutes\b/g, (all, m: string) => { const v = Number(m.replace(/,/g, '')); return v < 120 ? all : `${Math.round(v / 60)} hours`; });

/** The same warning at several hospitals is one line, with the worst places named. Patients are added up; a time or a number of free beds is not, there the worst hospital counts. A form that is silent is silent for all of them: its hours stand in the words only. */
export function grouped(watch: Watch[]): Warning[] {
  const by = new Map<string, Watch[]>(); for (const w of watch) by.set(w.code, [...(by.get(w.code) ?? []), w]);
  return Array.from(by.values()).map((rows) => {
    const low = /only \{n\}/i.test(rows[0].name); const time = /\{n\} (minutes|hours)/i.test(rows[0].name); const same = /\{n\} hours/i.test(rows[0].name); const worst = [...rows].sort((a, b) => (low ? a.n - b.n : b.n - a.n)); const n = low || time ? worst[0].n : rows.reduce((a, r) => a + r.n, 0); const value = rows.reduce((a, r) => a + (r.value ?? 0), 0);
    // A shortage: "No bed free" is only true where it is; with one hospital at 0 and three at 1 the line says "Only 0 to 1", and each name has its number.
    const most = worst[worst.length - 1].n; const apart = low && most !== n; const fill = (v: string) => rows[0].name.replace('{n}', v).replace('{x}', String(rows[0].x));
    const text = apart ? fill(`${n} to ${most}`) : rows.length === 1 || low || time ? worst[0].text : fill(n.toLocaleString('en-IN'));
    return { code: rows[0].code, text: inHours(text), advice: rows[0].advice, serious: rows[0].serious, value: value || null, places: worst.map((r) => ({ id: r.centre_id, name: place(r.centre), n: r.n, says: same || (low && !apart) ? null : time ? inHours(`${r.n} minutes`).replace(' minutes', ' min').replace(' hours', ' h') : String(r.n), given: r.given ?? null })), low, n };
  });
}
