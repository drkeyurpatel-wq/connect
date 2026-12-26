import type { Brief } from './doctor-day';
import { daysFrom } from './due';

/** The check-in desk: who comes today, which doctors have time, and the patient in front of the desk. */
export type DeskDoctor = { id: string; name: string; area: string | null; sid: string | null; /** As it is written on the door. */ room?: string | null; hours: { from: string; to: string }[]; waiting: number; inside: number; longest: string | null; to_come: number; next: string | null; each: number | null };
export type Booked = { id: string; pid: string; name: string; h1: string; age: number | null; sex: string | null; at: string; doctor_id: string | null; doctor: string | null; type: string | null; video: boolean; mobile: string | null; area: string | null };
export type Done = { id: string; pid: string; token: number; name: string; doctor: string | null; at: string; undo: boolean };
export type DeskData = { at: string; doctors: DeskDoctor[]; booked: Booked[]; done: Done[]; words?: Record<string, string[]>; why?: { code: string; name: string }[] };
export type Found = { person_id: string; name: string; h1: string; age: number | null; sex: string | null; city: string | null; mobile_masked: string | null; ticket: string | null; died_on?: string | null };
export type Calls = { desk: string; staff: string | null }[];
export type AtDesk = {
  person: { id: string; name: string; h1: string; age: number | null; sex: string | null; language: string | null; city: string | null; tier?: string | null; mobile: string | null };
  here: { visit: string; token: number; doctor_id: string; doctor: string | null; status: string }[]; booked: { id: string; at: string; doctor_id: string | null; doctor: string | null; /** Booked as a video visit; whoever stands at the desk has come all the same. */ video?: boolean }[];
  last_doctor: string | null; brief: Brief; calls: Calls;
};
export type TokenCard = { visit: string; token: number; at: string; pid: string; name: string; h1: string; age: number | null; sex: string | null; doctor: string; area: string | null; room?: string | null; centre: string; before: number; inside: boolean; each: number | null; calls: Calls };

type AtBooking = AtDesk['booked'][number];
/** A booking of the next days is most likely the reason why the patient stands here today. */
const SOON = 7;

/** The doctor whom the patient is booked with: today, else within the next days. The desk can pick another one. */
export const meantDoctor = (booked: AtBooking[], now = Date.now()): string | null => (booked.find((b) => daysFrom(b.at, now) === 0) ?? booked.find((b) => daysFrom(b.at, now) <= SOON))?.doctor_id ?? null;

/**
 * What the check-in does with the patient's bookings. `used`: today's booking with this doctor is checked in. Otherwise `open` is the booking that would stay open, and the desk says whether it is this visit;
 * `likely` when it is with the same doctor and within a week.
 */
export function bookingAt(booked: AtBooking[], doctor: string | null, now = Date.now()): { used: AtBooking | null; open: AtBooking | null; likely: boolean } {
  const used = booked.find((b) => b.doctor_id === doctor && daysFrom(b.at, now) === 0) ?? null; if (used || !doctor) return { used, open: null, likely: false };
  const open = booked.find((b) => b.doctor_id === doctor) ?? booked[0] ?? null;
  return { used: null, open, likely: open !== null && open.doctor_id === doctor && daysFrom(open.at, now) <= SOON };
}

/** Minutes since midnight in India. */
export const minuteIST = (now: number) => { const d = new Date(now + 5.5 * 3600_000); return d.getUTCHours() * 60 + d.getUTCMinutes(); };
const min = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));

/** Is the doctor in the OPD: now, later today, not any more, or not today? A doctor with patients is there, whatever the timings say. */
export function presence(d: Pick<DeskDoctor, 'hours' | 'waiting' | 'inside'>, now: number): { state: 'now' | 'later' | 'over' | 'none'; at?: string } {
  const m = minuteIST(now); if (d.inside > 0 || d.waiting > 0) return { state: 'now' };
  const on = d.hours.find((h) => m >= min(h.from) - 15 && m < min(h.to)); if (on) return { state: 'now', at: on.to };
  const next = d.hours.find((h) => m < min(h.from)); if (next) return { state: 'later', at: next.from };
  return { state: d.hours.length > 0 ? 'over' : 'none' };
}

/** How long a patient who is given a token now usually waits, in minutes, rounded to five. Null when we do not know how long this doctor takes. */
export function waitFor(before: number, inside: boolean, each: number | null): number | null {
  if (each === null) return null; const m = before * each + (inside ? each / 2 : 0); return m <= 2 ? 0 : Math.max(5, Math.round(m / 5) * 5);
}

/** Those who are booked for today and fit what is typed: a piece of the name, the Health1 ID, or the last digits of the mobile number. */
export function bookedLike(rows: Booked[], typed: string): Booked[] {
  const q = typed.trim().toLowerCase(); if (!q) return rows; const digits = q.replace(/\D/g, '');
  if (digits.length >= 4 && !/[a-z]/.test(q)) return rows.filter((r) => (r.mobile ?? '').endsWith(digits.slice(-4)) || r.h1.replace(/\D/g, '').endsWith(digits));
  const words = q.split(/\s+/); return rows.filter((r) => { const hay = `${r.name} ${r.h1}`.toLowerCase(); return words.every((w) => hay.includes(w)); });
}

/** The doctors in the order the desk needs: the one meant for this patient, those in the OPD now with the shortest queue in their speciality, then later, then the rest. */
export function inOrder(rows: DeskDoctor[], now: number, meant: (string | null)[] = []): DeskDoctor[] {
  const place = { now: 1, later: 2, over: 3, none: 4 }; const rank = (d: DeskDoctor) => { const i = meant.indexOf(d.id); return i >= 0 ? i / 10 : place[presence(d, now).state]; };
  return rows.slice().sort((a, b) => rank(a) - rank(b) || (a.area ?? '').localeCompare(b.area ?? '') || a.waiting - b.waiting || a.name.localeCompare(b.name));
}
