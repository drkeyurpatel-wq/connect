'use server';

import { createAnonClient } from '@/lib/supabase/anon';

export type SurveyState = { error?: string; done?: boolean; already?: boolean; reviewUrl?: string | null; values?: { score?: string; comment?: string; tags?: string[] } };

/** A patient's own feedback from a link. No sign-in; the database checks the link and takes one answer. */
export async function sendSurvey(_prev: SurveyState, formData: FormData): Promise<SurveyState> {
  const score = String(formData.get('score') ?? '');
  const tags = formData.getAll('tags').map(String).slice(0, 12);
  const comment = String(formData.get('comment') ?? '').slice(0, 1000);
  const values = { score, comment, tags };
  if (!/^(10|[0-9])$/.test(score)) return { error: 'pick', values };
  const { data, error } = await createAnonClient().schema('crm').rpc('api_patient_survey', { p_token: String(formData.get('token') ?? ''), p_score: Number(score), p_tags: tags, p_comment: comment });
  const res = data as { ok: boolean; error?: string; already?: boolean; review_url?: string | null } | null;
  if (error || !res) return { error: 'Something went wrong. Please try again.', values };
  if (!res.ok) return { error: res.error ?? 'Something went wrong. Please try again.', values };
  return { done: true, already: !!res.already, reviewUrl: res.review_url ?? null };
}
