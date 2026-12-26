/** What to expect in the next two weeks (crm.outlook): the same weekday of the last four weeks, beside what is booked already. */
export type AheadKind = 'opd' | 'admitted' | 'operated';
export type AheadDay = { mid: number | null; low: number | null; high: number | null; booked: number; places: number | null };
export type AheadWeek = { next: number | null; last: number | null; booked: number };
export type AheadHospital = { id: string; name: string; places: number | null } & Record<AheadKind, AheadWeek>;
export type AheadArea = { id: string; name: string; week: number; places: number; booked: number };
export type Outlook = { day: string; days: ({ on: string } & Record<AheadKind, AheadDay>)[]; off: Partial<Record<AheadKind, number | null>>; weeks: number | null; week: Record<AheadKind, AheadWeek>; hospitals: AheadHospital[]; areas: AheadArea[] };

/** The three things that are looked ahead at, and the list of one day behind each. The bed forecast knows the next seven days. */
export const AHEAD: { key: AheadKind; label: string; said: string; day: (on: string, i: number) => string | null }[] = [
  { key: 'opd', label: 'OPD visits', said: 'OPD visits', day: (on) => `/appointments/day?date=${on}` },
  { key: 'admitted', label: 'Admissions', said: 'admissions', day: (on, i) => (i < 7 ? `/beds/forecast?way=in&day=${on}` : null) },
  { key: 'operated', label: 'Operations', said: 'operations', day: (on) => `/ot?date=${on}` },
];

/** The next round number above the highest bar, so the two lines behind the bars can carry whole numbers. */
export function roundTop(v: number): number {
  if (v <= 4) return 4;
  const step = 10 ** Math.floor(Math.log10(v)); const half = [1, 1.5, 2, 3, 4, 5, 6, 8, 10].map((x) => x * step).find((x) => x >= v) ?? 10 * step;
  return half % 2 === 0 ? half : half + 1;
}

/** The busiest of the days, the first one when several are equal. */
export const busiest = (days: AheadDay[]): number | null => days.reduce<number | null>((a, d, i) => (d.mid !== null && (a === null || d.mid > (days[a].mid as number)) ? i : a), null);

/** "OPD visits by 33%, admissions by 37% and operations by 12%": how far off the same reckoning was in the last two weeks. */
export function offWords(off: Outlook['off']): string | null {
  const parts = AHEAD.filter((k) => typeof off[k.key] === 'number').map((k) => `${k.said} by ${off[k.key]}%`);
  return parts.length === 0 ? null : parts.length === 1 ? parts[0] : `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`;
}

type Flat = Record<string, string | number | null>;
/** The same as plain rows, for the download. */
export function flatten(d: Outlook, part: 'days' | 'hospitals' | 'areas'): Flat[] {
  if (part === 'areas') return d.areas.map((a) => ({ ...a }));
  if (part === 'hospitals') return d.hospitals.map((h) => ({ name: h.name, places: h.places, ...Object.fromEntries(AHEAD.flatMap(({ key }) => [[`${key}_last`, h[key].last], [`${key}_next`, h[key].next], [`${key}_booked`, h[key].booked]])) }));
  return d.days.map((x) => ({ on: x.on, ...Object.fromEntries(AHEAD.flatMap(({ key }) => [[`${key}_mid`, x[key].mid], [`${key}_low`, x[key].low], [`${key}_high`, x[key].high], [`${key}_booked`, x[key].booked]])), places: x.opd.places }));
}
