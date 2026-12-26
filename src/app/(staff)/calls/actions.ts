'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { createClient } from '@/lib/supabase/server';
import { clean } from '@/lib/plain-error';

export type CallState = { error?: string; saved?: boolean };
const uuid = z.string().uuid();
const BUCKET = 'call-recordings';

function plain(code: string | undefined, message: string | undefined): string {
  if (code === '42501') return 'Your role is not allowed to do this.';
  return clean(code, message);
}

/** Scores one call against the scorecard in use. Every line needs Yes, Partly or No. */
export async function scoreCall(_prev: CallState, formData: FormData): Promise<CallState> {
  const call = uuid.safeParse(formData.get('call_id'));
  if (!call.success) return { error: 'Call not found.' };
  const scores: Record<string, { level: string; line: string }> = {};
  const critical: string[] = [];
  formData.forEach((value, key) => {
    if (key.startsWith('level:')) scores[key.slice(6)] = { level: String(value), line: String(formData.get(`line:${key.slice(6)}`) ?? '') };
    if (key.startsWith('critical:') && value === 'on') critical.push(key.slice(9));
  });
  const { error } = await createClient().schema('crm').rpc('call_score_save', { p_call: call.data, p_scores: scores, p_critical: critical, p_note: String(formData.get('note') ?? '') });
  if (error) return { error: plain(error.code, error.message) };
  revalidatePath(`/calls/${call.data}`); revalidatePath('/calls'); revalidatePath('/calls/agents');
  // "Save, next call": straight on to the next one worth listening to.
  const next = uuid.safeParse(formData.get('next_id')); if (formData.get('then') === 'next' && next.success) redirect(`/calls/${next.data}`);
  return { saved: true };
}

/** Changes a score, with the reason. The first score stays on record beside the new one. */
export async function overrideScore(_prev: CallState, formData: FormData): Promise<CallState> {
  const parsed = z.object({ score: uuid, call: uuid, total: z.coerce.number().int().min(0).max(100), note: z.string().trim().min(3).max(1000) })
    .safeParse({ score: formData.get('score_id'), call: formData.get('call_id'), total: formData.get('total'), note: formData.get('note') });
  if (!parsed.success) return { error: 'Give the new score from 0 to 100 and write why it is changed.' };
  const { error } = await createClient().schema('crm').rpc('call_score_override', { p_score: parsed.data.score, p_total: parsed.data.total, p_note: parsed.data.note });
  if (error) return { error: plain(error.code, error.message) };
  revalidatePath(`/calls/${parsed.data.call}`); revalidatePath('/calls'); revalidatePath('/calls/agents');
  return { saved: true };
}

function safeName(name: string): string {
  const clean = name.normalize('NFKD').replace(/[^A-Za-z0-9._-]+/g, '_').replace(/^[._]+/, '').slice(-100);
  return clean || 'recording';
}

export type UploadSlot = { ok: true; path: string; token: string } | { ok: false; error: string };

/** Gives the browser a one-time place to put the recording of one call. The file itself never passes through this server. */
export async function recordingSlot(callId: string, centreId: string, fileName: string): Promise<UploadSlot> {
  if (!uuid.safeParse(callId).success || !uuid.safeParse(centreId).success) return { ok: false, error: 'Call not found.' };
  const path = `${centreId}/${callId}/${safeName(fileName)}`;
  const { data, error } = await createClient().storage.from(BUCKET).createSignedUploadUrl(path);
  if (error || !data) return { ok: false, error: 'This call cannot take a recording. It may already have one, or your role may not allow it.' };
  return { ok: true, path, token: data.token };
}

/** Ties the uploaded file to its call. */
export async function attachRecording(callId: string, path: string): Promise<CallState> {
  if (!uuid.safeParse(callId).success) return { error: 'Call not found.' };
  const { error } = await createClient().schema('crm').rpc('call_recording_attach', { p_call: callId, p_path: path });
  if (error) return { error: plain(error.code, error.message) };
  revalidatePath(`/calls/${callId}`); revalidatePath('/calls');
  return { saved: true };
}

export type Matched = { file_name: string; call_id: string; centre_id: string };

/** For a batch of files: which call each belongs to, by the phone system's call id in the file name. */
export async function matchRecordings(names: string[]): Promise<Matched[]> {
  const clean = names.filter((n) => typeof n === 'string' && n.length > 0 && n.length < 300).slice(0, 200);
  if (clean.length === 0) return [];
  const { data } = await createClient().schema('crm').rpc('call_recording_match', { p_names: clean });
  return (data ?? []) as Matched[];
}
