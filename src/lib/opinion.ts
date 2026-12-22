/** Second-opinion words shown to staff. */
export const OPINION_STATUS: Record<string, { label: string; tone: string }> = {
  received: { label: 'Needs a doctor', tone: 'bg-amber-100 text-amber-900' },
  with_doctor: { label: 'With the doctor', tone: 'bg-sky-100 text-sky-900' },
  opinion_given: { label: 'Opinion ready, tell the patient', tone: 'bg-teal-100 text-teal-900' },
  shared: { label: 'Patient told', tone: 'bg-emerald-100 text-emerald-900' },
  cancelled: { label: 'Cancelled', tone: 'bg-slate-200 text-slate-600' },
};
export const OPINION_ADVICE: Record<string, string> = {
  agree: 'Agrees with the advice already given',
  surgery_advised: 'Surgery or a procedure is advised',
  change_treatment: 'Try a different treatment first',
  more_tests: 'More tests are needed',
  visit_needed: 'The doctor needs to see the patient',
  no_action: 'Nothing needs doing now',
};
export const OPINION_SOURCE: Record<string, string> = { desk: 'At the desk', phone: 'Phone', whatsapp: 'WhatsApp', website: 'Website', referrer: 'Referring doctor', camp: 'Health camp', other: 'Other' };
export const SHARED_HOW: Record<string, string> = { call: 'Phone call', visit: 'At the hospital', whatsapp: 'WhatsApp', video: 'Video call', letter: 'Letter or email' };
