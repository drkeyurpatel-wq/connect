'use server';

import { headers } from 'next/headers';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { createClient } from '@/lib/supabase/server';
import { clean } from '@/lib/plain-error';

export type FamilyState = { error?: string; saved?: string; url?: string; qr?: string; stamp?: number };
const uuid = z.string().uuid();
const plain = (code: string | undefined, m: string) => (code === '42501' ? 'Your role cannot do this for this stay.' : clean(code, m));
const done = (stay: string) => revalidatePath(`/inpatients/${stay}`);

export async function addFamily(_p: FamilyState, f: FormData): Promise<FamilyState> {
  const p = z.object({ stay: uuid, name: z.string().trim().min(2).max(80), relation: z.string().trim().min(2).max(40), mobile: z.string().trim().min(10).max(16), language: z.enum(['en', 'gu', 'hi']) })
    .safeParse(Object.fromEntries(['stay', 'name', 'relation', 'mobile', 'language'].map((k) => [k, String(f.get(k) ?? '')])));
  if (!p.success) return { error: 'Write the name, how they are related and a 10-digit mobile number.' };
  const { error } = await createClient().schema('crm').rpc('family_contact_save', { p_admission: p.data.stay, p_name: p.data.name, p_relation: p.data.relation, p_mobile: p.data.mobile, p_language: p.data.language });
  if (error) return { error: plain(error.code, error.message) };
  done(p.data.stay);
  return { saved: `${p.data.name} will get the updates.`, stamp: Date.now() };
}

export async function stopFamily(_p: FamilyState, f: FormData): Promise<FamilyState> {
  const p = z.object({ stay: uuid, contact: uuid }).safeParse({ stay: f.get('stay'), contact: f.get('contact') });
  if (!p.success) return { error: 'Refresh and try again.' };
  const { error } = await createClient().schema('crm').rpc('family_contact_stop', { p_contact: p.data.contact });
  if (error) return { error: plain(error.code, error.message) };
  done(p.data.stay);
  return { saved: 'Stopped.' };
}

export async function postFamilyUpdate(_p: FamilyState, f: FormData): Promise<FamilyState> {
  const p = z.object({ stay: uuid, kind: z.enum(['daily', 'round', 'condition', 'shifted', 'general']), note: z.string().trim().min(5).max(500) })
    .safeParse({ stay: f.get('stay'), kind: f.get('kind'), note: String(f.get('note') ?? '') });
  if (!p.success) return { error: 'Pick the kind of update and write it in a sentence.' };
  const { error } = await createClient().schema('crm').rpc('family_update_post', { p_admission: p.data.stay, p_kind: p.data.kind, p_note: p.data.note });
  if (error) return { error: plain(error.code, error.message) };
  done(p.data.stay);
  return { saved: 'Sent. The family sees it on their link; the WhatsApp message is queued.', stamp: Date.now() };
}

export async function makeFamilyLink(_p: FamilyState, f: FormData): Promise<FamilyState> {
  const p = z.object({ stay: uuid, language: z.enum(['en', 'gu', 'hi']) }).safeParse({ stay: f.get('stay'), language: f.get('language') });
  if (!p.success) return { error: 'Refresh and try again.' };
  const { data, error } = await createClient().schema('crm').rpc('family_link_issue', { p_admission: p.data.stay, p_language: p.data.language });
  if (error || !data) return { error: plain(error?.code, error?.message ?? 'Could not make the link.') };
  const h = headers();
  const url = `${h.get('x-forwarded-proto') ?? 'https'}://${h.get('x-forwarded-host') ?? h.get('host') ?? ''}/f/${data as string}`;
  const QRCode = (await import('qrcode')).default;
  const qr = await QRCode.toString(url, { type: 'svg', margin: 2, width: 240, errorCorrectionLevel: 'M' });
  done(p.data.stay);
  return { url, qr };
}
