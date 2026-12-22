/** Kinds of care at home, in plain words. */
export const HOME_SERVICES: [string, string][] = [
  ['nurse', 'Nurse visit'], ['physio', 'Physiotherapy'], ['dressing', 'Wound dressing'], ['injection', 'Injection or drip'],
  ['sample', 'Blood sample at home'], ['equipment', 'Equipment (oxygen, bed, wheelchair)'], ['attendant', 'Trained attendant'],
];
export const serviceText = (codes: string[]) => codes.map((c) => HOME_SERVICES.find(([k]) => k === c)?.[1] ?? c).join(', ');
export const HC_REQ_STATUS: Record<string, { label: string; tone: string }> = {
  requested: { label: 'Waiting to be accepted', tone: 'bg-amber-100 text-amber-900' },
  active: { label: 'Visits going on', tone: 'bg-teal-100 text-teal-900' },
  done: { label: 'All visits over', tone: 'bg-emerald-100 text-emerald-900' },
  cancelled: { label: 'Cancelled', tone: 'bg-slate-200 text-slate-600' },
};
/** The days the visits fall on: start, then every n days (YYYY-MM-DD). */
export function visitDays(start: string, visits: number, every: number): string[] {
  const d = new Date(`${start}T12:00:00Z`);
  return Array.from({ length: Math.max(0, visits) }, (_, i) => new Date(d.getTime() + i * every * 86400_000).toISOString().slice(0, 10));
}
