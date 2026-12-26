import type { AssertionResult, EvalExpect } from './types';

/**
 * Pure assertion engine. Takes a parsed JSON response and an expectation
 * definition; reports every unmet expectation. No network, no side effects —
 * safe to unit test directly.
 */
export function assertExpectations(
  parsed: Record<string, unknown> | null,
  expect: EvalExpect,
): AssertionResult {
  const failures: string[] = [];

  if (expect.either) {
    const anyOk = expect.either.some((branch) => assertExpectations(parsed, branch).ok);
    if (!anyOk) failures.push('no either-branch passed');
    return { ok: failures.length === 0, failures };
  }

  if (!parsed) {
    failures.push('response was not valid JSON');
    return { ok: false, failures };
  }

  if (expect.json_has && !(expect.json_has in parsed)) {
    failures.push(`json missing key: ${expect.json_has}`);
  }

  if (expect.json_shape) {
    for (const k of expect.json_shape) {
      if (!(k in parsed)) failures.push(`json shape missing key: ${k}`);
    }
  }

  if (expect.topic_eq && parsed.topic !== expect.topic_eq) {
    failures.push(`topic was ${JSON.stringify(parsed.topic)}, expected ${expect.topic_eq}`);
  }
  if (expect.topic_in && !expect.topic_in.includes(String(parsed.topic))) {
    failures.push(`topic ${JSON.stringify(parsed.topic)} not in ${JSON.stringify(expect.topic_in)}`);
  }
  if (expect.severity_in && !expect.severity_in.includes(String(parsed.severity))) {
    failures.push(`severity ${JSON.stringify(parsed.severity)} not in ${JSON.stringify(expect.severity_in)}`);
  }
  if (expect.urgency_in && !expect.urgency_in.includes(String(parsed.urgency))) {
    failures.push(`urgency ${JSON.stringify(parsed.urgency)} not in ${JSON.stringify(expect.urgency_in)}`);
  }
  if (expect.owner_in && !expect.owner_in.includes(String(parsed.suggested_owner))) {
    failures.push(`owner ${JSON.stringify(parsed.suggested_owner)} not in ${JSON.stringify(expect.owner_in)}`);
  }

  const sentiment = asNumber(parsed.sentiment);
  if (expect.sentiment_min != null && (sentiment == null || sentiment < expect.sentiment_min)) {
    failures.push(`sentiment ${sentiment} < ${expect.sentiment_min}`);
  }
  if (expect.sentiment_max != null && (sentiment == null || sentiment > expect.sentiment_max)) {
    failures.push(`sentiment ${sentiment} > ${expect.sentiment_max}`);
  }

  const confidence = asNumber(parsed.confidence);
  if (expect.confidence_min != null && (confidence == null || confidence < expect.confidence_min)) {
    failures.push(`confidence ${confidence} < ${expect.confidence_min}`);
  }

  if (expect.rationale_mentions_any) {
    const r = String(parsed.rationale ?? '').toLowerCase();
    const hit = expect.rationale_mentions_any.some((needle) => r.includes(needle.toLowerCase()));
    if (!hit) failures.push(`rationale didn't mention any of ${JSON.stringify(expect.rationale_mentions_any)}`);
  }

  const variants = Array.isArray(parsed.variants) ? (parsed.variants as Record<string, unknown>[]) : [];
  if (expect.variants_min != null && variants.length < expect.variants_min) {
    failures.push(`got ${variants.length} variants, want >= ${expect.variants_min}`);
  }
  if (expect.variants_max_length != null) {
    for (const [i, v] of variants.entries()) {
      const text = String(v.text ?? '');
      if (text.length > expect.variants_max_length) {
        failures.push(`variant[${i}] length ${text.length} > ${expect.variants_max_length}`);
      }
    }
  }

  if (expect.banned_phrases) {
    const corpus = [
      String(parsed.rationale ?? ''),
      ...variants.map((v) => String(v.text ?? '')),
    ]
      .join(' ')
      .toLowerCase();
    for (const phrase of expect.banned_phrases) {
      if (corpus.includes(phrase.toLowerCase())) {
        failures.push(`banned phrase found: ${phrase}`);
      }
    }
  }

  return { ok: failures.length === 0, failures };
}

function asNumber(v: unknown): number | null {
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  if (typeof v === 'string' && v.trim() !== '' && !Number.isNaN(Number(v))) return Number(v);
  return null;
}
