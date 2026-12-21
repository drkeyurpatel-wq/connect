'use server';

import { cookies } from 'next/headers';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { createClient } from '@/lib/supabase/server';
import { getStaffProfile, ROLE_COOKIE } from '@/lib/staff';

/** Switches the role and centre the staff member is working in. */
export async function switchRole(formData: FormData): Promise<void> {
  const id = z.string().uuid().safeParse(formData.get('staff_role_id'));
  if (!id.success) return;
  const profile = await getStaffProfile();
  if (!profile || !profile.roles.some((r) => r.staff_role_id === id.data)) return;
  cookies().set(ROLE_COOKIE, id.data, { httpOnly: true, sameSite: 'lax', secure: true, path: '/', maxAge: 60 * 60 * 24 * 90 });
  revalidatePath('/');
}

export type TaskDoneState = { error?: string };

/** Marks a task done. The database checks that the task is on this person's list and writes the event. */
export async function completeTask(_prev: TaskDoneState, formData: FormData): Promise<TaskDoneState> {
  const id = z.string().uuid().safeParse(formData.get('task_id'));
  if (!id.success) return { error: 'Something went wrong. Refresh the page and try again.' };
  const supabase = createClient();
  const { error } = await supabase.schema('crm').rpc('task_complete', { p_task: id.data, p_note: null });
  if (error) return { error: error.message };
  revalidatePath('/');
  return {};
}

export type CloseState = { error?: string };

/** Closes an escalation that was sent up to this role. A note is always needed. */
export async function closeEscalation(_prev: CloseState, formData: FormData): Promise<CloseState> {
  const parsed = z.object({ id: z.string().uuid(), note: z.string().trim().min(3).max(500) })
    .safeParse({ id: formData.get('escalation_id'), note: formData.get('note') });
  if (!parsed.success) return { error: 'Write a short note on what was done.' };
  const supabase = createClient();
  const { error } = await supabase.schema('crm').rpc('escalation_close', { p_escalation: parsed.data.id, p_note: parsed.data.note });
  if (error) return { error: error.message };
  revalidatePath('/');
  return {};
}


/** Changes the language of the signed-in person's own screens. */
export async function setLanguage(formData: FormData): Promise<void> {
  const lang = String(formData.get('lang') ?? '');
  if (!['en', 'gu', 'hi'].includes(lang)) return;
  await createClient().schema('crm').rpc('my_language_set', { p_lang: lang });
  revalidatePath('/', 'layout');
}
