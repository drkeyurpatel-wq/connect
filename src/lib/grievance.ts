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
  minor: 'Service lapse, fixed quickly (3 days)',
  major: 'Repeated or serious lapse, needs a root cause (7 days)',
  critical: 'Harm, safety, legal or media risk; Medical Director told (2 days)',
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
