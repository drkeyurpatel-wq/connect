import type { OpenThing } from '@/components/hq/AlsoOpen';
import { dayMonth } from './due';
import type { Here } from './line';
import type { LineStop } from './patient-chart';
import type { Trouble } from './feedback';
import type { Word } from './caller';

/** Words for the grievance register, used by every grievance screen. */
export const G_CHANNEL: Record<string, string> = {
  desk: 'At the desk', phone: 'Phone', email: 'Email', whatsapp: 'WhatsApp', letter: 'Letter', feedback: 'Feedback form', review: 'Online review', ward: 'On the ward', other: 'Other',
};
export const G_CATEGORY: Record<string, string> = {
  doctor: 'Doctor', nursing: 'Nursing', room: 'Room', food: 'Food', billing: 'Billing', waiting: 'Waiting time', behaviour: 'Staff behaviour',
  cleanliness: 'Cleanliness', facility: 'Building and equipment', safety: 'Patient safety', other: 'Other',
};
export const G_SEVERITY: Record<string, string> = { minor: 'Minor', major: 'Major', critical: 'Critical' };
export const G_SEVERITY_HELP: Record<string, string> = {
  minor: 'A lapse in service that is put right quickly',
  major: 'Serious, or it happened before. Needs the root cause',
  critical: 'Harm, safety, legal or media risk. The unit head has it',
};
export const G_STATUS: Record<string, string> = {
  open: 'To acknowledge', acknowledged: 'Acknowledged', investigating: 'Being looked into', resolved: 'Waiting for review', closed: 'Closed',
};
export const G_RELATION: Record<string, string> = { patient: 'Patient', family: 'Family', visitor: 'Visitor', other: 'Other' };
export const severityTone = (s: string) => (s === 'critical' ? 'bg-red-100 text-red-900' : s === 'major' ? 'bg-amber-100 text-amber-900' : 'bg-slate-100 text-slate-800');

export type GrievanceRow = {
  id: string; centre_id: string; centre_name: string; ref_no: string; person_id: string | null; full_name: string | null; health1_id: string | null;
  complainant: string; complainant_name: string | null; complainant_phone: string | null; complainant_relation: string | null; admission_id: string | null;
  complaint_id: string | null; channel: string; category: string; severity: string; detail: string; status: string; received_at: string;
  acknowledged_at: string | null; owner_staff_id: string | null; owner_name: string | null; target_at: string | null; root_cause: string | null;
  corrective_action: string | null; preventive_action: string | null; resolution_note: string | null; resolved_at: string | null;
  complainant_informed: boolean | null; complainant_satisfied: string | null; reviewed_at: string | null; reviewed_by_name: string | null; review_note: string | null;
  hours_to_acknowledge: number; days_open: number; acknowledged_in_time: boolean; resolved_in_time: boolean; overdue: boolean;
};

/** What the screen "Record a grievance" reads, and the page of one grievance. Time limits are in minutes and come from Settings. */
export type GrievanceLimits = { ack: number | null; minor?: number; major?: number; critical?: number };
export type GrievancePeople = { id: string; name: string; roles: string }[];
export type GrievanceDesk = { at: string; centre: string; me: string; limits: GrievanceLimits; hospitals: { id: string; name: string }[]; people: GrievancePeople; /** Words of complaints: what each is about, and whether it is serious. */ words?: Record<string, Word> };
export type OneGrievance = {
  id: string; ref: string; centre_id: string; centre: string; channel: string; category: string; severity: string; detail: string; status: string; who: string | null; phone: string | null; relation: string | null; stay: string | null; /** Raised on the ward. */ ward: boolean;
  received_at: string; received_by: string | null; ack_at: string | null; ack_by: string | null; ack_due: string | null; owner_id: string | null; owner: string | null; target_at: string | null; cause: string | null; fix: string | null; prevent: string | null; outcome: string | null;
  resolved_at: string | null; resolved_by: string | null; informed: boolean | null; satisfied: string | null; reviewed_at: string | null; reviewed_by: string | null; review_note: string | null;
};
export type GrievanceBefore = { id: string; ref: string; category: string; severity: string; status: string; at: string; detail: string };
export type GrievancePageData = {
  at: string; manage: boolean; close: boolean; me: string; limits: GrievanceLimits; g: OneGrievance; people: GrievancePeople; before: GrievanceBefore[]; /** What the stay itself shows. */ troubles?: Trouble[];
  person: { id: string; name: string; h1: string; age: number | null; sex: string | null; language: string | null; tier: string | null; city: string | null; here: Here | null; practice: boolean; died_on: string | null } | null;
  /** What is open for the patient, each with the desk that has it. */ open: OpenThing[];
  same: { n: number; open: number; found: { id: string; ref: string; at: string; cause: string | null; prevent: string | null }[] };
};
export const G_SATISFIED: Record<string, string> = { yes: 'Satisfied', no: 'Not satisfied', not_known: 'Not known' };
export const severityChip = (s: string): 'bad' | 'warn' | 'none' => (s === 'critical' ? 'bad' : s === 'major' ? 'warn' : 'none');
/** The way of a grievance: received, told who looks into it, looked into, resolved, and for the serious ones reviewed. */
export function grievanceWay(g: OneGrievance, now: number): LineStop[] {
  const day = (v: string | null) => (v ? dayMonth(v) : null); const late = (due: string | null) => Boolean(due && Date.parse(due) < now); const solved = g.status === 'resolved' || g.status === 'closed';
  const stops: LineStop[] = [
    { key: 'in', label: 'Received', sub: day(g.received_at), state: 'done' },
    { key: 'ack', label: 'Acknowledged', sub: day(g.ack_at), state: g.ack_at ? 'done' : late(g.ack_due) ? 'late' : 'here' },
    { key: 'look', label: 'Looked into', sub: null, state: solved ? 'done' : g.status === 'investigating' ? (late(g.target_at) ? 'late' : 'here') : g.status === 'acknowledged' ? (late(g.target_at) ? 'late' : 'here') : 'next' },
    { key: 'done', label: 'Resolved', sub: day(g.resolved_at), state: solved ? 'done' : 'next' },
  ];
  if (g.severity !== 'minor' || g.review_note) stops.push({ key: 'review', label: 'Reviewed', sub: day(g.reviewed_at), state: g.status === 'closed' ? 'done' : g.status === 'resolved' ? 'here' : 'next' });
  return stops;
}
