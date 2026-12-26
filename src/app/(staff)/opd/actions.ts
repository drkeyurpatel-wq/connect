'use server';

import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { createClient } from '@/lib/supabase/server';
import { normaliseMobile } from '@/lib/format';
import { clean } from '@/lib/plain-error';
import type { TokenCard } from '@/lib/check-in';

export type OpdState = { error?: string; /** When it was saved, for a form that stays on its page. */ ok?: number; /** The visit that was called in with it. */ called?: string };

const uuid = z.string().uuid();

function plain(code: string | undefined, message: string): string {
  if (code === '42501') return 'You are not allowed to do this for that centre.';
  return clean(code, message);
}

function refresh(id?: string) {
  revalidatePath('/opd'); revalidatePath('/appointments'); revalidatePath('/leads'); revalidatePath('/');
  if (id) revalidatePath(`/opd/${id}`);
}

/** Checks in a patient who has an appointment today and gives them a token. */
export async function checkIn(_prev: OpdState, formData: FormData): Promise<OpdState> {
  const id = uuid.safeParse(formData.get('appointment_id'));
  if (!id.success) return { error: 'Appointment not found.' };
  const { error } = await createClient().schema('crm').rpc('opd_check_in', { p_appointment: id.data });
  if (error) return { error: plain(error.code, error.message) };
  refresh();
  return {};
}

/** The doctor comes into the video call: the visit begins, and the advice can be written. Again for a doctor who comes back into it. */
export async function startVideo(appointment: string): Promise<{ visit?: string; error?: string }> {
  const id = uuid.safeParse(appointment);
  if (!id.success) return { error: 'Appointment not found.' };
  const { data, error } = await createClient().schema('crm').rpc('video_start', { p_appointment: id.data });
  if (error || !data) return { error: error ? plain(error.code, error.message) : 'The visit could not be started.' };
  const { visit } = data as { visit: string };
  refresh(visit);
  return { visit };
}

const STEPS = ['vitals_done', 'called_in', 'called_again', 'not_here', 'here_again', 'left_unseen', 'undo', 'wrong'] as const; export type VisitStepName = (typeof STEPS)[number];
/** One tap for the next step of a visit, to take the last step back, or (`wrong`) to take back a check-in that was a mistake. */
export async function visitStep(_prev: OpdState, formData: FormData): Promise<OpdState> {
  const parsed = z.object({ id: uuid, step: z.enum(STEPS) })
    .safeParse({ id: formData.get('visit_id'), step: formData.get('step') });
  if (!parsed.success) return { error: 'Visit not found.' };
  const crm = createClient().schema('crm'); const { id, step } = parsed.data;
  const { error } = step === 'undo' ? await crm.rpc('opd_undo', { p_visit: id }) : step === 'wrong' ? await crm.rpc('check_in_undo', { p_visit: id }) : await crm.rpc('opd_step', { p_visit: id, p_step: step });
  if (error) return { error: plain(error.code, error.message) };
  refresh(parsed.data.id);
  if (formData.get('then') === 'open') redirect(`/opd/${parsed.data.id}`);
  if (formData.get('then') === 'list') redirect('/opd');
  return { ok: Date.now() };
}

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const said = (v: FormDataEntryValue | null) => (typeof v === 'string' && v.trim() ? v.trim() : undefined);
const adviceShape = z.object({
  tests: z.array(z.object({ name: z.string().trim().min(2).max(120), kind: z.string().max(40), item_id: uuid.nullish(), urgency: z.enum(['routine', 'urgent', 'stat']) })).max(40),
  surgery: z.object({ text: z.string().trim().min(2).max(200), urgency: z.enum(['planned', 'urgent', 'emergency']), is_procedure: z.boolean() }).nullable(),
  refer: z.object({ consultant_id: uuid.nullable(), speciality_id: uuid.nullable(), note: z.string().max(300).nullable() }).nullable(),
  review_on: day.nullable(), medicines: z.boolean(), refer_out: z.string().max(200).nullable(), note: z.string().max(500).nullable(),
});

async function advise(formData: FormData): Promise<{ id?: string; error?: string }> {
  const id = uuid.safeParse(formData.get('visit_id'));
  let raw: unknown = null;
  try { raw = JSON.parse(String(formData.get('advice') ?? '')); } catch { /* handled below */ }
  const advice = adviceShape.safeParse(raw);
  if (!id.success || !advice.success) return { error: 'Something is not filled in. Check the parts you ticked.' };
  const { error } = await createClient().schema('crm').rpc('opd_advise', { p_visit: id.data, p: advice.data });
  if (error) return { error: plain(error.code, error.message) };
  refresh(id.data);
  return { id: id.data };
}

/** Records everything the doctor advised, in one go. Each part goes to the desk that has to act on it. */
export async function saveAdvice(_prev: OpdState, formData: FormData): Promise<OpdState> {
  const r = await advise(formData);
  if (!r.id) return { error: r.error };
  redirect(`/opd/${r.id}`);
}

/** The same from the doctor's own desk, without leaving it. The next patient can be called in with the same press. */
export async function adviseHere(_prev: OpdState, formData: FormData): Promise<OpdState> {
  const r = await advise(formData);
  if (!r.id) return { error: r.error };
  const next = uuid.safeParse(formData.get('next'));
  if (!next.success) return { ok: Date.now() };
  // The advice is saved in any case. When the front desk has sent the next patient in already, that is no fault.
  const { error } = await createClient().schema('crm').rpc('opd_step', { p_visit: next.data, p_step: 'called_in' });
  if (!error) refresh(next.data);
  return { ok: Date.now(), called: next.data };
}

