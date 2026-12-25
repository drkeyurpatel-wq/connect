'use server';

import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { createClient } from '@/lib/supabase/server';
import { clean } from '@/lib/plain-error';

export type DischargeState = { error?: string; saved?: boolean };

const uuid = z.string().uuid();

function plain(code: string | undefined, message: string): string {
  if (code === '42501') return 'You are not allowed to do this for that centre.';
  return clean(code, message);
}
function refresh(admissionId?: string) {
  revalidatePath('/discharge', 'layout'); revalidatePath('/inpatients'); revalidatePath('/beds'); revalidatePath('/');
  if (admissionId) revalidatePath(`/inpatients/${admissionId}`);
}

/** Marks a patient for discharge on a day, usually tomorrow, at the evening round. */
export async function planDischarge(_prev: DischargeState, formData: FormData): Promise<DischargeState> {
  const parsed = z.object({ id: uuid, on: z.string().regex(/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/) }).safeParse({ id: formData.get('admission_id'), on: formData.get('planned_on') });
  if (!parsed.success) return { error: 'Pick the day.' };
  const { error } = await createClient().schema('crm').rpc('discharge_plan', { p_admission: parsed.data.id, p_on: parsed.data.on });
  if (error) return { error: plain(error.code, error.message) };
  refresh(parsed.data.id);
  return { saved: true };
}

/** Fit for discharge: starts the discharge clock and gives each desk its step. */
export async function markFit(_prev: DischargeState, formData: FormData): Promise<DischargeState> {
  const parsed = z.object({ id: uuid, type: z.enum(['routine', 'against_advice', 'referred_out', 'death']) }).safeParse({ id: formData.get('admission_id'), type: formData.get('discharge_type') });
  if (!parsed.success) return { error: 'Pick the kind of discharge.' };
  const { data, error } = await createClient().schema('crm').rpc('discharge_mark_fit', { p_admission: parsed.data.id, p_type: parsed.data.type });
  if (error) return { error: plain(error.code, error.message) };
  refresh(parsed.data.id);
  redirect(`/discharge/${String(data)}`);
}

export async function setStep(_prev: DischargeState, formData: FormData): Promise<DischargeState> {
  const parsed = z.object({ id: uuid, status: z.enum(['done', 'skipped']), note: z.string().trim().max(300).optional() })
    .safeParse({ id: formData.get('step_id'), status: formData.get('status'), note: formData.get('note') ?? undefined });
  if (!parsed.success) return { error: 'Step not found.' };
  if (parsed.data.status === 'skipped' && !parsed.data.note) return { error: 'Write why this step is not needed.' };
  const { error } = await createClient().schema('crm').rpc('discharge_step_set', { p_step: parsed.data.id, p_status: parsed.data.status, p_note: parsed.data.note || null });
  if (error) return { error: plain(error.code, error.message) };
  refresh();
  return {};
}

/** The patient has left the gate: stops the clock, ends the stay and sends the bed for cleaning. */
export async function patientLeft(_prev: DischargeState, formData: FormData): Promise<DischargeState> {
  const id = uuid.safeParse(formData.get('case_id'));
  if (!id.success) return { error: 'Discharge not found.' };
  const { error } = await createClient().schema('crm').rpc('discharge_complete', { p_case: id.data });
  if (error) return { error: plain(error.code, error.message) };
  refresh();
  return {};
}
