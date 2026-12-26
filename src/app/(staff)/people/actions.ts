'use server';

import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { AFTER, afterAdding } from '@/lib/after-adding';
import { z } from 'zod';
import { createClient } from '@/lib/supabase/server';
import { getFilters } from '@/lib/filters';
import { normaliseMobile } from '@/lib/format';
import { getActiveRole, getStaffProfile, requireStaff } from '@/lib/staff';
import { clean } from '@/lib/plain-error';

export type Match = {
  person_id: string; health1_id: string; full_name: string; date_of_birth: string | null;
  mobile_masked: string | null; score: number; strength: 'same_person' | 'possible' | 'family';
};

export type AddPersonState = {
  error?: string;
  matches?: Match[];
  values?: Record<string, string>;
};

const schema = z.object({
  full_name: z.string().trim().min(2).max(120),
  mobile: z.string().trim().min(1),
  date_of_birth: z.string().regex(/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/).optional().or(z.literal('')),
  age: z.union([z.literal(''), z.coerce.number().int().min(0).max(120)]).optional(),
  gender: z.enum(['male', 'female', 'other']).optional().or(z.literal('')),
  city: z.string().trim().max(80).optional(),
  preferred_language: z.enum(['en', 'gu', 'hi']),
  confirm_new: z.string().optional(),
  is_training: z.string().optional(),
});

/** Adds a person. The database runs the duplicate check; a likely duplicate comes back for the user to look at. */
export async function addPerson(_prev: AddPersonState, formData: FormData): Promise<AddPersonState> {
  const values = Object.fromEntries(
    ['full_name', 'mobile', 'date_of_birth', 'age', 'gender', 'city', 'preferred_language'].map((k) => [k, String(formData.get(k) ?? '')]),
  );
  if (formData.get('is_training')) values.is_training = 'on';
  const parsed = schema.safeParse({ ...values, confirm_new: formData.get('confirm_new') ?? undefined });
  if (!parsed.success) return { error: 'Check the name, the mobile number and the age.', values };
  const mobile = normaliseMobile(parsed.data.mobile);
  if (!mobile) return { error: 'That mobile number does not look right. Enter all 10 digits.', values };
  if (parsed.data.date_of_birth && parsed.data.date_of_birth > new Date().toISOString().slice(0, 10)) {
    return { error: 'Date of birth cannot be in the future.', values };
  }

  const profile = await getStaffProfile();
  if (!profile) redirect('/auth/sign-out');
  const centre = getActiveRole(profile)?.centre_id ?? getFilters().centre ?? profile.home_centre_id;

  const supabase = createClient();
  const { data, error } = await supabase.schema('crm').rpc('person_create', {
    p_centre_id: centre,
    p_full_name: parsed.data.full_name,
    p_mobile: mobile,
    p_date_of_birth: parsed.data.date_of_birth || null,
    p_gender: parsed.data.gender || null,
    p_city: parsed.data.city || null,
    p_preferred_language: parsed.data.preferred_language,
    p_entry_point: 'manual',
    p_confirm_new: parsed.data.confirm_new === 'yes',
    p_is_training: parsed.data.is_training === 'on',
  });
  if (error) {
    return { error: error.code === '42501' ? 'You are not allowed to add patients.' : 'The patient could not be saved. Please try again.', values };
  }
  const result = data as { status: 'created' | 'duplicate_suspected'; person_id?: string; matches?: Match[] };
  if (result.status === 'duplicate_suspected') {
    return { matches: (result.matches ?? []).filter((m) => m.strength === 'same_person'), values };
  }
  // Only the age is known: the date of birth is kept as an estimate.
  if (!parsed.data.date_of_birth && typeof parsed.data.age === 'number') await supabase.schema('crm').rpc('person_basics', { p_person: result.person_id, p_age: parsed.data.age, p_gender: null });
  revalidatePath('/people');
  const next = afterAdding(formData.get('next'));
  redirect(next ? AFTER[next].to.replace('{id}', String(result.person_id)) : `/people/${result.person_id}`);
}

export type MergeState = { error?: string };

/** Merges a duplicate into the record being viewed. The database checks the permission and keeps a log for undo. */
export async function mergePerson(_prev: MergeState, formData: FormData): Promise<MergeState> {
  const parsed = z.object({
    keep: z.string().uuid(), merge: z.string().uuid(), reason: z.string().trim().min(3).max(300),
  }).safeParse({ keep: formData.get('keep'), merge: formData.get('merge'), reason: formData.get('reason') });
  if (!parsed.success) return { error: 'Write a short reason for the merge.' };
  const supabase = createClient();
  const { error } = await supabase.schema('crm').rpc('person_merge', {
    p_keep: parsed.data.keep, p_merge: parsed.data.merge, p_reason: parsed.data.reason,
  });
  if (error) return { error: clean(error.code, error.message) };
  revalidatePath(`/people/${parsed.data.keep}`);
  revalidatePath('/people');
  return {};
}

export type StartState = { error?: string };

