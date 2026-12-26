'use server';

import { normaliseMobile } from '@/lib/format';
import { PUBLIC_WORDS, type Lang } from '@/lib/pages';
import { createAnonClient } from '@/lib/supabase/anon';

export type EnquiryState = { error?: string; done?: boolean; asked?: { centre: string; day: string; part: string }; values?: Record<string, string> };

/** What the database found wrong, in the words of the page. */
const WRONG: Record<string, string> = { name: 'eName', mobile: 'eMobile', consent: 'eConsent', centre: 'eCentre', link: 'eLink', busy: 'eBusy' };

/** A member of the public asks Health1 to call them. No sign-in; the database checks the campaign, the consent, the hospital and the pace of requests. */
export async function sendEnquiry(_prev: EnquiryState, formData: FormData): Promise<EnquiryState> {
  const get = (k: string) => String(formData.get(k) ?? ''); const values = Object.fromEntries(['full_name', 'mobile', 'concern', 'centre'].map((k) => [k, get(k)])); const asked = { centre: get('centre'), day: get('day'), part: get('day') ? get('part') : '' };
  if (get('website') !== '') return { done: true };
  const lang = (get('lang') in PUBLIC_WORDS ? get('lang') : 'en') as Lang; const w = PUBLIC_WORDS[lang]; const mobile = normaliseMobile(values.mobile);
  if (values.full_name.trim().length < 2) return { error: w.eName, values }; if (!mobile) return { error: w.eMobile, values };
  const { data, error } = await createAnonClient().schema('crm').rpc('api_enquiry', { p: {
    code: get('code'), full_name: values.full_name.slice(0, 120), mobile, concern: values.concern.slice(0, 500), consent: get('consent') === 'on', centre: asked.centre || null, day: asked.day || null, part: asked.part || null, page: get('page') || null, language: lang } });
  const res = data as { ok: boolean; error?: string } | null; if (error || !res?.ok) return { error: w[WRONG[res?.error ?? ''] ?? 'eOther'], values };
  return { done: true, asked };
}
