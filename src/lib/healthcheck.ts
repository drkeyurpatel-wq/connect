/** Health-check states and the one-tap steps from each. */
export const HC_STATUS: Record<string, { label: string; tone: string }> = {
  booked: { label: 'Booked', tone: 'bg-slate-100 text-slate-800' },
  arrived: { label: 'Here, tests going on', tone: 'bg-amber-100 text-amber-900' },
  tests_done: { label: 'Tests done, report awaited', tone: 'bg-sky-100 text-sky-900' },
  reviewed: { label: 'Doctor has reviewed', tone: 'bg-teal-100 text-teal-900' },
  done: { label: 'Done', tone: 'bg-emerald-100 text-emerald-900' },
  no_show: { label: 'Did not come', tone: 'bg-red-100 text-red-800' },
  cancelled: { label: 'Cancelled', tone: 'bg-slate-200 text-slate-600' },
};
export function hcSteps(status: string): { step: string; label: string }[] {
  switch (status) {
    case 'booked': return [{ step: 'arrived', label: 'Arrived' }, { step: 'no_show', label: 'Did not come' }];
    case 'arrived': return [{ step: 'tests_done', label: 'All tests done' }, { step: 'undo', label: 'Undo arrival' }];
    case 'tests_done': return [{ step: 'reviewed', label: 'Doctor reviewed the report' }, { step: 'done', label: 'Report given, done' }];
    case 'reviewed': return [{ step: 'done', label: 'Report given, done' }];
    case 'no_show': return [{ step: 'undo', label: 'Undo, they came' }];
    default: return [];
  }
}
