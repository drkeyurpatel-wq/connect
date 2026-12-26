import { NextResponse, type NextRequest } from 'next/server';
import { getStaffProfile } from '@/lib/staff';
import { createClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

/** The desks that can be asked about a patient at one centre. Read only when someone opens the question form. */
export async function GET(request: NextRequest) {
  if (!(await getStaffProfile())) return NextResponse.json({ error: 'Sign in first.' }, { status: 401 });
  const centre = request.nextUrl.searchParams.get('centre') ?? '';
  if (!/^[0-9a-f-]{36}$/i.test(centre)) return NextResponse.json({ error: 'Pick a centre.' }, { status: 400 });
  const { data, error } = await createClient().schema('crm').rpc('desk_options', { p_centre: centre });
  if (error) return NextResponse.json({ error: 'The desks could not be loaded.' }, { status: 500 });
  return NextResponse.json({ desks: (data as { desks: unknown[] }).desks });
}
