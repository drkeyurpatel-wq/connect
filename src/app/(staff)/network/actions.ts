'use server';

import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { createClient } from '@/lib/supabase/server';
import { normaliseMobile } from '@/lib/format';
import { siteOrigin } from '@/lib/site';

/** Somebody who is on the list already. */
export type Known = { id: string; name: string; where: string; centre_id: string; centre: string; active: boolean; same_number: boolean; same_name: boolean };
export type NetState = { error?: string; saved?: boolean; values?: Record<string, string>; known?: Known };
const uuid = z.string().uuid();
const day = /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/;
const text = (v: string, max: number) => v.trim().slice(0, max) || null;

function plain(code: string | undefined, message: string): string {
  return code === '42501' ? 'Your role cannot do this for that hospital.' : message;
}
/** The same number at the same hospital, or the very same name with no number to tell them apart: almost always the same doctor or company. */
async function twice(of: 'referrer' | 'account', name: string, mobile: string | null, centre: string, id: string): Promise<Known | null> {
  const { data } = await createClient().schema('crm').rpc('network_like', { p_what: of, p_name: name, p_mobile: mobile, p_not: id || null });
  return ((data ?? []) as Known[]).find((k) => k.centre_id === centre && (k.same_number || (k.same_name && !mobile))) ?? null;
}
function read(formData: FormData, keys: string[]): Record<string, string> {
  return Object.fromEntries(keys.map((k) => [k, String(formData.get(k) ?? '')]));
}

/** Adds a referring doctor or clinic, or saves changes. No fee or payout is recorded anywhere. */
export async function saveReferrer(_prev: NetState, formData: FormData): Promise<NetState> {
  const values = read(formData, ['id', 'centre_id', 'kind', 'full_name', 'clinic_name', 'speciality_text', 'area', 'city', 'mobile', 'clinic_timings', 'tier', 'owner_staff_id', 'notes']);
  const parsed = z.object({
    id: uuid.or(z.literal('')), centre_id: uuid, kind: z.enum(['doctor', 'clinic', 'hospital', 'other']), full_name: z.string().trim().min(2).max(120),
    tier: z.enum(['A', 'B', 'C']), owner_staff_id: uuid.or(z.literal('')),
  }).safeParse(values);
  if (!parsed.success) return { error: 'Write the name and pick the hospital.', values };
  const mobile = values.mobile.trim() ? normaliseMobile(values.mobile) : null;
  if (values.mobile.trim() && !mobile) return { error: 'A mobile number has 10 digits. Leave it empty if you do not know it.', values };
  const d = parsed.data;
  if (formData.get('sure') !== '1') { const known = await twice('referrer', d.full_name, mobile, d.centre_id, d.id); if (known) return { known, values }; }
  const row = {
    centre_id: d.centre_id, kind: d.kind, full_name: d.full_name, clinic_name: text(values.clinic_name, 160), speciality_text: text(values.speciality_text, 120), area: text(values.area, 80),
    city: text(values.city, 80), mobile, clinic_timings: text(values.clinic_timings, 200), tier: d.tier, owner_staff_id: d.owner_staff_id || null, notes: text(values.notes, 1000),
    active: formData.get('inactive') !== 'on',
  };
  const crm = createClient().schema('crm');
  if (d.id) {
    const { error } = await crm.from('referrer').update(row).eq('id', d.id);
    if (error) return { error: plain(error.code, error.message), values };
    revalidatePath('/network', 'layout');
    redirect(`/network/referrers/${d.id}`);
  }
  const { data, error } = await crm.from('referrer').insert(row).select('id').single();
  if (error) return { error: plain(error.code, error.message), values };
  revalidatePath('/network', 'layout');
  redirect(`/network/referrers/${(data as { id: string }).id}`);
}

