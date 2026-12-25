'use server';

import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { afterCall } from '@/lib/next-call';
import { createClient } from '@/lib/supabase/server';

export type SurveyState = { error?: string };

const uuid = z.string().uuid();
function plain(code: string | undefined, message: string): string {
  return code === '42501' ? 'You are not allowed to do this for that centre.' : message;
}

/** A patient's score from 0 to 10 with reasons. A score of 6 or lower opens a service recovery case for the unit head. */
export async function recordSurvey(_prev: SurveyState, formData: FormData): Promise<SurveyState> {
  const parsed = z.object({ admission: uuid.optional().or(z.literal('')), followup: uuid.optional().or(z.literal('')), score: z.coerce.number().int().min(0).max(10), comment: z.string().trim().max(1000).optional() })
    .safeParse({ admission: formData.get('admission_id') ?? '', followup: formData.get('followup_id') ?? '', score: formData.get('score') ?? 'x', comment: formData.get('comment') ?? undefined });
  if (!parsed.success || (!parsed.data.admission && !parsed.data.followup)) return { error: 'Pick a score from 0 to 10.' };
  const tags = formData.getAll('tags').map(String).slice(0, 20);
  const { data, error } = await createClient().schema('crm').rpc('survey_record', {
    p: { ...(parsed.data.followup ? { followup_id: parsed.data.followup } : { admission_id: parsed.data.admission }), score: parsed.data.score, tags, comment: parsed.data.comment ?? '' },
  });
  if (error) return { error: plain(error.code, error.message) };
  revalidatePath('/surveys', 'layout'); revalidatePath('/discharge', 'layout'); revalidatePath('/followups', 'layout'); revalidatePath('/');
  redirect(parsed.data.followup ? await afterCall(null) : `/surveys/${String(data)}`);
}

export async function closeRecovery(_prev: SurveyState, formData: FormData): Promise<SurveyState> {
  const parsed = z.object({ id: uuid, note: z.string().trim().min(5).max(1000) }).safeParse({ id: formData.get('recovery_id'), note: formData.get('note') });
  if (!parsed.success) return { error: 'Write what the patient said and what was done.' };
  const { error } = await createClient().schema('crm').rpc('recovery_close', { p_recovery: parsed.data.id, p_note: parsed.data.note });
  if (error) return { error: plain(error.code, error.message) };
  revalidatePath('/surveys', 'layout'); revalidatePath('/');
  return {};
}
