/** Working out free chairs and the days of a course, so that the desk is offered times instead of looking for them. */
export type Taken = { from: number; to: number };
export type ChairLane = { id: string; name: string; kind: string; taken: Taken[] };
export type FreeChair = { chair: string; name: string; at: number };

const EPS = 0.01;
/** Something else is on the chair in this time. */
export const clashOn = (taken: Taken[], at: number, hours: number): Taken | null => taken.find((t) => t.from < at + hours - EPS && t.to > at + EPS) ?? null;

/** What stands on each chair on the days of a course, in hours of the day. */
export type Busy = Record<string, { d: string; f: number; t: number }[]>;
/** The days of the course on which something else is on the chair at this time. */
export const clashDays = (busy: Busy, chair: string, days: string[], at: number, hours: number): string[] => { const b = busy[chair] ?? []; return days.filter((d) => b.some((x) => x.d === d && x.f < at + hours - EPS && x.t > at + EPS)); };
/** A chair and a time for the whole course: free on every day of it, earliest first. When there is none, the ones with the fewest days taken. */
export function freeForCourse(chairs: { id: string; name: string; kind: string }[], busy: Busy, days: string[], kind: string | null, minutes: number, from: number, until = 19, most = 4): (FreeChair & { clash: string[] })[] {
  const fit = kind ? chairs.filter((c) => c.kind === kind) : []; const hours = minutes / 60; const start = Math.ceil(from * 4 - EPS) / 4;
  const best = (fit.length > 0 ? fit : chairs).flatMap((c, i) => {
    let top: (FreeChair & { clash: string[]; i: number }) | null = null;
    for (let at = start; at + hours <= until + EPS; at += 0.25) { const clash = clashDays(busy, c.id, days, at, hours); if (!top || clash.length < top.clash.length) top = { chair: c.id, name: c.name, at, clash, i }; if (clash.length === 0) break; }
    return top ? [top] : [];
  }).sort((a, b) => a.clash.length - b.clash.length || a.at - b.at || a.i - b.i);
  return best.filter((x) => x.clash.length === 0 || best[0].clash.length > 0).slice(0, most).map(({ chair, name, at, clash }) => ({ chair, name, at, clash }));
}
export const shift = (day: string, n: number): string => new Date(Date.parse(`${day}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
export const between = (a: string, b: string): number => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);

/** The days of a course. A Sunday is marked, because most day-care rooms are shut then. */
export function courseDays(first: string, sessions: number, every: number): { day: string; sunday: boolean }[] {
  return Array.from({ length: Math.max(1, Math.min(24, sessions || 1)) }, (_, i) => { const d = new Date(Date.parse(`${first}T00:00:00Z`) + i * Math.max(0, every) * 86_400_000); return { day: d.toISOString().slice(0, 10), sunday: d.getUTCDay() === 0 }; });
}

/** Half hours of the morning with how many come then, and the quietest one that is offered first. */
export function halfHours(times: Record<string, number>, first: number, last: number): { at: string; n: number }[] {
  return Array.from({ length: (last - first) * 2 + 1 }, (_, i) => { const m = first * 60 + i * 30; const at = `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
    return { at, n: Object.entries(times).filter(([t]) => { const x = Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5)); return x >= m && x < m + 30; }).reduce((a, [, n]) => a + n, 0) }; });
}
export const quietest = (rows: { at: string; n: number }[], after = '00:00'): string | null => rows.filter((r) => r.at >= after).reduce<{ at: string; n: number } | null>((a, r) => (a === null || r.n < a.n ? r : a), null)?.at ?? null;
