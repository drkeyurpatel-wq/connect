'use server';

import { createHash } from 'node:crypto';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { createClient } from '@/lib/supabase/server';
import { readLeadSheet } from '@/modules/acquire/lead-import';
import { clean } from '@/lib/plain-error';

export type ImportState = { error?: string };

/** Reads an uploaded CSV of leads and hands it to the database in chunks. The database decides who is new. */
export async function uploadLeads(_prev: ImportState, formData: FormData): Promise<ImportState> {
  const parsed = z.object({ centre: z.string().uuid(), source: z.string().trim().min(2).max(40) })
    .safeParse({ centre: formData.get('centre_id'), source: formData.get('source_code') });
  const file = formData.get('file');
  if (!parsed.success) return { error: 'Pick the hospital and where these enquiries came from.' };
  if (!(file instanceof File) || file.size === 0) return { error: 'Choose the file to upload.' };
  if (file.size > 3_000_000) return { error: 'The file is too big. Split it into parts of up to 5,000 people.' };
  if (!/\.csv$/i.test(file.name)) return { error: 'Upload a CSV file. In Excel, use Save As and pick "CSV UTF-8".' };
  const text = Buffer.from(await file.arrayBuffer()).toString('utf8');
  const read = readLeadSheet(text);
  if (!read.ok) return { error: read.reason };
  if (read.rows.length === 0) return { error: `No row could be used. First problem: row ${read.problems[0]?.row ?? '?'}, ${read.problems[0]?.why ?? 'unknown'}.` };

  const crm = createClient().schema('crm');
  const { data: batch, error } = await crm.rpc('lead_import_start', {
    p: {
      centre_id: parsed.data.centre, source_code: parsed.data.source, file_name: file.name, rows_total: read.rows.length,
      file_hash: createHash('sha256').update(text).digest('hex'),
      is_old_data: formData.get('is_old_data') === 'on', is_training: formData.get('is_training') === 'on',
    },
  });
  if (error || !batch) return { error: error?.code === '42501' ? 'You are not allowed to upload enquiries for this hospital.' : error ? clean(error.code, error.message) : 'The upload could not be started.' };
  for (let i = 0; i < read.rows.length; i += 250) {
    const { error: chunkError } = await crm.rpc('lead_import', { p_batch: batch as string, p_rows: read.rows.slice(i, i + 250) });
    if (chunkError) return { error: `The upload stopped at row ${read.rows[i].row_no}: ${chunkError.message}. Rows before it are saved; upload the same file again to carry on.` };
  }
  revalidatePath('/leads');
  const skipped = read.problems.slice(0, 50).map((p) => `${p.row}:${p.why}`).join('|');
  redirect(`/leads/import/${batch as string}?skipped=${read.problems.length}${skipped ? `&first=${encodeURIComponent(skipped)}` : ''}`);
}
