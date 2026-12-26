import { everyRow } from '@/lib/paged';
import { createClient } from '@/lib/supabase/server';

export type Slot = { slot_start: string; slot_end: string; capacity: number; booked: number };

const DAY = /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/;

/** Today's date in India, as YYYY-MM-DD. */
export function todayIST(): string {
  return new Date(Date.now() + 5.5 * 3600_000).toISOString().slice(0, 10);
}

/** A date from the address bar, or today when it is missing or not a date. */
export function readDay(value: string | undefined): string {
  return value && DAY.test(value) && !Number.isNaN(new Date(`${value}T00:00:00+05:30`).getTime()) ? value : todayIST();
}

/** Moves a YYYY-MM-DD date by whole days. */
export function addDays(day: string, n: number): string {
  return new Date(new Date(`${day}T00:00:00Z`).getTime() + n * 86400_000).toISOString().slice(0, 10);
}

/** The start and end of an India day, as UTC instants. */
export function dayBounds(day: string): { from: string; to: string } {
  const start = new Date(`${day}T00:00:00+05:30`);
  return { from: start.toISOString(), to: new Date(start.getTime() + 86400_000).toISOString() };
}

/** Doctors who have OPD timings at a centre. */
export async function consultantsAt(centreId: string): Promise<{ id: string; name: string; speciality: string | null }[]> {
  const crm = createClient().schema('crm');
  const { rows: data } = await everyRow((from, to) => crm.from('consultant_session').select('id, consultant:consultant_id(id, full_name, active, deleted_at, speciality:speciality_id(name))')
    .eq('centre_id', centreId).eq('active', true).is('deleted_at', null).order('id').range(from, to));
  const seen = new Map<string, { id: string; name: string; speciality: string | null }>();
  for (const row of data as unknown as { consultant: { id: string; full_name: string; active: boolean; deleted_at: string | null; speciality: { name: string } | null } | null }[]) {
    const c = row.consultant;
    if (c && c.active && !c.deleted_at) seen.set(c.id, { id: c.id, name: c.full_name, speciality: c.speciality?.name ?? null });
  }
  return Array.from(seen.values()).sort((a, b) => a.name.localeCompare(b.name));
}

/** Times a doctor can be booked on a day, with how many places are taken. Times already past are left out. */
export async function slotsFor(consultantId: string, centreId: string, day: string): Promise<Slot[]> {
  const { data } = await createClient().schema('crm').rpc('appointment_slots', { p_consultant: consultantId, p_centre: centreId, p_date: day });
  const now = Date.now();
  return ((data ?? []) as Slot[]).filter((s) => new Date(s.slot_start).getTime() > now);
}

export const STATUS_LABEL: Record<string, string> = {
  booked: 'Booked', arrived: 'Arrived', completed: 'Visit done', cancelled: 'Cancelled', no_show: 'Did not come',
};
