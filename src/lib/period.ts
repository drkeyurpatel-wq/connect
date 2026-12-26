/** The days a report looks at. Kept in the address, so a page can be sent to somebody and shows the same numbers. */
export type Period = { key: string; from: string; to: string };
export const PERIOD_KEYS: [string, string][] = [['7', '7 days'], ['30', '30 days'], ['month', 'This month'], ['last', 'Last month'], ['90', '90 days']];
const DAY = 86_400_000; const isDay = (v: string | undefined): v is string => Boolean(v && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v)));
export const plusDays = (d: string, k: number): string => new Date(Date.parse(`${d}T12:00:00Z`) + k * DAY).toISOString().slice(0, 10);

/** Reads the days from the address. Two dates win over a named period; nothing in the future, and never more than a year. */
export function readPeriod(s: { days?: string; from?: string; to?: string }, today: string, usual = '30'): Period {
  if (isDay(s.from) || isDay(s.to)) {
    const to = isDay(s.to) && s.to <= today ? s.to : today; const from = isDay(s.from) && s.from <= to ? s.from : plusDays(to, -29);
    return { key: 'own', from: from < plusDays(to, -366) ? plusDays(to, -366) : from, to };
  }
  const key = PERIOD_KEYS.some(([k]) => k === s.days) ? s.days! : usual; const first = `${today.slice(0, 8)}01`;
  if (key === 'month') return { key, from: first, to: today };
  if (key === 'last') { const to = plusDays(first, -1); return { key, from: `${to.slice(0, 8)}01`, to }; }
  return { key, from: plusDays(today, 1 - Number(key)), to: today };
}
/** The same choice for another address. */
export const periodParts = (p: Period): Record<string, string> => (p.key === 'own' ? { from: p.from, to: p.to } : { days: p.key });
export const daysIn = (p: { from: string; to: string }): number => Math.round((Date.parse(p.to) - Date.parse(p.from)) / DAY) + 1;
