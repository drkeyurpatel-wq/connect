import type { Word } from './caller';
import type { OnTheWay } from './coming';

/** What the page for an emergency shows, as crm.direct_desk gives it. */
export type DirectDoctor = { id: string; name: string; speciality: string | null; speciality_id: string | null; /** Patients in bed now. */ beds: number; now: 'theatre' | 'opd' | null };
export type FreeBed = { id: string; code: string; ward: string; kind: string; floor: string | null; room: string | null };
export type DirectData = { at: string; centre: string; centres: { id: string; name: string }[]; words: Record<string, Word>; /** Who was told to come and is not here yet. */ coming: OnTheWay[]; doctors: DirectDoctor[]; beds: FreeBed[]; soon: { code: string; ward: string; kind: string; since: string }[]; full: Record<string, [free: number, all: number]> };

const reach = (d: DirectDoctor) => (d.now === 'opd' ? 0 : d.now === null ? 1 : 2);
/** The doctors of the fitting speciality first, among them who is in the house, then who has the fewest patients in bed. A doctor in theatre cannot come now and stands last. */
export function doctorsInOrder(doctors: DirectDoctor[], speciality: string, q: string): DirectDoctor[] {
  const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean); const fits = (d: DirectDoctor) => (speciality && d.speciality_id === speciality ? 0 : 1);
  return doctors.filter((d) => words.every((w) => `${d.name} ${d.speciality ?? ''}`.toLowerCase().includes(w))).sort((a, b) => fits(a) - fits(b) || reach(a) - reach(b) || a.beds - b.beds || a.name.localeCompare(b.name));
}
/** The free beds by ward, in the order they came: intensive care first. */
export function byWard(beds: FreeBed[]): { ward: string; kind: string; floor: string | null; beds: FreeBed[] }[] {
  const m = new Map<string, { ward: string; kind: string; floor: string | null; beds: FreeBed[] }>();
  for (const b of beds) { const x = m.get(b.ward); if (x) x.beds.push(b); else m.set(b.ward, { ward: b.ward, kind: b.kind, floor: b.floor, beds: [b] }); }
  return Array.from(m.values());
}
