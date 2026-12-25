import { NextResponse, type NextRequest } from 'next/server';
import { getFilters } from '@/lib/filters';
import { getActiveRole, getStaffProfile } from '@/lib/staff';
import { createClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

/** Patients on record with a mobile number or a name, while the desk is typing it. The search is logged like every other look-up. */
export async function GET(request: NextRequest) {
  const profile = await getStaffProfile();
  if (!profile) return NextResponse.json({ error: 'Sign in first.' }, { status: 401 });
  const q = (request.nextUrl.searchParams.get('q') ?? '').trim().slice(0, 80);
  if (q.length < 3) return NextResponse.json({ rows: [] });
  const { data, error } = await createClient().schema('crm').rpc('patient_find', { p_q: q, p_centre: getActiveRole(profile)?.centre_id ?? getFilters().centre ?? null });
  if (error) return NextResponse.json({ error: 'The patients could not be looked up.' }, { status: error.code === '42501' ? 403 : 500 });
  return NextResponse.json({ rows: ((data as { rows: unknown[] }).rows ?? []).slice(0, 6) }, { headers: { 'cache-control': 'no-store' } });
}
