'use server';

import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { readPackageSheet } from '@/modules/convert/package-sheet';
import { clean } from '@/lib/plain-error';

export type PriceImportState = { error?: string; done?: { rows: number; procedures_added: number; prices_added: number; prices_updated: number; problems: { row: number; why: string }[] } };

/** Reads a price sheet and hands the rows to the database, which adds new procedures and prices and updates the ones it has. */
export async function uploadPrices(_prev: PriceImportState, formData: FormData): Promise<PriceImportState> {
  const file = formData.get('file');
  if (!(file instanceof File) || file.size === 0) return { error: 'Choose the file to upload.' };
  if (file.size > 2_000_000) return { error: 'The file is too big. Split it into parts of up to 2,000 rows.' };
  if (!/\.csv$/i.test(file.name)) return { error: 'Upload a CSV file. In Excel, use Save As and pick "CSV UTF-8".' };
  const read = readPackageSheet(Buffer.from(await file.arrayBuffer()).toString('utf8'));
  if (!read.ok) return { error: read.reason };
  if (read.rows.length > 2000) return { error: 'Up to 2,000 rows at a time. Split the sheet.' };
  if (read.rows.length === 0) return { error: `No row could be used. First problem: row ${read.problems[0]?.row}, ${read.problems[0]?.why}.` };
  const { data, error } = await createClient().schema('crm').rpc('package_import', { p_rows: read.rows });
  if (error || !data) return { error: error ? clean(error.code, error.message) : 'The prices could not be saved.' };
  const d = data as NonNullable<PriceImportState['done']>;
  revalidatePath('/packages');
  return { done: { ...d, problems: [...read.problems, ...(d.problems ?? [])].sort((a, b) => a.row - b.row) } };
}