/** Logs a field visit, with the place when the phone gave one. */
export async function logVisit(_prev: NetState, formData: FormData): Promise<NetState> {
  const values = read(formData, ['notes', 'next_visit_on']);
  const id = uuid.safeParse(formData.get('referrer_id'));
  if (!id.success) return { error: 'Open the doctor again and try once more.', values };
  if (values.next_visit_on && !day.test(values.next_visit_on)) return { error: 'Pick the next visit date from the calendar.', values };
  const lat = Number(formData.get('lat')); const lng = Number(formData.get('lng'));
  const hasPlace = formData.get('lat') !== '' && formData.get('lat') !== null && Number.isFinite(lat) && Number.isFinite(lng);
  const { error } = await createClient().schema('crm').rpc('referrer_visit_record', {
    p_referrer: id.data, p_notes: values.notes, p_next: values.next_visit_on || null, p_lat: hasPlace ? lat : null, p_lng: hasPlace ? lng : null,
  });
  if (error) return { error: plain(error.code, error.message), values };
  revalidatePath('/network', 'layout');
  return { saved: true };
}

/** Adds a patient sent by a referrer. The patient becomes a lead with "Referring doctor" as the source. */
export async function addReferral(_prev: NetState, formData: FormData): Promise<NetState> {
  const values = read(formData, ['full_name', 'mobile', 'note']);
  const id = uuid.safeParse(formData.get('referrer_id'));
  const mobile = normaliseMobile(values.mobile);
  if (!id.success) return { error: 'Open the doctor again and try once more.', values };
  if (values.full_name.trim().length < 2 || !mobile) return { error: 'Enter the patient\'s name and 10-digit mobile number.', values };
  const { error } = await createClient().schema('crm').rpc('referral_add', { p: {
    referrer_id: id.data, full_name: values.full_name, mobile, note: values.note, share_status: formData.get('share_status') === 'on', is_training: formData.get('is_training') === 'on',
  } });
  if (error) return { error: plain(error.code, error.message), values };
  revalidatePath('/network', 'layout'); revalidatePath('/leads');
  return { saved: true };
}

/** Adds a corporate account, or saves changes. */
export async function saveAccount(_prev: NetState, formData: FormData): Promise<NetState> {
  const values = read(formData, ['id', 'centre_id', 'kind', 'name', 'contact_name', 'contact_mobile', 'contact_email', 'employee_count', 'credit_days', 'owner_staff_id', 'notes']);
  const parsed = z.object({
    id: uuid.or(z.literal('')), centre_id: uuid, kind: z.enum(['corporate', 'insurer', 'tpa', 'government', 'other']), name: z.string().trim().min(2).max(160), owner_staff_id: uuid.or(z.literal('')),
  }).safeParse(values);
  if (!parsed.success) return { error: 'Write the name and pick the hospital.', values };
  const mobile = values.contact_mobile.trim() ? normaliseMobile(values.contact_mobile) : null;
  if (values.contact_mobile.trim() && !mobile) return { error: 'A mobile number has 10 digits. Leave it empty if you do not know it.', values };
  const whole = (v: string, max: number) => (v.trim() === '' ? null : Number.isInteger(Number(v)) && Number(v) >= 0 && Number(v) <= max ? Number(v) : NaN);
  const employees = whole(values.employee_count, 10_000_000); const credit = whole(values.credit_days, 365);
  if (Number.isNaN(employees)) return { error: 'Enter the number of employees as a whole number.', values };
  if (Number.isNaN(credit)) return { error: 'Credit is a number of days from 0 to 365.', values };
  const d = parsed.data;
  if (formData.get('sure') !== '1') { const known = await twice('account', d.name, mobile, d.centre_id, d.id); if (known) return { known, values }; }
  const row = {
    centre_id: d.centre_id, kind: d.kind, name: d.name, contact_name: text(values.contact_name, 120), contact_mobile: mobile, contact_email: text(values.contact_email, 160),
    employee_count: employees, credit_days: credit, owner_staff_id: d.owner_staff_id || null, notes: text(values.notes, 1000), active: formData.get('inactive') !== 'on',
  };
  const crm = createClient().schema('crm');
  if (d.id) {
    const { error } = await crm.from('corporate_account').update(row).eq('id', d.id);
    if (error) return { error: plain(error.code, error.message), values };
    revalidatePath('/network', 'layout');
    redirect(`/network/accounts/${d.id}`);
  }
  const { data, error } = await crm.from('corporate_account').insert(row).select('id').single();
  if (error) return { error: plain(error.code, error.message), values };
  revalidatePath('/network', 'layout');
  redirect(`/network/accounts/${(data as { id: string }).id}`);
}

