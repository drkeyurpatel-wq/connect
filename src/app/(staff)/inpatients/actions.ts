'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { everyRow } from '@/lib/paged';
import { createClient } from '@/lib/supabase/server';
import { clean } from '@/lib/plain-error';

export type StayState = { error?: string; saved?: boolean };

const uuid = z.string().uuid();

function plain(code: string | undefined, message: string): string {
  if (code === '42501') return 'You are not allowed to do this for that centre.';
  return clean(code, message);
}

/** Today's plan and the expected discharge date, entered at the consultant's round. */
export async function setPlan(_prev: StayState, formData: FormData): Promise<StayState> {
  const parsed = z.object({ id: uuid, plan: z.string().trim().min(2).max(1000), date: z.string().regex(/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/) })
    .safeParse({ id: formData.get('admission_id'), plan: formData.get('plan'), date: formData.get('expected_discharge_on') });
  if (!parsed.success) return { error: 'Write the plan for today and enter the expected discharge date.' };
  const { error } = await createClient().schema('crm').rpc('stay_set_plan', { p_admission: parsed.data.id, p_plan: parsed.data.plan, p_expected_discharge_on: parsed.data.date });
  if (error) return { error: plain(error.code, error.message) };
  revalidatePath('/inpatients'); revalidatePath(`/inpatients/${parsed.data.id}`); revalidatePath('/beds');
  return { saved: true };
}

/** Raises or clears a flag on an in-patient. */
export async function setFlag(_prev: StayState, formData: FormData): Promise<StayState> {
  const parsed = z.object({ id: uuid, code: z.string().trim().min(2).max(40), raise: z.enum(['yes', 'no']), note: z.string().trim().max(300).optional() })
    .safeParse({ id: formData.get('admission_id'), code: formData.get('flag_code'), raise: formData.get('raise'), note: formData.get('note') ?? undefined });
  if (!parsed.success) return { error: 'Pick a flag.' };
  const { error } = await createClient().schema('crm').rpc('stay_flag', { p_admission: parsed.data.id, p_flag_code: parsed.data.code, p_raise: parsed.data.raise === 'yes', p_note: parsed.data.note || null });
  if (error) return { error: plain(error.code, error.message) };
  revalidatePath('/inpatients'); revalidatePath(`/inpatients/${parsed.data.id}`);
  return {};
}

function refreshStay(id: string) {
  revalidatePath('/inpatients'); revalidatePath(`/inpatients/${id}`); revalidatePath('/');
}

/** A request from the patient, family or nurse: housekeeping, food, a nurse, a repair, a billing or doctor question. */
export async function raiseRequest(_prev: StayState, formData: FormData): Promise<StayState> {
  const parsed = z.object({ id: uuid, code: z.string().trim().min(2).max(40), note: z.string().trim().max(300).optional() })
    .safeParse({ id: formData.get('admission_id'), code: formData.get('type_code'), note: formData.get('note') ?? undefined });
  if (!parsed.success) return { error: 'Pick what is needed.' };
  const { error } = await createClient().schema('crm').rpc('service_request_raise', { p_admission: parsed.data.id, p_type_code: parsed.data.code, p_note: parsed.data.note || null });
  if (error) return { error: plain(error.code, error.message) };
  refreshStay(parsed.data.id);
  return { saved: true };
}

export async function closeRequest(_prev: StayState, formData: FormData): Promise<StayState> {
  const parsed = z.object({ id: uuid, request: uuid }).safeParse({ id: formData.get('admission_id'), request: formData.get('request_id') });
  if (!parsed.success) return { error: 'Request not found.' };
  const { error } = await createClient().schema('crm').rpc('service_request_close', { p_request: parsed.data.request, p_note: null });
  if (error) return { error: plain(error.code, error.message) };
  refreshStay(parsed.data.id);
  return {};
}

/** The daily bedside round: five ratings from 1 to 5 and a comment. A rating of 3 or lower opens a complaint. */
export async function recordRound(_prev: StayState, formData: FormData): Promise<StayState> {
  const rating = z.coerce.number().int().min(1).max(5);
  const parsed = z.object({ id: uuid, doctor: rating, nursing: rating, room: rating, food: rating, billing: rating, comment: z.string().trim().max(500).optional() })
    .safeParse({ id: formData.get('admission_id'), doctor: formData.get('doctor'), nursing: formData.get('nursing'), room: formData.get('room'), food: formData.get('food'), billing: formData.get('billing'), comment: formData.get('comment') ?? undefined });
  if (!parsed.success) return { error: 'Give all five ratings.' };
  const { id, ...ratings } = parsed.data;
  const { error } = await createClient().schema('crm').rpc('round_record', { p_admission: id, p: ratings });
  if (error) return { error: plain(error.code, error.message) };
  refreshStay(id);
  return { saved: true };
}

