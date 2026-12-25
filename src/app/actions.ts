'use server';

import { cookies } from 'next/headers';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { createClient } from '@/lib/supabase/server';
import { getStaffProfile, ROLE_COOKIE } from '@/lib/staff';
import { clean } from '@/lib/plain-error';

/** Switches the role and centre the staff member is working in. */
export async function switchRole(formData: FormData): Promise<void> {
  const id = z.string().uuid().safeParse(formData.get('staff_role_id'));
  if (!id.success) return;
  const profile = await getStaffProfile();
  if (!profile || !profile.roles.some((r) => r.staff_role_id === id.data)) return;
  cookies().set(ROLE_COOKIE, id.data, { httpOnly: true, sameSite: 'lax', secure: true, path: '/', maxAge: 60 * 60 * 24 * 90 });
  // The menu and the home screen depend on the role, so the whole frame is drawn again and the person starts from their home.
  revalidatePath('/', 'layout');
  redirect('/');
}

export type TaskDoneState = { error?: string };

/** Marks a task done. The database checks that the task is on this person's list and writes the event. */
export async function completeTask(_prev: TaskDoneState, formData: FormData): Promise<TaskDoneState> {
  const id = z.string().uuid().safeParse(formData.get('task_id'));
  if (!id.success) return { error: 'Something went wrong. Refresh the page and try again.' };
  const supabase = createClient();
  const { error } = await supabase.schema('crm').rpc('task_complete', { p_task: id.data, p_note: null });
  if (error) return { error: clean(error.code, error.message) };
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
  if (error) return { error: clean(error.code, error.message) };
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

export type WorkState = { error?: string; ok?: number };
const id = z.string().uuid();
const refresh = () => { for (const p of ['/', '/work', '/road', '/slipping', '/beds', '/admissions', '/inpatients']) revalidatePath(p); };

/** One tap on a list: work that only needs "done", an answer from another desk that has been read, a clean bed, or a patient received in the ward. */
export async function tickTask(_prev: WorkState, data: FormData): Promise<WorkState> {
  const task = id.safeParse(data.get('task_id')); const subject = id.safeParse(data.get('subject_id')); const how = data.get('how');
  if (!task.success || (how !== 'done' && !subject.success)) return { error: 'Something went wrong. Refresh the page and try again.' };
  const crm = createClient().schema('crm'); const what = subject.success ? subject.data : null;
  const { error } = how === 'seen' ? await crm.rpc('desk_ask_seen', { p_ask: what }) : how === 'bed' ? await crm.rpc('bed_set_status', { p_bed: what, p_status: 'ready', p_note: null })
    : how === 'ward' ? await crm.rpc('admission_ward_accept', { p_admission: what }) : await crm.rpc('task_complete', { p_task: task.data, p_note: null });
  if (error) return { error: clean(error.code, error.message) };
  refresh();
  return { ok: Date.now() };
}

/** Late work that was sent up: the senior writes what they did about it, or takes it over. */
export async function answerLate(_prev: WorkState, data: FormData): Promise<WorkState> {
  const task = id.safeParse(data.get('task_id'));
  if (!task.success) return { error: 'Something went wrong. Refresh the page and try again.' };
  const crm = createClient().schema('crm');
  if (data.get('how') === 'take') {
    const { error } = await crm.rpc('task_take', { p_task: task.data });
    if (error) return { error: clean(error.code, error.message) };
  } else {
    const note = z.string().trim().min(3).max(500).safeParse(data.get('note'));
    if (!note.success) return { error: 'Write what you did about it.' };
    const { error } = await crm.rpc('escalation_note', { p_task: task.data, p_note: note.data });
    if (error) return { error: clean(error.code, error.message) };
  }
  refresh();
  return { ok: Date.now() };
}
