import type { LineStop } from './patient-chart';

/** The stops of a short way: everything with a time is done, the first one without a time is where it stands now. */
export function wayLine(stops: { key: string; label: string; sub: string | null; done: boolean; late?: boolean; skip?: boolean }[], over = false): LineStop[] {
  const at = over ? -1 : stops.findIndex((s) => !s.done && !s.skip);
  return stops.map((s, i) => ({ key: s.key, label: s.label, sub: s.sub, state: s.done ? 'done' : s.skip ? 'skip' : i === at ? (s.late ? 'late' : 'here') : 'next', gap: null }));
}
