import { dayWord } from './due';
import { plain } from './line';

/** The steps the agents prepare, as the database gives them (crm_private.ai_json), and the words for them. */
export type AgentKey = 'enquiry' | 'surgery' | 'admission' | 'beds' | 'recovery';
export type Step = { id: string; rule: string; agent: AgentKey; kind: 'message' | 'person' | 'doctor' | 'bed' | 'day'; name: string; why: string; lang?: 'gu' | 'hi' | 'en'; body?: string; en?: string; label?: string; on?: string; line: string; stop: string; stage: string; risk: number; at: string; until: string; /** The desk that asks a doctor who has no login yet. */ through?: string; /** This person may change the words. */ edit?: true };
export type DeskRow = Step & { pid?: string; pname?: string; h1?: string; age?: number; sex?: string; what?: string; doctor?: string; centre: string; value?: number; phone?: string };
export type AgentInfo = { n: number; done: number; dropped: number; moved: number; off: string[]; rules: { code: string; name: string; what: string; active: boolean; n: number }[] };
export type DeskData = { at: string; total: number; all: number; people: number; value: number | null; page: number; size: number; agents: Record<AgentKey, AgentInfo>; rows: DeskRow[]; manage: boolean; /** For managers: where the language model is switched off, and how often it was asked in the last 7 days. */ model?: { off: { centre: string; use: 'ask' | 'draft' }[]; n: number } | null };

export const AGENTS: { key: AgentKey; label: string; what: string }[] = [
  { key: 'enquiry', label: 'Enquiries', what: 'Brings back people who asked, spoke to us or missed a visit' },
  { key: 'surgery', label: 'Surgery', what: 'Keeps families from going quiet or going elsewhere' },
  { key: 'admission', label: 'Tests and papers', what: 'Gets advised tests done and papers ready' },
  { key: 'beds', label: 'Beds and workload', what: 'Finds the bed, the going-home day and a colleague with room' },
  { key: 'recovery', label: 'Recovery', what: 'Check-ups booked, reports told, nobody unreached' },
];
export const LANGUAGE: Record<string, string> = { gu: 'Gujarati', hi: 'Hindi', en: 'English' };
export const WHY_NOT: [string, string][] = [['later', 'Later'], ['not_needed', 'Not needed'], ['wrong', 'Wrong']];

/** The words on the button that approves a step: a fixed part, and a fact that must not be translated. */
export function verbOf(s: Step): { verb: string; fact: string | null } {
  if (s.kind === 'message') return { verb: 'Send on WhatsApp', fact: null };
  if (s.kind === 'doctor') return { verb: 'Ask', fact: plain(s.label) };
  if (s.kind === 'bed') return { verb: 'Give bed', fact: s.label ?? '' };
  if (s.kind === 'day') return { verb: 'Goes home on', fact: s.on ? dayWord(s.on) : '' };
  return { verb: 'Give to', fact: plain(s.label) };
}
/** WhatsApp with the message already typed, for the time the app cannot send by itself. */
export const waLink = (phone: string, text: string) => `https://wa.me/${phone.replace(/\D/g, '')}?text=${encodeURIComponent(text)}`;
/** What the language model was used for this month, in all hospitals, and what it cost. Amounts in paise. */
export type ModelUse = { calls: number; people: number; failed: number; thrown_away: number; paise: number; limit: number | null };
