'use server';

import { z } from 'zod';
import { createClient } from '@/lib/supabase/server';
import { clean } from '@/lib/plain-error';

const ids = z.array(z.string().uuid()).min(1).max(200); const uuid = z.string().uuid();
export type Approved = { done: number; failed: { id: string; error: string }[]; error?: string };

/** Approves prepared steps. A changed text counts for a single message only. */
export async function approveSteps(list: string[], body?: string): Promise<Approved> {
  const p = ids.safeParse(list); if (!p.success) return { done: 0, failed: [], error: 'Nothing is picked.' };
  const { data, error } = await createClient().schema('crm').rpc('ai_approve', { p_ids: p.data, p_body: p.data.length === 1 && body ? body.slice(0, 1000) : null });
  return error ? { done: 0, failed: [], error: clean(error.code, error.message) } : (data as Approved);
}
export async function dismissSteps(list: string[], reason: string): Promise<{ error?: string }> {
  const p = ids.safeParse(list); if (!p.success) return { error: 'Nothing is picked.' };
  const { error } = await createClient().schema('crm').rpc('ai_dismiss', { p_ids: p.data, p_reason: reason });
  return error ? { error: clean(error.code, error.message) } : {};
}
/** The person opened WhatsApp with the message in it, because the app cannot send by itself yet. */
export async function sentByHand(id: string): Promise<void> {
  if (uuid.safeParse(id).success) await createClient().schema('crm').rpc('ai_sent_by_hand', { p_id: id });
}
export async function switchAgent(centre: string, agent: string, on: boolean): Promise<{ error?: string }> {
  if (!uuid.safeParse(centre).success) return { error: 'Pick a hospital first.' };
  const { error } = await createClient().schema('crm').rpc('ai_switch_set', { p_centre: centre, p_agent: agent, p_on: on });
  return error ? { error: clean(error.code, error.message) } : {};
}
