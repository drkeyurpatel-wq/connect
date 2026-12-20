'use server';

import { createAnonClient } from '@/lib/supabase/anon';
import { normaliseMobile } from '@/lib/format';

export type EnquiryState = { error?: string; done?: boolean; values?: Record<string, string> };

/** A member of the public asks Health1 to call them. No sign-in; the database checks the campaign, the consent tick and the pace of requests. */
export async function sendEnquiry(_prev: EnquiryState, formData: FormData): Promise<EnquiryState> {
  const values = { full_name: String(formData.get('full_name') ?? ''), mobile: String(formData.get('mobile') ?? ''), concern: String(formData.get('concern') ?? '') };
  if (String(formData.get('website') ?? '') !== '') return { done: true };
  const code = String(formData.get('code') ?? '');
  const mobile = normaliseMobile(values.mobile);
  if (values.full_name.trim().length < 2) return { error: 'Please enter your name.', values };
  if (!mobile) return { error: 'Please enter your 10-digit mobile number.', values };
  const { data, error } = await createAnonClient().schema('crm').rpc('api_public_enquiry', {
    p_code: code, p_name: values.full_name.slice(0, 120), p_mobile: mobile, p_concern: values.concern.slice(0, 500), p_consent: formData.get('consent') === 'on',
  });
  if (error) return { error: 'Something went wrong. Please try again, or call Health1.', values };
  const res = data as { ok: boolean; error?: string } | null;
  if (!res?.ok) return { error: res?.error ?? 'Something went wrong. Please try again, or call Health1.', values };
  return { done: true };
}
