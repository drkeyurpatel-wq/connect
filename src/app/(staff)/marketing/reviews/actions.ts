'use server';

import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { createClient } from '@/lib/supabase/server';

export type ReviewState = { error?: string; saved?: boolean; values?: Record<string, string> };
const uuid = z.string().uuid();

function plain(code: string | undefined, message: string): string {
  return code === '42501' ? 'You are not allowed to do this for that hospital.' : message;
}

/** Adds a public review by hand, until Google Business Profile is connected. Three stars or fewer makes a task to reply. */
export async function addReview(_prev: ReviewState, formData: FormData): Promise<ReviewState> {
  const keys = ['centre_id', 'consultant_id', 'platform', 'rating', 'reviewed_on', 'reviewer_name', 'review_text', 'review_url'];
  const values = Object.fromEntries(keys.map((k) => [k, String(formData.get(k) ?? '')]));
  const parsed = z.object({
    centre_id: uuid, consultant_id: uuid.or(z.literal('')), platform: z.enum(['google', 'practo', 'justdial', 'facebook', 'other']),
    rating: z.coerce.number().int().min(1).max(5), reviewed_on: z.string().regex(/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/),
  }).safeParse(values);
  if (!parsed.success) return { error: 'Pick the stars, the hospital and the day of the review.', values };
  const url = values.review_url.trim();
  if (url && !/^https:\/\/\S+$/.test(url)) return { error: 'The link must start with https://', values };
  const { data, error } = await createClient().schema('crm').rpc('review_add', { p: { ...parsed.data, reviewer_name: values.reviewer_name, review_text: values.review_text, review_url: url } });
  if (error) return { error: plain(error.code, error.message), values };
  revalidatePath('/marketing/reviews'); revalidatePath('/');
  redirect(`/marketing/reviews/${data as string}`);
}

/** Records the reply that was posted on the platform. Closes the task for a low review. */
export async function recordReply(_prev: ReviewState, formData: FormData): Promise<ReviewState> {
  const id = uuid.safeParse(formData.get('id'));
  const text = String(formData.get('reply_text') ?? '');
  if (!id.success) return { error: 'Open the review again and retry.' };
  const { error } = await createClient().schema('crm').rpc('review_reply', { p_review: id.data, p_text: text });
  if (error) return { error: plain(error.code, error.message), values: { reply_text: text } };
  revalidatePath('/marketing/reviews'); revalidatePath(`/marketing/reviews/${id.data}`); revalidatePath('/');
  return { saved: true };
}
