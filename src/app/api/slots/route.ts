import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { createClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

const query = z.object({ doctor: z.string().uuid(), centre: z.string().uuid(), from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable() });

/** Free times of a doctor for eight days, for the booking picker on staff screens. Needs a signed-in staff member; holds no patient data. */
export async function GET(request: NextRequest) {
  const q = request.nextUrl.searchParams;
  const p = query.safeParse({ doctor: q.get('doctor'), centre: q.get('centre'), from: q.get('from') });
  if (!p.success) return NextResponse.json({ error: 'bad_request' }, { status: 400 });
  const { data, error } = await createClient().schema('crm').rpc('slots_ahead', { p_consultant: p.data.doctor, p_centre: p.data.centre, p_from: p.data.from, p_days: 8 });
  if (error) return NextResponse.json({ error: 'not_available' }, { status: 403 });
  return NextResponse.json({ days: data ?? [] }, { headers: { 'Cache-Control': 'no-store' } });
}
