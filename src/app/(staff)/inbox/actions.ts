'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { createClient } from '@/lib/supabase/server';
import { normaliseMobile } from '@/lib/format';
import { clean } from '@/lib/plain-error';

export type ChatState = { error?: string; notice?: string; stamp?: number };

const uuid = z.string().uuid();

function plain(code: string | undefined, message: string): string {
  if (code === '42501') return 'You are not allowed to do this for that centre.';
  return clean(code, message);
}

function refresh(id: string) {
  revalidatePath(`/inbox/${id}`); revalidatePath('/inbox'); revalidatePath('/');
}

/** Sends a typed reply or an approved template. Which button was pressed decides. */
export async function sendReply(_prev: ChatState, formData: FormData): Promise<ChatState> {
  const parsed = z.object({ id: uuid, body: z.string().max(4000).optional(), template: z.string().max(60).optional(), kind: z.enum(['text', 'template', 'note']) })
    .safeParse({ id: formData.get('conversation_id'), body: formData.get('body') ?? undefined, template: formData.get('template_code') ?? undefined, kind: formData.get('kind') });
  if (!parsed.success) return { error: 'Type a message first.' };
  const crm = createClient().schema('crm');
  const { id, body, template, kind } = parsed.data;
  if (kind === 'template' && !template) return { error: 'Pick a template from the list.' };
  const { error } = kind === 'note'
    ? await crm.rpc('whatsapp_note', { p_conversation: id, p_body: body ?? '' })
    : await crm.rpc('whatsapp_reply', { p_conversation: id, p_body: kind === 'text' ? body ?? '' : null, p_template_code: kind === 'template' ? template : null });
  if (error) return { error: plain(error.code, error.message) };
  refresh(id);
  return { notice: kind === 'note' ? 'Note saved.' : 'Message added. It goes out when WhatsApp is connected.', stamp: Date.now() };
}

/** Takes the chat, gives it to someone, or puts it back for anyone. */
export async function assignChat(_prev: ChatState, formData: FormData): Promise<ChatState> {
  const id = uuid.safeParse(formData.get('conversation_id'));
  const staff = String(formData.get('staff_id') ?? '');
  if (!id.success || (staff !== '' && !uuid.safeParse(staff).success)) return { error: 'Pick a staff member.' };
  const { error } = await createClient().schema('crm').rpc('conversation_assign', { p_conversation: id.data, p_staff: staff || null });
  if (error) return { error: plain(error.code, error.message) };
  refresh(id.data);
  return { notice: staff ? 'Chat owner changed.' : 'Chat put back for anyone to take.' };
}

/** Closes a chat that needs nothing more, or opens it again. */
export async function setChatStatus(_prev: ChatState, formData: FormData): Promise<ChatState> {
  const parsed = z.object({ id: uuid, status: z.enum(['open', 'closed']) }).safeParse({ id: formData.get('conversation_id'), status: formData.get('status') });
  if (!parsed.success) return { error: 'Chat not found.' };
  const { error } = await createClient().schema('crm').rpc('conversation_set_status', { p_conversation: parsed.data.id, p_status: parsed.data.status });
  if (error) return { error: plain(error.code, error.message) };
  refresh(parsed.data.id);
  return { notice: parsed.data.status === 'closed' ? 'Chat closed.' : 'Chat opened again.' };
}

/** Admins only: a made-up incoming message, to practise on before WhatsApp is connected. */
export async function practiceMessage(_prev: ChatState, formData: FormData): Promise<ChatState> {
  const parsed = z.object({ mobile: z.string().trim().min(5).max(20), name: z.string().trim().min(2).max(80), text: z.string().trim().min(1).max(1000) })
    .safeParse({ mobile: formData.get('mobile'), name: formData.get('name'), text: formData.get('text') });
  if (!parsed.success) return { error: 'Enter a name, a mobile number and the message.' };
  const mobile = normaliseMobile(parsed.data.mobile);
  if (!mobile) return { error: 'That mobile number does not look right. Enter all 10 digits.' };
  const { error } = await createClient().schema('crm').rpc('whatsapp_practice_inbound', { p_mobile: mobile, p_name: parsed.data.name, p_text: parsed.data.text });
  if (error) return { error: plain(error.code, error.message) };
  revalidatePath('/inbox'); revalidatePath('/');
  return { notice: 'Practice message received. Open WhatsApp in the menu to see it.', stamp: Date.now() };
}
