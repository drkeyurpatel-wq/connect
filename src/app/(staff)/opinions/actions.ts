'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { createClient } from '@/lib/supabase/server';
import { clean } from '@/lib/plain-error';

export type OpinionState = { error?: string; saved?: string };
const uuid = z.string().uuid();
const plain = (code: string | undefined, message: string) => (code === '42501' ? 'Your role cannot do this here.' : clean(code, message));

/** Takes a new second-opinion request. With a doctor picked it goes straight to them; otherwise the coordinator gives it to one. */
export async function addOpinion(_prev: OpinionState, f: FormData): Promise<OpinionState> {
  const p = z.object({ person_id: uuid, centre_id: uuid, consultant_id: uuid.or(z.literal('')), speciality_id: uuid.or(z.literal('')),
    source: z.string().max(20), question: z.string().trim().min(10).max(2000), current_advice: z.string().max(1000) })
    .safeParse(Object.fromEntries(['person_id', 'centre_id', 'consultant_id', 'speciality_id', 'source', 'question', 'current_advice'].map((k) => [k, String(f.get(k) ?? '')])));
  if (!p.success) return { error: 'Write the patient’s question in a sentence or two.' };
  const { data, error } = await createClient().schema('crm').rpc('second_opinion_add', { p: p.data });
  if (error || !data) return { error: plain(error?.code, error?.message ?? 'Could not save.') };
  revalidatePath('/opinions');
  redirect(`/opinions/${data as string}`);
}
