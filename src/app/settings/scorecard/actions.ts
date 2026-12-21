'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { createClient } from '@/lib/supabase/server';

export type CardState = { error?: string; saved?: boolean };
const uuid = z.string().uuid();
const plain = (code: string | undefined, message: string | undefined) =>
  code === '42501' ? 'Your role cannot change the scorecard.' : message && message.length < 200 ? message : 'This could not be saved. Try again.';

/** Opens the next version as a copy of the one in use. */
export async function startVersion(_prev: CardState, _formData: FormData): Promise<CardState> {
  const { error } = await createClient().schema('crm').rpc('scorecard_new_version');
  if (error) return { error: plain(error.code, error.message) };
  revalidatePath('/settings/scorecard');
  return { saved: true };
}

/** Adds, changes or removes one line of the draft. */
export async function saveLine(_prev: CardState, formData: FormData): Promise<CardState> {
  const parsed = z.object({ card: uuid, item: uuid.or(z.literal('')), kind: z.enum(['criterion', 'critical']), label: z.string().trim().max(160), weight: z.coerce.number().int().min(0).max(100) })
    .safeParse({ card: formData.get('scorecard_id'), item: formData.get('item_id') ?? '', kind: formData.get('kind'), label: formData.get('label') ?? '', weight: formData.get('weight') || 0 });
  if (!parsed.success) return { error: 'Write what is checked, and a weight from 0 to 100.' };
  const remove = formData.get('do') === 'remove';
  const { error } = await createClient().schema('crm').rpc('scorecard_item_save', {
    p_scorecard: parsed.data.card, p_item: parsed.data.item || null, p_kind: parsed.data.kind, p_label: parsed.data.label, p_weight: parsed.data.weight, p_remove: remove,
  });
  if (error) return { error: plain(error.code, error.message) };
  revalidatePath('/settings/scorecard');
  return { saved: true };
}

/** Puts the draft into use for every call scored from now on. */
export async function useVersion(_prev: CardState, formData: FormData): Promise<CardState> {
  const card = uuid.safeParse(formData.get('scorecard_id'));
  if (!card.success) return { error: 'Scorecard not found.' };
  const { error } = await createClient().schema('crm').rpc('scorecard_activate', { p_scorecard: card.data });
  if (error) return { error: plain(error.code, error.message) };
  revalidatePath('/settings/scorecard'); revalidatePath('/calls');
  return { saved: true };
}
