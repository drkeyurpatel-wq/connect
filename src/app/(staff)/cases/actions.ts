'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { createClient } from '@/lib/supabase/server';
import { parseRupees } from '@/lib/format';

export type CaseState = { error?: string; notice?: string; stamp?: number };

const uuid = z.string().uuid();
const PAYER = z.enum(['cash', 'insurance', 'corporate', 'pmjay', 'other_scheme']).optional().or(z.literal(''));

function plain(code: string | undefined, message: string): string {
  if (code === '42501') return 'You are not allowed to do this for that centre.';
  return message;
}

function done(id: string, notice: string): CaseState {
  revalidatePath(`/cases/${id}`); revalidatePath('/cases'); revalidatePath('/');
  return { notice, stamp: Date.now() };
}

/** Saves what was advised: procedure, urgency, stay, room, special items, payer. */
export async function saveAdvice(_prev: CaseState, formData: FormData): Promise<CaseState> {
  const parsed = z.object({
    id: uuid, procedure_text: z.string().trim().max(200), procedure_id: z.string().uuid().optional().or(z.literal('')),
    urgency: z.enum(['emergency', 'urgent', 'planned']), expected_stay_days: z.string().regex(/^[0-9]{0,3}$/),
    room_type: z.string().trim().max(60), special_items: z.string().trim().max(300), payer_type: PAYER,
  }).safeParse(Object.fromEntries(['id', 'procedure_text', 'procedure_id', 'urgency', 'expected_stay_days', 'room_type', 'special_items', 'payer_type'].map((k) => [k, String(formData.get(k === 'id' ? 'case_id' : k) ?? '')])));
  if (!parsed.success) return { error: 'Say what was advised and how urgent it is.' };
  const { id, ...p } = parsed.data;
  const { error } = await createClient().schema('crm').rpc('case_set_advice', { p_case: id, p });
  if (error) return { error: plain(error.code, error.message) };
  return done(id, 'Advice saved.');
}

/** Shares an estimate. Lines are typed in rupees and stored in paise. */
export async function shareEstimate(_prev: CaseState, formData: FormData): Promise<CaseState> {
  const id = uuid.safeParse(formData.get('case_id'));
  if (!id.success) return { error: 'Case not found.' };
  const labels = formData.getAll('line_label').map(String);
  const amounts = formData.getAll('line_amount').map(String);
  const lines: { label: string; amount_paise: string }[] = [];
  for (let i = 0; i < labels.length; i++) {
    const label = labels[i].trim();
    const raw = (amounts[i] ?? '').trim();
    if (!label && !raw) continue;
    const paise = parseRupees(raw);
    if (!label || paise === null) return { error: `Line ${i + 1}: give a name and an amount in rupees.` };
    lines.push({ label: label.slice(0, 120), amount_paise: String(paise) });
  }
  if (lines.length === 0) return { error: 'Add at least one line to the estimate.' };
  const kind = formData.get('kind') === 'package' ? 'package' : 'itemised';
  const payer = PAYER.safeParse(String(formData.get('payer_type') ?? ''));
  const { error } = await createClient().schema('crm').rpc('estimate_share', {
    p_case: id.data,
    p: { kind, lines, room_type: String(formData.get('room_type') ?? ''), payer_type: payer.success ? payer.data ?? '' : '', note: String(formData.get('note') ?? ''),
      tariff_package_id: uuid.safeParse(formData.get('tariff_package_id')).success ? String(formData.get('tariff_package_id')) : '' },
  });
  if (error) return { error: plain(error.code, error.message) };
  return done(id.data, 'Estimate saved. It is queued to go to the patient on WhatsApp.');
}

/** Logs a counselling session, a follow-up call or the doctor's call-back. */
export async function logContact(_prev: CaseState, formData: FormData): Promise<CaseState> {
  const parsed = z.object({
    id: uuid, kind: z.enum(['counselling', 'follow_up', 'consultant_callback']), note: z.string().trim().max(1000),
    decision: z.enum(['thinking', 'comparing', 'declined']).optional().or(z.literal('')),
  }).safeParse({ id: formData.get('case_id'), kind: formData.get('kind'), note: String(formData.get('note') ?? ''), decision: String(formData.get('decision') ?? '') });
  if (!parsed.success) return { error: 'Pick the kind of contact.' };
  const { error } = await createClient().schema('crm').rpc('case_log_contact', {
    p_case: parsed.data.id, p_kind: parsed.data.kind, p_note: parsed.data.note || null, p_decision: parsed.data.decision || null,
  });
  if (error) return { error: plain(error.code, error.message) };
  return done(parsed.data.id, 'Saved.');
}