/** Starts a practice journey on a practice record by raising the journey's start event. */
export async function startPracticeJourney(_prev: StartState, formData: FormData): Promise<StartState> {
  const parsed = z.object({ person: z.string().uuid(), journey: z.string().uuid() })
    .safeParse({ person: formData.get('person_id'), journey: formData.get('journey_id') });
  if (!parsed.success) return { error: 'Something went wrong. Refresh the page and try again.' };
  const crm = createClient().schema('crm');
  const [{ data: person }, { data: journey }] = await Promise.all([
    crm.from('person').select('id, centre_id, is_training').eq('id', parsed.data.person).maybeSingle(),
    crm.from('journey_definition').select('id, start_event_name, is_training, active').eq('id', parsed.data.journey).maybeSingle(),
  ]);
  if (!person || !journey || !journey.is_training || !journey.active) return { error: 'This practice journey is not available.' };
  if (!person.is_training) return { error: 'Practice journeys can only be started on a practice record.' };
  const { error } = await crm.rpc('raise_event', {
    p_name: journey.start_event_name, p_centre_id: person.centre_id, p_subject_type: 'person', p_subject_id: person.id,
    p_payload: {}, p_person_id: person.id,
  });
  if (error) return { error: clean(error.code, error.message) };
  revalidatePath(`/people/${person.id}`);
  revalidatePath('/');
  return {};
}


export type PersonEditState = { error?: string; saved?: string; values?: Record<string, string> };
const CONSENT_PURPOSES = ['care_communication', 'reminders', 'marketing', 'testimonial', 'referrer_status'] as const;

/** Saves changes to a patient's name, date of birth, gender, address and language. */
export async function savePersonDetails(_prev: PersonEditState, formData: FormData): Promise<PersonEditState> {
  const keys = ['full_name', 'date_of_birth', 'gender', 'city', 'area', 'pincode', 'preferred_language'];
  const values = Object.fromEntries(keys.map((k) => [k, String(formData.get(k) ?? '')]));
  const id = z.string().uuid().safeParse(formData.get('person'));
  if (!id.success) return { error: 'Open the patient again and retry.', values };
  if (values.full_name.trim().length < 2) return { error: 'Enter the patient\'s name.', values };
  if (values.date_of_birth && !/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(values.date_of_birth)) return { error: 'Pick the date of birth from the calendar.', values };
  const kept = String(formData.get('estimated_dob') ?? '');
  const p = { ...values, date_of_birth: values.date_of_birth || (/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(kept) ? kept : '') };
  const { data, error } = await createClient().schema('crm').rpc('person_update', { p_person: id.data, p });
  if (error) return { error: error.code === '42501' ? 'Your role cannot change patient records.' : clean(error.code, error.message), values };
  revalidatePath(`/people/${id.data}`); revalidatePath('/people');
  return { saved: ((data ?? []) as string[]).length === 0 ? 'Nothing was changed.' : 'Saved.', values };
}

/** Changes the patient's main mobile number. The old number is kept on the record. */
export async function setPersonMobile(_prev: PersonEditState, formData: FormData): Promise<PersonEditState> {
  const raw = String(formData.get('mobile') ?? '');
  const id = z.string().uuid().safeParse(formData.get('person'));
  const mobile = normaliseMobile(raw);
  if (!id.success) return { error: 'Open the patient again and retry.' };
  if (!mobile) return { error: 'Enter a 10-digit mobile number.', values: { mobile: raw } };
  const { error } = await createClient().schema('crm').rpc('person_set_mobile', { p_person: id.data, p_mobile: mobile });
  if (error) return { error: error.code === '42501' ? 'Your role cannot change patient records.' : clean(error.code, error.message), values: { mobile: raw } };
  revalidatePath(`/people/${id.data}`); revalidatePath('/people');
  return { saved: 'Mobile number changed.' };
}

/** Records that the patient said yes or no to one kind of message. A "no" applies to every channel at once. */
export async function setConsent(_prev: { error?: string }, formData: FormData): Promise<{ error?: string }> {
  const parsed = z.object({ person: z.string().uuid(), purpose: z.enum(CONSENT_PURPOSES), granted: z.enum(['yes', 'no']) })
    .safeParse({ person: formData.get('person'), purpose: formData.get('purpose'), granted: formData.get('granted') });
  if (!parsed.success) return { error: 'Pick yes or no.' };
  const { error } = await createClient().schema('crm').rpc('consent_set', { p_person: parsed.data.person, p_purpose: parsed.data.purpose, p_granted: parsed.data.granted === 'yes' });
  if (error) return { error: clean(error.code, error.message) };
  revalidatePath(`/people/${parsed.data.person}`);
  return {};
}

