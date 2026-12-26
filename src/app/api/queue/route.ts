import { NextResponse, type NextRequest } from 'next/server';
import { firstSort, readParams, type ListKey } from '@/lib/line';
import { createClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** One page of a work list, while the person sorts, filters and pages through it. What they may see is decided in the database. */
export async function GET(request: NextRequest) {
  const get = (k: string) => request.nextUrl.searchParams.get(k); const p = readParams(get); const list = (get('list') ?? 'late') as ListKey;
  const id = (v: string | null) => (v && uuid.test(v) ? v : null); const s = p.sort ? { sort: p.sort, up: p.up } : firstSort(list);
  const { data, error } = await createClient().schema('crm').rpc('queue', { p: { ...p, ...s, stop: list, doctor: id(p.doctor), staff: id(p.staff), speciality: id(p.speciality), centre: id(get('centre')), role: id(get('role')), size: 50 } });
  if (error) return NextResponse.json({ error: error.code === '42501' ? 'You are not allowed to see this list.' : 'The list could not be loaded.' }, { status: error.code === '42501' ? 403 : 500 });
  return NextResponse.json(data, { headers: { 'cache-control': 'no-store' } });
}
