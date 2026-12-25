'use server';

import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { createClient } from '@/lib/supabase/server';
import { normaliseMobile } from '@/lib/format';
import { clean } from '@/lib/plain-error';

export type BedState = { error?: string; values?: Record<string, string> };

const uuid = z.string().uuid();

function plain(code: string | undefined, message: string): string {
  if (code === '42501') return 'You are not allowed to do this for that centre.';
  return clean(code, message);
}

function refresh() {
  revalidatePath('/beds'); revalidatePath('/admissions'); revalidatePath('/cases'); revalidatePath('/leads'); revalidatePath('/');
}

/** Ready, being cleaned, blocked or under repair. Blocking and repair need a reason. */
export async function setBedStatus(_prev: BedState, formData: FormData): Promise<BedState> {
  const parsed = z.object({ id: uuid, status: z.enum(['ready', 'blocked', 'maintenance']), note: z.string().trim().max(200).optional() })
    .safeParse({ id: formData.get('bed_id'), status: formData.get('status'), note: formData.get('note') ?? undefined });
  if (!parsed.success) return { error: 'Pick what to do with the bed.' };
  const { error } = await createClient().schema('crm').rpc('bed_set_status', { p_bed: parsed.data.id, p_status: parsed.data.status, p_note: parsed.data.note || null });
  if (error) return { error: plain(error.code, error.message) };
  refresh(); revalidatePath(`/beds/${parsed.data.id}`);
  return {};
}

/** Holds a ready bed for a patient who has an admission date. */
export async function reserveBed(_prev: BedState, formData: FormData): Promise<BedState> {
  const parsed = z.object({ bed: uuid, c: uuid }).safeParse({ bed: formData.get('bed_id'), c: formData.get('case_id') });
  if (!parsed.success) return { error: formData.get('then') ? 'Pick a bed.' : 'Pick the patient to keep this bed for.' };
  const { error } = await createClient().schema('crm').rpc('bed_reserve', { p_bed: parsed.data.bed, p_case: parsed.data.c });
  if (error) return { error: plain(error.code, error.message) };
  refresh(); revalidatePath(`/beds/${parsed.data.bed}`); revalidatePath(`/cases/${parsed.data.c}/checklist`);
  if (formData.get('then') === 'beds') redirect('/beds');
  return {};
}

/** One tap when a planned patient reaches the hospital. Starts the arrival-to-bed clock. */
export async function markArrived(_prev: BedState, formData: FormData): Promise<BedState> {
  const id = uuid.safeParse(formData.get('case_id'));
  if (!id.success) return { error: 'Patient not found.' };
  const { error } = await createClient().schema('crm').rpc('admission_arrive', { p_case: id.data });
  if (error) return { error: plain(error.code, error.message) };
  refresh();
  return {};
}

/** Puts an arrived patient in a bed. This is the moment of admission. */
export async function assignBed(_prev: BedState, formData: FormData): Promise<BedState> {
  const parsed = z.object({ a: uuid, bed: uuid }).safeParse({ a: formData.get('admission_id'), bed: formData.get('bed_id') });
  if (!parsed.success) return { error: 'Pick a bed.' };
  const { error } = await createClient().schema('crm').rpc('admission_assign_bed', { p_admission: parsed.data.a, p_bed: parsed.data.bed });
  if (error) return { error: plain(error.code, error.message) };
  refresh();
  return {};
}

/** Moves a patient to another bed. The old bed goes for cleaning. */
export async function transferBed(_prev: BedState, formData: FormData): Promise<BedState> {
  const parsed = z.object({ a: uuid, bed: uuid }).safeParse({ a: formData.get('admission_id'), bed: formData.get('bed_id') });
  if (!parsed.success) return { error: 'Pick the bed to move to.' };
  const { error } = await createClient().schema('crm').rpc('admission_transfer', { p_admission: parsed.data.a, p_bed: parsed.data.bed });
  if (error) return { error: plain(error.code, error.message) };
  refresh();
  redirect(`/beds/${parsed.data.bed}`);
}

/** The ward nurse confirms the patient has been received. */
export async function wardAccept(_prev: BedState, formData: FormData): Promise<BedState> {
  const id = uuid.safeParse(formData.get('admission_id'));
  if (!id.success) return { error: 'Patient not found.' };
  const { error } = await createClient().schema('crm').rpc('admission_ward_accept', { p_admission: id.data });
  if (error) return { error: plain(error.code, error.message) };
  refresh();
  return {};
}

/** Emergency or direct admission: person, case, arrival and bed in one step. Paperwork follows on the short checklist. */
export async function directAdmission(_prev: BedState, formData: FormData): Promise<BedState> {
  const keys = ['full_name', 'mobile', 'centre_id', 'consultant_id', 'bed_id', 'admission_type', 'person_id'];
  const values = Object.fromEntries(keys.map((k) => [k, String(formData.get(k) ?? '')]));
  const parsed = z.object({
    person_id: uuid.optional().or(z.literal('')), full_name: z.string().trim().max(120), mobile: z.string().trim(),
    centre_id: uuid, consultant_id: uuid, bed_id: uuid, admission_type: z.enum(['emergency', 'direct']),
  }).safeParse(values);
  if (!parsed.success) return { error: 'Pick the doctor and a bed.', values };
  const d = parsed.data;
  let mobile: string | null = null;
  if (!d.person_id) {
    if (d.full_name.length < 2) return { error: 'Enter the patient’s name.', values };
    mobile = normaliseMobile(d.mobile);
    if (!mobile) return { error: 'That mobile number does not look right. Enter all 10 digits.', values };
  }
  const { data, error } = await createClient().schema('crm').rpc('admission_direct', {
    p: {
      centre_id: d.centre_id, consultant_id: d.consultant_id, bed_id: d.bed_id, admission_type: d.admission_type,
      ...(d.person_id ? { person_id: d.person_id } : { full_name: d.full_name, mobile }),
      is_training: formData.get('is_training') === 'on',
    },
  });
  if (error) return { error: plain(error.code, error.message), values };
  refresh();
  const caseId = (data as { admission_case_id?: string } | null)?.admission_case_id;
  redirect(caseId ? `/cases/${caseId}/checklist` : '/admissions');
}
