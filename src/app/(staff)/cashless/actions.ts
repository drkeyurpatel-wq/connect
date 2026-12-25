'use server';

import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { createClient } from '@/lib/supabase/server';
import { parseRupees } from '@/lib/format';
import { clean } from '@/lib/plain-error';

export type CashlessState = { error?: string; saved?: string; values?: Record<string, string> };
const uuid = z.string().uuid();
const plain = (code: string | undefined, message: string) => (code === '42501' ? 'Your role cannot record insurance approvals at this centre.' : clean(code, message));

/** Starts a request: pre-authorisation from an admission case, or more approval / final approval during a stay. */
export async function createRequest(_prev: CashlessState, formData: FormData): Promise<CashlessState> {
  const values = Object.fromEntries(['case', 'stay', 'kind', 'payer', 'tpa', 'amount', 'note'].map((k) => [k, String(formData.get(k) ?? '')]));
  const parsed = z.object({ case: uuid.or(z.literal('')), stay: uuid.or(z.literal('')), kind: z.enum(['preauth', 'enhancement', 'final']), payer: uuid }).safeParse(values);
  if (!parsed.success || (!parsed.data.case && !parsed.data.stay)) return { error: 'Pick the insurer or scheme and the kind of request.', values };
  const amount = values.amount.trim() ? parseRupees(values.amount) : null;
  if (values.amount.trim() && amount === null) return { error: 'The amount must be in rupees, for example 85000.', values };
  const { data, error } = await createClient().schema('crm').rpc('insurance_request_create', {
    p: { admission_case_id: parsed.data.case || null, admission_id: parsed.data.stay || null, kind: parsed.data.kind, payer_id: parsed.data.payer, tpa_name: values.tpa, requested_paise: amount, note: values.note },
  });
  if (error || !data) return { error: plain(error?.code, error?.message ?? 'Could not start the request.'), values };
  revalidatePath('/cashless');
  redirect(`/cashless/${data as string}`);
}

/** Moves a request on one step: sent, query, answered, decided or withdrawn. */
export async function updateRequest(_prev: CashlessState, formData: FormData): Promise<CashlessState> {
  const values = Object.fromEntries(['id', 'action', 'amount', 'claim_ref', 'note', 'outcome'].map((k) => [k, String(formData.get(k) ?? '')]));
  const parsed = z.object({ id: uuid, action: z.enum(['sent', 'query', 'answered', 'decided', 'withdrawn']) }).safeParse(values);
  if (!parsed.success) return { error: 'Open the request again and retry.', values };
  const amount = values.amount.trim() ? parseRupees(values.amount) : null;
  if (values.amount.trim() && amount === null) return { error: 'The amount must be in rupees, for example 85000.', values };
  const p: Record<string, unknown> = { note: values.note, claim_ref: values.claim_ref, outcome: values.outcome || undefined };
  if (parsed.data.action === 'sent') p.requested_paise = amount;
  if (parsed.data.action === 'decided') p.approved_paise = amount;
  const { error } = await createClient().schema('crm').rpc('insurance_request_update', { p_id: parsed.data.id, p_action: parsed.data.action, p });
  if (error) return { error: plain(error.code, error.message), values };
  revalidatePath(`/cashless/${parsed.data.id}`); revalidatePath('/cashless'); revalidatePath('/');
  return { saved: 'Saved.' };
}
