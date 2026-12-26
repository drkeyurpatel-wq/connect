'use server';

import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { createClient } from '@/lib/supabase/server';
import { normaliseMobile, parseRupees } from '@/lib/format';
import { tabByKey } from '@/lib/events';
import { clean } from '@/lib/plain-error';

export type EventState = { error?: string; saved?: boolean; values?: Record<string, string>; /** The name of somebody who is registered already. */ twice?: string };

const uuid = z.string().uuid();
const TYPES = ['conference', 'workshop', 'public_talk', 'enclave', 'staff_event', 'camp'] as const;
const dayRe = /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/;

function plain(code: string | undefined, message: string): string {
  if (code === '42501') return 'You are not allowed to do this for that hospital.';
  if (code === '23505') return 'That already exists for this event. Use a different code, or open the existing one.';
  return clean(code, message);
}

/** Adds an event, or saves changes to one. */
export async function saveEvent(_prev: EventState, formData: FormData): Promise<EventState> {
  const keys = ['id', 'name', 'programme_type', 'centre_id', 'tagline', 'start_date', 'end_date', 'venue_name', 'venue_city', 'capacity', 'budget', 'organiser_name', 'organiser_email', 'description'];
  const values = Object.fromEntries([...keys, 'sig_name_1', 'sig_title_1', 'sig_name_2', 'sig_title_2', 'sig_name_3', 'sig_title_3'].map((k) => [k, String(formData.get(k) ?? '')]));
  const parsed = z.object({
    id: uuid.or(z.literal('')), name: z.string().trim().min(3).max(120), programme_type: z.enum(TYPES), centre_id: uuid,
    start_date: z.string().regex(dayRe), end_date: z.string().regex(dayRe).or(z.literal('')),
  }).safeParse(values);
  if (!parsed.success) return { error: 'Write the name, and pick the hospital and the first day.', values };
  const d = parsed.data;
  if (d.end_date && d.end_date < d.start_date) return { error: 'The end date is before the start date.', values };
  const capacity = values.capacity.trim() ? Number(values.capacity) : null;
  if (capacity !== null && (!Number.isInteger(capacity) || capacity < 1)) return { error: 'Enter the number of places as a whole number.', values };
  const budget = values.budget.trim() ? parseRupees(values.budget) : null;
  if (values.budget.trim() && budget === null) return { error: 'Enter the budget in rupees, for example 500000.', values };
  const row = {
    name: d.name, programme_type: d.programme_type, centre_id: d.centre_id, tagline: values.tagline.trim() || null, start_date: d.start_date, end_date: d.end_date || d.start_date,
    venue_name: values.venue_name.trim() || null, venue_city: values.venue_city.trim() || null, capacity, budget_paise: budget,
    organiser_name: values.organiser_name.trim() || null, organiser_email: values.organiser_email.trim() || null, description: values.description.trim() || null,
    registration_open: formData.get('registration_open') === 'on',
  };
  // Certificate signatories: title -> name, each row needs both. Other settings are kept as they are.
  const signatories: Record<string, string> = {};
  for (const n of [1, 2, 3]) {
    const name = values[`sig_name_${n}`].trim().slice(0, 80); const title = values[`sig_title_${n}`].trim().slice(0, 60);
    if (!name && !title) continue;
    if (!name || !title) return { error: `Certificate signatory ${n}: give both the name and the title.`, values };
    signatories[title] = name;
  }
  const crm = createClient().schema('crm');
  let settings: Record<string, unknown> = {};
  if (d.id) {
    const { data: cur } = await crm.from('programme').select('settings').eq('id', d.id).maybeSingle();
    settings = ((cur as { settings: Record<string, unknown> | null } | null)?.settings) ?? {};
  }
  (row as Record<string, unknown>).settings = { ...settings, certificate_signatories: signatories };
  if (d.id) {
    const { error } = await crm.from('programme').update(row).eq('id', d.id);
    if (error) return { error: plain(error.code, error.message), values };
    revalidatePath('/events', 'layout');
    redirect(`/events/${d.id}`);
  }
  const code = `${d.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 50)}-${d.start_date.slice(0, 4)}`;
  const { data, error } = await crm.from('programme').insert({ ...row, code }).select('id').single();
  if (error) return { error: error.code === '23505' ? 'An event with this name already exists for that year. Change the name a little.' : plain(error.code, error.message), values };
  revalidatePath('/events', 'layout');
  redirect(`/events/${(data as { id: string }).id}`);
}

