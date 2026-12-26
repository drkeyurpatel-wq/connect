import { NextResponse, type NextRequest } from 'next/server';
import { verifyCron } from '@/lib/ai/cron-auth';
import { runEvals } from '@/lib/ai/evals/run';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 300;

/**
 * Authenticated eval runner. Same bearer as the crons (CRON_SECRET).
 * GET /api/dev/eval-prompts?dry=1          → skip LLM calls, report scaffolding only
 * GET /api/dev/eval-prompts?prompt=...     → filter to one prompt_code
 */
export async function GET(req: NextRequest) {
  if (!verifyCron(req)) return NextResponse.json({ error: 'forbidden' }, { status: 403 });
  const { searchParams } = new URL(req.url);
  const dryRun = searchParams.get('dry') === '1';
  const promptCode = searchParams.get('prompt') ?? undefined;
  try {
    const report = await runEvals({ dryRun, promptCode });
    return NextResponse.json({ ok: true, ...report });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : 'unknown' },
      { status: 500 },
    );
  }
}
