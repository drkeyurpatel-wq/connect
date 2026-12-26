import type { Aside } from './aside';

/** One call with everything around it, as crm.call_page gives it. */
export type CallMark = { level: 'yes' | 'partly' | 'no'; points: number; weight: number; line: string | null };
export type CallScore = { id: string; card: string; version: number; marks: Record<string, CallMark>; critical: string[]; total: number; final: number; failed: boolean; note: string | null; by: string | null; at: string; current: boolean; changed_to: number | null; changed_why: string | null; changed_by: string | null; changed_at: string | null };
export type CardLine = { card: string; kind: 'criterion' | 'critical'; code: string; label: string; weight: number };
export type CallPageData = {
  at: string; own: boolean; can_score: boolean; can_upload: boolean; card: string | null; items: CardLine[]; scores: CallScore[]; aside: Aside | null;
  call: { id: string; centre_id: string; centre: string; person_id: string | null; name: string | null; h1: string | null; number: string | null; lead_id: string | null; staff_id: string | null; staff: string | null; agent_ref: string | null; direction: 'in' | 'out'; status: string; at: string; seconds: number | null; waited: number | null; queue: string | null; note: string | null; recording: boolean; by_hand: boolean; waiting: boolean; returned_by: string | null };
  agent: { calls: number; heard: number; average: number | null; critical: number; /** The line of the scorecard this person loses most points on. */ weak: string | null } | null;
  next: { id: string; staff: string; heard: number; calls: number; at: string; seconds: number | null; recording: boolean } | null;
};
export const CALL_STATUS: Record<string, string> = { answered: 'Spoke', missed: 'Missed', not_answered: 'No answer', failed: 'Did not connect' };
export const LEVEL: Record<string, string> = { yes: 'Yes', partly: 'Partly', no: 'No' };
/** The points of one line: all, half of them rounded, or none. The database counts the same way when it saves. */
export const pointsOf = (level: string | undefined, weight: number): number => (level === 'yes' ? weight : level === 'partly' ? Math.round(weight / 2) : 0);
export const scoreTone = (n: number): 'good' | 'warn' | 'bad' => (n >= 80 ? 'good' : n >= 60 ? 'warn' : 'bad');

/** The call team in numbers, as crm.call_team gives it. Whoever may only see their own calls gets one person: themselves. */
export type CallPerson = { id: string; name: string | null; places: string | null; calls: number; spoke: number; came: number; before: number; spoke_before: number; seconds: number; booked: number; scored: number; average: number | null; critical: number; weak: string | null };
export type CallTeam = {
  all: boolean; can_score: boolean; people: CallPerson[]; days: [day: string, spoke: number][]; next: CallPageData['next'];
  /** Every line of the scorecard with the share of its points that was reached. */ lines: { label: string; n: number; pct: number }[];
  lowest: { id: string; staff: string | null; patient: string | null; at: string; total: number; critical: boolean }[];
};