/** Adds or changes one row of an event's programme, faculty, tracks, categories, invite codes, sponsors or money. */
export async function saveRow(_prev: EventState, formData: FormData): Promise<EventState> {
  const tab = tabByKey(String(formData.get('tab') ?? ''));
  const eventId = uuid.safeParse(formData.get('event_id'));
  const rowId = String(formData.get('row_id') ?? '');
  if (!tab?.fields || !eventId.success || (rowId && !uuid.safeParse(rowId).success)) return { error: 'This cannot be changed here.' };
  const values: Record<string, string> = {};
  const row: Record<string, unknown> = {};
  for (const f of tab.fields) {
    const raw = String(formData.get(f.name) ?? '').trim();
    values[f.name] = raw;
    if (f.type === 'boolean') { row[f.name] = formData.get(f.name) === 'on'; continue; }
    if (!raw) {
      if (f.required) return { error: `Enter: ${f.label}.`, values };
      row[f.name] = null; continue;
    }
    if (f.type === 'number') {
      const n = Number(raw);
      if (!Number.isFinite(n) || n < 0) return { error: `${f.label} must be a number.`, values };
      row[f.name] = n;
    } else if (f.type === 'rupees') {
      const p = parseRupees(raw);
      if (p === null) return { error: `${f.label}: enter the amount in rupees.`, values };
      row[f.name] = p;
    } else if (f.type === 'date') {
      if (!dayRe.test(raw)) return { error: `${f.label}: pick a date.`, values };
      row[f.name] = f.name === 'paid_at' ? `${raw}T12:00:00+05:30` : raw;
    } else if (f.type === 'time') {
      if (!/^[0-9]{2}:[0-9]{2}/.test(raw)) return { error: `${f.label}: pick a time.`, values };
      row[f.name] = raw.slice(0, 5);
    } else if (f.type === 'select') {
      if (!f.options?.some((o) => o.value === raw)) return { error: `${f.label}: pick one from the list.`, values };
      row[f.name] = raw;
    } else {
      row[f.name] = raw.slice(0, f.type === 'longtext' ? 2000 : 300);
    }
  }
  if ('code' in row && typeof row.code === 'string') row.code = row.code.toUpperCase().replace(/[^A-Z0-9_-]+/g, '_').slice(0, 40);
  if (typeof row.start_time === 'string' && typeof row.end_time === 'string' && row.end_time <= row.start_time) return { error: 'The end time must be after the start time.', values };
  const crm = createClient().schema('crm');
  if (rowId) {
    const { error } = await crm.from(tab.table).update(row).eq('id', rowId).eq('programme_id', eventId.data);
    if (error) return { error: plain(error.code, error.message), values };
  } else {
    const { data: ev } = await crm.from('programme').select('centre_id').eq('id', eventId.data).maybeSingle();
    if (!ev) return { error: 'Event not found.' };
    // Empty optional fields are left out, so the database's own starting values apply.
    const filled = Object.fromEntries(Object.entries(row).filter(([, v]) => v !== null));
    const { error } = await crm.from(tab.table).insert({ ...filled, programme_id: eventId.data, centre_id: (ev as { centre_id: string }).centre_id });
    if (error) return { error: plain(error.code, error.message), values };
  }
  revalidatePath(`/events/${eventId.data}`);
  redirect(`/events/${eventId.data}?tab=${tab.key}`);
}

