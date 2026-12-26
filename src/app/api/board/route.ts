import { NextResponse, type NextRequest } from 'next/server';
import { createClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** A board as it is now: beds, theatre, OPD or a doctor's day, one patient of it, or the day while an operation is being booked. The screens ask for it twice a minute and after every step. */
export async function GET(request: NextRequest) {
  const q = request.nextUrl.searchParams; const c = q.get('centre'); const p_centre = c && uuid.test(c) ? c : null; const day = q.get('day'); const crm = createClient().schema('crm');
  const p_day = day && /^\d{4}-\d{2}-\d{2}$/.test(day) ? day : null; const id = (k: string) => { const v = q.get(k); return v && uuid.test(v) ? v : null; };
  if (q.get('what') === 'chair-plan' || q.get('what') === 'check-plan') {
    const { data, error } = await crm.rpc(q.get('what') === 'chair-plan' ? 'daycare_plan' : 'check_plan', { p: { person: id('person'), again: id('again'), move: id('move'), centre: p_centre, day: p_day } });
    return error || !data ? NextResponse.json({ error: 'The day could not be loaded.' }, { status: error?.code === '42501' ? 403 : error ? 500 : 404 }) : NextResponse.json(data, { headers: { 'cache-control': 'no-store' } });
  }
  if (q.get('what') === 'chair-days') {
    const p_days = (q.get('days') ?? '').split(',').filter((x) => /^\d{4}-\d{2}-\d{2}$/.test(x)).slice(0, 24); if (!p_centre || p_days.length === 0) return NextResponse.json({ error: 'Pick a day.' }, { status: 400 });
    const { data, error } = await crm.rpc('daycare_busy', { p_centre, p_days, p_series: id('series') }); return error ? NextResponse.json({ error: 'The chairs could not be loaded.' }, { status: error.code === '42501' ? 403 : 500 }) : NextResponse.json(data ?? {}, { headers: { 'cache-control': 'no-store' } });
  }
  if (q.get('what') === 'plan') { const { data, error } = await crm.rpc('ot_plan', { p_case: id('case'), p_stay: id('stay'), p_booking: id('move'), p_centre, p_day }); return error || !data ? NextResponse.json({ error: 'The theatre day could not be loaded.' }, { status: error?.code === '42501' ? 403 : error ? 500 : 404 }) : NextResponse.json(data, { headers: { 'cache-control': 'no-store' } }); }
  if (q.get('what') === 'hospitals') { const { data, error } = await crm.rpc('emergency_hospitals'); return error || !data ? NextResponse.json({ error: 'The hospitals could not be loaded.' }, { status: 500 }) : NextResponse.json(data, { headers: { 'cache-control': 'no-store' } }); }
  if (q.get('what') === 'at-desk') { const v = id('id'); const { data, error } = v && p_centre ? await crm.rpc('check_in_person', { p_person: v, p_centre }) : { data: null, error: null }; return error || !data ? NextResponse.json({ error: 'This patient could not be loaded.' }, { status: error?.code === '42501' ? 403 : error ? 500 : 404 }) : NextResponse.json(data, { headers: { 'cache-control': 'no-store' } }); }
  if (q.get('what') === 'aside') { const v = id('id'); const { data, error } = v ? await crm.rpc('patient_aside', { p_person: v, p_centre }) : { data: null, error: null }; return error || !data ? NextResponse.json({ error: 'This patient could not be loaded.' }, { status: error?.code === '42501' ? 403 : error ? 500 : 404 }) : NextResponse.json(data, { headers: { 'cache-control': 'no-store' } }); }
  if (q.get('what') === 'stay') { const v = id('id'); const { data, error } = v ? await crm.rpc('stay_page', { p_id: v }) : { data: null, error: null }; return error || !data ? NextResponse.json({ error: 'This stay could not be loaded.' }, { status: error?.code === '42501' ? 403 : error ? 500 : 404 }) : NextResponse.json(data, { headers: { 'cache-control': 'no-store' } }); }
  if (q.get('what') === 'case') { const v = id('id'); const { data, error } = v ? await crm.rpc('case_page', { p_case: v }) : { data: null, error: null }; return error || !data ? NextResponse.json({ error: 'This operation could not be loaded.' }, { status: error?.code === '42501' ? 403 : error ? 500 : 404 }) : NextResponse.json(data, { headers: { 'cache-control': 'no-store' } }); }
  if (q.get('what') === 'visit' || q.get('what') === 'coming') { const v = id('id'); const { data, error } = v ? q.get('what') === 'visit' ? await crm.rpc('opd_page', { p_visit: v }) : await crm.rpc('coming_page', { p_appointment: v }) : { data: null, error: null }; return error || !data ? NextResponse.json({ error: error ? 'This patient could not be loaded.' : 'This visit is not here any more.' }, { status: error?.code === '42501' ? 403 : error ? 500 : 404 }) : NextResponse.json(data, { headers: { 'cache-control': 'no-store' } }); }
  const { data, error } = q.get('what') === 'day' ? await crm.rpc('doctor_day') : q.get('what') === 'direct' ? await crm.rpc('direct_desk', { p_centre }) : q.get('what') === 'desk' ? await crm.rpc('check_in_desk', { p_centre, p_first: false }) : q.get('what') === 'beds' ? await crm.rpc('bed_board', { p_centre }) : q.get('what') === 'chairs' ? await crm.rpc('daycare_day', { p_centre, p_day }) : q.get('what') === 'checks' ? await crm.rpc('health_day', { p_centre, p_day }) : q.get('what') === 'theatre' ? await crm.rpc('theatre_day', { p_centre, p_day }) : await crm.rpc('opd_flow', { p_centre });
  if (error || !data) return NextResponse.json({ error: 'The board could not be loaded.' }, { status: error?.code === '42501' ? 403 : 500 });
  return NextResponse.json(data, { headers: { 'cache-control': 'no-store' } });
}
