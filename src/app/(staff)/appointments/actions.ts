'use server';

import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { createClient } from '@/lib/supabase/server';
import { clean } from '@/lib/plain-error';

export type ApptState = { error?: string };

const uuid = z.string().uuid();
const optUuid = z.string().uuid().optional().or(z.literal(''));
const instant = z.string().datetime({ offset: true });

function plain(code: string | undefined, message: string): string {
  if (code === '42501') return 'You are not allowed to do this for that centre.';
  return clean(code, message);
}

function refresh(id?: string) {
  revalidatePath('/appointments'); revalidatePath('/leads'); revalidatePath('/');
  if (id) revalidatePath(`/appointments/${id}`);
}

/** Books a time with a doctor. The database checks the time is still free. */
export async function bookAppointment(_prev: ApptState, formData: FormData): Promise<ApptState> {
  const parsed = z.object({
    person: optUuid, lead: optUuid, consultant: uuid, centre: uuid, slot: instant, type: z.string().trim().min(2).max(40), note: z.string().trim().max(500).optional(),
  }).safeParse({
    person: formData.get('person_id') ?? '', lead: formData.get('lead_id') ?? '', consultant: formData.get('consultant_id'), centre: formData.get('centre_id'),
    slot: formData.get('slot'), type: formData.get('type_code'), note: formData.get('note') ?? undefined,
  });
  if (!parsed.success) return { error: 'Pick the doctor, the day and the time.' };
  if (!parsed.data.person && !parsed.data.lead) return { error: 'Open this screen from a lead or a patient.' };
  const { data, error } = await createClient().schema('crm').rpc('appointment_book', {
    p_person: parsed.data.person || null, p_lead: parsed.data.lead || null, p_consultant: parsed.data.consultant, p_centre: parsed.data.centre,
    p_slot: parsed.data.slot, p_type_code: parsed.data.type, p_note: parsed.data.note || null,
  });
  if (error || !data) return { error: plain(error?.code, error?.message ?? 'The appointment could not be booked.') };
  refresh();
  if (parsed.data.lead) revalidatePath(`/leads/${parsed.data.lead}`);
  redirect(`/appointments/${data as string}?notice=booked`);
}

/** Moves an appointment to another time with the same doctor. */
export async function moveAppointment(_prev: ApptState, formData: FormData): Promise<ApptState> {
  const parsed = z.object({ id: uuid, slot: instant }).safeParse({ id: formData.get('appointment_id'), slot: formData.get('slot') });
  if (!parsed.success) return { error: 'Pick the new day and time.' };
  const { error } = await createClient().schema('crm').rpc('appointment_reschedule', { p_appointment: parsed.data.id, p_slot: parsed.data.slot });
  if (error) return { error: plain(error.code, error.message) };
  refresh(parsed.data.id);
  redirect(`/appointments/${parsed.data.id}?notice=moved`);
}

/** Cancels an appointment with a reason. */
export async function cancelAppointment(_prev: ApptState, formData: FormData): Promise<ApptState> {
  const parsed = z.object({ id: uuid, reason: z.string().trim().min(2).max(40), note: z.string().trim().max(500).optional() })
    .safeParse({ id: formData.get('appointment_id'), reason: formData.get('reason'), note: formData.get('note') ?? undefined });
  if (!parsed.success) return { error: 'Pick why it is cancelled.' };
  const { error } = await createClient().schema('crm').rpc('appointment_cancel', {
    p_appointment: parsed.data.id, p_reason_code: parsed.data.reason, p_note: parsed.data.note || null,
  });
  if (error) return { error: plain(error.code, error.message) };
  refresh(parsed.data.id);
  redirect(`/appointments/${parsed.data.id}?notice=cancelled`);
}

/** Marks that the patient did not come. The call centre gets a task to call them the same day. */
export async function markNoShow(_prev: ApptState, formData: FormData): Promise<ApptState> {
  const parsed = uuid.safeParse(formData.get('appointment_id'));
  if (!parsed.success) return { error: 'Appointment not found.' };
  const { error } = await createClient().schema('crm').rpc('appointment_no_show', { p_appointment: parsed.data });
  if (error) return { error: plain(error.code, error.message) };
  refresh(parsed.data);
  redirect(`/appointments/${parsed.data}?notice=no_show`);
}
