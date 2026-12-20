'use server';

import { createAnonClient } from '@/lib/supabase/anon';
import { normaliseMobile } from '@/lib/format';

export type RegisterState = { error?: string; done?: boolean; already?: boolean; values?: Record<string, string> };

/** A member of the public registers for an event from its page. No sign-in; the database checks the page, the consent tick, the places left and the pace of requests. */
export async function registerForEvent(_prev: RegisterState, formData: FormData): Promise<RegisterState> {
  const keys = ['full_name', 'mobile', 'organisation', 'city', 'category_id'];
  const values = Object.fromEntries(keys.map((k) => [k, String(formData.get(k) ?? '')]));
  if (String(formData.get('website') ?? '') !== '') return { done: true };
  const mobile = normaliseMobile(values.mobile);
  if (values.full_name.trim().length < 2) return { error: 'Please enter your name.', values };
  if (!mobile) return { error: 'Please enter your 10-digit mobile number.', values };
  const category = /^[0-9a-f-]{36}$/i.test(values.category_id) ? values.category_id : null;
  const { data, error } = await createAnonClient().schema('crm').rpc('api_public_programme_register', {
    p_slug: String(formData.get('slug') ?? ''), p_name: values.full_name.slice(0, 120), p_mobile: mobile, p_organisation: values.organisation.slice(0, 200),
    p_city: values.city.slice(0, 80), p_category: category, p_consent: formData.get('consent') === 'on',
  });
  if (error) return { error: 'Something went wrong. Please try again, or call Health1.', values };
  const res = data as { ok: boolean; error?: string; already?: boolean } | null;
  if (!res?.ok) return { error: res?.error ?? 'Something went wrong. Please try again, or call Health1.', values };
  return { done: true, already: !!res.already };
}
