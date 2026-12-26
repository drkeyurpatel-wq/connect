import { STOPS } from './line';
import { partOf } from './num-table';

/** What one person finished in the days chosen, as crm.scoreboard gives it. */
export type Score = { id: string; name: string; desk: string | null; place: string | null; n: number; timed: number; in_time: number; before: number; open: number; late: number; stops: Record<string, number> };
export type ScoreKind = { name: string; code: string; n: number; timed: number; in_time: number };
export type ScoreData = { lead: boolean; me: string; people: Score[]; days?: [string, number][]; kinds?: ScoreKind[]; did?: { name: string; n: number }[] };

/** Share of the work that was finished before its target time. Nothing when no work had one. */
export const inTime = (r: { timed: number; in_time: number }): number | null => partOf(Number(r.in_time), Number(r.timed));

/** The places on the patient line somebody worked at, in the order of the line. What belongs to no place comes last. */
export function stopsOf(rows: Score[]): { key: string; label: string }[] {
  const has = (k: string) => rows.some((r) => Number(r.stops[k] ?? 0) > 0);
  return [...STOPS.map((s) => ({ key: s.key as string, label: s.label })), { key: 'other', label: 'Other' }].filter((s) => has(s.key));
}

/** The desks of the people shown, the largest first. Somebody with several desks counts for each of them. */
export function desksOf(rows: Score[]): { value: string; label: string; n: number }[] {
  const m = new Map<string, number>(); for (const r of rows) for (const d of (r.desk ?? '').split(', ').filter(Boolean)) m.set(d, (m.get(d) ?? 0) + 1);
  return Array.from(m, ([label, n]) => ({ value: label, label, n })).sort((a, b) => b.n - a.n || a.label.localeCompare(b.label));
}
export const atDesk = (rows: Score[], desk: string): Score[] => (desk ? rows.filter((r) => (r.desk ?? '').split(', ').includes(desk)) : rows);
/** All desks of a person, or how many when there are too many to read. */
export const deskText = (r: Score): string => { const d = (r.desk ?? '').split(', ').filter(Boolean); return d.length > 3 ? `${d.length} desks` : d.join(', '); };