/** Reverses a merge: the other record comes back with everything that was moved from it. */
export async function undoMerge(_prev: PersonEditState, formData: FormData): Promise<PersonEditState> {
  const parsed = z.object({ log: z.string().uuid(), person: z.string().uuid() }).safeParse({ log: formData.get('log'), person: formData.get('person') });
  if (!parsed.success) return { error: 'Open the patient again and retry.' };
  const { error } = await createClient().schema('crm').rpc('person_unmerge', { p_merge_log_id: parsed.data.log });
  if (error) return { error: error.code === '42501' ? 'Your role cannot undo a merge.' : clean(error.code, error.message) };
  revalidatePath(`/people/${parsed.data.person}`); revalidatePath('/people');
  return { saved: 'The two records are apart again.' };
}

export type AskState = { error?: string; ok?: number };

/** Asks another desk, or the patient's doctor, one question about this patient. */
export async function askDesk(_prev: AskState, formData: FormData): Promise<AskState> {
  const p = z.object({ person: z.string().uuid(), centre: z.string().uuid(), to: z.union([z.literal('doctor'), z.string().uuid()]), question: z.string().trim().min(3).max(500) })
    .safeParse({ person: formData.get('person'), centre: formData.get('centre'), to: formData.get('to'), question: formData.get('question') });
  if (!p.success) return { error: 'Pick the desk and write what you want to know.' };
  const { role } = await requireStaff();
  const { error } = await createClient().schema('crm').rpc('desk_ask_new', { p_person: p.data.person, p_centre: p.data.centre, p_to_role: p.data.to === 'doctor' ? null : p.data.to, p_question: p.data.question, p_from_role: role?.role_id ?? null, p_to_doctor: p.data.to === 'doctor' });
  if (error) return { error: clean(error.code, error.message) };
  revalidatePath(`/people/${p.data.person}`); revalidatePath('/work'); revalidatePath('/');
  return { ok: Date.now() };
}

export type DiedState = { ok?: boolean; error?: string };
/** Writes down that the patient has died. The database stops every call, visit, message and operation that was still to come. */
export async function patientDied(_prev: DiedState, formData: FormData): Promise<DiedState> {
  const p = z.object({ person_id: z.string().uuid(), on: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) }).safeParse(Object.fromEntries(formData));
  if (!p.success) return { error: 'Pick the day.' };
  const { error } = await createClient().schema('crm').rpc('person_died', { p_person: p.data.person_id, p_on: p.data.on });
  if (error) return { error: error.code === '42501' ? 'Your role cannot change patient records.' : clean(error.code, error.message) };
  revalidatePath(`/people/${p.data.person_id}`); revalidatePath('/people');
  return { ok: true };
}
/** Puts a wrong entry right. Only for managers; the database checks it. */
export async function patientAlive(_prev: DiedState, formData: FormData): Promise<DiedState> {
  const id = z.string().uuid().safeParse(formData.get('person_id')); if (!id.success) return { error: 'Open the patient again and retry.' };
  const { error } = await createClient().schema('crm').rpc('person_alive', { p_person: id.data });
  if (error) return { error: clean(error.code, error.message) };
  revalidatePath(`/people/${id.data}`); revalidatePath('/people');
  return { ok: true };
}

export type NamedMatch = { person_id: string; name: string; h1: string; age: number | null; mobile_masked: string | null };
export type NameInput = { person: string; name?: string; mobile?: string; age?: string; sex?: string; city?: string; language?: string; /** On record already: both records become one. */ same?: string; /** Looked at the ones who are alike: it is somebody else. */ isNew?: boolean };
/** The name of a patient who came in without one, or the record the patient already has. */
export async function namePatient(i: NameInput): Promise<{ ok?: true; matches?: NamedMatch[]; error?: string }> {
  const id = z.string().uuid(); const text = (v: string | undefined, max: number) => { const t = v?.trim(); return t ? t.slice(0, max) : undefined; };
  if (!id.safeParse(i.person).success || (i.same && !id.safeParse(i.same).success)) return { error: 'Patient not found.' };
  let p: Record<string, unknown> = { same_as: i.same };
  if (!i.same) {
    const name = text(i.name, 120); const mobile = normaliseMobile(i.mobile ?? ''); const more = z.object({ age: z.coerce.number().int().min(0).max(120).optional(), sex: z.enum(['male', 'female', 'other']).optional() }).safeParse({ age: text(i.age, 3), sex: text(i.sex, 10) });
    if (!mobile) return { error: 'Enter all 10 digits of the mobile number.' }; if (!name || name.length < 2) return { error: 'Write the name of the patient.' }; if (!more.success) return { error: 'Check the age.' };
    p = { full_name: name, mobile, age: more.data.age, gender: more.data.sex, city: text(i.city, 80), language: z.enum(['gu', 'hi', 'en']).safeParse(i.language).data, confirm_new: i.isNew ? 'yes' : undefined };
  }
  const { data, error } = await createClient().schema('crm').rpc('person_named', { p_person: i.person, p });
  if (error || !data) return { error: clean(error?.code, error?.message ?? 'This could not be saved.') };
  const r = data as { status: string; matches?: NamedMatch[] }; if (r.status === 'on_record') return { matches: r.matches ?? [] };
  revalidatePath('/work'); revalidatePath('/'); return { ok: true };
}
