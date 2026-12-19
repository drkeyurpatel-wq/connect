'use server';

import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { createClient } from '@/lib/supabase/server';
import { normaliseMobile } from '@/lib/format';
import { getActiveRole, getStaffProfile } from '@/lib/staff';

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
  gender: z.enum(['male', 'female', 'other']).optional().or(z.literal('')),
  city: z.string().trim().max(80).optional(),
  preferred_language: z.enum(['en', 'gu', 'hi']),
  confirm_new: z.string().optional(),
  is_training: z.string().optional(),
});

/** Adds a person. The database runs the duplicate check; a likely duplicate comes back for the user to look at. */
export async function addPerson(_prev: AddPersonState, formData: FormData): Promise<AddPersonState> {
  const values = Object.fromEntries(
    ['full_name', 'mobile', 'date_of_birth', 'gender', 'city', 'preferred_language'].map((k) => [k, String(formData.get(k) ?? '')]),
  );
  if (formData.get('is_training')) values.is_training = 'on';
  const parsed = schema.safeParse({ ...values, confirm_new: formData.get('confirm_new') ?? undefined });
  if (!parsed.success) return { error: 'Enter the name and the mobile number.', values };
  const mobile = normaliseMobile(parsed.data.mobile);
  if (!mobile) return { error: 'That mobile number does not look right. Enter all 10 digits.', values };
  if (parsed.data.date_of_birth && parsed.data.date_of_birth > new Date().toISOString().slice(0, 10)) {
    return { error: 'Date of birth cannot be in the future.', values };
  }

  const profile = await getStaffProfile();
  if (!profile) redirect('/auth/sign-out');
  const centre = getActiveRole(profile)?.centre_id ?? profile.home_centre_id;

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
  revalidatePath('/people');
  redirect(`/people/${result.person_id}`);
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
  if (error) return { error: error.message };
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
  if (error) return { error: error.message };
  revalidatePath(`/people/${person.id}`);
  revalidatePath('/');
  return {};
}

