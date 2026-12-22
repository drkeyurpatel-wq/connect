export const VISIT_STATUS: Record<string, string> = {
  waiting: 'Waiting', vitals_done: 'Vitals done, waiting', in_consult: 'With the doctor', consult_done: 'Seen by the doctor', left: 'Left', cancelled: 'Check-in cancelled',
};

/** The one next step to offer for a visit, in plain words. */
export function nextStep(status: string, hasOutcome: boolean, billingDone: boolean): { step: string; label: string } | 'outcome' | null {
  if (status === 'waiting') return { step: 'vitals_done', label: 'Vitals done' };
  if (status === 'vitals_done') return { step: 'called_in', label: 'Call in' };
  if (status === 'in_consult') return { step: 'consult_ended', label: 'Consult over' };
  if (status === 'consult_done') {
    if (!hasOutcome) return 'outcome';
    return billingDone ? { step: 'left', label: 'Patient left' } : { step: 'billing_done', label: 'Billing done' };
  }
  return null;
}
