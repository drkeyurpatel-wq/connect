'use server';

import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { createClient } from '@/lib/supabase/server';
import { normaliseMobile } from '@/lib/format';

export type OpdState = { error?: string; values?: Record<string, string> };

const uuid = z.string().uuid();

function plain(code: string | undefined, message: string): string {
  if (code === '42501') return 'You are not allowed to do this for that centre.';
  return message;
}

function refresh(id?: string) {
  revalidatePath('/opd'); revalidatePath('/appointments'); revalidatePath('/leads'); revalidatePath('/');
  if (id) revalidatePath(`/opd/${id}`);
}

/** Checks in a patient who has an appointment today and gives them a token. */
export async function checkIn(_prev: OpdState, formData: FormData): Promise<OpdState> {
  const id = uuid.safeParse(formData.get('appointment_id'));
  if (!id.success) return { error: 'Appointment not found.' };
  const { error } = await createClient().schema('crm').rpc('opd_check_in', { p_appointment: id.data });
  if (error) return { error: plain(error.code, error.message) };
  refresh();
  return {};
}

/** One tap for the next step of a visit. */
export async function visitStep(_prev: OpdState, formData: FormData): Promise<OpdState> {
  const parsed = z.object({ id: uuid, step: z.enum(['vitals_done', 'called_in', 'consult_ended', 'billing_done', 'left', 'cancelled']) })
    .safeParse({ id: formData.get('visit_id'), step: formData.get('step') });
  if (!parsed.success) return { error: 'Visit not found.' };
  const { error } = await createClient().schema('crm').rpc('opd_step', { p_visit: parsed.data.id, p_step: parsed.data.step });
  if (error) return { error: plain(error.code, error.message) };
  refresh(parsed.data.id);
  return {};
}

/** Records what the visit ended with. */
export async function setOutcome(_prev: OpdState, formData: FormData): Promise<OpdState> {
  const parsed = z.object({
    id: uuid, outcome: z.string().trim().min(2).max(40), note: z.string().trim().max(500).optional(),
    followup: z.string().regex(/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/).optional().or(z.literal('')),
  }).safeParse({ id: formData.get('visit_id'), outcome: formData.get('outcome_code'), note: formData.get('note') ?? undefined, followup: formData.get('followup_on') ?? '' });
  if (!parsed.success) return { error: 'Pick what the visit ended with.' };
  const { error } = await createClient().schema('crm').rpc('opd_set_outcome', {
    p_visit: parsed.data.id, p_outcome_code: parsed.data.outcome, p_note: parsed.data.note || null, p_followup_on: parsed.data.followup || null,
  });
  if (error) return { error: plain(error.code, error.message) };
  refresh(parsed.data.id);
  return {};
}

/** Registers a patient who walked in without an appointment and gives them a token. */
export async function walkIn(_prev: OpdState, formData: FormData): Promise<OpdState> {
  const keys = ['full_name', 'mobile', 'city', 'centre_id', 'consultant_id', 'choice_reason_code'];
  const values = Object.fromEntries(keys.map((k) => [k, String(formData.get(k) ?? '')]));
  const parsed = z.object({
    full_name: z.string().trim().min(2).max(120), mobile: z.string().trim().min(1), city: z.string().trim().max(80).optional(),
    centre_id: uuid, consultant_id: uuid, choice_reason_code: z.string().trim().min(2).max(40),
  }).safeParse(values);
  if (!parsed.success) return { error: 'Enter the name and mobile number, and pick the doctor and why they chose Health1.', values };
  const mobile = normaliseMobile(parsed.data.mobile);
  if (!mobile) return { error: 'That mobile number does not look right. Enter all 10 digits.', values };
  const { data, error } = await createClient().schema('crm').rpc('opd_walk_in', {
    p: { ...parsed.data, mobile, is_training: formData.get('is_training') === 'on' },
  });
  if (error || !data) return { error: plain(error?.code, error?.message ?? 'The patient could not be checked in.'), values };
  refresh();
  redirect(`/opd/${(data as { visit_id: string }).visit_id}?notice=token`);
}