export async function openComplaint(_prev: StayState, formData: FormData): Promise<StayState> {
  const parsed = z.object({ id: uuid, department: z.enum(['doctor', 'nursing', 'room', 'food', 'billing', 'other']), detail: z.string().trim().min(2).max(500) })
    .safeParse({ id: formData.get('admission_id'), department: formData.get('department'), detail: formData.get('detail') });
  if (!parsed.success) return { error: 'Pick what the complaint is about and write what it is.' };
  const { error } = await createClient().schema('crm').rpc('complaint_open', { p_admission: parsed.data.id, p_department: parsed.data.department, p_detail: parsed.data.detail });
  if (error) return { error: plain(error.code, error.message) };
  refreshStay(parsed.data.id);
  return { saved: true };
}

export async function closeComplaint(_prev: StayState, formData: FormData): Promise<StayState> {
  const parsed = z.object({ id: uuid, complaint: uuid, note: z.string().trim().min(2).max(500) })
    .safeParse({ id: formData.get('admission_id'), complaint: formData.get('complaint_id'), note: formData.get('note') });
  if (!parsed.success) return { error: 'Write what was done before closing the complaint.' };
  const { error } = await createClient().schema('crm').rpc('complaint_close', { p_complaint: parsed.data.complaint, p_note: parsed.data.note });
  if (error) return { error: plain(error.code, error.message) };
  refreshStay(parsed.data.id);
  return {};
}

/** Asks a doctor of another speciality to see the patient. They get a task with a 4-hour limit. */
export async function askOpinion(_prev: StayState, formData: FormData): Promise<StayState> {
  const parsed = z.object({ id: uuid, speciality: uuid, consultant: uuid.or(z.literal('')), reason: z.string().trim().min(3).max(500) })
    .safeParse({ id: formData.get('admission_id'), speciality: formData.get('speciality_id'), consultant: formData.get('consultant_id') ?? '', reason: formData.get('reason') });
  if (!parsed.success) return { error: 'Pick the speciality and write why the opinion is needed.' };
  const { error } = await createClient().schema('crm').rpc('cross_consult_request', { p_admission: parsed.data.id, p_speciality: parsed.data.speciality, p_consultant: parsed.data.consultant || null, p_reason: parsed.data.reason });
  if (error) return { error: plain(error.code, error.message) };
  revalidatePath(`/inpatients/${parsed.data.id}`); revalidatePath('/inpatients'); revalidatePath('/');
  return { saved: true };
}

/** Records the other doctor's opinion, or cancels the request with a reason. */
export async function closeOpinion(_prev: StayState, formData: FormData): Promise<StayState> {
  const parsed = z.object({ id: uuid, consult: uuid, note: z.string().trim().min(3).max(1000) })
    .safeParse({ id: formData.get('admission_id'), consult: formData.get('consult_id'), note: formData.get('note') });
  if (!parsed.success) return { error: 'Write the opinion, or why it is no longer needed.' };
  const { error } = await createClient().schema('crm').rpc('cross_consult_close', { p_consult: parsed.data.consult, p_note: parsed.data.note, p_cancel: formData.get('cancel') === 'yes' });
  if (error) return { error: plain(error.code, error.message) };
  revalidatePath(`/inpatients/${parsed.data.id}`); revalidatePath('/inpatients'); revalidatePath('/');
  return { saved: true };
}

export type LinkState = { error?: string; url?: string; qr?: string; kind?: string };

/** Makes a new bedside or feedback link for a patient and shows it once, with its QR code. Making a new one switches the old one off. */
export async function makePatientLink(_prev: LinkState, formData: FormData): Promise<LinkState> {
  const parsed = z.object({ id: uuid, purpose: z.enum(['bedside', 'survey']), moment: z.enum(['discharge', 'day30']).or(z.literal('')) })
    .safeParse({ id: formData.get('admission_id'), purpose: formData.get('purpose'), moment: formData.get('moment') ?? '' });
  if (!parsed.success) return { error: 'Open the patient again and retry.' };
  const { data, error } = await createClient().schema('crm').rpc('patient_link_issue', { p_admission: parsed.data.id, p_purpose: parsed.data.purpose, p_moment: parsed.data.moment || null });
  if (error || !data) return { error: plain(error?.code, error?.message ?? 'Could not make the link.') };
  const { headers } = await import('next/headers');
  const h = headers();
  const origin = `${h.get('x-forwarded-proto') ?? 'https'}://${h.get('x-forwarded-host') ?? h.get('host') ?? ''}`;
  const url = `${origin}/${parsed.data.purpose === 'bedside' ? 'b' : 's'}/${data as string}`;
  const QRCode = (await import('qrcode')).default;
  const qr = await QRCode.toString(url, { type: 'svg', margin: 2, width: 260, errorCorrectionLevel: 'M' });
  return { url, qr, kind: parsed.data.purpose };
}

