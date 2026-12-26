/** Free times of a hospital's doctors, as crm.booking_week gives them, and what the booking page works out from them. */
export type WeekDoctor = { id: string; name: string; speciality: string | null; speciality_id: string | null; /** Free times for each of the days: null where the doctor has no OPD that day. */ free: (number | null)[]; /** The first free time of each day. */ at: (string | null)[] };
export type Week = { from: string; days: string[]; doctors: WeekDoctor[] };
export type Part = 'morning' | 'afternoon' | 'evening';
export const PARTS: [Part, string][] = [['morning', 'Morning'], ['afternoon', 'Afternoon'], ['evening', 'Evening']];

const IST = 5.5 * 3600_000;
/** Before 12 it is morning, before 5 pm afternoon. */
export function partOfDay(iso: string): Part { const h = new Date(Date.parse(iso) + IST).getUTCHours(); return h < 12 ? 'morning' : h < 17 ? 'afternoon' : 'evening'; }
export const dayOfSlot = (iso: string): string => new Date(Date.parse(iso) + IST).toISOString().slice(0, 10);

/** The doctors who are in question: those of the speciality, or all of them, and among these the names that fit. */
export function doctorsFor(week: Week, speciality: string, q: string): WeekDoctor[] {
  const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
  return week.doctors.filter((d) => (!speciality || d.speciality_id === speciality) && words.every((w) => `${d.name} ${d.speciality ?? ''}`.toLowerCase().includes(w)));
}

export type Offer = { doctor: WeekDoctor; day: string; at: string; why: 'seen' | 'wish' | 'first' | 'next' };
/** The first day on which this doctor has a free time, from the day with this number on. */
const firstDay = (d: WeekDoctor, from = 0): number => d.at.findIndex((x, i) => i >= from && x !== null);
/**
 * What to offer the caller first: the doctor the patient knows, then a doctor who is free on the day the patient asked for, then whoever is free first,
 * and where only one doctor is in question his next days. At most three.
 */
export function offers(week: Week, among: WeekDoctor[], seen: string | null, wish: string | null): Offer[] {
  const out: Offer[] = []; const has = (id: string) => out.some((o) => o.doctor.id === id); const w = wish ? week.days.indexOf(wish) : -1; const add = (d: WeekDoctor, i: number, why: Offer['why']) => { if (i >= 0 && d.at[i]) out.push({ doctor: d, day: week.days[i], at: d.at[i] as string, why }); };
  const known = seen ? week.doctors.find((d) => d.id === seen) : undefined;
  if (known) add(known, w >= 0 && known.at[w] ? w : firstDay(known), 'seen');
  if (w >= 0) for (const d of among) { if (out.length >= 3) break; if (!has(d.id)) add(d, w, 'wish'); }
  const soon = among.map((d) => ({ d, i: firstDay(d) })).filter((x) => x.i >= 0).sort((a, b) => a.d.at[a.i]!.localeCompare(b.d.at[b.i]!));
  for (const x of soon) { if (out.length >= 3) break; if (!has(x.d.id)) add(x.d, x.i, 'first'); }
  for (let again = out[0]; again && out.length > 0 && out.length < 3; ) { const last = [...out].reverse().find((o) => o.doctor.id === again.doctor.id)!; const i = firstDay(again.doctor, week.days.indexOf(last.day) + 1); if (i < 0) break; add(again.doctor, i, 'next'); }
  return out;
}
/** The specialities of these doctors, by name. */
export function specialitiesOf(week: Week): { id: string; name: string; n: number }[] {
  const m = new Map<string, { id: string; name: string; n: number }>();
  for (const d of week.doctors) if (d.speciality_id && d.speciality) { const x = m.get(d.speciality_id); if (x) x.n++; else m.set(d.speciality_id, { id: d.speciality_id, name: d.speciality, n: 1 }); }
  return Array.from(m.values()).sort((a, b) => a.name.localeCompare(b.name));
}
