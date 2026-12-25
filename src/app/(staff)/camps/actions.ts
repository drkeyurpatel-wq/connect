'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { createClient } from '@/lib/supabase/server';
import { normaliseMobile } from '@/lib/format';
import { clean } from '@/lib/plain-error';

export type ScreenState = { error?: string; result?: { name: string; health1_id: string; flags: string[]; bmi: number | null; needs_doctor: boolean; lead_id: string | null }; stamp?: number };
const num = (v: FormDataEntryValue | null) => { const s = String(v ?? '').trim(); return s === '' ? null : Number(s); };

/** Saves one person screened at a camp. The database works out the flags, finds or makes the record and, when needed, the enquiry. */
export async function screenPerson(_prev: ScreenState, f: FormData): Promise<ScreenState> {
  const camp = z.string().uuid().safeParse(f.get('campaign_id'));
  if (!camp.success) return { error: 'Camp not found.' };
  const name = String(f.get('full_name') ?? '').trim();
  const mobile = normaliseMobile(String(f.get('mobile') ?? ''));
  if (name.length < 2) return { error: 'Write the person’s name.' };
  if (!mobile) return { error: 'That mobile number does not look right. Enter all 10 digits.' };
  const fields = ['age_years', 'bp_systolic', 'bp_diastolic', 'sugar_mg_dl', 'weight_kg', 'height_cm', 'spo2'] as const;
  const values: Record<string, number | null> = {};
  for (const k of fields) {
    const v = num(f.get(k));
    if (v !== null && !Number.isFinite(v)) return { error: 'Readings must be numbers.' };
    values[k] = v;
  }
  const { data, error } = await createClient().schema('crm').rpc('camp_screen_add', {
    p: { campaign_id: camp.data, full_name: name.slice(0, 120), mobile, gender: String(f.get('gender') ?? '') || null, ...values,
      sugar_kind: String(f.get('sugar_kind') ?? 'random'), complaint: String(f.get('complaint') ?? '').slice(0, 300),
      refer_speciality_id: String(f.get('refer_speciality_id') ?? '') || null },
  });
  if (error || !data) return { error: error?.code === '42501' ? 'Your role cannot screen at this camp.' : error ? clean(error.code, error.message) : 'Could not save.' };
  const r = data as { flags: string[]; bmi: number | null; needs_doctor: boolean; lead_id: string | null; health1_id: string };
  revalidatePath(`/camps/${camp.data}`);
  return { result: { name, health1_id: r.health1_id, flags: r.flags, bmi: r.bmi, needs_doctor: r.needs_doctor, lead_id: r.lead_id }, stamp: Date.now() };
}
