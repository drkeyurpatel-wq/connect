/** What the doctor's day and one visit are made of, as the database gives them. */
import type { Advice } from '@/app/(staff)/opd/[id]/AdviceForm';
import type { Doctor } from './answers';
import { plain, type QueueRow } from './line';
import type { OpdTest, OpdVisitDue } from './opd';
import type { VideoCall } from './video';

type Who = { person_id: string; name: string; h1?: string; age?: number | null; sex?: string | null; tier?: string | null };
export type InOpd = Who & { id: string; token: number; /** By video: no token, and not in the waiting room. */ video?: boolean; status: 'waiting' | 'vitals_done' | 'in_consult' | 'consult_done'; since: string; advised: boolean; outcome: string | null; why: string | null; last_on: string | null; ready: number; pr: number; /** Called and not there, since when. */ away?: string | null; type: string | null };
export type Coming = Who & { id: string; at: string; type: string | null; type_code: string | null; video?: boolean; /** The call of a video visit; null without a link. */ call?: VideoCall | null; confirmed: boolean; why: string | null; last_on: string | null };
export type Gone = Who & { id: string; token: number; video?: boolean; outcome: string | null; left_at: string | null };
export type InBed = Who & { id: string; ticket: string | null; ward: string | null; what: string | null; day: number; home_on: string | null; no_plan: boolean };
export type InTheatre = Who & { id: string; ticket: string | null; what: string | null; at: string; to: string; status: string; theatre: string | null; implant: boolean | null };
export type Day = {
  at: string; day: string; doctor: { id: string; name: string }; you: { total: number | null; late: number | null; rows: QueueRow[] }; /** The doctor's OPD hours today. */ hours: { from: string; to: string; centre: string }[];
  opd: InOpd[]; gone: Gone[]; expected: Coming[]; stays: InBed[]; theatre: InTheatre[]; /** Patients who still think about an operation. */ deciding: { n: number; late: number }; /** Gave up waiting today and went home. */ unseen?: number;
};

export type Brief = {
  type?: string; note?: string; reason?: string; booked_for?: string; said?: string; said_on?: string; source?: string; sent_by?: { name: string; place: string | null }; visits: number; with_me: number; missed?: number;
  last?: { id: string; day: string; doctor: string | null; same?: boolean; outcome?: string; medicines?: boolean; tests?: string[]; surgery?: string; back_on?: string; sent_to?: string; note?: string };
  tests?: { id: string; name: string; status: string; on: string; done?: string; plan_on?: string; critical?: boolean; seen?: string; note?: string; reason?: string; mine?: boolean }[];
  ops?: { what: string; on: string; doctor: string | null }[]; stay?: { id: string; from: string; to: string | null; inside: boolean; doctor: string | null; what: string | null };
  case?: { id: string; what: string; on: string; plan_on?: string; doctor?: string; state?: string; state_on?: string }; papers?: number; /** What the app would watch out for. */ watch?: { text: string; advice?: string | null; points?: number }[];
};
export type Person = { id: string; name: string; h1: string; age: number | null; sex: string | null; language: string | null; tier: string | null; city?: string | null };
export type VisitPage = {
  visit: { id: string; centre_id: string; token: number; /** By video: the booking behind it, and the link of the call for its own doctor. */ video?: boolean; appointment_id?: string | null; call_url?: string | null; status: string; day: string; today: boolean; walk_in: boolean; practice: boolean; consultant_id: string; doctor: string; speciality: string | null; arrived_at: string; vitals_at: string | null; called_at: string | null; consult_ended_at: string | null; left_at: string | null; /** Left without having seen the doctor. */ unseen_at?: string | null; missed_call_at?: string | null; recalled_at?: string | null; advised: boolean; outcome: string | null; advice: Partial<Advice> | null; note: string | null; review_on: string | null; advised_by: string | null; advised_at: string | null };
  person: Person; tests: OpdTest[]; visits: OpdVisitDue[]; case: { id: string; what: string | null; urgency: string; counsellor: string | null; open: boolean } | null;
  common_tests: { id: string; name: string; kind: string; fasting: boolean; own: boolean; /** How often this doctor asked for it in the last months. */ often?: number }[]; kinds: { code: string; name: string }[]; reasons: { code: string; name: string; tests: boolean; visits: boolean }[]; doctors: Doctor[];
  before: { kind: string; what: string | null; doctor: string | null; state: string; state_on: string | null }[]; brief?: Brief; /** Desks that want to speak to the patient before the patient leaves. */ calls?: { desk: string; staff: string | null }[] | null; next?: { id: string; token: number } | null; can_advise: boolean; can_manage: boolean; can_plan: boolean;
};
export type ComingPage = {
  appointment: { id: string; at: string; status: string; confirmed: boolean; doctor: string | null; video: boolean | null }; person: Person; brief: Brief;
  /** Only for a video visit. `open`: from 15 minutes before the time. `phone`: when there is no link. */ call?: (VideoCall & { opens_at: string; open: boolean; url: string | null; phone: string | null; may: boolean }) | null;
};

/** The saved advice, to correct it. Tests are read from what is on record, so a cancelled one does not come back. */
export function startFrom(d: VisitPage): Advice {
  const a = d.visit.advice ?? {};
  return {
    tests: d.tests.map((t) => ({ name: t.name, kind: t.kind, item_id: t.item_id, urgency: t.urgency })), medicines: a.medicines ?? false, review_on: d.visit.review_on, refer_out: a.refer_out ?? null, note: d.visit.note,
    surgery: d.case ? { text: d.case.what ?? '', urgency: d.case.urgency, is_procedure: a.surgery?.is_procedure ?? true } : null, refer: a.refer ?? null,
  };
}

/** Whom the doctor has open first: the patient in the room, else the next one waiting, else what is for the doctor to do. */
export function firstOpen(d: Day): string | null {
  const room = d.opd.find((v) => v.status === 'in_consult' || (v.status === 'consult_done' && !v.advised)) ?? d.opd.find((v) => v.status === 'waiting' || v.status === 'vitals_done');
  const coming = d.expected.find((a) => a.call?.joined_at) ?? d.expected[0]; // Who waits in the video call comes before who is not here yet.
  return room ? `opd:${room.id}` : coming ? `appointment:${coming.id}` : d.you.rows[0]?.id ?? null;
}

/** A visit or an appointment, and not a report, a paper or a question. */
export const visitKind = (id: string): boolean => /^(opd|appointment):/.test(id);

/** What stands in the middle when the day is opened: the visit, and over it the report or the paper that was asked for. Without a patient in the OPD the first thing "for you" opens at once. */
export function opensWith(d: Day, asked: string | null): { visit: string | null; beside: string | null } {
  const own = firstOpen(d); const id = asked ?? own; if (id && visitKind(id)) return { visit: id, beside: null };
  return { visit: own && visitKind(own) ? own : null, beside: id };
}

/** What was advised, as short pieces, for the last visit in the patient's story. */
export function advisedWords(l: NonNullable<Brief['last']>): { label: string; names?: string }[] {
  const out: { label: string; names?: string }[] = [];
  if (l.surgery) out.push({ label: 'Operation', names: l.surgery });
  if (l.tests?.length) out.push({ label: 'Tests', names: l.tests.join(', ') });
  if (l.sent_to) out.push({ label: 'Sent to', names: plain(l.sent_to) });
  if (l.medicines) out.push({ label: 'Medicines' });
  return out.length > 0 ? out : l.outcome ? [{ label: l.outcome }] : [];
}
