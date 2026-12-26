import { claude, claudeReady, type ClaudeAsk } from '@/connectors/claude';
import { createClient } from '@/lib/supabase/server';

/** Asks the language model on behalf of the person who is signed in. The text is written down before it leaves, and the answer when it comes. */
export type Used<T> = { value: T } | { why: string };
export const modelOn = claudeReady;
const LIMIT = Number(process.env.AI_CALLS_A_DAY) || 200;

export async function askModel<T>(use: 'ask' | 'draft', how: string | null, centre: string | null, ask: ClaudeAsk, read: (text: string) => { value: T; clear: boolean } | null): Promise<Used<T>> {
  const db = createClient().schema('crm');
  const { data, error } = await db.rpc('ai_call_begin', { p_use: use, p_how: how, p_sent: ask.text, p_centre: centre, p_limit: LIMIT }); const b = data as { id?: string; refuse?: string } | null;
  if (error || !b) return { why: 'The language model cannot be asked just now.' }; if (!b.id) return { why: b.refuse ?? 'The language model cannot be asked just now.' };
  const end = (p: Record<string, unknown>) => db.rpc('ai_call_end', { p_id: b.id, p });
  const r = await claude.send(ask);
  if (!r.ok) { await end({ outcome: 'failed', note: r.reason, ms: r.ms }); return { why: r.reason }; }
  const got = read(r.text); const log = { answer: r.text, model: r.model, ms: r.ms, tokens_in: r.tokensIn, tokens_out: r.tokensOut };
  await end({ ...log, outcome: !got ? 'thrown_away' : got.clear ? 'answered' : 'unclear' });
  return got && got.clear ? { value: got.value } : { why: '' };
}
