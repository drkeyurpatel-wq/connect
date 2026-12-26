import { NextResponse, type NextRequest } from 'next/server';
import { createClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** One patient of a list, for the panel beside it. */
export async function GET(request: NextRequest) {
  const [kind, id] = (request.nextUrl.searchParams.get('id') ?? '').split(':');
  if (!kind || !/^[a-z_]{2,20}$/.test(kind) || !uuid.test(id ?? '')) return NextResponse.json({ error: 'Not found.' }, { status: 404 });
  const { data, error } = await createClient().schema('crm').rpc('side', { p_kind: kind, p_id: id });
  if (error) return NextResponse.json({ error: 'This patient could not be loaded.' }, { status: 500 });
  // Nothing is wrong: the step is done, or it belongs to another desk by now.
  if (!data) return NextResponse.json({ none: true, error: 'This is finished, or another desk has it now.' }, { headers: { 'cache-control': 'no-store' } });
  return NextResponse.json(data, { headers: { 'cache-control': 'no-store' } });
}
