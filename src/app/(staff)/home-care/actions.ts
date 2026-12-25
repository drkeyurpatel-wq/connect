'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { createClient } from '@/lib/supabase/server';
import { clean } from '@/lib/plain-error';

export type HomeState = { error?: string; saved?: string };
const uuid = z.string().uuid();
const plain = (code: string | undefined, m: string) => (code === '42501' ? 'Your role cannot do this for home care.' : clean(code, m));

export async function addHomeCare(_p: HomeState, f: FormData): Promise<HomeState> {
  const p = z.object({ person_id: uuid, admission_id: uuid.or(z.literal('')), address: z.string().trim().min(5).max(300), contact_mobile: z.string().max(20),
    start_on: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), visits_planned: z.coerce.number().int().min(1).max(60), every_days: z.coerce.number().int().min(1).max(14), note: z.string().max(500) })
    .safeParse(Object.fromEntries(['person_id', 'admission_id', 'address', 'contact_mobile', 'start_on', 'visits_planned', 'every_days', 'note'].map((k) => [k, String(f.get(k) ?? '')])));
  const services = f.getAll('services').map(String);
  if (!p.success) return { error: 'Write the address (at least 5 letters), the start day and the number of visits.' };
  if (services.length === 0) return { error: 'Pick at least one kind of care.' };
  const { data, error } = await createClient().schema('crm').rpc('home_care_request_add', { p: { ...p.data, admission_id: p.data.admission_id || null, services } });
  if (error || !data) return { error: plain(error?.code, error?.message ?? 'Could not save.') };
  revalidatePath('/home-care');
  redirect(`/home-care/${data as string}`);
}

export async function stepHomeCare(_p: HomeState, f: FormData): Promise<HomeState> {
  const p = z.object({ id: uuid, step: z.enum(['accept', 'cancel', 'call']), note: z.string().max(300) }).safeParse({ id: f.get('id'), step: f.get('step'), note: String(f.get('note') ?? '') });
  if (!p.success) return { error: 'Refresh and try again.' };
  const crm = createClient().schema('crm');
  const { error } = p.data.step === 'call'
    ? await crm.rpc('home_care_call_done', { p_request: p.data.id, p_note: p.data.note })
    : await crm.rpc('home_care_step', { p_request: p.data.id, p_step: p.data.step, p_note: p.data.note || null });
  if (error) return { error: plain(error.code, error.message) };
  revalidatePath('/home-care', 'layout');
  return { saved: 'Saved.' };
}

export async function stepVisit(_p: HomeState, f: FormData): Promise<HomeState> {
  const p = z.object({ id: uuid, step: z.enum(['done', 'missed']), note: z.string().max(300) }).safeParse({ id: f.get('id'), step: f.get('step'), note: String(f.get('note') ?? '') });
  if (!p.success) return { error: 'Refresh and try again.' };
  const { error } = await createClient().schema('crm').rpc('home_care_visit_step', { p_visit: p.data.id, p_step: p.data.step, p_note: p.data.note || null });
  if (error) return { error: plain(error.code, error.message) };
  revalidatePath('/home-care', 'layout');
  return { saved: 'Saved.' };
}
