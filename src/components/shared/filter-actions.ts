'use server';

import { cookies } from 'next/headers';
import { revalidatePath } from 'next/cache';
import { FILTER_COOKIE, FILTER_KEYS, getFilters, type Filters } from '@/lib/filters';

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const date = /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/;

/** Saves the filters shown on this screen. Filters this screen does not show keep their earlier value. */
export async function saveFilters(formData: FormData): Promise<void> {
  const next: Filters = { ...getFilters() };
  const shown = String(formData.get('_shown') ?? '').split(',');
  for (const key of FILTER_KEYS) {
    if (!shown.includes(key)) continue;
    const v = String(formData.get(key) ?? '');
    const ok = key === 'from' || key === 'to' ? date.test(v) : uuid.test(v);
    if (ok) next[key] = v; else delete next[key];
  }
  if (formData.get('_clear')) for (const key of shown) delete next[key as keyof Filters];
  cookies().set(FILTER_COOKIE, JSON.stringify(next), { httpOnly: true, sameSite: 'lax', secure: true, path: '/', maxAge: 60 * 60 * 24 * 30 });
  revalidatePath(String(formData.get('_path') ?? '/'));
}

/** The centre picked in the top bar, for people who look after more than one. Empty means all of them. */
export async function pickCentre(centre: string): Promise<void> {
  const next: Filters = { ...getFilters() };
  if (uuid.test(centre)) next.centre = centre; else delete next.centre;
  cookies().set(FILTER_COOKIE, JSON.stringify(next), { httpOnly: true, sameSite: 'lax', secure: true, path: '/', maxAge: 60 * 60 * 24 * 30 });
  revalidatePath('/', 'layout');
}
