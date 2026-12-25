'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { getFilters } from '@/lib/filters';
import { getActiveRole, getStaffProfile } from '@/lib/staff';
import { createClient } from '@/lib/supabase/server';
import { CALLS } from '@/lib/work';

export type DoState = { error?: string; ok?: number };

const uuid = z.string().uuid();
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const text = (v: FormDataEntryValue | null) => (typeof v === 'string' && v.trim() ? v.trim() : undefined);

/** Records what the patient said, and opens the next call. */
export async function saveCall(_prev: DoState, form: FormData): Promise<DoState> {
  const task = uuid.safeParse(form.get('task_id'));
  const answer = text(form.get('answer'));
  if (!task.success || !answer) return { error: 'Pick what happened on the call.' };
  const p = {
    note: text(form.get('note')), slot: text(form.get('slot')), consultant_id: text(form.get('consultant_id')), on: text(form.get('on')), at: text(form.get('at')), reason: text(form.get('reason')),
    lost_to: text(form.get('lost_to')), have_report: form.get('have_report') === 'yes', tests: form.getAll('tests').map(String),
  };
  if (form.get('needs_slot') && !p.slot) return { error: 'Pick the doctor, the day and the time.' };
  if (form.get('needs_tests') && p.tests.length === 0) return { error: 'Tick the tests you spoke about.' };
  const crm = createClient().schema('crm');
  const { error } = await crm.rpc('call_save', { p_task: task.data, p_answer: answer, p });
  if (error) return { error: error.message };
  for (const path of ['/', '/work', '/road', '/slipping', '/leads', '/appointments', '/opd', '/diagnostics', '/cases', '/followups']) revalidatePath(path);
  let next: string | null = null;
  if (form.get('stay') !== 'yes') {
    const profile = await getStaffProfile();
    const role = profile ? getActiveRole(profile) : null;
    if (role) next = (await crm.rpc('next_call', { p_role: role.role_id, p_centre: role.centre_id ?? getFilters().centre ?? null, p_codes: [...CALLS], p_not: task.data })).data as string | null;
  }
  redirect(next ? `/do/${next}?ok=1` : '/');
}

/** The doctor has seen a report, and says what is next for the patient. */
export async function seeReport(_prev: DoState, form: FormData): Promise<DoState> {
  const p = z.object({ id: uuid, next: z.enum(['fine', 'come_back', 'surgery', 'call_now']), on: day.optional(), note: z.string().max(500).optional(), what: z.string().max(200).optional() })
    .safeParse({ id: form.get('order_id'), next: form.get('next'), on: text(form.get('on')), note: text(form.get('note')), what: text(form.get('what')) });
  if (!p.success) return { error: 'Pick what is next for the patient.' };
  if (p.data.next === 'surgery' && !p.data.what) return { error: 'Write which operation or treatment.' };
  const { error } = await createClient().schema('crm').rpc('order_see', { p_order: p.data.id, p_next: p.data.next, p_note: p.data.note ?? null, p_on: p.data.on ?? null, p_text: p.data.what ?? null });
  if (error) return { error: error.message };
  for (const path of ['/', '/work', '/diagnostics', '/road', '/slipping']) revalidatePath(path);
  if (form.get('go') === 'home') redirect('/');
  return { ok: Date.now() };
}
