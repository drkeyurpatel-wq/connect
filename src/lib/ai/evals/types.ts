export interface EvalExpect {
  json_shape?: string[];
  topic_eq?: string;
  topic_in?: string[];
  severity_in?: string[];
  urgency_in?: string[];
  owner_in?: string[];
  sentiment_min?: number;
  sentiment_max?: number;
  confidence_min?: number;
  rationale_mentions_any?: string[];
  variants_min?: number;
  variants_max_length?: number;
  banned_phrases?: string[];
  json_has?: string;
  either?: EvalExpect[];
}

export interface EvalCase {
  name: string;
  vars: Record<string, unknown>;
  expect: EvalExpect;
}

export interface EvalFile {
  prompt_code: string;
  prompt_version: number;
  cases: EvalCase[];
}

export interface AssertionResult {
  ok: boolean;
  failures: string[];
}

export interface CaseReport {
  name: string;
  status: 'passed' | 'failed' | 'skipped' | 'error';
  reason?: string;
  failures?: string[];
  latency_ms?: number;
  cost_inr?: number;
}

export interface FileReport {
  prompt_code: string;
  prompt_version: number;
  cases: CaseReport[];
  summary: { passed: number; failed: number; skipped: number; errored: number };
}
