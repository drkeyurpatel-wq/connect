'use server';

import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { randomBytes } from 'crypto';
import { z } from 'zod';
import { createClient } from '@/lib/supabase/server';
import { parseRupees } from '@/lib/format';
import { clean } from '@/lib/plain-error';

export type MarketingState = { error?: string; saved?: boolean; values?: Record<string, string> };

const uuid = z.string().uuid();
const KINDS = ['online', 'hoarding', 'print', 'radio', 'camp', 'sponsorship', 'other'] as const;

function shortCode(): string {
  const letters = 'abcdefghjkmnpqrstuvwxyz23456789';
  return Array.from(randomBytes(6)).map((b) => letters[b % letters.length]).join('');
}

/** Adds a campaign with its own short link and QR code. */
export async function addCampaign(_prev: MarketingState, formData: FormData): Promise<MarketingState> {
  const keys = ['name', 'kind', 'source_id', 'centre_id', 'speciality_id', 'budget', 'target_url', 'starts_on', 'ends_on', 'note'];
  const values = Object.fromEntries(keys.map((k) => [k, String(formData.get(k) ?? '')]));
  const parsed = z.object({
    name: z.string().trim().min(3).max(120), kind: z.enum(KINDS), source_id: uuid, centre_id: uuid.or(z.literal('')), speciality_id: uuid.or(z.literal('')),
    target_url: z.string().trim().max(500), note: z.string().trim().max(500),
    starts_on: z.string().regex(/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/).or(z.literal('')), ends_on: z.string().regex(/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/).or(z.literal('')),
  }).safeParse(values);
  if (!parsed.success) return { error: 'Enter a name and pick the kind and where it runs.', values };
  const d = parsed.data;
  if (d.target_url && !/^https:\/\//.test(d.target_url)) return { error: 'The page to open must start with https://', values };
  // Whoever is screened becomes a patient of one hospital, and only its staff may screen there.
  if (d.kind === 'camp' && !d.centre_id) return { error: 'Pick the hospital that runs the camp. Its staff screen there, and its call centre calls the people.', values };
  const budget = values.budget.trim() ? parseRupees(values.budget) : null;
  if (values.budget.trim() && budget === null) return { error: 'Enter the budget in rupees, for example 50000.', values };
  const code = `${d.name.toUpperCase().replace(/[^A-Z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 40)}_${shortCode().slice(0, 4).toUpperCase()}`;
  const { data, error } = await createClient().schema('crm').from('campaign').insert({
    name: d.name, code, kind: d.kind, source_id: d.source_id, centre_id: d.centre_id || null, speciality_id: d.speciality_id || null, short_code: shortCode(), target_url: d.target_url || null,
    budget_paise: budget, starts_on: d.starts_on || null, ends_on: d.ends_on || null, note: d.note || null,
  }).select('id').single();
  if (error) return { error: error.code === '42501' ? 'You are not allowed to add campaigns.' : clean(error.code, error.message), values };
  revalidatePath('/marketing');
  redirect(`/marketing/${(data as { id: string }).id}`);
}

/** Changes a campaign: its name, budget, days, the page its code opens, and whether it runs. */
export async function changeCampaign(_prev: MarketingState, formData: FormData): Promise<MarketingState> {
  const day = z.string().regex(/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/).or(z.literal('')); const get = (k: string) => String(formData.get(k) ?? '');
  const parsed = z.object({ id: uuid, speciality_id: uuid.or(z.literal('')), name: z.string().trim().min(3).max(120), target_url: z.string().trim().max(500), note: z.string().trim().max(500), starts_on: day, ends_on: day })
    .safeParse({ id: get('id'), speciality_id: get('speciality_id'), name: get('name'), target_url: get('target_url'), note: get('note'), starts_on: get('starts_on'), ends_on: get('ends_on') });
  if (!parsed.success) return { error: 'Enter a name of at least three letters, and check the days.' };
  const d = parsed.data; const budget = get('budget').trim() ? parseRupees(get('budget')) : null;
  if (d.target_url && !/^https:\/\//.test(d.target_url)) return { error: 'The page to open must start with https://' };
  if (get('budget').trim() && budget === null) return { error: 'Enter the budget in rupees, for example 50000.' };
  if (d.starts_on && d.ends_on && d.ends_on < d.starts_on) return { error: 'The last day is before the first day.' };
  const { data, error } = await createClient().schema('crm').from('campaign').update({ name: d.name, speciality_id: d.speciality_id || null, target_url: d.target_url || null, note: d.note || null, starts_on: d.starts_on || null, ends_on: d.ends_on || null, budget_paise: budget, active: get('active') === 'on' }).eq('id', d.id).select('id').maybeSingle();
  if (error) return { error: error.code === '42501' ? 'You are not allowed to change this campaign.' : clean(error.code, error.message) };
  if (!data) return { error: 'You are not allowed to change this campaign.' };
  revalidatePath('/marketing'); revalidatePath(`/marketing/${d.id}`);
  return { saved: true };
}

/** Takes out an amount that was written down by mistake. It stays in the audit log. */
export async function dropSpend(_prev: MarketingState, formData: FormData): Promise<MarketingState> {
  const id = uuid.safeParse(formData.get('id')); if (!id.success) return { error: 'This amount was not found.' };
  const { data, error } = await createClient().schema('crm').from('offline_spend').update({ deleted_at: new Date().toISOString() }).eq('id', id.data).select('campaign_id').maybeSingle();
  if (error) return { error: error.code === '42501' ? 'You are not allowed to change what was spent.' : clean(error.code, error.message) };
  if (!data) return { error: 'You are not allowed to change what was spent.' };
  revalidatePath('/marketing'); revalidatePath(`/marketing/${(data as { campaign_id: string }).campaign_id}`);
  return { saved: true };
}

/** Money spent on a campaign outside the ad platforms. */
export async function addSpend(_prev: MarketingState, formData: FormData): Promise<MarketingState> {
  const parsed = z.object({ id: uuid, on: z.string().regex(/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/), what: z.string().trim().max(200) })
    .safeParse({ id: formData.get('campaign_id'), on: formData.get('spent_on'), what: formData.get('description') ?? '' });
  const amount = parseRupees(String(formData.get('amount') ?? ''));
  if (!parsed.success || amount === null || amount <= 0) return { error: 'Enter the date and the amount in rupees.' };
  const crm = createClient().schema('crm');
  const { data: c } = await crm.from('campaign').select('centre_id').eq('id', parsed.data.id).maybeSingle();
  const { error } = await crm.from('offline_spend').insert({ campaign_id: parsed.data.id, centre_id: (c as { centre_id: string | null } | null)?.centre_id ?? null, spent_on: parsed.data.on, amount_paise: amount, description: parsed.data.what || null });
  if (error) return { error: error.code === '42501' ? 'You are not allowed to enter spend.' : clean(error.code, error.message) };
  revalidatePath('/marketing'); revalidatePath(`/marketing/${parsed.data.id}`);
  return { saved: true };
}