export async function bookDate(_prev: CaseState, formData: FormData): Promise<CaseState> {
  const parsed = z.object({ id: uuid, on: z.string().regex(/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/) }).safeParse({ id: formData.get('case_id'), on: formData.get('admit_on') });
  if (!parsed.success) return { error: 'Pick the admission date.' };
  const { error } = await createClient().schema('crm').rpc('case_book_date', { p_case: parsed.data.id, p_on: parsed.data.on });
  if (error) return { error: plain(error.code, error.message) };
  return done(parsed.data.id, 'Admission date saved.');
}

export async function closeLost(_prev: CaseState, formData: FormData): Promise<CaseState> {
  const parsed = z.object({ id: uuid, reason: z.string().trim().min(2).max(40), lost_to: z.string().trim().max(120), note: z.string().trim().max(500) })
    .safeParse({ id: formData.get('case_id'), reason: formData.get('reason_code'), lost_to: String(formData.get('lost_to') ?? ''), note: String(formData.get('note') ?? '') });
  if (!parsed.success) return { error: 'Pick why the patient is not coming.' };
  const quotedRaw = String(formData.get('quoted') ?? '').trim();
  const quoted = quotedRaw ? parseRupees(quotedRaw) : null;
  if (quotedRaw && quoted === null) return { error: 'The other hospital\'s price must be an amount in rupees.' };
  const { error } = await createClient().schema('crm').rpc('case_close_lost', {
    p_case: parsed.data.id, p_reason_code: parsed.data.reason, p_lost_to: parsed.data.lost_to || null, p_quoted_paise: quoted, p_note: parsed.data.note || null,
  });
  if (error) return { error: plain(error.code, error.message) };
  return done(parsed.data.id, 'Case closed.');
}

export async function takeCase(_prev: CaseState, formData: FormData): Promise<CaseState> {
  const parsed = z.object({ id: uuid, staff: uuid }).safeParse({ id: formData.get('case_id'), staff: formData.get('staff_id') });
  if (!parsed.success) return { error: 'Pick a staff member.' };
  const { error } = await createClient().schema('crm').rpc('case_assign', { p_case: parsed.data.id, p_staff: parsed.data.staff });
  if (error) return { error: plain(error.code, error.message) };
  return done(parsed.data.id, 'Counsellor changed.');
}

export async function requestDiscount(_prev: CaseState, formData: FormData): Promise<CaseState> {
  const id = uuid.safeParse(formData.get('case_id'));
  const paise = parseRupees(String(formData.get('amount') ?? ''));
  const reason = String(formData.get('reason') ?? '').trim();
  if (!id.success) return { error: 'Case not found.' };
  if (paise === null || paise <= 0) return { error: 'Give the discount in rupees.' };
  if (!reason) return { error: 'Write why the discount is asked for.' };
  const { error } = await createClient().schema('crm').rpc('discount_request_create', { p_case: id.data, p_amount_paise: paise, p_reason: reason.slice(0, 500) });
  if (error) return { error: plain(error.code, error.message) };
  return done(id.data, 'Sent to the unit head for approval.');
}

export async function decideDiscount(_prev: CaseState, formData: FormData): Promise<CaseState> {
  const parsed = z.object({ id: uuid, request: uuid, decision: z.enum(['approve', 'refuse']) })
    .safeParse({ id: formData.get('case_id'), request: formData.get('request_id'), decision: formData.get('decision') });
  if (!parsed.success) return { error: 'Request not found.' };
  const raw = String(formData.get('approved') ?? '').trim();
  const approved = raw ? parseRupees(raw) : null;
  if (raw && approved === null) return { error: 'The approved amount must be in rupees.' };
  const { error } = await createClient().schema('crm').rpc('discount_decide', {
    p_request: parsed.data.request, p_approve: parsed.data.decision === 'approve', p_approved_paise: parsed.data.decision === 'approve' ? approved : null,
    p_note: String(formData.get('note') ?? '').trim() || null,
  });
  if (error) return { error: plain(error.code, error.message) };
  return done(parsed.data.id, parsed.data.decision === 'approve' ? 'Discount approved.' : 'Discount refused.');
}

