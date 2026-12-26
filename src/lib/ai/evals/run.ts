import { callAnthropic, parseJson } from '../anthropic';
import { getPrompt } from '../prompts';
import { assertExpectations } from './assertions';
import { listEvalFiles, loadEvalFile } from './load';
import type { CaseReport, FileReport } from './types';

export interface RunOptions {
  dryRun?: boolean;
  promptCode?: string;
}

/**
 * Run every eval file under prompts/evals. Returns a report per prompt +
 * aggregate totals. In dry-run mode (or when ANTHROPIC_API_KEY is missing),
 * skips network calls and reports status "skipped".
 */
export async function runEvals(opts: RunOptions = {}): Promise<{
  files: FileReport[];
  aggregate: { passed: number; failed: number; skipped: number; errored: number };
}> {
  const paths = await listEvalFiles();
  const dryRun = opts.dryRun || !process.env.ANTHROPIC_API_KEY;
  const files: FileReport[] = [];
  const aggregate = { passed: 0, failed: 0, skipped: 0, errored: 0 };

  for (const p of paths) {
    const file = await loadEvalFile(p);
    if (opts.promptCode && file.prompt_code !== opts.promptCode) continue;

    const cases: CaseReport[] = [];
    for (const kase of file.cases) {
      if (dryRun) {
        cases.push({ name: kase.name, status: 'skipped', reason: 'dry_run' });
        aggregate.skipped++;
        continue;
      }
      try {
        const prompt = getPrompt(file.prompt_code, file.prompt_version);
        const userText = prompt.user(kase.vars);
        const resp = await callAnthropic({
          purpose: `eval:${prompt.purpose}`,
          promptCode: prompt.code,
          promptVersion: prompt.version,
          model: prompt.model,
          system: prompt.system,
          user: userText,
          maxTokens: 800,
          temperature: 0,
        });
        if (!resp.ok || !resp.text) {
          cases.push({
            name: kase.name,
            status: 'error',
            reason: resp.reason ?? 'llm_failed',
            latency_ms: resp.latencyMs,
          });
          aggregate.errored++;
          continue;
        }
        const parsed = parseJson<Record<string, unknown>>(resp.text);
        const assertion = assertExpectations(parsed, kase.expect);
        if (assertion.ok) {
          cases.push({
            name: kase.name,
            status: 'passed',
            latency_ms: resp.latencyMs,
            cost_inr: resp.costInr,
          });
          aggregate.passed++;
        } else {
          cases.push({
            name: kase.name,
            status: 'failed',
            failures: assertion.failures,
            latency_ms: resp.latencyMs,
            cost_inr: resp.costInr,
          });
          aggregate.failed++;
        }
      } catch (err) {
        cases.push({
          name: kase.name,
          status: 'error',
          reason: err instanceof Error ? err.message : 'unknown',
        });
        aggregate.errored++;
      }
    }

    files.push({
      prompt_code: file.prompt_code,
      prompt_version: file.prompt_version,
      cases,
      summary: {
        passed: cases.filter((c) => c.status === 'passed').length,
        failed: cases.filter((c) => c.status === 'failed').length,
        skipped: cases.filter((c) => c.status === 'skipped').length,
        errored: cases.filter((c) => c.status === 'error').length,
      },
    });
  }

  return { files, aggregate };
}
