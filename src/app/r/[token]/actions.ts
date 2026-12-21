'use server';

import { createAnonClient } from '@/lib/supabase/anon';
import { normaliseMobile } from '@/lib/format';

export type SendState = { error?: string; done?: boolean; already?: boolean; values?: Record<string, string> };

/** A referring doctor sends a patient from their own link. No sign-in; the database checks the link. */
export async function sendPatient(_prev: SendState, formData: FormData): Promise<SendState> {
  const values = { full_name: String(formData.get('full_name') ?? '').slice(0, 120), mobile: String(formData.get('mobile') ?? '').slice(0, 20), note: String(formData.get('note') ?? '').slice(0, 500) };
  const share = formData.get('share') === 'on';
  if (values.full_name.trim().length < 2) return { error: 'Enter the patient’s name.', values };
  const mobile = normaliseMobile(values.mobile);
  if (!mobile) return { error: 'Enter a 10-digit mobile number.', values };
  const { data, error } = await createAnonClient().schema('crm').rpc('api_referrer_send', {
    p_token: String(formData.get('token') ?? ''), p_full_name: values.full_name, p_mobile: mobile, p_note: values.note, p_share: share,
  });
  const res = data as { ok: boolean; error?: string; already?: boolean } | null;
  if (error || !res) return { error: 'Something went wrong. Please try again.', values };
  if (!res.ok) return { error: res.error ?? 'Something went wrong. Please try again.', values };
  return { done: true, already: !!res.already };
}