/** What the patient or family decided, in one step: a date, still thinking, asking elsewhere, or not going ahead with the reason. */
export async function saveDecision(_prev: CaseState, formData: FormData): Promise<CaseState> {
  const text = (k: string) => { const v = formData.get(k); return typeof v === 'string' && v.trim() ? v.trim() : null; };
  const p = z.object({ id: uuid, answer: z.enum(['date', 'thinking', 'comparing', 'lost', 'talk']), on: z.string().regex(/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/).nullable(), reason: z.string().max(40).nullable(), lost_to: z.string().max(120).nullable(), note: z.string().max(1000).nullable() })
    .safeParse({ id: formData.get('case_id'), answer: formData.get('answer'), on: text('on'), reason: text('reason'), lost_to: text('lost_to'), note: text('note') });
  if (!p.success) return { error: 'Pick what the patient or family said.' };
  const d = p.data; const crm = createClient().schema('crm');
  if (d.answer === 'date' && !d.on) return { error: 'Pick the admission date.' };
  if (d.answer === 'lost' && !d.reason) return { error: 'Pick why they are not going ahead.' };
  if (d.answer === 'talk' && !d.note) return { error: 'Write what was said.' };
  const { error } = d.answer === 'date' ? await crm.rpc('case_book_date', { p_case: d.id, p_on: d.on })
    : d.answer === 'lost' ? await crm.rpc('case_close_lost', { p_case: d.id, p_reason_code: d.reason, p_lost_to: d.lost_to, p_quoted_paise: null, p_note: d.note })
    : await crm.rpc('case_log_contact', { p_case: d.id, p_kind: 'counselling', p_note: d.note, p_decision: d.answer === 'talk' ? null : d.answer });
  if (error) return { error: plain(error.code, error.message) };
  for (const path of ['/work', '/road', '/slipping']) revalidatePath(path);
  return done(d.id, 'Saved.');
}

/** Ticks a pre-admission item done, marks it not needed or stuck (with a reason), or puts it back. */
export async function setChecklistItem(_prev: CaseState, formData: FormData): Promise<CaseState> {
  const parsed = z.object({ item: uuid, id: uuid, status: z.enum(['done', 'waived', 'blocked', 'pending']), note: z.string().trim().max(300) })
    .safeParse({ item: formData.get('item_id'), id: formData.get('case_id'), status: formData.get('status'), note: String(formData.get('note') ?? '') });
  if (!parsed.success) return { error: 'Pick what happened with this item.' };
  const { error } = await createClient().schema('crm').rpc('checklist_item_set', { p_item: parsed.data.item, p_status: parsed.data.status, p_note: parsed.data.note || null });
  if (error) return { error: plain(error.code, error.message) };
  revalidatePath(`/cases/${parsed.data.id}/checklist`);
  return done(parsed.data.id, 'Saved.');
}

export type QueuedTickResult = { ok: true } | { ok: false; retry: boolean; reason: string };

/**
 * Takes a checklist tick that was saved on a phone (with or without network at the time). Sent only under the sign-in of the person
 * who made it. If the item was changed on the server after the tick, the newer change stands and the phone is told so.
 */
export async function sendQueuedTick(item: unknown): Promise<QueuedTickResult> {
  const parsed = z.object({
    client_ref: uuid, staff_id: uuid, item_id: uuid, case_id: uuid, status: z.enum(['done', 'waived', 'blocked', 'pending']),
    note: z.string().max(300), changed_at: z.string().datetime(),
  }).safeParse(item);
  if (!parsed.success) return { ok: false, retry: false, reason: 'This tick was not complete.' };
  if ((parsed.data.status === 'waived' || parsed.data.status === 'blocked') && !parsed.data.note.trim()) return { ok: false, retry: false, reason: 'A reason is needed.' };
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { ok: false, retry: true, reason: 'Sign in to send the ticks saved on this phone.' };
  const { data: me } = await supabase.schema('crm').rpc('my_profile');
  if ((me as { staff_id?: string } | null)?.staff_id !== parsed.data.staff_id) {
    return { ok: false, retry: true, reason: 'This tick was made by someone else on this phone. It will be sent when they sign in.' };
  }
  const { data, error } = await supabase.schema('crm').rpc('checklist_item_set_offline', {
    p_item: parsed.data.item_id, p_status: parsed.data.status, p_note: parsed.data.note.trim() || null, p_changed_at: parsed.data.changed_at,
  });
  if (error) {
    if (!error.code || /^(08|53|57|PGRST3)/.test(error.code)) return { ok: false, retry: true, reason: 'The server could not be reached.' };
    return { ok: false, retry: false, reason: plain(error.code, error.message) };
  }
  revalidatePath(`/cases/${parsed.data.case_id}/checklist`); revalidatePath(`/cases/${parsed.data.case_id}`);
  if (data === 'newer') return { ok: false, retry: false, reason: 'Someone changed this item after you did, so their change stands.' };
  return { ok: true };
}
