'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { createClient } from '@/lib/supabase/server';
import { clean } from '@/lib/plain-error';

export type LaunchState = { error?: string; saved?: string };
const uuid = z.string().uuid();
const plain = (code: string | undefined, m: string) => (code === '42501' ? 'Your role cannot do this for doctor launches.' : clean(code, m));

export async function startLaunch(_p: LaunchState, f: FormData): Promise<LaunchState> {
  const p = z.object({ consultant: uuid, joining_on: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), note: z.string().max(500) })
    .safeParse({ consultant: f.get('consultant'), joining_on: f.get('joining_on'), note: String(f.get('note') ?? '') });
  if (!p.success) return { error: 'Pick the doctor and the joining day.' };
  const { data, error } = await createClient().schema('crm').rpc('launch_start', { p_consultant: p.data.consultant, p_joining: p.data.joining_on, p_note: p.data.note || null });
  if (error || !data) return { error: plain(error?.code, error?.message ?? 'Could not start.') };
  revalidatePath('/launches');
  redirect(`/launches/${data as string}`);
}

export async function setStep(_p: LaunchState, f: FormData): Promise<LaunchState> {
  const p = z.object({ id: uuid, done: z.enum(['1', '0']), note: z.string().max(300) }).safeParse({ id: f.get('id'), done: f.get('done'), note: String(f.get('note') ?? '') });
  if (!p.success) return { error: 'Refresh and try again.' };
  const { error } = await createClient().schema('crm').rpc('launch_step_set', { p_step: p.data.id, p_done: p.data.done === '1', p_note: p.data.note || null });
  if (error) return { error: plain(error.code, error.message) };
  revalidatePath('/launches', 'layout');
  return { saved: 'Saved.' };
}

export async function stopLaunch(_p: LaunchState, f: FormData): Promise<LaunchState> {
  const p = z.object({ id: uuid, note: z.string().trim().min(3).max(500) }).safeParse({ id: f.get('id'), note: f.get('note') });
  if (!p.success) return { error: 'Say why the launch is stopped.' };
  const { error } = await createClient().schema('crm').rpc('launch_stop', { p_launch: p.data.id, p_note: p.data.note });
  if (error) return { error: plain(error.code, error.message) };
  revalidatePath('/launches', 'layout');
  return { saved: 'Launch stopped.' };
}
