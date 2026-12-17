import { NextResponse, type NextRequest } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { ROLE_COOKIE, SEEN_COOKIE } from '@/lib/staff';

async function signOut(request: NextRequest) {
  const supabase = createClient();
  await supabase.auth.signOut();
  const reason = request.nextUrl.searchParams.get('reason') === 'idle' ? 'idle' : 'out';
  const url = request.nextUrl.clone();
  url.pathname = '/login';
  url.search = `?notice=${reason}`;
  const response = NextResponse.redirect(url, { status: 303 });
  response.cookies.delete(SEEN_COOKIE);
  response.cookies.delete(ROLE_COOKIE);
  return response;
}

export const GET = signOut;
export const POST = signOut;