/** Adds a contract or tariff agreement with its dates. */
export async function addContract(_prev: NetState, formData: FormData): Promise<NetState> {
  const values = read(formData, ['title', 'starts_on', 'ends_on', 'tariff_note']);
  const id = uuid.safeParse(formData.get('account_id'));
  if (!id.success) return { error: 'Open the company again and try once more.', values };
  if (values.title.trim().length < 2 || !day.test(values.starts_on) || !day.test(values.ends_on)) return { error: 'Enter a title and both dates.', values };
  if (values.ends_on < values.starts_on) return { error: 'The end date is before the start date.', values };
  const crm = createClient().schema('crm');
  const { data: a } = await crm.from('corporate_account').select('centre_id').eq('id', id.data).maybeSingle();
  if (!a) return { error: 'Account not found.', values };
  const { error } = await crm.from('corporate_contract').insert({ corporate_account_id: id.data, centre_id: (a as { centre_id: string }).centre_id, title: values.title.trim().slice(0, 160), starts_on: values.starts_on, ends_on: values.ends_on, tariff_note: text(values.tariff_note, 500) });
  if (error) return { error: plain(error.code, error.message), values };
  revalidatePath('/network', 'layout');
  return { saved: true };
}

/** Adds an enquiry that came through a corporate account. */
export async function addCorporateLead(_prev: NetState, formData: FormData): Promise<NetState> {
  const values = read(formData, ['full_name', 'mobile', 'note']);
  const id = uuid.safeParse(formData.get('account_id'));
  const mobile = normaliseMobile(values.mobile);
  if (!id.success) return { error: 'Open the company again and try once more.', values };
  if (values.full_name.trim().length < 2 || !mobile) return { error: 'Enter the person\'s name and 10-digit mobile number.', values };
  const { error } = await createClient().schema('crm').rpc('corporate_lead_add', { p: { account_id: id.data, full_name: values.full_name, mobile, note: values.note, is_training: formData.get('is_training') === 'on' } });
  if (error) return { error: plain(error.code, error.message), values };
  revalidatePath('/network', 'layout'); revalidatePath('/leads');
  return { saved: true };
}

export type ReferrerLinkState = { error?: string; url?: string; qr?: string; stopped?: boolean };

/** Makes the referring doctor's own link and shows it once with a QR code. Making a new one stops the old one. */
export async function makeReferrerLink(_prev: ReferrerLinkState, formData: FormData): Promise<ReferrerLinkState> {
  const id = uuid.safeParse(formData.get('referrer_id'));
  if (!id.success) return { error: 'Open the doctor again and try once more.' };
  const crm = createClient().schema('crm');
  if (formData.get('stop') === 'yes') {
    const { error } = await crm.rpc('referrer_link_revoke', { p_referrer: id.data });
    if (error) return { error: plain(error.code, error.message) };
    revalidatePath(`/network/referrers/${id.data}`);
    return { stopped: true };
  }
  const { data, error } = await crm.rpc('referrer_link_issue', { p_referrer: id.data });
  if (error || !data) return { error: plain(error?.code, error?.message ?? 'Could not make the link.') };
  const url = `${siteOrigin()}/r/${data as string}`;
  const QRCode = (await import('qrcode')).default;
  const qr = await QRCode.toString(url, { type: 'svg', margin: 2, width: 260, errorCorrectionLevel: 'M' });
  revalidatePath(`/network/referrers/${id.data}`);
  return { url, qr };
}
