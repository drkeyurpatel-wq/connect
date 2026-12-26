'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { createClient } from '@/lib/supabase/server';
import { clean } from '@/lib/plain-error';

export type CallState = { error?: string; saved?: string };
const plain = (code: string | undefined, m: string) => (code === '42501' ? 'Your role cannot record this call.' : clean(code, m));

/** The day-before call to confirm an OPD appointment. */
export async function confirmCall(_p: CallState, f: FormData): Promise<CallState> {
  const p = z.object({ id: z.string().uuid(), outcome: z.enum(['confirmed', 'not_reached', 'wants_change']), note: z.string().max(300) })
    .safeParse({ id: f.get('id'), outcome: f.get('outcome'), note: String(f.get('note') ?? '') });
  if (!p.success) return { error: 'Pick what happened on the call.' };
  const { error } = await createClient().schema('crm').rpc('appointment_confirm', { p_appointment: p.data.id, p_outcome: p.data.outcome, p_note: p.data.note || null });
  if (error) return { error: plain(error.code, error.message) };
  revalidatePath(`/appointments/${p.data.id}`); revalidatePath('/');
  return { saved: p.data.outcome === 'confirmed' ? 'Confirmed. The call is closed.' : 'Noted. The call stays in the list to try again.' };
}

/** The day-before-admission call: fasting, documents, deposit, time to come. */
export async function preopCall(_p: CallState, f: FormData): Promise<CallState> {
  const p = z.object({ id: z.string().uuid(), outcome: z.enum(['ready', 'needs_change', 'not_reached']), note: z.string().max(500) })
    .safeParse({ id: f.get('id'), outcome: f.get('outcome'), note: String(f.get('note') ?? '') });
  if (!p.success) return { error: 'Pick what happened on the call.' };
  const { error } = await createClient().schema('crm').rpc('preop_call', { p_case: p.data.id, p_outcome: p.data.outcome, p_note: p.data.note || null });
  if (error) return { error: plain(error.code, error.message) };
  revalidatePath(`/cases/${p.data.id}`); revalidatePath('/');
  return { saved: p.data.outcome === 'ready' ? 'Patient is ready for tomorrow. The call is closed.' : 'Noted. The call stays in the list.' };
}
