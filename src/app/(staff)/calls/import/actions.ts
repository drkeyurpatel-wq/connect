'use server';

import { createHash } from 'node:crypto';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { createClient } from '@/lib/supabase/server';
import { readCallSheet } from '@/modules/acquire/call-import';
import { clean } from '@/lib/plain-error';

export type CallImportState = { error?: string };

/** Reads an uploaded call log and hands it to the database in chunks, oldest call first. */
export async function uploadCalls(_prev: CallImportState, formData: FormData): Promise<CallImportState> {
  const centre = z.string().uuid().safeParse(formData.get('centre_id'));
  const file = formData.get('file');
  if (!centre.success) return { error: 'Pick the hospital.' };
  if (!(file instanceof File) || file.size === 0) return { error: 'Choose the file to upload.' };
  if (file.size > 3_500_000) return { error: 'The file is too big. Upload one day at a time.' };
  if (!/\.csv$/i.test(file.name)) return { error: 'Upload a CSV file. In Excel, use Save As and pick "CSV UTF-8".' };
  const text = Buffer.from(await file.arrayBuffer()).toString('utf8');
  const read = readCallSheet(text);
  if (!read.ok) return { error: read.reason };
  if (read.rows.length === 0) return { error: `No row could be used. First problem: row ${read.problems[0]?.row ?? '?'}, ${read.problems[0]?.why ?? 'unknown'}.` };

  const crm = createClient().schema('crm');
  const { data: batch, error } = await crm.rpc('call_import_start', {
    p: { centre_id: centre.data, file_name: file.name, rows_total: read.rows.length, file_hash: createHash('sha256').update(text).digest('hex'), is_training: formData.get('is_training') === 'on' },
  });
  if (error || !batch) return { error: error?.code === '42501' ? 'You are not allowed to upload the call log for this hospital.' : error ? clean(error.code, error.message) : 'The upload could not be started.' };
  for (let i = 0; i < read.rows.length; i += 250) {
    const { error: chunkError } = await crm.rpc('call_import', { p_batch: batch as string, p_rows: read.rows.slice(i, i + 250) });
    if (chunkError) return { error: `The upload stopped part-way: ${chunkError.message}. Calls before that are saved; upload the same file again to carry on.` };
  }
  revalidatePath('/calls'); revalidatePath('/leads'); revalidatePath('/');
  const skipped = read.problems.slice(0, 50).map((p) => `${p.row}:${p.why}`).join('|');
  redirect(`/calls/import/${batch as string}?skipped=${read.problems.length}${skipped ? `&first=${encodeURIComponent(skipped)}` : ''}`);
}
