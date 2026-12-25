'use server';

import { headers } from 'next/headers';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { createClient } from '@/lib/supabase/server';
import { clean } from '@/lib/plain-error';

export type PassState = { error?: string; url?: string; qr?: string; code?: string; name?: string };
export type GateResult = { result: string; name?: string; kind?: string; relation?: string | null; patient?: string; ward?: string | null; bed?: string | null; slots?: string | null };
const uuid = z.string().uuid();
const plain = (code: string | undefined, m: string) => (code === '42501' ? 'Your role cannot do this for visitor passes.' : clean(code, m));

export async function issuePass(_p: PassState, f: FormData): Promise<PassState> {
  const p = z.object({ stay: uuid, kind: z.enum(['attendant', 'visitor']), name: z.string().trim().min(2).max(80), mobile: z.string().max(20), relation: z.string().max(40) })
    .safeParse({ stay: f.get('stay'), kind: f.get('kind'), name: f.get('name'), mobile: String(f.get('mobile') ?? ''), relation: String(f.get('relation') ?? '') });
  if (!p.success) return { error: 'Write the visitor\'s name.' };
  const { data, error } = await createClient().schema('crm').rpc('visit_pass_issue', { p_admission: p.data.stay, p_kind: p.data.kind, p_name: p.data.name, p_mobile: p.data.mobile || null, p_relation: p.data.relation || null });
  if (error || !data) return { error: plain(error?.code, error?.message ?? 'Could not make the pass.') };
  const out = data as { token: string; code: string };
  const h = headers();
  const url = `${h.get('x-forwarded-proto') ?? 'https'}://${h.get('x-forwarded-host') ?? h.get('host') ?? ''}/g/${out.token}`;
  const QRCode = (await import('qrcode')).default;
  const qr = await QRCode.toString(url, { type: 'svg', margin: 2, width: 240, errorCorrectionLevel: 'M' });
  revalidatePath(`/inpatients/${p.data.stay}`);
  return { url, qr, code: out.code, name: p.data.name };
}

export async function stopPass(_p: PassState, f: FormData): Promise<PassState> {
  const p = z.object({ stay: uuid, pass: uuid }).safeParse({ stay: f.get('stay'), pass: f.get('pass') });
  if (!p.success) return { error: 'Refresh and try again.' };
  const { error } = await createClient().schema('crm').rpc('visit_pass_stop', { p_pass: p.data.pass });
  if (error) return { error: plain(error.code, error.message) };
  revalidatePath(`/inpatients/${p.data.stay}`); revalidatePath('/visitors');
  return {};
}

export async function scanPass(code: string, direction: 'in' | 'out'): Promise<GateResult> {
  if (typeof code !== 'string' || code.length > 300 || !['in', 'out'].includes(direction)) return { result: 'not_found' };
  const { data, error } = await createClient().schema('crm').rpc('visit_scan', { p_code: code, p_direction: direction });
  if (error || !data) return { result: 'refused' };
  revalidatePath('/visitors');
  return data as GateResult;
}
