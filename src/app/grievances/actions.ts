'use server';

import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { createClient } from '@/lib/supabase/server';
import { G_CATEGORY, G_CHANNEL, G_RELATION, G_SEVERITY } from '@/lib/grievance';

const uuid = z.string().uuid();
const str = (f: FormData, k: string) => String(f.get(k) ?? '').trim();
function plain(code: string | undefined, message: string): string {
  return code === '42501' ? 'Your role cannot do this for that centre.' : message;
}
export type GState = { error?: string; saved?: string };
const keys = (o: Record<string, string>) => Object.keys(o) as [string, ...string[]];

/** Records a grievance from any channel. */
export async function addGrievance(_prev: GState, f: FormData): Promise<GState> {
  const parsed = z.object({
    person_id: uuid.or(z.literal('')), centre_id: uuid.or(z.literal('')), complainant_name: z.string().max(120), complainant_phone: z.string().max(20),
    complainant_relation: z.enum(keys(G_RELATION)), channel: z.enum(keys(G_CHANNEL)), category: z.enum(keys(G_CATEGORY)), severity: z.enum(keys(G_SEVERITY)),
    detail: z.string().min(5, 'Write what the grievance is.').max(2000), received_on: z.string().max(20),
  }).safeParse(Object.fromEntries(['person_id', 'centre_id', 'complainant_name', 'complainant_phone', 'complainant_relation', 'channel', 'category', 'severity', 'detail', 'received_on'].map((k) => [k, str(f, k)])));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? 'Check the details.' };
  const d = parsed.data;
  if (!d.person_id && d.complainant_name.length < 2) return { error: 'Write the name of the person complaining.' };
  if (!d.person_id && !d.centre_id) return { error: 'Pick the centre.' };
  const received = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(d.received_on) ? `${d.received_on}:00+05:30` : null;
  const { data, error } = await createClient().schema('crm').rpc('grievance_add', {
    p: { person_id: d.person_id || null, centre_id: d.centre_id || null, complainant_name: d.complainant_name, complainant_phone: d.complainant_phone,
      complainant_relation: d.complainant_relation, channel: d.channel, category: d.category, severity: d.severity, detail: d.detail, received_at: received },
  });
  if (error || !data) return { error: plain(error?.code, error?.message ?? 'The grievance could not be saved.') };
  revalidatePath('/grievances');
  redirect(`/grievances/${data as string}?new=1`);
}

/** One step on a grievance: acknowledge, assign, investigate, resolve, close, reopen. */
export async function grievanceStep(_prev: GState, f: FormData): Promise<GState> {
  const id = uuid.safeParse(str(f, 'id'));
  const step = z.enum(['acknowledge', 'assign', 'investigate', 'resolve', 'close', 'reopen']).safeParse(str(f, 'step'));
  if (!id.success || !step.success) return { error: 'Open the grievance again and retry.' };
  const informed = str(f, 'complainant_informed');
  const p: Record<string, string | boolean | null> = {
    owner_staff_id: str(f, 'owner_staff_id') || null, severity: str(f, 'severity') || null,
    root_cause: str(f, 'root_cause').slice(0, 2000), corrective_action: str(f, 'corrective_action').slice(0, 2000), preventive_action: str(f, 'preventive_action').slice(0, 2000),
    resolution_note: str(f, 'resolution_note').slice(0, 2000), complainant_satisfied: str(f, 'complainant_satisfied') || null,
    review_note: str(f, 'review_note').slice(0, 2000), complainant_informed: informed === 'yes' ? true : informed === 'no' ? false : null,
  };
  const { error } = await createClient().schema('crm').rpc('grievance_step', { p_id: id.data, p_action: step.data, p });
  if (error) return { error: plain(error.code, error.message) };
  revalidatePath(`/grievances/${id.data}`); revalidatePath('/grievances');
  const done: Record<string, string> = { acknowledge: 'Acknowledged.', assign: 'Given to them.', investigate: 'Saved.', resolve: 'Resolved.', close: 'Closed.', reopen: 'Opened again.' };
  return { saved: done[step.data] };
}
