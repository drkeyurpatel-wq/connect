'use server';

import { headers } from 'next/headers';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { createClient } from '@/lib/supabase/server';
import { clean } from '@/lib/plain-error';

export type EduState = { error?: string; url?: string; qr?: string };

/** Sends the ticked leaflets and videos to the patient: a link shown once, with a QR code; the WhatsApp message is queued. */
export async function sendEducation(_p: EduState, f: FormData): Promise<EduState> {
  const person = z.string().uuid().safeParse(f.get('person'));
  const items = f.getAll('item').map(String).filter((x) => /^[0-9a-f-]{36}$/i.test(x));
  const language = z.enum(['en', 'gu', 'hi']).safeParse(f.get('language'));
  if (!person.success || !language.success) return { error: 'Refresh and try again.' };
  if (items.length === 0) return { error: 'Tick at least one leaflet or video.' };
  if (items.length > 10) return { error: 'Up to 10 at a time.' };
  const { data, error } = await createClient().schema('crm').rpc('education_send', { p_person: person.data, p_items: items, p_language: language.data });
  if (error || !data) return { error: error?.code === '42501' ? 'Your role cannot send leaflets to this patient.' : error ? clean(error.code, error.message) : 'Could not send.' };
  const h = headers();
  const url = `${h.get('x-forwarded-proto') ?? 'https'}://${h.get('x-forwarded-host') ?? h.get('host') ?? ''}/e/${data as string}`;
  const QRCode = (await import('qrcode')).default;
  const qr = await QRCode.toString(url, { type: 'svg', margin: 2, width: 240, errorCorrectionLevel: 'M' });
  revalidatePath(`/people/${person.data}`);
  return { url, qr };
}
