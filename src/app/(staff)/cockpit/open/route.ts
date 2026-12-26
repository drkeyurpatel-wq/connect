import { NextResponse, type NextRequest } from 'next/server';
import { cookies } from 'next/headers';
import { FILTER_COOKIE, getFilters, type Filters } from '@/lib/filters';
import { OPEN_TARGETS } from '@/lib/cockpit';

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Opens the list behind a cockpit number: sets the centre and consultant in the shared filters, then goes to the list. Only known list screens are allowed. */
export async function GET(request: NextRequest) {
  const p = request.nextUrl.searchParams;
  const to = p.get('to') ?? '';
  const target = (OPEN_TARGETS as readonly string[]).includes(to) ? to : '/cockpit';
  const next: Filters = { ...getFilters() };
  const centre = p.get('centre'); const consultant = p.get('consultant');
  if (centre && uuid.test(centre)) next.centre = centre;
  if (consultant && uuid.test(consultant)) next.consultant = consultant; else delete next.consultant;
  cookies().set(FILTER_COOKIE, JSON.stringify(next), { httpOnly: true, sameSite: 'lax', secure: true, path: '/', maxAge: 60 * 60 * 24 * 30 });
  return NextResponse.redirect(new URL(target, request.url));
}
