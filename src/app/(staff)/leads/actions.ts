'use server';

import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { createClient } from '@/lib/supabase/server';
import { normaliseMobile } from '@/lib/format';
import { clean } from '@/lib/plain-error';

export type LeadState = { error?: string; values?: Record<string, string>; notice?: string };

const uuid = z.string().uuid();
const optUuid = z.string().uuid().optional().or(z.literal(''));

function plain(code: string | undefined, message: string): string {
  if (code === '42501') return 'You are not allowed to do this for that centre.';
  if (code === '23514') return 'Something is missing or not allowed. Check each box and try again.';
  return clean(code, message);
}

const addSchema = z.object({
  full_name: z.string().trim().min(2).max(120),
  mobile: z.string().trim().min(1),
  centre_id: uuid,
  source_code: z.string().trim().min(2).max(40),
  speciality_id: optUuid,
  concern: z.string().trim().max(300).optional(),
  concern_type: z.enum(['surgical', 'medical', 'health_check', 'other']).optional().or(z.literal('')),
  payer_type: z.enum(['cash', 'insurance', 'corporate', 'pmjay', 'other_scheme']).optional().or(z.literal('')),
  language: z.enum(['en', 'gu', 'hi']).optional().or(z.literal('')),
  city: z.string().trim().max(80).optional(),
});

/** Adds an enquiry by hand. A known person with an open lead gets the enquiry added to that lead. */
export async function addLead(_prev: LeadState, formData: FormData): Promise<LeadState> {
  const keys = ['full_name', 'mobile', 'centre_id', 'source_code', 'speciality_id', 'concern', 'concern_type', 'payer_type', 'language', 'city'];
  const values = Object.fromEntries(keys.map((k) => [k, String(formData.get(k) ?? '')]));
  const parsed = addSchema.safeParse(values);
  if (!parsed.success) return { error: 'Enter the name, mobile number, centre and where the enquiry came from.', values };
  const mobile = normaliseMobile(parsed.data.mobile);
  if (!mobile) return { error: 'That mobile number does not look right. Enter all 10 digits.', values };

  const { data, error } = await createClient().schema('crm').rpc('lead_add', {
    p: { ...parsed.data, mobile, kind: parsed.data.source_code === 'WALK_IN' ? 'walk_in' : parsed.data.source_code === 'INBOUND_CALL' ? 'call' : 'manual', entry_point: 'manual' },
  });
  if (error) return { error: plain(error.code, error.message), values };
  const result = data as { lead_id: string; is_repeat_enquiry: boolean };
  revalidatePath('/leads'); revalidatePath('/work'); revalidatePath('/');
  // The person is on the phone: go on to the call page of this enquiry, to book or to fix the next call.
  const { data: task } = await createClient().schema('crm').from('task').select('id').eq('subject_id', result.lead_id).eq('status', 'open').is('deleted_at', null).order('due_at').limit(1).maybeSingle();
  redirect(task ? `/do/${(task as { id: string }).id}` : `/leads/${result.lead_id}`);
}

const say = (v: FormDataEntryValue | null) => (typeof v === 'string' && v.trim() ? v.trim() : null);

/** A change to an enquiry outside a call: a call written down, the next call fixed, the enquiry closed, or given to somebody else. */
export async function changeLead(_prev: LeadState, formData: FormData): Promise<LeadState> {
  const p = z.object({ id: uuid, what: z.enum(['call', 'later', 'no', 'give']), note: z.string().max(500).nullable() }).safeParse({ id: formData.get('lead_id'), what: formData.get('what'), note: say(formData.get('note')) });
  if (!p.success) return { error: 'Pick what to do with the enquiry.' };
  const { id, what, note } = p.data; const crm = createClient().schema('crm');
  let error: { code?: string; message: string } | null = null;
  if (what === 'call') {
    const outcome = z.enum(['spoke', 'no_answer', 'busy', 'switched_off']).safeParse(formData.get('outcome'));
    if (!outcome.success) return { error: 'Pick what happened on the call.' };
    ({ error } = await crm.rpc('lead_log_call', { p_lead: id, p_outcome: outcome.data, p_note: note }));
  } else if (what === 'later') {
    const at = z.string().datetime({ offset: true }).safeParse(formData.get('at'));
    if (!at.success) return { error: 'Pick when to call again.' };
    ({ error } = await crm.rpc('lead_set_callback', { p_lead: id, p_at: at.data, p_note: note }));
  } else if (what === 'no') {
    const reason = say(formData.get('reason'));
    if (!reason) return { error: 'Pick why.' };
    ({ error } = await crm.rpc('lead_close', { p_lead: id, p_reason_code: reason, p_note: note, p_deferred_until: say(formData.get('on')) }));
  } else {
    const staff = uuid.safeParse(formData.get('staff_id'));
    if (!staff.success) return { error: 'Pick who takes the enquiry.' };
    ({ error } = await crm.rpc('lead_assign', { p_lead: id, p_staff: staff.data }));
  }
  if (error) return { error: plain(error.code, error.message) };
  revalidatePath(`/leads/${id}`); revalidatePath('/leads'); revalidatePath('/work'); revalidatePath('/');
  return { notice: 'Saved.' };
}

/** Gives the lead to a staff member, or takes it for oneself. */
export async function assignLead(_prev: LeadState, formData: FormData): Promise<LeadState> {
  const parsed = z.object({ lead: uuid, staff: uuid }).safeParse({ lead: formData.get('lead_id'), staff: formData.get('staff_id') });
  if (!parsed.success) return { error: 'Pick who should own this lead.' };
  const { error } = await createClient().schema('crm').rpc('lead_assign', { p_lead: parsed.data.lead, p_staff: parsed.data.staff });
  if (error) return { error: plain(error.code, error.message) };
  revalidatePath(`/leads/${parsed.data.lead}`); revalidatePath('/leads'); revalidatePath('/');
  return { notice: 'Owner changed.' };
}
