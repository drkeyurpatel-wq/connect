'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { clean } from '@/lib/plain-error';
import { createClient } from '@/lib/supabase/server';
import { G_CATEGORY, G_CHANNEL, G_RELATION, G_SEVERITY } from '@/lib/grievance';

const uuid = z.string().uuid();
const str = (f: FormData, k: string) => String(f.get(k) ?? '').trim();
function plain(code: string | undefined, message: string): string {
  return code === '42501' ? 'Your desk cannot do this for that hospital.' : clean(code, message);
}
export type GState = { error?: string; saved?: string };
const keys = (o: Record<string, string>) => Object.keys(o) as [string, ...string[]];

export type GrievanceInput = { centre: string; person?: string; name?: string; phone?: string; relation: string; detail: string; category: string; severity: string; channel: string; /** Local time in India, when it was said earlier. */ when?: string; stay: boolean; /** They were told at once who looks into it. */ told: boolean; owner?: string };
export type GrievanceTaken = { id: string; ref: string; status: string; target_at: string | null };
/** Records a grievance from any channel, and acknowledges it in the same step when they were told at once. */
export async function takeGrievance(i: GrievanceInput): Promise<{ done?: GrievanceTaken; error?: string }> {
  const parsed = z.object({
    centre: uuid, person: uuid.optional(), name: z.string().trim().max(120).optional(), phone: z.string().trim().max(20).optional(), relation: z.enum(keys(G_RELATION)), channel: z.enum(keys(G_CHANNEL)), category: z.enum(keys(G_CATEGORY), { message: 'Pick what it is about.' }), severity: z.enum(keys(G_SEVERITY)),
    detail: z.string().trim().min(5, 'Write what happened, in their words.').max(2000), when: z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/).optional(), stay: z.boolean(), told: z.boolean(), owner: uuid.optional(),
  }).safeParse(i);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? 'Check the details.' };
  const d = parsed.data; if (!d.person && (d.name ?? '').length < 2) return { error: 'Write the name of the person who complains.' };
  const { data, error } = await createClient().schema('crm').rpc('grievance_take', { p: { person_id: d.person ?? null, centre_id: d.centre, complainant_name: d.name || null, complainant_phone: d.phone || null, complainant_relation: d.relation, channel: d.channel, category: d.category, severity: d.severity, detail: d.detail,
    received_at: d.when ? `${d.when}:00+05:30` : null, stay: d.stay, told: d.told, owner_staff_id: d.owner ?? null } });
  if (error || !data) return { error: plain(error?.code, error?.message ?? 'The grievance could not be saved.') };
  revalidatePath('/grievances'); return { done: data as GrievanceTaken };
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
