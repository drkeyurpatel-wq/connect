import type { OpenThing } from '@/components/hq/AlsoOpen';
import type { Here } from './line';

/** Something that went wrong during the stay, found in what the desks wrote down. */
export type Trouble = { k: 'left_late' | 'step_late' | 'requests_late' | 'complaint' | 'grievance' | 'operation_moved' | 'insurer' | 'longer' | 'beds' | 'round'; n?: number; of?: number; what?: string; note?: string | null; at?: string; id?: string };
/** What the caller has to know about the feedback before dialling. */
export type FeedbackCard = { id: string; score: number; codes: string[]; tags: string[]; comment: string | null; at: string; moment: string; doctor: string | null; /** Whether the caller may write into the grievance register. */ register: boolean; troubles: Trouble[] };

export type FeedbackPageData = {
  at: string;
  survey: { id: string; centre_id: string; centre: string; score: number; moment: string; comment: string | null; at: string; by: string | null; doctor: string | null; review_url: string | null; tags: { code: string; name: string; low: number }[] };
  person: { id: string; name: string; h1: string; age: number | null; sex: string | null; language: string | null; city: string | null; tier: string | null; here: Here | null; practice: boolean; phone: string | null };
  stay: { id: string; from: string | null; to: string | null; type: string | null; procedure: string | null; ward: string | null; operation: { what: string | null; at: string } | null;
    left: { fit_at: string | null; left_at: string | null; target: number | null; steps: { name: string; took: number; target: number | null }[] } | null;
    requests: { id: string; name: string; note: string | null; at: string; took: number; target: number | null; open: boolean }[];
    rounds: { at: string; doctor: number | null; nursing: number | null; room: number | null; food: number | null; billing: number | null; comment: string | null }[] } | null;
  troubles: Trouble[];
  recovery: { id: string; status: string; opened_at: string; task: string | null; mine: boolean; desk: string | null; staff: string | null; due_at: string | null; tries: number | null; tried: string | null; outcome: string | null; note: string | null; closed_at: string | null; closed_by: string | null; grievance: { id: string; ref: string; status: string } | null } | null;
  before: { kind: 'survey' | 'grievance'; id: string; at: string; score?: number; what?: string; status?: string; note: string | null }[];
  open: OpenThing[];
};

export const MOMENT: Record<string, string> = { discharge: 'When going home', day30: 'A month later' };
export const OUTCOME: Record<string, string> = { settled: 'Put right on the phone', grievance: 'Goes on in the grievance register', declined: 'Does not want to talk about it', not_reached: 'Could not be reached' };
/** What the patient ticked, as the kind the grievance register knows. */
export const KIND_OF_TAG: Record<string, string> = { DOCTOR: 'doctor', NURSING: 'nursing', ROOM: 'cleanliness', FOOD: 'food', BILLING: 'billing', WAITING: 'waiting', DISCHARGE: 'waiting', STAFF: 'behaviour', OTHER: 'other' };
export const scoreLook = (n: number): 'bad' | 'good' | 'none' => (n <= 6 ? 'bad' : n >= 9 ? 'good' : 'none');

/** The message that asks for a review, in the language of the patient. Sent by hand until WhatsApp is connected. */
export function reviewAsk(lang: string | null, url: string): string {
  if (lang === 'gu') return `Health1 હોસ્પિટલ પસંદ કરવા બદલ આભાર. તમારો અનુભવ બીજા દર્દીઓને મદદ કરશે. કૃપા કરીને અહીં બે શબ્દો લખો: ${url}`;
  if (lang === 'hi') return `Health1 हॉस्पिटल चुनने के लिए धन्यवाद। आपका अनुभव दूसरे मरीज़ों की मदद करेगा। कृपया यहाँ दो शब्द लिखें: ${url}`;
  return `Thank you for choosing Health1. Your experience helps other patients. Please write a few words here: ${url}`;
}
