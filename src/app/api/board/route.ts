import { NextResponse, type NextRequest } from 'next/server';
import { createClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** A board as it is now: beds, theatre or OPD, or the day while an operation is being booked. The screens ask for it twice a minute and after every step. */
export async function GET(request: NextRequest) {
  const q = request.nextUrl.searchParams; const c = q.get('centre'); const p_centre = c && uuid.test(c) ? c : null; const day = q.get('day'); const crm = createClient().schema('crm');
  const p_day = day && /^\d{4}-\d{2}-\d{2}$/.test(day) ? day : null; const id = (k: string) => { const v = q.get(k); return v && uuid.test(v) ? v : null; };
  if (q.get('what') === 'plan') { const { data, error } = await crm.rpc('ot_plan', { p_case: id('case'), p_stay: id('stay'), p_booking: id('move'), p_centre, p_day }); return error || !data ? NextResponse.json({ error: 'The theatre day could not be loaded.' }, { status: error?.code === '42501' ? 403 : error ? 500 : 404 }) : NextResponse.json(data, { headers: { 'cache-control': 'no-store' } }); }
  const { data, error } = q.get('what') === 'beds' ? await crm.rpc('bed_board', { p_centre }) : q.get('what') === 'theatre' ? await crm.rpc('theatre_day', { p_centre, p_day }) : await crm.rpc('opd_flow', { p_centre });
  if (error || !data) return NextResponse.json({ error: 'The board could not be loaded.' }, { status: error?.code === '42501' ? 403 : 500 });
  return NextResponse.json(data, { headers: { 'cache-control': 'no-store' } });
}
