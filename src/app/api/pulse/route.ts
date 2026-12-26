import { NextResponse, type NextRequest } from 'next/server';
import { createClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The numbers beside the menu, asked for once a minute while a screen is open. */
export async function GET(request: NextRequest) {
  const id = (k: string) => { const v = request.nextUrl.searchParams.get(k); return v && uuid.test(v) ? v : null; };
  const { data, error } = await createClient().schema('crm').rpc('pulse', { p_role: id('role'), p_centre: id('centre') });
  if (error || !data) return NextResponse.json({ error: 'No numbers.' }, { status: 401 });
  return NextResponse.json(data, { headers: { 'cache-control': 'no-store' } });
}
