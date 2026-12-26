import type { Watch } from './watch';

/** One day of one hospital in numbers. */
export type DayNumbers = { leads: number; opd: number; booked: number; missed: number; advised: number; admitted: number; operated: number; home: number; fit_to_home: number | null };
export type HuddleHospital = {
  id: string; name: string; today: DayNumbers; yesterday: DayNumbers; before: DayNumbers; actions: number; actions_late: number;
  now: { beds: number; free: number; cleaning: number; icu: number; icu_free: number; inside: number; going: number; coming: number; fit: number; theatre: number };
  decide: { late: number; sent_up: number; long_stay: number; complaints: number; complaints_late: number; reviews: number };
};
/** An action the meeting agreed on. `mine`: the reader may tick it. */
export type Agreed = { id: string; title: string; done: boolean; due: string | null; who: string | null; centre: string; mine: boolean };
export type HuddleData = { day: string; hospitals: HuddleHospital[]; watch: Watch[]; actions: Agreed[] };

/** Minutes as people say them: 45 min, 3 h 20 min. */
export function hours(m: number | null): string {
  if (m === null) return '–';
  if (m < 60) return `${m} min`;
  const r = m % 60; return r === 0 ? `${m / 60} h` : `${Math.floor(m / 60)} h ${r} min`;
}
/** The sum of all hospitals. The time from fit to leaving is the middle of the hospitals that have one. */
export function together(list: HuddleHospital[]): HuddleHospital {
  const add = <T extends Record<string, number | null>>(pick: (h: HuddleHospital) => T): T => {
    const out = {} as Record<string, number | null>;
    for (const k of Object.keys(pick(list[0]))) { const v = list.map((h) => pick(h)[k]).filter((x): x is number => x !== null).sort((a, b) => a - b); out[k] = k === 'fit_to_home' ? (v.length ? v[Math.floor((v.length - 1) / 2)] : null) : v.reduce((a, b) => a + b, 0); }
    return out as T;
  };
  return { id: '', name: 'All hospitals', today: add((h) => h.today), yesterday: add((h) => h.yesterday), before: add((h) => h.before), now: add((h) => h.now), decide: add((h) => h.decide), actions: list.reduce((a, h) => a + h.actions, 0), actions_late: list.reduce((a, h) => a + h.actions_late, 0) };
}

/** The times an action can be due by. A time that is over today is not offered. */
export function dueChoices(hour: number): [string, string][] {
  const all: [string, string, number][] = [['noon', 'Today 1 pm', 12.5], ['evening', 'Today 6 pm', 17.5], ['tomorrow', 'Tomorrow 1 pm', 99], ['week', 'In a week', 99]];
  return all.filter(([, , last]) => hour < last).map(([k, l]) => [k, l]);
}
