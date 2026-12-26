import { NextResponse, type NextRequest } from 'next/server';
import { getFilters } from '@/lib/filters';
import { getActiveRole, getStaffProfile } from '@/lib/staff';
import { createClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

/** Patients on record with a mobile number or a name, while the desk is typing it. `n`: how many rows (6 for a picker, 30 for the patients page). The search is logged like every other look-up. */
export async function GET(request: NextRequest) {
  const profile = await getStaffProfile();
  if (!profile) return NextResponse.json({ error: 'Sign in first.' }, { status: 401 });
  const q = (request.nextUrl.searchParams.get('q') ?? '').trim().slice(0, 80);
  const recent = request.nextUrl.searchParams.get('recent') === '1'; if (q.length < 3 && !recent) return NextResponse.json({ rows: [], total: 0 });
  const { data, error } = await createClient().schema('crm').rpc('patient_find', { p_q: recent ? null : q, p_centre: getActiveRole(profile)?.centre_id ?? getFilters().centre ?? null });
  if (error) return NextResponse.json({ error: 'The patients could not be looked up.' }, { status: error.code === '42501' ? 403 : 500 });
  const n = Math.min(30, Math.max(1, Math.floor(Number(request.nextUrl.searchParams.get('n')) || 6))); const d = data as { rows: unknown[] | null; total?: number; by?: unknown };
  return NextResponse.json({ rows: (d.rows ?? []).slice(0, n), total: d.total ?? 0, by: d.by ?? {} }, { headers: { 'cache-control': 'no-store' } });
}
