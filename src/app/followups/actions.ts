'use server';

import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { createClient } from '@/lib/supabase/server';

export type FollowupState = { error?: string; saved?: boolean };

/** Records what happened on a follow-up call or visit check. */
export async function logFollowup(_prev: FollowupState, formData: FormData): Promise<FollowupState> {
  const parsed = z.object({
    id: z.string().uuid(), outcome: z.enum(['fine', 'concern', 'no_answer', 'booked', 'declined']), note: z.string().trim().max(500).optional(),
    visit: z.string().regex(/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/).optional().or(z.literal('')),
  }).safeParse({ id: formData.get('followup_id'), outcome: formData.get('outcome'), note: formData.get('note') ?? undefined, visit: formData.get('visit_on') ?? '' });
  if (!parsed.success) return { error: 'Pick what happened.' };
  const { error } = await createClient().schema('crm').rpc('followup_log', {
    p_followup: parsed.data.id, p_outcome: parsed.data.outcome, p_note: parsed.data.note || null, p_visit_on: parsed.data.visit || null,
  });
  if (error) return { error: error.code === '42501' ? 'You are not allowed to do this for that centre.' : error.message };
  revalidatePath('/followups', 'layout'); revalidatePath('/');
  if (parsed.data.outcome === 'no_answer') return { saved: true };
  redirect('/followups');
}
