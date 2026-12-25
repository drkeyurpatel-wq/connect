'use server';

import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { createClient } from '@/lib/supabase/server';
import { normaliseMobile } from '@/lib/format';
import { clean } from '@/lib/plain-error';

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

/** One tap for the next step of a visit, or to take the last step back. */
export async function visitStep(_prev: OpdState, formData: FormData): Promise<OpdState> {
  const parsed = z.object({ id: uuid, step: z.enum(['vitals_done', 'called_in', 'cancelled', 'undo']) })
    .safeParse({ id: formData.get('visit_id'), step: formData.get('step') });
  if (!parsed.success) return { error: 'Visit not found.' };
  const { error } = parsed.data.step === 'undo' ? await createClient().schema('crm').rpc('opd_undo', { p_visit: parsed.data.id }) : await createClient().schema('crm').rpc('opd_step', { p_visit: parsed.data.id, p_step: parsed.data.step });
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

/** Checks in a patient who came without an appointment: someone on record by their record, a new patient with name and mobile number. */
export async function walkIn(_prev: OpdState, formData: FormData): Promise<OpdState> {
  const known = said(formData.get('person_id'));
  const base = z.object({ centre_id: uuid, consultant_id: uuid }).safeParse({ centre_id: formData.get('centre_id'), consultant_id: formData.get('consultant_id') });
  if (!base.success) return { error: 'Pick the doctor.' };
  let p: Record<string, unknown>;
  if (known) {
    if (!uuid.safeParse(known).success) return { error: 'Patient not found.' };
    p = { ...base.data, person_id: known, reason: said(formData.get('reason'))?.slice(0, 200) };
  } else {
    const who = z.object({ full_name: z.string().min(2).max(120), mobile: z.string().min(1), choice_reason_code: z.string().min(2).max(40), city: z.string().max(80).optional(), age: z.coerce.number().int().min(0).max(120).optional(), gender: z.enum(['male', 'female', 'other']).optional() })
      .safeParse({ full_name: said(formData.get('full_name')), mobile: said(formData.get('mobile')), choice_reason_code: said(formData.get('choice_reason_code')), city: said(formData.get('city')), age: said(formData.get('age')), gender: said(formData.get('gender')) });
    if (!who.success) return { error: said(formData.get('choice_reason_code')) ? 'Check the name, the mobile number and the age.' : 'Ask why they chose Health1, and pick the answer.' };
    const mobile = normaliseMobile(who.data.mobile);
    if (!mobile) return { error: 'That mobile number does not look right. Enter all 10 digits.' };
    p = { ...base.data, ...who.data, mobile, reason: said(formData.get('reason'))?.slice(0, 200), is_training: formData.get('is_training') === 'on' };
  }
  const { data, error } = await createClient().schema('crm').rpc('opd_walk_in', { p });
  if (error || !data) return { error: plain(error?.code, error?.message ?? 'The patient could not be checked in.') };
  refresh();
  redirect(`/opd/${(data as { visit_id: string }).visit_id}?notice=token`);
}
