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

export type AdmitInput = {
  centre: string; doctor: string; bed: string; kind: 'emergency' | 'direct'; what?: string; theatre?: boolean; person?: string; name?: string; mobile?: string;
  /** Nobody knows who it is: the patient comes in without a number, and the desk finds out. */ unknown?: boolean; sex?: string; age?: string; practice?: boolean; /** How the patient came: own, ambulance, 108 or sent. */ by?: string;
};
export type Admitted = { stay: string; kase: string; person: string; key: number };
/** An emergency or direct admission: straight to the bed, the papers follow. */
export async function admitNow(i: AdmitInput): Promise<{ done?: Admitted; error?: string; refused?: boolean }> {
  const text = (v: string | undefined, max: number) => { const t = v?.trim(); return t ? t.slice(0, max) : undefined; };
  if (!uuid.safeParse(i.centre).success) return { error: 'Pick the hospital first.' };
  const more = z.object({ age: z.coerce.number().int().min(0).max(120).optional(), sex: z.enum(['male', 'female', 'other']).optional() }).safeParse({ age: text(i.age, 3), sex: text(i.sex, 10) });
  if (!more.success) return { error: 'Check the age.' };
  let who: Record<string, unknown>;
  if (i.person) { if (!uuid.safeParse(i.person).success) return { error: 'Patient not found.' }; who = { person_id: i.person }; }
  else if (i.unknown) { if (!more.data.sex) return { error: 'Pick man or woman. The ward needs it.' }; who = { unknown: true, full_name: text(i.name, 120), gender: more.data.sex, age: more.data.age, is_training: i.practice === true }; }
  else {
    const name = text(i.name, 120); const mobile = normaliseMobile(i.mobile ?? '');
    if (!name || name.length < 2) return { error: 'Write the name of the patient.' };
    if (!mobile) return { error: 'That mobile number does not look right. Enter all 10 digits.' };
    who = { full_name: name, mobile, gender: more.data.sex, age: more.data.age, is_training: i.practice === true };
  }
  if (!uuid.safeParse(i.doctor).success) return { error: 'Pick the doctor.' };
  if (!uuid.safeParse(i.bed).success) return { error: 'Pick a free bed.' };
  const { data, error } = await createClient().schema('crm').rpc('admission_direct', { p: { ...who, centre_id: i.centre, consultant_id: i.doctor, bed_id: i.bed, admission_type: i.kind === 'direct' ? 'direct' : 'emergency', what: text(i.what, 200), needs_theatre: i.theatre === true, came_by: z.enum(['own', 'ambulance', '108', 'sent']).safeParse(i.by).data } });
  if (error || !data) return { refused: true, error: plain(error?.code, error?.message ?? 'The patient could not be admitted.') };
  refresh(); const r = data as { admission_id: string; admission_case_id: string; person_id: string }; return { done: { stay: r.admission_id, kase: r.admission_case_id, person: r.person_id, key: Date.now() } };
}

/** The day a patient in bed is expected to go home. */
export async function setGoingHome(_prev: BedState, formData: FormData): Promise<BedState> {
  const parsed = z.object({ id: uuid, on: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) }).safeParse({ id: formData.get('admission'), on: formData.get('on') });
  if (!parsed.success) return { error: 'Pick the day.' };
  const { error } = await createClient().schema('crm').rpc('stay_set_day', { p_admission: parsed.data.id, p_on: parsed.data.on });
  if (error) return { error: plain(error.code, error.message) };
  refresh(); revalidatePath('/beds/forecast'); revalidatePath(`/inpatients/${parsed.data.id}`);
  return {};
}
