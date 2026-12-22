'use server';

import { redirect } from 'next/navigation';
import { createAnonClient } from '@/lib/supabase/anon';

/** The patient taps Join: the call link is fetched only now, inside the time window, and the browser goes to it. */
export async function joinCall(formData: FormData): Promise<void> {
  const token = String(formData.get('token') ?? '');
  if (!/^[0-9a-f]{36}$/.test(token)) redirect('/v/expired');
  const { data } = await createAnonClient().schema('crm').rpc('api_teleconsult_join', { p_token: token });
  const url = typeof data === 'string' && /^https:\/\/\S+$/.test(data) ? data : null;
  redirect(url ?? `/v/${token}`);
}
