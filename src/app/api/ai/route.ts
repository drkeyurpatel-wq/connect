import { NextResponse, type NextRequest } from 'next/server';
import { createClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

/** The prepared steps, for one agent or all, a page at a time. */
export async function GET(request: NextRequest) {
  const q = request.nextUrl.searchParams; const p: Record<string, string> = {};
  for (const k of ['centre', 'agent', 'rule', 'page']) { const v = q.get(k); if (v && v.length <= 40) p[k] = v; }
  const { data, error } = await createClient().schema('crm').rpc('ai_desk', { p });
  if (error || !data) return NextResponse.json({ error: 'The AI desk could not be loaded.' }, { status: 500 });
  return NextResponse.json(data, { headers: { 'cache-control': 'no-store' } });
}
