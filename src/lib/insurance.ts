/** Plain words for insurance and scheme approvals (the cashless desk). */
export const KIND: Record<string, string> = { preauth: 'Pre-authorisation', enhancement: 'More approval', final: 'Final approval' };
export const STATUS: Record<string, string> = {
  to_send: 'To send', sent: 'With the insurer', query: 'Insurer asked a question', approved: 'Approved', partly_approved: 'Partly approved', refused: 'Refused', withdrawn: 'Withdrawn',
};
export const OPEN = ['to_send', 'sent', 'query'];
/** One request, as the step beside a list and the page of an operation need it. Amounts in paise, only for desks that may see money. */
export type RequestFacts = { id: string; status: string; kind: string; payer: string; tpa: string | null; ref: string | null; asked: number | null; given: number | null; sent_at: string | null; query: string | null; note: string | null; can: boolean };
/** The same with its whole way, on the page of the patient (crm_private.request_facts). */
export type RequestLong = RequestFacts & { made_at: string; made_by: string | null; query_at: string | null; answered_at: string | null; decided_at: string | null };
export function statusTone(status: string): string {
  if (status === 'approved') return 'bg-emerald-100 text-emerald-900';
  if (status === 'partly_approved' || status === 'query') return 'bg-amber-100 text-amber-900';
  if (status === 'refused') return 'bg-red-100 text-red-900';
  if (status === 'sent') return 'bg-teal-50 text-brand';
  return 'bg-slate-100 text-slate-700';
}
export type InsuranceRow = {
  id: string; centre_id: string; centre_name: string; person_id: string; full_name: string; health1_id: string; admission_case_id: string | null; admission_id: string | null;
  payer_id: string; payer_name: string; payer_type: string; tpa_name: string | null; kind: string; status: string; claim_ref: string | null;
  requested_paise: number | null; approved_paise: number | null; sent_at: string | null; query_at: string | null; query_text: string | null; answered_at: string | null;
  decided_at: string | null; note: string | null; is_training: boolean; created_at: string; consultant_name: string | null;
  waiting_seconds: number; turnaround_seconds: number | null; colour: string | null; due_at: string | null;
};
export const INSURANCE_COLUMNS = 'id, centre_id, centre_name, person_id, full_name, health1_id, admission_case_id, admission_id, payer_id, payer_name, payer_type, tpa_name, kind, status, claim_ref, requested_paise, approved_paise, sent_at, query_at, query_text, answered_at, decided_at, note, is_training, created_at, consultant_name, waiting_seconds, turnaround_seconds, colour, due_at';
