'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { createClient } from '@/lib/supabase/server';
import { clean } from '@/lib/plain-error';

export type OrderState = { error?: string; saved?: boolean };

const uuid = z.string().uuid();

function refresh() {
  for (const path of ['/', '/work', '/diagnostics', '/opd', '/road', '/slipping']) revalidatePath(path);
  revalidatePath('/inpatients', 'layout');
}

function plain(code: string | undefined, message: string): string {
  if (code === '42501') return 'You are not allowed to do this for that centre.';
  return clean(code, message);
}

/** A lab or radiology test ordered for an in-patient. It joins the diagnostics queue with a time limit by urgency. */
export async function placeOrder(_prev: OrderState, formData: FormData): Promise<OrderState> {
  const parsed = z.object({ id: uuid, kind: z.string().regex(/^[a-z_]{2,30}$/), test: z.string().trim().min(2).max(120), urgency: z.enum(['routine', 'urgent', 'stat']) })
    .safeParse({ id: formData.get('admission_id'), kind: formData.get('order_kind'), test: formData.get('test_name'), urgency: formData.get('urgency') });
  if (!parsed.success) return { error: 'Pick the kind of test, write which one, and pick how soon.' };
  const { error } = await createClient().schema('crm').rpc('order_place', { p_admission: parsed.data.id, p_kind: parsed.data.kind, p_test: parsed.data.test, p_urgency: parsed.data.urgency });
  if (error) return { error: plain(error.code, error.message) };
  revalidatePath(`/inpatients/${parsed.data.id}`); revalidatePath('/inpatients'); revalidatePath('/diagnostics');
  return { saved: true };
}

/** One tap for the next step of a test: sample taken or scan done, report ready, or the last step taken back. */
export async function orderStep(_prev: OrderState, formData: FormData): Promise<OrderState> {
  const parsed = z.object({ id: uuid, step: z.enum(['taken', 'reported', 'cancelled', 'undo']) }).safeParse({ id: formData.get('order_id'), step: formData.get('step') });
  if (!parsed.success) return { error: 'Test not found.' };
  const { error } = await createClient().schema('crm').rpc('order_step', { p_order: parsed.data.id, p_step: parsed.data.step, p_critical: formData.get('critical') === 'yes' });
  if (error) return { error: plain(error.code, error.message) };
  refresh();
  return {};
}

const said = (v: FormDataEntryValue | null) => (typeof v === 'string' && v.trim() ? v.trim() : undefined);

/** What the patient does about a test that was advised: here now, on a day, somewhere else, or not at all. */
export async function planOrder(_prev: OrderState, formData: FormData): Promise<OrderState> {
  const p = z.object({ id: uuid, plan: z.enum(['now', 'later', 'outside', 'declined']), on: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(), reason: z.string().max(40).optional() })
    .safeParse({ id: formData.get('order_id'), plan: formData.get('plan'), on: said(formData.get('on')), reason: said(formData.get('reason')) });
  if (!p.success) return { error: 'Pick what the patient will do about the test.' };
  const { error } = await createClient().schema('crm').rpc('order_plan', { p_order: p.data.id, p_plan: p.data.plan, p_on: p.data.on ?? null, p_reason: p.data.reason ?? null, p_note: null });
  if (error) return { error: plain(error.code, error.message) };
  refresh();
  return { saved: true };
}
