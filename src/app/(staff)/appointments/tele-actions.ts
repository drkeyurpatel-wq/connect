'use server';

import { headers } from 'next/headers';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { createClient } from '@/lib/supabase/server';
import { clean } from '@/lib/plain-error';

export type TeleState = { error?: string; url?: string; qr?: string };

/** Saves the doctor's video-call link on a teleconsult appointment and makes the patient's join link (shown once, with a QR code). */
export async function setTeleconsult(_prev: TeleState, f: FormData): Promise<TeleState> {
  const p = z.object({ appointment: z.string().uuid(), video: z.string().trim().min(12).max(500) }).safeParse({ appointment: f.get('appointment'), video: f.get('video') });
  if (!p.success) return { error: 'Paste the full call link, starting with https://' };
  const { data, error } = await createClient().schema('crm').rpc('teleconsult_set', { p_appointment: p.data.appointment, p_url: p.data.video });
  if (error || !data) return { error: error?.code === '42501' ? 'Your role cannot change this appointment.' : error ? clean(error.code, error.message) : 'Could not save.' };
  const h = headers();
  const url = `${h.get('x-forwarded-proto') ?? 'https'}://${h.get('x-forwarded-host') ?? h.get('host') ?? ''}/v/${data as string}`;
  const QRCode = (await import('qrcode')).default;
  const qr = await QRCode.toString(url, { type: 'svg', margin: 2, width: 240, errorCorrectionLevel: 'M' });
  revalidatePath(`/appointments/${p.data.appointment}`);
  return { url, qr };
}
