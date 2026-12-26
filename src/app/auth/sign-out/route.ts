import { NextResponse, type NextRequest } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { safePath } from '@/lib/session';
import { ROLE_COOKIE, SEEN_COOKIE } from '@/lib/staff';

/** Signs out on this device only: a desktop that locks itself must not sign the doctor out on the phone. */
async function signOut(request: NextRequest) {
  const supabase = createClient();
  await supabase.auth.signOut({ scope: 'local' });
  const idle = request.nextUrl.searchParams.get('reason') === 'idle';
  const back = idle ? safePath(request.nextUrl.searchParams.get('next')) : '/';
  const url = request.nextUrl.clone();
  url.pathname = '/login';
  url.search = `?${new URLSearchParams({ notice: idle ? 'idle' : 'out', ...(back !== '/' ? { next: back } : {}) })}`;
  const response = NextResponse.redirect(url, { status: 303 });
  response.cookies.delete(SEEN_COOKIE);
  // After a lock the same person comes back to the same screen in the same role; anybody else gets their own first role.
  if (!idle) response.cookies.delete(ROLE_COOKIE);
  return response;
}

export const GET = signOut;
export const POST = signOut;
