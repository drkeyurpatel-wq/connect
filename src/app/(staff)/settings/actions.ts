'use server';

import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { normaliseMobile, parseRupees } from '@/lib/format';
import { codeFrom, getList, isShortCode, type Field } from '@/lib/admin/lists';
import { clean } from '@/lib/plain-error';
import { siteOrigin } from '@/lib/site';

export type SaveState = { error?: string; values?: Record<string, string> };

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function read(field: Field, raw: string): { value: unknown } | { error: string } {
  const v = raw.trim();
  if (field.type === 'boolean') return { value: v === 'on' || v === 'true' };
  if (v === '') {
    if (field.required) return { error: `${field.label} is needed.` };
    return { value: null };
  }
  switch (field.type) {
    case 'code': {
      const code = v.toUpperCase().replace(/\s+/g, '_');
      if (!/^[A-Z0-9_-]{2,40}$/.test(code)) return { error: `${field.label}: use 2 to 40 letters or numbers, no spaces.` };
      return { value: code };
    }
    case 'mobile': {
      const m = normaliseMobile(v);
      return m ? { value: m } : { error: 'That mobile number does not look right. Enter all 10 digits.' };
    }
    case 'phone':
      return /^\+?[0-9][0-9 -]{2,17}$/.test(v) ? { value: v.replace(/\s+/g, ' ') } : { error: `${field.label}: only digits, with a space or a line between them.` };
    case 'number': {
      const n = Number(v);
      if (field.decimals ? !Number.isInteger(Math.round(n * 1e6) / 1e4) : !Number.isInteger(n)) return { error: field.decimals ? `${field.label}: a number with at most two decimals.` : `${field.label} must be a whole number.` };
      if (field.min !== undefined && n < field.min) return { error: `${field.label} cannot be less than ${field.min}.` };
      if (field.max !== undefined && n > field.max) return { error: `${field.label} cannot be more than ${field.max}.` };
      return { value: n };
    }
    case 'select':
      if (!field.options?.some((o) => o.value === v)) return { error: `${field.label}: pick one from the list.` };
      return { value: field.asNumber ? Number(v) : v };
    case 'template_code':
      return /^[a-z0-9_]{2,60}$/.test(v) ? { value: v } : { error: `${field.label}: use small letters, numbers and underscores only.` };
    case 'longtext':
      return v.length > 2000 ? { error: `${field.label} is too long.` } : { value: v };
    case 'days': {
      const parts = v.split(/[\s,]+/).filter(Boolean).map(Number);
      if (parts.length === 0 || parts.some((n) => !Number.isInteger(n) || n < 1 || n > 730)) return { error: `${field.label}: whole days from 1 to 730, separated by commas.` };
      return { value: Array.from(new Set(parts)).sort((a, b) => a - b) };
    }
    case 'rupees': {
      const paise = parseRupees(v);
      return paise === null ? { error: `${field.label}: enter an amount, for example 3,45,000.` } : { value: paise };
    }
    case 'time':
      return /^([01][0-9]|2[0-3]):[0-5][0-9](:[0-5][0-9])?$/.test(v) ? { value: v } : { error: `${field.label}: enter a time, for example 10:00.` };
    case 'date':
      return /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(v) ? { value: v } : { error: `${field.label}: pick a date.` };
    case 'datetime':
      // Typed in India time, stored in UTC.
      return /^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}$/.test(v) ? { value: `${v}:00+05:30` } : { error: `${field.label}: pick the date and time.` };
    case 'lookup':
      return (field.lookup?.by === 'code' ? /^[A-Za-z0-9_-]{2,40}$/ : uuid).test(v) ? { value: v } : { error: `${field.label}: pick one from the list.` };
    default:
      return v.length > 200 ? { error: `${field.label} is too long.` } : { value: v };
  }
}

function friendly(code: string | undefined, message: string): string {
  if (code === '23505') return 'That is already on the list. Check the short code, or the same choice may already be saved.';
  if (code === '42501') return 'You are not allowed to change this list for that centre.';
  if (code === '23514' || code === '23502') return 'Something needed is missing or not allowed. Check each box and try again.';
  if (code === '23503') return 'One of the choices is no longer on its list. Refresh the page and pick again.';
  return clean(code, message);
}

