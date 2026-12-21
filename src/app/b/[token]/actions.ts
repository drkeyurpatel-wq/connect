'use server';

import { revalidatePath } from 'next/cache';
import { createAnonClient } from '@/lib/supabase/anon';

export type BedsideState = { error?: string; done?: 'sent' | 'already' };

/** A patient or attendant asks for something from the bedside page. No sign-in: the link is the key, and the database checks it and the pace of requests. */
export async function sendBedsideRequest(_prev: BedsideState, formData: FormData): Promise<BedsideState> {
  const token = String(formData.get('token') ?? '');
  const { data, error } = await createAnonClient().schema('crm').rpc('api_patient_request', {
    p_token: token, p_type_code: String(formData.get('type') ?? ''), p_note: String(formData.get('note') ?? '').slice(0, 300),
  });
  const res = data as { ok: boolean; error?: string; already?: boolean } | null;
  if (error || !res) return { error: 'Something went wrong. Please ask the nurse.' };
  if (!res.ok) return { error: res.error ?? 'Something went wrong. Please ask the nurse.' };
  revalidatePath(`/b/${token}`);
  return { done: res.already ? 'already' : 'sent' };
}
