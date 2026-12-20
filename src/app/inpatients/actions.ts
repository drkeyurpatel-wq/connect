'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { createClient } from '@/lib/supabase/server';

export type StayState = { error?: string; saved?: boolean };

const uuid = z.string().uuid();

function plain(code: string | undefined, message: string): string {
  if (code === '42501') return 'You are not allowed to do this for that centre.';
  return message;
}

/** Today's plan and the expected discharge date, entered at the consultant's round. */
export async function setPlan(_prev: StayState, formData: FormData): Promise<StayState> {
  const parsed = z.object({ id: uuid, plan: z.string().trim().min(2).max(1000), date: z.string().regex(/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/) })
    .safeParse({ id: formData.get('admission_id'), plan: formData.get('plan'), date: formData.get('expected_discharge_on') });
  if (!parsed.success) return { error: 'Write the plan for today and enter the expected discharge date.' };
  const { error } = await createClient().schema('crm').rpc('stay_set_plan', { p_admission: parsed.data.id, p_plan: parsed.data.plan, p_expected_discharge_on: parsed.data.date });
  if (error) return { error: plain(error.code, error.message) };
  revalidatePath('/inpatients'); revalidatePath(`/inpatients/${parsed.data.id}`); revalidatePath('/beds');
  return { saved: true };
}

/** Raises or clears a flag on an in-patient. */
export async function setFlag(_prev: StayState, formData: FormData): Promise<StayState> {
  const parsed = z.object({ id: uuid, code: z.string().trim().min(2).max(40), raise: z.enum(['yes', 'no']), note: z.string().trim().max(300).optional() })
    .safeParse({ id: formData.get('admission_id'), code: formData.get('flag_code'), raise: formData.get('raise'), note: formData.get('note') ?? undefined });
  if (!parsed.success) return { error: 'Pick a flag.' };
  const { error } = await createClient().schema('crm').rpc('stay_flag', { p_admission: parsed.data.id, p_flag_code: parsed.data.code, p_raise: parsed.data.raise === 'yes', p_note: parsed.data.note || null });
  if (error) return { error: plain(error.code, error.message) };
  revalidatePath('/inpatients'); revalidatePath(`/inpatients/${parsed.data.id}`);
  return {};
}
