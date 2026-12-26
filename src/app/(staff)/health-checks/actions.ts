'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { createClient } from '@/lib/supabase/server';
import { clean } from '@/lib/plain-error';

export type HcState = { error?: string; saved?: string };
const uuid = z.string().uuid();
const plain = (code: string | undefined, m: string) => (code === '42501' ? 'Your role cannot do this for health checks.' : clean(code, m));

export async function bookHealthCheck(_p: HcState, f: FormData): Promise<HcState> {
  const p = z.object({ person_id: uuid, plan_id: uuid, booked_for: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), arrive_at: z.string().regex(/^\d{2}:\d{2}$/), corporate_account_id: uuid.or(z.literal('')), note: z.string().max(300), centre_id: uuid.or(z.literal('')) })
    .safeParse(Object.fromEntries(['person_id', 'plan_id', 'booked_for', 'arrive_at', 'corporate_account_id', 'note', 'centre_id'].map((k) => [k, String(f.get(k) ?? '')])));
  if (!p.success) return { error: 'Pick the plan, the day and the time.' };
  const { data, error } = await createClient().schema('crm').rpc('health_check_book', { p: { ...p.data, corporate_account_id: p.data.corporate_account_id || null, centre_id: p.data.centre_id || null } });
  if (error || !data) return { error: plain(error?.code, error?.message ?? 'Could not book.') };
  revalidatePath('/health-checks');
  redirect(`/health-checks?date=${p.data.booked_for}&open=health_check:${data as string}`);
}

export async function stepHealthCheck(_p: HcState, f: FormData): Promise<HcState> {
  const p = z.object({ id: uuid, step: z.enum(['confirm', 'arrived', 'tests_done', 'reviewed', 'done', 'no_show', 'cancel', 'undo']), note: z.string().max(300) })
    .safeParse({ id: f.get('id'), step: f.get('step'), note: String(f.get('note') ?? '') });
  if (!p.success) return { error: 'Refresh and try again.' };
  const { error } = await createClient().schema('crm').rpc('health_check_step', { p_check: p.data.id, p_step: p.data.step, p_note: p.data.note || null });
  if (error) return { error: plain(error.code, error.message) };
  revalidatePath('/health-checks', 'layout');
  return { saved: 'Saved.' };
}
