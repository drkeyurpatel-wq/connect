/** Plain words for lab and radiology orders, shared by the diagnostics queue and the stay screen. */
export const ORDER_STATUS: Record<string, Record<string, string>> = {
  lab: { ordered: 'Ordered', collected: 'Sample taken', done: 'Test done', reported: 'Reported', cancelled: 'Cancelled' },
  radiology: { ordered: 'Ordered', collected: 'Patient sent', done: 'Scan done', reported: 'Reported', cancelled: 'Cancelled' },
};
export const URGENCY: Record<string, string> = { routine: 'Routine', urgent: 'Urgent', stat: 'At once' };

export function orderNextSteps(kind: string, status: string): { step: string; label: string; tone: 'main' | 'quiet' | 'alert'; critical?: boolean }[] {
  const lab = kind === 'lab';
  if (status === 'ordered') return [{ step: 'collected', label: lab ? 'Sample taken' : 'Patient sent', tone: 'main' }];
  if (status === 'collected') return [{ step: 'done', label: lab ? 'Test done' : 'Scan done', tone: 'main' }];
  if (status === 'done') return [{ step: 'reported', label: 'Reported', tone: 'main' }, { step: 'reported', label: 'Reported: critical result', tone: 'alert', critical: true }];
  return [];
}
