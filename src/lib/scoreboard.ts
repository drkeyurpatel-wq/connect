/** Scoreboard columns in the order shown, with plain labels. */
export const SCORE_COLS = [
  ['calls', 'calls made'], ['booked', 'appointments booked'], ['confirm_calls', 'confirm calls'], ['checkins', 'OPD check-ins'], ['outcomes', 'OPD outcomes'],
  ['estimates', 'estimates shared'], ['insurance', 'insurance requests sent'], ['rounds', 'bedside rounds'], ['family_updates', 'family updates'], ['leaflets', 'leaflet links sent'],
] as const;
export type ScoreRow = { staff_id: string; full_name: string; roles: string | null; tasks_done: number; done_in_time: number; late_now: number } & Record<(typeof SCORE_COLS)[number][0], number>;

/** Share of work done in time, as a whole percent; null when nothing was done. */
export function inTimePct(done: number, inTime: number): number | null {
  return done > 0 ? Math.round((inTime / done) * 100) : null;
}

/** The period for a choice: last 7 days, last 30 days, or this month so far (India dates, YYYY-MM-DD). */
export function periodFor(choice: string, today: string): { from: string; to: string; label: string } {
  const d = new Date(`${today}T12:00:00Z`);
  const minus = (n: number) => new Date(d.getTime() - n * 86400_000).toISOString().slice(0, 10);
  if (choice === '30') return { from: minus(29), to: today, label: 'Last 30 days' };
  if (choice === 'month') return { from: `${today.slice(0, 8)}01`, to: today, label: 'This month' };
  return { from: minus(6), to: today, label: 'Last 7 days' };
}
