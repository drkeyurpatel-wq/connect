'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { createClient } from '@/lib/supabase/server';

export type OrderState = { error?: string; saved?: boolean };

const uuid = z.string().uuid();

function plain(code: string | undefined, message: string): string {
  if (code === '42501') return 'You are not allowed to do this for that centre.';
  return message;
}

/** A lab or radiology test ordered for an in-patient. It joins the diagnostics queue with a time limit by urgency. */
export async function placeOrder(_prev: OrderState, formData: FormData): Promise<OrderState> {
  const parsed = z.object({ id: uuid, kind: z.enum(['lab', 'radiology']), test: z.string().trim().min(2).max(120), urgency: z.enum(['routine', 'urgent', 'stat']) })
    .safeParse({ id: formData.get('admission_id'), kind: formData.get('order_kind'), test: formData.get('test_name'), urgency: formData.get('urgency') });
  if (!parsed.success) return { error: 'Pick lab or radiology, write the test and pick how urgent it is.' };
  const { error } = await createClient().schema('crm').rpc('order_place', { p_admission: parsed.data.id, p_kind: parsed.data.kind, p_test: parsed.data.test, p_urgency: parsed.data.urgency });
  if (error) return { error: plain(error.code, error.message) };
  revalidatePath(`/inpatients/${parsed.data.id}`); revalidatePath('/inpatients'); revalidatePath('/diagnostics');
  return { saved: true };
}

/** One tap for the next step of an order. */
export async function orderStep(_prev: OrderState, formData: FormData): Promise<OrderState> {
  const parsed = z.object({ id: uuid, step: z.enum(['collected', 'done', 'reported', 'cancelled']) }).safeParse({ id: formData.get('order_id'), step: formData.get('step') });
  if (!parsed.success) return { error: 'Order not found.' };
  const { error } = await createClient().schema('crm').rpc('order_step', { p_order: parsed.data.id, p_step: parsed.data.step, p_critical: formData.get('critical') === 'yes' });
  if (error) return { error: plain(error.code, error.message) };
  revalidatePath('/diagnostics'); revalidatePath('/inpatients', 'layout'); revalidatePath('/');
  return {};
}
