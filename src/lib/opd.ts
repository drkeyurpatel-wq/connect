/** The OPD screens in words: where a visit stands, and what was planned for each part of the advice. */
import { clock, dayMonth, dayWord } from './due';
import { plain } from './line';

export type OpdTest = { id: string; name: string; kind: string; item_id: string | null; urgency: string; status: string; place: string | null; planned_on: string | null; fasting: boolean; reason: string | null };
export type OpdVisitDue = { id: string; step: string; title: string; status: string; outcome: string | null; due_on: string; call_on: string | null; visit_on: string | null; consultant_id: string | null; doctor: string | null; speciality_id: string | null; speciality: string | null; note: string | null; appointment_at: string | null; reason: string | null };

export const VISIT_STATUS: Record<string, string> = {
  waiting: 'Waiting', vitals_done: 'Vitals done, waiting', in_consult: 'With the doctor', consult_done: 'Seen by the doctor', left: 'Left', cancelled: 'Check-in cancelled', unseen: 'Left without seeing the doctor',
};

/** A test that nobody has planned yet: the patient must not leave before it has a plan. */
export const testToPlan = (t: OpdTest) => t.status === 'advised' && !t.planned_on;
/** A visit the doctor asked for, in words: to come back, or to see another doctor. */
export const visitName = (x: OpdVisitDue) => (x.step === 'REFERRAL' ? `See ${plain(x.doctor) || (x.speciality ? `a doctor of ${x.speciality}` : 'another doctor')}` : `Come back to ${plain(x.doctor) || 'the doctor'} on ${dayMonth(x.due_on)}`);
export const visitToPlan = (v: OpdVisitDue) => v.status === 'due' && !v.appointment_at && !v.call_on;

/** What will happen with a test, in fixed words, with the date or reason after it. */
export function testState(t: OpdTest): { word: string; rest: string } {
  if (testToPlan(t)) return { word: 'No plan yet', rest: '' };
  if (t.status === 'advised') return t.place === 'outside' ? { word: 'Doing it somewhere else', rest: '' } : { word: 'Coming for it', rest: dayWord(t.planned_on) };
  if (t.status === 'ordered') return { word: 'Sent for the test', rest: '' };
  if (t.status === 'taken') return { word: 'Done, waiting for the report', rest: '' };
  if (t.status === 'reported') return { word: 'Report ready for the doctor', rest: '' };
  if (t.status === 'declined') return { word: 'Not doing it', rest: t.reason ?? '' };
  if (t.status === 'cancelled') return { word: 'Cancelled', rest: '' };
  return { word: 'Finished', rest: '' };
}

/** What will happen with a return visit or a visit to another doctor. */
export function visitState(v: OpdVisitDue): { word: string; rest: string } {
  if (v.status === 'cancelled') return { word: 'Not coming', rest: v.reason ?? '' };
  if (v.status === 'done') return v.step === 'REFERRAL' ? { word: 'Checked in with the doctor', rest: '' } : { word: 'Came', rest: '' };
  if (v.appointment_at) return { word: 'Booked for', rest: `${dayWord(v.appointment_at)}, ${clock(v.appointment_at)}` };
  if (v.call_on) return { word: 'We call the patient to book it', rest: '' };
  return { word: 'No plan yet', rest: '' };
}
