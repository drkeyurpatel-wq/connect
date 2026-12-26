'use server';

import { redirect } from 'next/navigation';
import { z } from 'zod';
import { askedFrom } from '@/lib/asked-from';
import { createClient } from '@/lib/supabase/server';

export type SetPinState = { error?: string };

const schema = z.object({
  token: z.string().min(10),
  pin: z.string().regex(/^[0-9]{6}$/),
  confirm: z.string(),
});

export async function setPin(_prev: SetPinState, formData: FormData): Promise<SetPinState> {
  const parsed = schema.safeParse({
    token: formData.get('token'), pin: formData.get('pin'), confirm: formData.get('confirm'),
  });
  if (!parsed.success) return { error: 'Choose a PIN of exactly 6 digits.' };
  if (parsed.data.pin !== parsed.data.confirm) return { error: 'The two PINs are not the same. Type them again.' };

  const supabase = createClient();
  const { data, error } = await supabase.schema('crm').rpc('staff_set_pin_from', { p_token: parsed.data.token, p_pin: parsed.data.pin, p_from: askedFrom() });
  if (error) return { error: 'This is not working right now. Please try again in a minute.' };
  const result = data as { ok: boolean; reason?: 'link' | 'pin' };
  if (!result.ok) {
    return {
      error: result.reason === 'link'
        ? 'This link has been used or is too old. Ask your supervisor for a new PIN link.'
        : 'That PIN is too easy to guess. Do not use one digit six times or 123456.',
    };
  }
  redirect('/login?notice=pin');
}
