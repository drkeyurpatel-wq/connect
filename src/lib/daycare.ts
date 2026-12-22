/** Day-care session states and the next steps staff can take from each, in plain words. */
export const DAYCARE_STATUS: Record<string, { label: string; tone: string }> = {
  booked: { label: 'Booked', tone: 'bg-slate-100 text-slate-800' },
  arrived: { label: 'Here, waiting', tone: 'bg-amber-100 text-amber-900' },
  in_chair: { label: 'In the chair', tone: 'bg-teal-100 text-teal-900' },
  done: { label: 'Done', tone: 'bg-emerald-100 text-emerald-900' },
  no_show: { label: 'Did not come', tone: 'bg-red-100 text-red-800' },
  cancelled: { label: 'Cancelled', tone: 'bg-slate-200 text-slate-600' },
};

export type DaycareStep = 'arrived' | 'in_chair' | 'done' | 'no_show' | 'undo';
/** The one-tap steps for a session in this state (cancel needs a reason and lives on the session page). */
export function nextSteps(status: string): { step: DaycareStep; label: string }[] {
  switch (status) {
    case 'booked': return [{ step: 'arrived', label: 'Arrived' }, { step: 'in_chair', label: 'In the chair' }, { step: 'no_show', label: 'Did not come' }];
    case 'arrived': return [{ step: 'in_chair', label: 'In the chair' }, { step: 'undo', label: 'Undo arrival' }];
    case 'in_chair': return [{ step: 'done', label: 'Done, going home' }];
    case 'no_show': return [{ step: 'undo', label: 'Undo, they came' }];
    default: return [];
  }
}

export const CHAIR_KIND: Record<string, string> = { chemo: 'Chemotherapy', infusion: 'Infusion', transfusion: 'Transfusion', dialysis: 'Dialysis', procedure: 'Procedure', other: 'Other' };