/** Adds or changes one row of a settings list. The database decides whether this person may do it. */
export async function saveRow(_prev: SaveState, formData: FormData): Promise<SaveState> {
  const list = getList(String(formData.get('_list') ?? ''));
  if (!list) return { error: 'This list does not exist.' };
  const id = String(formData.get('_id') ?? '');
  const isNew = !uuid.test(id);
  if (isNew && list.noAdd) return { error: 'Nothing can be added to this list.' };
  const values: Record<string, string> = {};
  const row: Record<string, unknown> = {};
  for (const field of list.fields) {
    let raw = String(formData.get(field.name) ?? '');
    values[field.name] = raw;
    if (isShortCode(field)) {
      // The app recognises a row by its code, so it is set once: from the name, unless one was typed.
      if (!isNew && formData.get('_has_code') === 'yes') continue;
      raw ||= codeFrom(String(formData.get('name') ?? formData.get('label') ?? formData.get('title') ?? ''), field.type) || `X${Date.now().toString(36).toUpperCase()}`;
      if (field.type === 'template_code') raw = raw.toLowerCase();
    }
    const result = read(field, raw);
    if ('error' in result) return { error: result.error, values };
    row[field.name] = result.value;
  }
  if (typeof row.start_time === 'string' && typeof row.end_time === 'string' && row.end_time <= row.start_time) {
    return { error: 'The end time must be after the start time.', values };
  }
  if (typeof row.starts_at === 'string' && typeof row.ends_at === 'string' && row.ends_at <= row.starts_at) {
    return { error: 'The end must be after the start.', values };
  }
  if (row.action === 'create_task' || row.action === 'complete_task') {
    if (!row.task_type_id) return { error: 'Pick the kind of task for this rule.', values };
  }
  if (row.action === 'queue_notification' && (!row.channel || !row.template_code || !row.to_role_id)) {
    return { error: 'A notice needs how it goes, a template code and who it goes to.', values };
  }

  if (typeof row.opens_at === 'string' && typeof row.closes_at === 'string' && row.closes_at <= row.opens_at) {
    return { error: 'The closing time must be after the opening time.', values };
  }

  const table = createClient().schema('crm').from(list.table);
  if (isNew) {
    const { error } = await table.insert(row);
    if (error) return { error: friendly(error.code, error.message), values };
  } else {
    // A row the person may not change is left alone without an error, so the answer is checked.
    const { data, error } = await table.update(row).eq('id', id).select('id');
    if (error) return { error: friendly(error.code, error.message), values };
    if (!data?.length) return { error: 'Not saved. This entry counts for all hospitals; the app admin or the CMD changes it.', values };
  }
  revalidatePath(`/settings/${list.key}`);
  redirect(`/settings/${list.key}?saved=1`);
}

export type PinLinkState = { error?: string; link?: string };

/** Makes a one-time link for a staff member to set or reset their PIN. Shown once; valid for 48 hours. */
export async function makePinLink(_prev: PinLinkState, formData: FormData): Promise<PinLinkState> {
  const staffId = String(formData.get('staff_id') ?? '');
  if (!uuid.test(staffId)) return { error: 'Save the staff member first.' };
  const { data, error } = await createClient().schema('crm').rpc('staff_issue_pin_link', { p_staff: staffId });
  if (error || !data) return { error: friendly(error?.code, error?.message ?? 'The link could not be made.') };
  return { link: `${siteOrigin()}/set-pin?token=${data as string}` };
}

export type ApiKeyState = { error?: string; key?: string; name?: string };

/** Makes an API key for another system. The key is shown once and only its hash is kept. */
export async function createApiKey(_prev: ApiKeyState, formData: FormData): Promise<ApiKeyState> {
  const name = String(formData.get('name') ?? '').trim().toLowerCase().replace(/\s+/g, '-');
  const scopes = ['leads:write', 'leads:read', 'events:read'].filter((s) => formData.get(s) === 'on');
  const centre = String(formData.get('centre_id') ?? '');
  if (!/^[a-z0-9][a-z0-9_-]{1,39}$/.test(name)) return { error: 'Give a short name in small letters, for example website or meta-forms.' };
  if (scopes.length === 0) return { error: 'Tick at least one thing this key may do.' };
  const { data, error } = await createClient().schema('crm').rpc('api_key_create', {
    p_name: name, p_scopes: scopes, p_centre: uuid.test(centre) ? centre : null,
  });
  if (error || !data) return { error: error?.code === '23505' ? 'A key with this name already exists.' : friendly(error?.code, error?.message ?? 'The key could not be made.') };
  revalidatePath('/settings/api-keys');
  return { key: (data as { key: string }).key, name };
}

/** Switches a key off for good. */
export async function revokeApiKey(_prev: { error?: string }, formData: FormData): Promise<{ error?: string }> {
  const id = String(formData.get('id') ?? '');
  if (!uuid.test(id)) return { error: 'Open the page again and try once more.' };
  const { error } = await createClient().schema('crm').rpc('api_key_revoke', { p_id: id });
  if (error) return { error: clean(error.code, error.message) };
  revalidatePath('/settings/api-keys');
  return {};
}

/** Tries a stuck delivery again. */
export async function retryDelivery(formData: FormData): Promise<void> {
  const id = String(formData.get('id') ?? '');
  if (!uuid.test(id)) return;
  const { error } = await createClient().schema('crm').rpc('inbox_retry', { p_inbox: id });
  revalidatePath('/settings/api-keys');
  redirect(`/settings/api-keys?${error ? `problem=${encodeURIComponent(clean(error.code, error.message).slice(0, 200))}` : 'tried=1'}`);
}

/** Takes a stuck delivery off the list after someone has looked at it. The stored body stays. */
export async function setAsideDelivery(_prev: { error?: string }, formData: FormData): Promise<{ error?: string }> {
  const id = String(formData.get('id') ?? '');
  if (!uuid.test(id)) return { error: 'Open the page again and try once more.' };
  const { error } = await createClient().schema('crm').rpc('inbox_set_aside', { p_inbox: id });
  if (error) return { error: clean(error.code, error.message) };
  revalidatePath('/settings/api-keys');
  return {};
}