export type QueuedRoundResult = { ok: true } | { ok: false; retry: boolean; reason: string };

/**
 * Takes a bedside round that was saved on a phone (with or without network at the time).
 * The phone's own reference makes a repeat harmless. "retry" tells the phone to keep it and try again later.
 */
export async function sendQueuedRound(item: unknown): Promise<QueuedRoundResult> {
  const rating = z.number().int().min(1).max(5);
  const parsed = z.object({ client_ref: uuid, staff_id: uuid, admission_id: uuid, done_at: z.string().datetime(), doctor: rating, nursing: rating, room: rating, food: rating, billing: rating, comment: z.string().max(500) }).safeParse(item);
  if (!parsed.success) return { ok: false, retry: false, reason: 'This round was not complete.' };
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { ok: false, retry: true, reason: 'Sign in to send the rounds saved on this phone.' };
  // A round is sent only under the sign-in of the person who took it, never under whoever uses the phone next.
  const { data: me } = await supabase.schema('crm').rpc('my_profile');
  if ((me as { staff_id?: string } | null)?.staff_id !== parsed.data.staff_id) {
    return { ok: false, retry: true, reason: 'This round was taken by someone else on this phone. It will be sent when they sign in.' };
  }
  const { admission_id, staff_id: _taker, ...rest } = parsed.data;
  void _taker;
  const { error } = await supabase.schema('crm').rpc('round_record', { p_admission: admission_id, p: rest });
  if (error) {
    if (!error.code || /^(08|53|57|PGRST3)/.test(error.code)) return { ok: false, retry: true, reason: 'The server could not be reached.' };
    return { ok: false, retry: false, reason: plain(error.code, error.message) };
  }
  refreshStay(admission_id);
  return { ok: true };
}

export type StayLists = { kinds: [string, string][]; tests: { name: string; kind: string }[]; specialities: [string, string][]; doctors: { id: string; name: string; speciality: string }[]; requests: [string, string][]; flags: [string, string][] };
/** What the forms of the stay page offer: tests, doctors, what a patient may ask for, what everyone should know. Read only when a form opens. */
export async function stayLists(centre: string): Promise<StayLists | null> {
  if (!uuid.safeParse(centre).success) return null;
  const crm = createClient().schema('crm');
  const [k, t, s, d, r, f] = await Promise.all([
    crm.from('order_kind').select('code, name').eq('active', true).is('deleted_at', null).order('display_order'), everyRow<{ name: string; order_kind: string }>((from, to) => crm.from('test_item').select('name, order_kind').eq('active', true).is('deleted_at', null).order('name').order('id').range(from, to)), crm.from('speciality').select('id, name').eq('active', true).is('deleted_at', null).order('name'),
    crm.from('consultant').select('id, full_name, speciality_id').eq('active', true).is('deleted_at', null).eq('centre_id', centre).order('full_name'), crm.from('service_request_type').select('code, name').eq('active', true).is('deleted_at', null).order('display_order'), crm.from('flag_type').select('code, name').eq('active', true).eq('is_automatic', false).is('deleted_at', null).order('display_order'),
  ]);
  const pair = (rows: unknown, a: string, b: string) => ((rows ?? []) as Record<string, string>[]).map((x): [string, string] => [x[a], x[b]]);
  return { kinds: pair(k.data, 'code', 'name'), tests: Array.from(new Map(t.rows.map((x) => [`${x.order_kind}|${x.name}`, { name: x.name, kind: x.order_kind }])).values()), specialities: pair(s.data, 'id', 'name'), doctors: ((d.data ?? []) as { id: string; full_name: string; speciality_id: string }[]).map((x) => ({ id: x.id, name: x.full_name, speciality: x.speciality_id })), requests: pair(r.data, 'code', 'name'), flags: pair(f.data, 'code', 'name') };
}
