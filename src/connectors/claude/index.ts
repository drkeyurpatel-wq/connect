import Anthropic from '@anthropic-ai/sdk';
import type { Connector, ConnectorHealth, InboundResult, SendResult } from '../types';

/**
 * The language model (Claude, by Anthropic). It is switched off until ANTHROPIC_API_KEY and ANTHROPIC_MODEL are set; everything that uses it then
 * works by the app's own rules, as before. It only answers what it is asked: it is never given a name, a number or a Health1 ID of a patient (src/lib/ai-mask.ts),
 * and nothing it writes is sent or saved before a person has read it.
 */
export type ClaudeAsk = { system: string; text: string; /** The answer must be JSON of this shape. */ schema?: Record<string, unknown>; /** The most the answer may take, thinking included. */ room: number };
export type ClaudeReply =
  | (Extract<SendResult, { ok: true }> & { text: string; model: string; ms: number; tokensIn: number; tokensOut: number })
  | (Extract<SendResult, { ok: false }> & { ms: number });

export const claudeReady = (): boolean => Boolean(process.env.ANTHROPIC_API_KEY && process.env.ANTHROPIC_MODEL);

let client: Anthropic | null = null;
/** A person is waiting for the answer, so one try may take 15 seconds and there is one more. */
const api = () => (client ??= new Anthropic({ timeout: 15_000, maxRetries: 1 }));

const STOPPED: Record<string, string> = {
  refusal: 'The language model did not want to answer this.', max_tokens: 'The answer was too long and was cut off.', schema_enforcement_failed: 'The language model gave no clear answer.',
};

function why(e: unknown): { retry: boolean; reason: string } {
  if (e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError) return { retry: false, reason: 'The key for the language model is not accepted.' };
  if (e instanceof Anthropic.NotFoundError) return { retry: false, reason: 'The language model named in ANTHROPIC_MODEL does not exist.' };
  if (e instanceof Anthropic.BadRequestError) return { retry: false, reason: 'The language model did not accept the question.' };
  if (e instanceof Anthropic.RateLimitError || e instanceof Anthropic.InternalServerError) return { retry: true, reason: 'The language model is busy. Try again in a minute.' };
  if (e instanceof Anthropic.APIConnectionError) return { retry: true, reason: 'The language model did not answer in time.' };
  return { retry: false, reason: 'The language model could not be asked.' };
}

export const claude = {
  name: 'claude',
  async handleInbound(): Promise<InboundResult> {
    return { ok: false, retry: false, reason: 'The language model only answers. It never sends anything in.' };
  },
  async send(m: ClaudeAsk): Promise<ClaudeReply> {
    const model = process.env.ANTHROPIC_MODEL; const t0 = Date.now();
    if (!claudeReady() || !model) return { ok: false, retry: false, reason: 'The language model is not connected.', ms: 0 };
    try {
      const r = await api().messages.create({
        model, max_tokens: m.room, system: m.system, messages: [{ role: 'user', content: m.text }],
        output_config: { effort: 'low', ...(m.schema ? { format: { type: 'json_schema' as const, schema: m.schema } } : {}) },
      });
      const ms = Date.now() - t0; const text = r.content.flatMap((b) => (b.type === 'text' ? [b.text] : [])).at(-1)?.trim() ?? '';
      if (r.stop_reason !== 'end_turn' || !text) return { ok: false, retry: r.stop_reason === 'schema_enforcement_failed', reason: STOPPED[r.stop_reason ?? ''] ?? 'The language model gave no answer.', ms };
      return { ok: true, providerId: r.id, text, model: r.model, ms, tokensIn: r.usage.input_tokens, tokensOut: r.usage.output_tokens };
    } catch (e) { return { ok: false, ...why(e), ms: Date.now() - t0 }; }
  },
  async healthCheck(): Promise<ConnectorHealth> {
    const checkedAt = new Date().toISOString(); const model = process.env.ANTHROPIC_MODEL;
    if (!process.env.ANTHROPIC_API_KEY || !model) return { ok: false, stub: true, checkedAt, detail: 'Waits for a key. Until then questions and messages work by the app’s own rules.' };
    try { const m = await api().models.retrieve(model); return { ok: true, stub: false, checkedAt, detail: `Connected: ${m.display_name}` }; }
    catch (e) { return { ok: false, stub: false, checkedAt, detail: why(e).reason }; }
  },
} satisfies Connector<never, ClaudeAsk>;
