'use server';

import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { askedFrom, keepDevice } from '@/lib/asked-from';
import { createClient } from '@/lib/supabase/server';
import { normaliseMobile } from '@/lib/format';
import { SEEN_COOKIE } from '@/lib/staff';
import { safePath } from '@/lib/session';

export type SignInState = { error?: string };

const schema = z.object({
  mobile: z.string().trim().min(1),
  pin: z.string().trim().regex(/^[0-9]{6}$/),
  next: z.string().optional(),
});

type SignInResult = { ok: boolean; reason?: 'wrong' | 'locked'; minutes?: number; email?: string; secret?: string };

export async function signIn(_prev: SignInState, formData: FormData): Promise<SignInState> {
  const parsed = schema.safeParse({
    mobile: formData.get('mobile'), pin: formData.get('pin'), next: formData.get('next') ?? undefined,
  });
  if (!parsed.success) return { error: 'Enter your mobile number and your 6-digit PIN.' };
  const mobile = normaliseMobile(parsed.data.mobile);
  if (!mobile) return { error: 'That mobile number does not look right. Enter all 10 digits.' };

  const supabase = createClient(); const from = askedFrom();
  // Each sign-in gets a new one-time key. When the same desk signs in on two computers in the same second, the later one replaces the
  // key of the earlier one, so the earlier one tries once more.
  for (let attempt = 1; ; attempt += 1) {
    const { data, error } = await supabase.schema('crm').rpc('staff_sign_in_from', { p_mobile: mobile, p_pin: parsed.data.pin, p_from: from });
    if (error) return { error: 'Sign-in is not working right now. Please try again in a minute.' };
    const result = data as SignInResult;
    if (!result.ok) {
      if (result.reason === 'locked') {
        return { error: `Too many wrong tries. Try again in ${result.minutes ?? 15} minutes, or ask your supervisor for a new PIN link.` };
      }
      return { error: 'Mobile number or PIN is not correct.' };
    }
    const { error: sessionError } = await supabase.auth.signInWithPassword({ email: result.email!, password: result.secret! });
    if (!sessionError) break;
    if (attempt === 2) return { error: 'Sign-in is not working right now. Please try again in a minute.' };
  }

  keepDevice(from.device);
  cookies().set(SEEN_COOKIE, String(Date.now()), { httpOnly: true, sameSite: 'lax', secure: true, path: '/' });
  const next = parsed.data.next;
  redirect(safePath(next));
}
