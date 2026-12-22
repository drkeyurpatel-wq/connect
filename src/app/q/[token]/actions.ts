'use server';

import { createAnonClient } from '@/lib/supabase/anon';

export type AnswerState = { done?: boolean; concern?: boolean; error?: 'incomplete' | 'answered' | 'link' | 'failed' };

/** Saves the patient's answers. The database checks the link, scores the answers and closes the follow-up. */
export async function submitAnswers(token: string, answers: Record<string, number | boolean>, note: string, callBack: boolean): Promise<AnswerState> {
  if (!/^[0-9a-f]{36}$/.test(token)) return { error: 'link' };
  const clean: Record<string, number | boolean> = {};
  for (const [k, v] of Object.entries(answers)) {
    if (/^[a-z0-9_]{1,40}$/.test(k) && (typeof v === 'boolean' || (Number.isInteger(v) && v >= 0 && v <= 10))) clean[k] = v;
  }
  const { data, error } = await createAnonClient().schema('crm').rpc('api_outcome_submit', {
    p_token: token, p_answers: clean, p_note: note.trim().slice(0, 500) || null, p_call_back: callBack,
  });
  if (error || !data) return { error: 'failed' };
  const r = data as { ok: boolean; reason?: AnswerState['error']; concern?: boolean };
  return r.ok ? { done: true, concern: r.concern } : { error: r.reason ?? 'failed' };
}
