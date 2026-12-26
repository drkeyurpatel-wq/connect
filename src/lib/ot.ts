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

/**
 * The times an operation can start at. A planned one starts while the theatre is open, an emergency at any hour. On the day itself nothing starts in the past.
 * The time that is chosen already always stays in the list.
 */
export function startTimes({ opens, closes, at, soon, anyHour }: { opens: number; closes: number; at: number | null; soon: number | null; anyHour: boolean }): number[] {
  const from = Math.min(anyHour ? 0 : opens, at ?? 24);
  return Array.from({ length: Math.round((24 - from) * 4) }, (_, i) => from + i / 4).filter((h) => h === at || ((anyHour || h < closes) && (soon === null || h >= soon)));
}
