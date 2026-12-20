/** Plain words for each state of a theatre or cath lab case, and the one step that comes next. */
export const OT_STATUS: Record<string, string> = {
  booked: 'Booked', sent_for: 'Patient sent for', in_ot: 'In theatre', anaesthesia: 'Anaesthesia started', started: 'Procedure started',
  ended: 'Procedure over', out: 'Out of theatre', cancelled: 'Cancelled',
};
export const OUT_TO: Record<string, string> = { recovery: 'Recovery', icu: 'ICU', ward: 'Ward' };

export function otNextSteps(status: string): { step: string; label: string; tone: 'main' | 'quiet' }[] {
  if (status === 'booked') return [{ step: 'sent_for', label: 'Send for patient', tone: 'main' }, { step: 'in_ot', label: 'Patient in theatre', tone: 'quiet' }];
  if (status === 'sent_for') return [{ step: 'in_ot', label: 'Patient in theatre', tone: 'main' }];
  if (status === 'in_ot') return [{ step: 'anaesthesia', label: 'Anaesthesia started', tone: 'main' }, { step: 'started', label: 'Procedure started (no anaesthesia step)', tone: 'quiet' }];
  if (status === 'anaesthesia') return [{ step: 'started', label: 'Procedure started', tone: 'main' }];
  if (status === 'started') return [{ step: 'ended', label: 'Procedure over', tone: 'main' }];
  return [];
}
