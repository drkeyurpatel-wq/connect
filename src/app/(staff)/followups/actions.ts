'use server';

import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { afterCall } from '@/lib/next-call';
import { createClient } from '@/lib/supabase/server';
import { clean } from '@/lib/plain-error';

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
  if (error) return { error: error.code === '42501' ? 'You are not allowed to do this for that centre.' : clean(error.code, error.message) };
  revalidatePath('/followups', 'layout'); revalidatePath('/');
  redirect('/followups');
}

/** Saves the answers to a day 90, 180 or 365 outcome follow-up. The score is worked out in the database. */
export async function recordOutcome(_prev: FollowupState, formData: FormData): Promise<FollowupState> {
  const id = z.string().uuid().safeParse(formData.get('followup_id'));
  if (!id.success) return { error: 'Follow-up not found.' };
  const answers: Record<string, number | boolean> = {};
  formData.forEach((value, key) => {
    if (!key.startsWith('q:')) return;
    const v = String(value);
    answers[key.slice(2)] = v === 'yes' ? true : v === 'no' ? false : Number(v);
  });
  const note = String(formData.get('note') ?? '').trim().slice(0, 500);
  const { error } = await createClient().schema('crm').rpc('outcome_record', { p_followup: id.data, p_answers: answers, p_note: note || null, p_concern: formData.get('concern') === 'on' });
  if (error) return { error: error.code === '42501' ? 'You are not allowed to do this for that centre.' : clean(error.code, error.message) };
  revalidatePath('/followups', 'layout'); revalidatePath('/');
  redirect(await afterCall(null));
}

export type OutcomeLinkState = { error?: string; url?: string; qr?: string };

/** Makes the link for the patient to answer the outcome questions on their own phone (shown once, with a QR code). */
export async function makeOutcomeLink(_prev: OutcomeLinkState, formData: FormData): Promise<OutcomeLinkState> {
  const id = z.string().uuid().safeParse(formData.get('followup_id'));
  if (!id.success) return { error: 'Open the follow-up again and retry.' };
  const { data, error } = await createClient().schema('crm').rpc('outcome_link_issue', { p_followup: id.data });
  if (error || !data) return { error: error?.code === '42501' ? 'You are not allowed to do this for that centre.' : error ? clean(error.code, error.message) : 'Could not make the link.' };
  const { headers } = await import('next/headers');
  const h = headers();
  const url = `${h.get('x-forwarded-proto') ?? 'https'}://${h.get('x-forwarded-host') ?? h.get('host') ?? ''}/q/${data as string}`;
  const QRCode = (await import('qrcode')).default;
  const qr = await QRCode.toString(url, { type: 'svg', margin: 2, width: 260, errorCorrectionLevel: 'M' });
  return { url, qr };
}