/** Adds a delegate by hand: at the desk on the day, or from a phone call. */
export async function registerDelegate(_prev: EventState, formData: FormData): Promise<EventState> {
  const keys = ['full_name', 'mobile', 'organisation', 'city', 'speciality_text', 'category_id', 'notes'];
  const values = Object.fromEntries(keys.map((k) => [k, String(formData.get(k) ?? '')]));
  const eventId = uuid.safeParse(formData.get('event_id'));
  if (!eventId.success) return { error: 'Event not found.' };
  if (values.full_name.trim().length < 2) return { error: 'Enter the delegate’s name.', values };
  const mobile = normaliseMobile(values.mobile);
  if (!mobile) return { error: 'That mobile number does not look right. Enter all 10 digits.', values };
  const { data, error } = await createClient().schema('crm').rpc('programme_register', {
    p: { programme_id: eventId.data, full_name: values.full_name, mobile, organisation: values.organisation, city: values.city, speciality_text: values.speciality_text, category_id: values.category_id, notes: values.notes, is_training: formData.get('is_training') === 'on' },
  });
  if (error) return error.code === '23505' || /already registered/i.test(error.message) ? { twice: values.full_name.trim(), values } : { error: plain(error.code, error.message), values };
  revalidatePath(`/events/${eventId.data}`);
  redirect(`/events/${eventId.data}/delegates/${String(data)}`);
}

export async function setDelegateStatus(_prev: EventState, formData: FormData): Promise<EventState> {
  const parsed = z.object({ event: uuid, reg: uuid, status: z.enum(['pending', 'registered', 'cancelled', 'no_show', 'rejected']), note: z.string().trim().max(300).optional() })
    .safeParse({ event: formData.get('event_id'), reg: formData.get('registration_id'), status: formData.get('status'), note: formData.get('note') ?? undefined });
  if (!parsed.success) return { error: 'Pick a status.' };
  const { error } = await createClient().schema('crm').rpc('programme_registration_set_status', { p_registration: parsed.data.reg, p_status: parsed.data.status, p_note: parsed.data.note || null });
  if (error) return { error: plain(error.code, error.message) };
  revalidatePath(`/events/${parsed.data.event}`, 'layout');
  return { saved: true };
}

export async function checkInDelegate(_prev: EventState, formData: FormData): Promise<EventState> {
  const parsed = z.object({ event: uuid, reg: uuid, kind: z.enum(['checkin', 'food', 'gift']) }).safeParse({ event: formData.get('event_id'), reg: formData.get('registration_id'), kind: formData.get('scan_type') });
  if (!parsed.success) return { error: 'Delegate not found.' };
  const { error } = await createClient().schema('crm').rpc('programme_check_in', { p_registration: parsed.data.reg, p_scan_type: parsed.data.kind });
  if (error) return { error: plain(error.code, error.message) };
  revalidatePath(`/events/${parsed.data.event}`, 'layout');
  return { saved: true };
}

export type ScanResult = {
  result: 'ok' | 'already' | 'not_found' | 'other_event' | 'not_registered' | 'refused';
  name?: string; organisation?: string | null; city?: string | null; category?: string | null; registration_id?: string;
};

/** Records a check-in from a scanned QR code or a typed registration number, and says in one word what happened. */
export async function scanCode(eventId: string, code: string, kind: 'checkin' | 'food' | 'gift'): Promise<ScanResult> {
  if (!uuid.safeParse(eventId).success || typeof code !== 'string' || code.length > 200 || !['checkin', 'food', 'gift'].includes(kind)) return { result: 'not_found' };
  const { data, error } = await createClient().schema('crm').rpc('programme_scan', { p_programme: eventId, p_code: code, p_scan_type: kind });
  if (error || !data) return { result: 'refused' };
  const out = data as ScanResult;
  if (out.result === 'ok') revalidatePath(`/events/${eventId}`, 'layout');
  return out;
}

export type IssueState = { error?: string; issued?: number };

/** Issues a numbered certificate to every delegate who came and has none yet. */
export async function issueCertificates(_prev: IssueState, formData: FormData): Promise<IssueState> {
  const eventId = uuid.safeParse(formData.get('event_id'));
  if (!eventId.success) return { error: 'Event not found.' };
  const raw = String(formData.get('cme_hours') ?? '').trim();
  const hours = raw ? Number(raw) : null;
  if (hours !== null && (!Number.isFinite(hours) || hours < 0 || hours > 100)) return { error: 'CME hours must be a number from 0 to 100, or left empty.' };
  const { data, error } = await createClient().schema('crm').rpc('programme_certificates_issue', { p_programme: eventId.data, p_cme_hours: hours });
  if (error) return { error: plain(error.code, error.message) };
  revalidatePath(`/events/${eventId.data}`, 'layout');
  return { issued: Number(data ?? 0) };
}
