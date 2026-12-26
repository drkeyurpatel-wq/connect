'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { clean } from '@/lib/plain-error';
import { createClient } from '@/lib/supabase/server';

export type ScreenState = { error?: string; saved?: number };
const id = z.string().uuid();
const Shape = z.object({ id: id.optional(), code: z.string().max(20).optional(), centre: id.nullable(), kind: z.enum(['opd', 'beds', 'stays', 'command', 'event']), event: id.optional(), name: z.string().trim().max(80), languages: z.array(z.enum(['gu', 'en', 'hi'])).min(1).max(2), doctors: z.array(id).max(60), wards: z.array(id).max(60) });

/** Connects a new screen with the number it shows, or changes what a connected one shows. */
export async function saveScreen(_prev: ScreenState, form: FormData): Promise<ScreenState> {
  const text = (k: string) => { const v = form.get(k); return typeof v === 'string' && v ? v : undefined; };
  if (!text('centre')) return { error: 'Pick the hospital.' }; if (!text('kind')) return { error: 'Pick what the screen shows.' }; if (text('kind') === 'event' && !text('event')) return { error: 'Pick the event.' };
  const p = Shape.safeParse({ id: text('id'), code: text('code'), centre: text('centre') === 'all' ? null : text('centre'), kind: text('kind'), event: text('event'), name: text('name') ?? '', languages: Array.from(new Set([text('first') ?? 'en', ...(text('second') ? [text('second')] : [])])), doctors: form.getAll('doctor'), wards: form.getAll('ward') });
  if (!p.success) return { error: 'Something is not filled in. Check each box.' };
  const { error } = await createClient().schema('crm').rpc('wall_screen_save', { p: p.data });
  if (error) return { error: clean(error.code, error.message) };
  revalidatePath('/settings/screens'); return { saved: Date.now() };
}

/** Ends a screen: the TV shows its picture no longer and asks for a new connection. */
export async function stopScreen(_prev: ScreenState, form: FormData): Promise<ScreenState> {
  const p = id.safeParse(form.get('id')); if (!p.success) return { error: 'This screen is not here any more.' };
  const { error } = await createClient().schema('crm').rpc('wall_screen_stop', { p_id: p.data });
  if (error) return { error: clean(error.code, error.message) };
  revalidatePath('/settings/screens'); return { saved: Date.now() };
}
