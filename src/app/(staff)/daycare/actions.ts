'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { createClient } from '@/lib/supabase/server';
import { clean } from '@/lib/plain-error';

export type DaycareState = { error?: string; saved?: string };
const uuid = z.string().uuid();
const plain = (code: string | undefined, message: string) => (code === '42501' ? 'Your role cannot change day-care here.' : clean(code, message));

/** Books one session or a whole course on a chair. The database checks every date for clashes first. */
export async function bookDaycare(_prev: DaycareState, f: FormData): Promise<DaycareState> {
  const p = z.object({
    person_id: uuid, chair_id: uuid, consultant_id: uuid.or(z.literal('')), purpose: z.string().trim().min(3).max(120),
    day: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), start: z.string().regex(/^\d{2}:\d{2}$/), minutes: z.coerce.number().int().min(15).max(720),
    cycles: z.coerce.number().int().min(1).max(24), every_days: z.coerce.number().int().min(0).max(90),
  }).safeParse(Object.fromEntries(['person_id', 'chair_id', 'consultant_id', 'purpose', 'day', 'start', 'minutes', 'cycles', 'every_days'].map((k) => [k, String(f.get(k) ?? '')])));
  if (!p.success) return { error: 'Pick the chair, the day and time, how long it takes, and write what it is for.' };
  if (p.data.cycles > 1 && p.data.every_days < 1) return { error: 'Say how many days apart the sessions are.' };
  const { data, error } = await createClient().schema('crm').rpc('daycare_book', { p: { ...p.data, consultant_id: p.data.consultant_id || null } });
  if (error) return { error: plain(error.code, error.message) };
  revalidatePath('/daycare');
  redirect(`/daycare/${(data as { session_id: string }).session_id}`);
}

/** One step on a session: arrived, in the chair, done, did not come, undo, or cancel (with a reason). */
export async function stepDaycare(_prev: DaycareState, f: FormData): Promise<DaycareState> {
  const p = z.object({ session: uuid, step: z.enum(['arrived', 'in_chair', 'done', 'no_show', 'undo', 'cancel', 'cancel_rest']), note: z.string().max(300) })
    .safeParse({ session: f.get('session'), step: f.get('step'), note: String(f.get('note') ?? '') });
  if (!p.success) return { error: 'Something was missing. Refresh and try again.' };
  const { error } = await createClient().schema('crm').rpc('daycare_step', { p_session: p.data.session, p_step: p.data.step, p_note: p.data.note || null });
  if (error) return { error: plain(error.code, error.message) };
  revalidatePath('/daycare', 'layout');
  return { saved: 'Saved.' };
}
