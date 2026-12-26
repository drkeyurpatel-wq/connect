'use server';

import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { clean } from '@/lib/plain-error';
import { createClient } from '@/lib/supabase/server';

export type StaffState = { error?: string; saved?: string; values?: Record<string, string> };
const uuid = z.string().regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i); const text = (f: FormData, k: string) => String(f.get(k) ?? '').trim();
const back = (id: string) => { revalidatePath('/settings/staff'); revalidatePath(`/settings/staff/${id}`); };

const person = z.object({ name: z.string().min(2, 'Write the full name').max(120), mobile: z.string().min(1, 'Write the mobile number').max(20), centre: uuid, role: z.string().regex(/^[0-9a-f-]{36}$/i, 'Choose the role'), role2: z.string().max(36), doctor: z.string().max(36), language: z.enum(['en', 'gu', 'hi']), employee: z.string().max(40) });
/** A new colleague with role, and for a doctor which doctor it is, in one step. Then the page of the person opens, where the PIN link is made. */
export async function addPerson(_prev: StaffState, form: FormData): Promise<StaffState> {
  const values = Object.fromEntries(['name', 'mobile', 'centre', 'role', 'role2', 'doctor', 'language', 'employee'].map((k) => [k, text(form, k)])); const p = person.safeParse(values);
  if (!p.success) return { error: p.error.issues[0]?.message.startsWith('Invalid') ? 'Check the hospital and the language.' : p.error.issues[0]?.message, values };
  const { data, error } = await createClient().schema('crm').rpc('staff_add', { p: { name: p.data.name, mobile: p.data.mobile, centre: p.data.centre, roles: [...new Set([p.data.role, p.data.role2].filter(Boolean))], doctor: p.data.doctor, language: p.data.language, employee: p.data.employee } });
  if (error || !data) return { error: clean(error?.code, error?.message ?? 'Not saved. Please try again.'), values };
  revalidatePath('/settings/staff'); redirect(`/settings/staff/${String(data)}?added=1`);
}
export async function giveRole(_prev: StaffState, form: FormData): Promise<StaffState> {
  const p = z.object({ staff: uuid, role: uuid, centre: z.string().max(36) }).safeParse({ staff: text(form, 'staff'), role: text(form, 'role'), centre: text(form, 'centre') }); if (!p.success) return { error: 'Choose the role.' };
  const { error } = await createClient().schema('crm').rpc('staff_give_role', { p_staff: p.data.staff, p_role: p.data.role, p_centre: p.data.centre || null }); if (error) return { error: clean(error.code, error.message) };
  back(p.data.staff); return { saved: String(Date.now()) };
}
export async function takeRole(_prev: StaffState, form: FormData): Promise<StaffState> {
  const p = z.object({ staff: uuid, id: uuid }).safeParse({ staff: text(form, 'staff'), id: text(form, 'id') }); if (!p.success) return { error: 'Open the page again and try once more.' };
  const { error } = await createClient().schema('crm').rpc('staff_take_role', { p_id: p.data.id }); if (error) return { error: clean(error.code, error.message) };
  back(p.data.staff); return { saved: String(Date.now()) };
}
export async function setDoctor(_prev: StaffState, form: FormData): Promise<StaffState> {
  const p = z.object({ staff: uuid, doctor: z.string().max(36) }).safeParse({ staff: text(form, 'staff'), doctor: text(form, 'doctor') }); if (!p.success) return { error: 'Choose the doctor.' };
  const { error } = await createClient().schema('crm').rpc('staff_is_doctor', { p_staff: p.data.staff, p_doctor: p.data.doctor || null }); if (error) return { error: clean(error.code, error.message) };
  back(p.data.staff); return { saved: String(Date.now()) };
}