/** What the patient does about an advised test: now, on a day, somewhere else, or not at all. Several tests can be planned at once. */
export async function planTests(_prev: OpdState, formData: FormData): Promise<OpdState> {
  const p = z.object({ visit: uuid, ids: z.array(uuid).min(1), plan: z.enum(['now', 'later', 'outside', 'declined']), on: day.optional(), reason: z.string().max(40).optional() })
    .safeParse({ visit: formData.get('visit_id'), ids: formData.getAll('order_id'), plan: formData.get('plan'), on: said(formData.get('on')), reason: said(formData.get('reason')) });
  if (!p.success) return { error: 'Pick what the patient will do about the test.' };
  const crm = createClient().schema('crm');
  for (const order of p.data.ids) {
    const { error } = await crm.rpc('order_plan', { p_order: order, p_plan: p.data.plan, p_on: p.data.on ?? null, p_reason: p.data.reason ?? null, p_note: null });
    if (error) return { error: plain(error.code, error.message) };
  }
  refresh(p.data.visit); revalidatePath('/diagnostics');
  return {};
}

/** What the patient does about a return visit or another doctor: today, on a booked time, later, or not at all. */
export async function planVisit(_prev: OpdState, formData: FormData): Promise<OpdState> {
  const p = z.object({ visit: uuid, id: uuid, plan: z.enum(['book', 'today', 'later', 'declined']), doctor: uuid.optional(), slot: z.string().datetime({ offset: true }).optional(), on: day.optional(), reason: z.string().max(40).optional() })
    .safeParse({ visit: formData.get('visit_id'), id: formData.get('followup_id'), plan: formData.get('plan'), doctor: said(formData.get('consultant_id')), slot: said(formData.get('slot')), on: said(formData.get('on')), reason: said(formData.get('reason')) });
  if (!p.success) return { error: 'Pick what the patient will do about the visit.' };
  if (p.data.plan === 'book' && !p.data.slot) return { error: 'Pick the doctor, the day and the time.' };
  const { error } = await createClient().schema('crm').rpc('visit_due_plan', { p_followup: p.data.id, p_plan: p.data.plan, p_consultant: p.data.doctor ?? null, p_slot: p.data.slot ?? null, p_on: p.data.on ?? null, p_reason: p.data.reason ?? null, p_note: null });
  if (error) return { error: plain(error.code, error.message) };
  refresh(p.data.visit);
  return {};
}

/** Everything is planned: the patient can go. */
export async function finishVisit(_prev: OpdState, formData: FormData): Promise<OpdState> {
  const id = uuid.safeParse(formData.get('visit_id'));
  if (!id.success) return { error: 'Visit not found.' };
  const { error } = await createClient().schema('crm').rpc('opd_finish', { p_visit: id.data });
  if (error) return { error: plain(error.code, error.message) };
  refresh(id.data);
  redirect('/opd');
}

export type CheckInInput = { centre: string; doctor?: string; appointment?: string; /** A booking for another day or another doctor that becomes this visit. */ insteadOf?: string; person?: string; name?: string; mobile?: string; age?: string; gender?: string; city?: string; language?: string; why?: string; reason?: string; practice?: boolean };
/** The check-in desk: a booked patient, a known one or a new one. Gives the token without leaving the page. */
export async function checkInHere(i: CheckInInput): Promise<{ card?: TokenCard; error?: string }> {
  const text = (v: string | undefined, max: number) => { const t = v?.trim(); return t ? t.slice(0, max) : undefined; };
  const more = z.object({ age: z.coerce.number().int().min(0).max(120).optional(), gender: z.enum(['male', 'female', 'other']).optional() }).safeParse({ age: text(i.age, 3), gender: text(i.gender, 10) });
  if (!more.success) return { error: 'Check the age.' };
  if (!uuid.safeParse(i.centre).success) return { error: 'Pick the hospital first.' };
  let p: Record<string, unknown> = { ...more.data, reason: text(i.reason, 200) };
  if (i.appointment) { if (!uuid.safeParse(i.appointment).success) return { error: 'Appointment not found.' }; p = { ...p, appointment_id: i.appointment }; }
  else {
    if (!uuid.safeParse(i.doctor).success) return { error: 'Pick the doctor.' };
    p = { ...p, centre_id: i.centre, consultant_id: i.doctor };
    if (i.person) { if (!uuid.safeParse(i.person).success) return { error: 'Patient not found.' }; if (i.insteadOf && !uuid.safeParse(i.insteadOf).success) return { error: 'Appointment not found.' }; p = { ...p, person_id: i.person, instead_of: i.insteadOf }; }
    else {
      const name = text(i.name, 120); const mobile = normaliseMobile(i.mobile ?? '');
      if (!name || name.length < 2) return { error: 'Write the name of the patient.' };
      if (!mobile) return { error: 'That mobile number does not look right. Enter all 10 digits.' };
      if (!text(i.why, 40)) return { error: 'Ask why they chose Health1, and pick the answer.' };
      p = { ...p, full_name: name, mobile, city: text(i.city, 80), language: z.enum(['gu', 'hi', 'en']).safeParse(i.language).data, choice_reason_code: text(i.why, 40), is_training: i.practice === true };
    }
  }
  const { data, error } = await createClient().schema('crm').rpc('check_in', { p });
  if (error || !data) return { error: plain(error?.code, error?.message ?? 'The patient could not be checked in.') };
  refresh(); return { card: data as TokenCard };
}

/** Wrong patient or wrong doctor: the check-in is taken back while the patient still waits. */
export async function takeBackCheckIn(visit: string): Promise<{ error?: string }> {
  if (!uuid.safeParse(visit).success) return { error: 'Visit not found.' };
  const { error } = await createClient().schema('crm').rpc('check_in_undo', { p_visit: visit });
  if (error) return { error: plain(error.code, error.message) };
  refresh(visit); return {};
}
