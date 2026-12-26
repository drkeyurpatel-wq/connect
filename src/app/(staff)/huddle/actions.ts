'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { createClient } from '@/lib/supabase/server';
import { clean } from '@/lib/plain-error';

export type GiveState = { error?: string; saved?: number; values?: Record<string, string> };

/** The moment an action is due by. A time that is already over today moves to the same time tomorrow. */
function dueAt(due: 'noon' | 'evening' | 'tomorrow' | 'week'): Date {
  const day = new Date(Date.now() + 330 * 60 * 1000).toISOString().slice(0, 10); const at = (plus: number, hhmm: string) => new Date(Date.parse(`${day}T${hhmm}:00+05:30`) + plus * 86_400_000);
  const d = due === 'noon' ? at(0, '13:00') : due === 'evening' ? at(0, '18:00') : due === 'tomorrow' ? at(1, '13:00') : at(7, '13:00');
  return d.getTime() > Date.now() ? d : new Date(d.getTime() + 86_400_000);
}

/** Records one action the meeting agreed on. It becomes a task of the person named; when it answers a warning, the warning says who has it. */
export async function giveAction(_prev: GiveState, form: FormData): Promise<GiveState> {
  const values = { title: String(form.get('title') ?? '').slice(0, 200), owner: String(form.get('owner') ?? ''), due: String(form.get('due') ?? '') };
  const p = z.object({ centre: z.string().uuid(), title: z.string().trim().min(3), owner: z.string().uuid(), due: z.enum(['noon', 'evening', 'tomorrow', 'week']) }).safeParse({ centre: form.get('centre'), ...values });
  if (!p.success) return { error: 'Write what needs to be done, choose who does it and until when.', values };
  // The code of a warning can carry a name ("SOURCE_SILENT:Facebook or Instagram lead form"): kept whole, or the warning would not know who has it.
  const about = String(form.get('about') ?? '').slice(0, 300) || null;
  const { error } = await createClient().schema('crm').rpc('action_give', { p_centre: p.data.centre, p_title: p.data.title, p_owner: p.data.owner, p_due: dueAt(p.data.due).toISOString(), p_about: about });
  if (error) return { error: error.code === '42501' ? 'Your role does not run the huddle of this hospital.' : clean(error.code, error.message), values };
  revalidatePath('/huddle'); revalidatePath('/');
  return { saved: Date.now() };
}

/** Ticks an agreed action during the meeting. */
export async function doneHere(_prev: GiveState, form: FormData): Promise<GiveState> {
  const task = z.string().uuid().safeParse(form.get('task')); if (!task.success) return { error: 'Open the page again.' };
  const { error } = await createClient().schema('crm').rpc('task_complete', { p_task: task.data, p_note: null });
  if (error) return { error: clean(error.code, error.message) };
  revalidatePath('/huddle'); revalidatePath('/');
  return { saved: Date.now() };
}
