'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { createClient } from '@/lib/supabase/server';
import { clean } from '@/lib/plain-error';

export type HuddleState = { error?: string; saved?: boolean; values?: Record<string, string> };

/** Records one action agreed in the huddle. It becomes a task for the person named, due by the time picked. */
export async function addHuddleAction(_prev: HuddleState, formData: FormData): Promise<HuddleState> {
  const values = { title: String(formData.get('title') ?? '').slice(0, 200), owner: String(formData.get('owner') ?? ''), due: String(formData.get('due') ?? '') };
  const parsed = z.object({ centre: z.string().uuid(), title: z.string().trim().min(3), owner: z.string().uuid(), due: z.enum(['noon', 'evening', 'tomorrow', 'week']) })
    .safeParse({ centre: formData.get('centre'), ...values });
  if (!parsed.success) return { error: 'Write the action, pick who will do it and by when.', values };
  const istNow = new Date(Date.now() + 330 * 60 * 1000);
  const day = istNow.toISOString().slice(0, 10);
  const at = (d: string, hhmm: string) => new Date(`${d}T${hhmm}:00+05:30`);
  const plusDays = (n: number) => new Date(Date.parse(`${day}T12:00:00+05:30`) + n * 86400000).toISOString().slice(0, 10);
  let due: Date;
  if (parsed.data.due === 'noon') due = at(day, '13:00');
  else if (parsed.data.due === 'evening') due = at(day, '18:00');
  else if (parsed.data.due === 'tomorrow') due = at(plusDays(1), '13:00');
  else due = at(plusDays(7), '13:00');
  if (due.getTime() <= Date.now()) due = at(plusDays(1), parsed.data.due === 'noon' ? '13:00' : '18:00');
  const { error } = await createClient().schema('crm').rpc('huddle_action_add', { p_centre: parsed.data.centre, p_title: parsed.data.title, p_owner: parsed.data.owner, p_due: due.toISOString() });
  if (error) return { error: error.code === '42501' ? 'Your role does not run the huddle at this centre.' : clean(error.code, error.message), values };
  revalidatePath('/huddle'); revalidatePath('/');
  return { saved: true };
}
