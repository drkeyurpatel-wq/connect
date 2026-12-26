'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { createClient } from '@/lib/supabase/server';
import { DOCUMENT_KINDS, safeFileName } from '@/lib/documents';
import { siteOrigin } from '@/lib/site';

const uuid = z.string().uuid();
function plain(code: string | undefined, message: string): string {
  return code === '42501' ? 'Your role cannot do this for that centre.' : message;
}

export type DocSlot = { ok: true; path: string; token: string } | { ok: false; error: string };

/** Gives the browser a one-time place to put one document. The file itself never passes through this server. */
export async function documentSlot(personId: string, centreId: string, fileName: string): Promise<DocSlot> {
  if (!uuid.safeParse(personId).success || !uuid.safeParse(centreId).success) return { ok: false, error: 'Patient not found.' };
  const path = `${centreId}/${personId}/${crypto.randomUUID().slice(0, 8)}-${safeFileName(fileName)}`;
  const { data, error } = await createClient().storage.from('patient-documents').createSignedUploadUrl(path);
  if (error || !data) return { ok: false, error: 'This document cannot be added. Your role may not allow it at this centre.' };
  return { ok: true, path, token: data.token };
}

export type DocState = { error?: string; saved?: boolean };

/** Ties an uploaded file to the patient's record, with its name and kind. */
export async function addDocument(personId: string, input: { path: string; kind: string; title: string; shared: boolean }): Promise<DocState> {
  const parsed = z.object({
    path: z.string().min(10).max(300), kind: z.enum(DOCUMENT_KINDS.map(([k]) => k) as [string, ...string[]]),
    title: z.string().trim().min(2, 'Give the document a name.').max(160), shared: z.boolean(),
  }).safeParse(input);
  if (!uuid.safeParse(personId).success) return { error: 'Patient not found.' };
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? 'Check the details.' };
  const { error } = await createClient().schema('crm').rpc('document_add', {
    p: { kind: parsed.data.kind, title: parsed.data.title, file_path: parsed.data.path, shared: parsed.data.shared },
  });
  if (error) return { error: plain(error.code, error.message) };
  revalidatePath(`/people/${personId}`);
  return { saved: true };
}

/** Shows a document to the patient, hides it, or takes it off the record. */
export async function changeDocument(_prev: { error?: string }, formData: FormData): Promise<{ error?: string }> {
  const id = uuid.safeParse(formData.get('document'));
  const person = uuid.safeParse(formData.get('person'));
  const step = z.enum(['share', 'unshare', 'remove']).safeParse(formData.get('step'));
  if (!id.success || !person.success || !step.success) return { error: 'Open the page again and try once more.' };
  const { error } = await createClient().schema('crm').rpc('document_update', { p_id: id.data, p_action: step.data });
  if (error) return { error: plain(error.code, error.message) };
  revalidatePath(`/people/${person.data}`);
  return {};
}

export type DocLinkState = { error?: string; url?: string; qr?: string; stopped?: boolean };

/** Makes the patient's documents link (shown once, with a QR code), or stops it. */
export async function makeDocumentLink(_prev: DocLinkState, formData: FormData): Promise<DocLinkState> {
  const person = uuid.safeParse(formData.get('person'));
  if (!person.success) return { error: 'Open the patient again and retry.' };
  const crm = createClient().schema('crm');
  if (formData.get('stop') === 'yes') {
    const { error } = await crm.rpc('document_link_revoke', { p_person: person.data });
    if (error) return { error: plain(error.code, error.message) };
    revalidatePath(`/people/${person.data}`);
    return { stopped: true };
  }
  const { data, error } = await crm.rpc('document_link_issue', { p_person: person.data });
  if (error || !data) return { error: plain(error?.code, error?.message ?? 'Could not make the link.') };
  const url = `${siteOrigin()}/d/${data as string}`;
  const QRCode = (await import('qrcode')).default;
  const qr = await QRCode.toString(url, { type: 'svg', margin: 2, width: 260, errorCorrectionLevel: 'M' });
  revalidatePath(`/people/${person.data}`);
  return { url, qr };
}
