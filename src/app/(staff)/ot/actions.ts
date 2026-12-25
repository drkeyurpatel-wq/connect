'use server';

import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { createClient } from '@/lib/supabase/server';
import { clean } from '@/lib/plain-error';

export type OtState = { error?: string; values?: Record<string, string>; saved?: boolean };

const uuid = z.string().uuid();
const day = z.string().regex(/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/);
const time = z.string().regex(/^[0-9]{2}:[0-9]{2}$/);

function plain(code: string | undefined, message: string): string {
  if (code === '42501') return 'You are not allowed to do this for that centre.';
  return clean(code, message);
}
function refresh(id?: string) {
  for (const p of ['/ot', '/cases', '/']) revalidatePath(p);
  if (id) revalidatePath(`/ot/${id}`);
}
const IMPLANT = z.enum(['no', 'waiting', 'ready']);
/** "Not needed", "not here yet" and "here" are three different things; the papers of the patient follow this answer. */
const implantOf = (v: z.infer<typeof IMPLANT>) => (v === 'no' ? { implant_needed: false } : { implant_needed: true, implant_ready: v === 'ready' });

/** Books a theatre or cath lab slot. The database refuses a clash for the theatre or the surgeon. */
export async function bookCase(_prev: OtState, formData: FormData): Promise<OtState> {
  const keys = ['patient', 'theatre_id', 'date', 'time', 'duration_minutes', 'procedure_text', 'anaesthetist', 'equipment', 'implant'];
  const values = Object.fromEntries(keys.map((k) => [k, String(formData.get(k) ?? '')]));
  const parsed = z.object({
    patient: z.string().regex(/^(a|c):[0-9a-f-]{36}$/), theatre_id: uuid, date: day, time, duration_minutes: z.coerce.number().int().min(10).max(720),
    procedure_text: z.string().trim().min(2).max(200), anaesthetist: z.string().trim().max(120), equipment: z.string().trim().max(200), implant: IMPLANT,
  }).safeParse(values);
  if (!parsed.success) return { error: values.implant ? 'Pick the patient, the theatre, the day and the time, and write the operation and how long it takes.' : 'Say if an implant or special item is needed.', values };
  const d = parsed.data;
  const [kind, id] = [d.patient.slice(0, 1), d.patient.slice(2)];
  const { data, error } = await createClient().schema('crm').rpc('ot_book', {
    p: {
      ...(kind === 'a' ? { admission_id: id } : { admission_case_id: id }), theatre_id: d.theatre_id, slot_start: `${d.date}T${d.time}:00+05:30`,
      duration_minutes: d.duration_minutes, procedure_text: d.procedure_text, anaesthetist: d.anaesthetist, equipment: d.equipment,
      ...implantOf(d.implant), is_emergency: formData.get('is_emergency') === 'on',
    },
  });
  if (error) return { error: plain(error.code, error.message), values };
  refresh();
  redirect(`/ot/${String(data)}`);
}

/** One tap of the case clock. A late start needs a reason; going out needs where to. */
export async function caseStep(_prev: OtState, formData: FormData): Promise<OtState> {
  const parsed = z.object({ id: uuid, step: z.enum(['sent_for', 'in_ot', 'anaesthesia', 'started', 'ended', 'out']), reason: z.string().max(40).optional(), to: z.enum(['recovery', 'icu', 'ward']).optional() })
    .safeParse({ id: formData.get('booking_id'), step: formData.get('step'), reason: formData.get('reason_code') ?? undefined, to: formData.get('out_to') ?? undefined });
  if (!parsed.success) return { error: formData.get('step') === 'out' ? 'Pick where the patient is going.' : 'Case not found.' };
  const { error } = await createClient().schema('crm').rpc('ot_step', { p_booking: parsed.data.id, p_step: parsed.data.step, p_reason_code: parsed.data.reason || null, p_out_to: parsed.data.to ?? null });
  if (error) return { error: plain(error.code, error.message) };
  refresh(parsed.data.id);
  return {};
}

/** The anaesthetist, the implant and the equipment, any time before the operation is over. */
export async function saveDetails(_prev: OtState, formData: FormData): Promise<OtState> {
  const parsed = z.object({ id: uuid, anaesthetist: z.string().trim().max(120), equipment: z.string().trim().max(200), implant: IMPLANT })
    .safeParse({ id: formData.get('booking_id'), anaesthetist: String(formData.get('anaesthetist') ?? ''), equipment: String(formData.get('equipment') ?? ''), implant: formData.get('implant') });
  if (!parsed.success) return { error: 'Say if an implant or special item is needed.' };
  const { id, anaesthetist, equipment, implant } = parsed.data;
  const { error } = await createClient().schema('crm').rpc('ot_details', { p_booking: id, p: { anaesthetist, equipment, ...implantOf(implant) } });
  if (error) return { error: plain(error.code, error.message) };
  refresh(id);
  return { saved: true };
}

export async function cancelCase(_prev: OtState, formData: FormData): Promise<OtState> {
  const parsed = z.object({ id: uuid, reason: z.string().min(2).max(40) }).safeParse({ id: formData.get('booking_id'), reason: formData.get('reason_code') });
  if (!parsed.success) return { error: 'Pick why the case is cancelled.' };
  const { error } = await createClient().schema('crm').rpc('ot_cancel', { p_booking: parsed.data.id, p_reason_code: parsed.data.reason });
  if (error) return { error: plain(error.code, error.message) };
  refresh(parsed.data.id);
  return {};
}

export async function moveCase(_prev: OtState, formData: FormData): Promise<OtState> {
  const parsed = z.object({ id: uuid, date: day, time, minutes: z.coerce.number().int().min(10).max(720) })
    .safeParse({ id: formData.get('booking_id'), date: formData.get('date'), time: formData.get('time'), minutes: formData.get('duration_minutes') });
  if (!parsed.success) return { error: 'Enter the new day, time and length.' };
  const { error } = await createClient().schema('crm').rpc('ot_move', { p_booking: parsed.data.id, p_slot_start: `${parsed.data.date}T${parsed.data.time}:00+05:30`, p_duration_minutes: parsed.data.minutes });
  if (error) return { error: plain(error.code, error.message) };
  refresh(parsed.data.id);
  return { saved: true };
}
