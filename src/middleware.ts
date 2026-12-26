import { NextResponse, type NextRequest } from 'next/server';
import { createServerClient, type CookieOptions } from '@supabase/ssr';
import { SELF_HEADER } from '@/lib/presence';
import { IDLE_MINUTES, SEEN_COOKIE } from '@/lib/session';
import { SUPABASE_URL, SUPABASE_ANON_KEY } from '@/lib/supabase/public-config';

const PUBLIC_PATHS = ['/login', '/set-pin', '/auth/callback', '/auth/sign-out', '/go', '/enquire', '/p', '/b', '/s', '/r', '/d', '/c', '/q', '/v', '/f', '/e', '/g', '/w'];
const PUBLIC_API_PREFIXES = ['/api/v1/', '/api/webhooks/', '/api/public/', '/api/health'];

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  if (PUBLIC_PATHS.some((p) => pathname === p || pathname.startsWith(p + '/'))) {
    return NextResponse.next();
  }
  // The earlier prototype's own API. Nothing in the app calls it any more, and it wrote with full database rights, so it is switched off.
  if (pathname === '/api/leads' || pathname.startsWith('/api/leads/') || pathname.startsWith('/api/dashboard/')) {
    return NextResponse.json({ error: 'gone', message: 'This endpoint is no longer in use.' }, { status: 410 });
  }
  if (PUBLIC_API_PREFIXES.some((p) => pathname.startsWith(p))) {
    return NextResponse.next();
  }

  const url = SUPABASE_URL;
  const key = SUPABASE_ANON_KEY;

  // Defensive: if env vars missing, redirect to /login with error rather than 500
  if (!url || !key) {
    const loginUrl = request.nextUrl.clone();
    loginUrl.pathname = '/login';
    loginUrl.searchParams.set('error', 'Supabase env vars not configured');
    return NextResponse.redirect(loginUrl);
  }

  try {
    const response = NextResponse.next();
    const supabase = createServerClient(url, key, {
      cookies: {
        get: (name: string) => request.cookies.get(name)?.value,
        set: (name: string, value: string, options: CookieOptions) => {
          response.cookies.set({ name, value, ...options });
        },
        remove: (name: string, options: CookieOptions) => {
          response.cookies.set({ name, value: '', ...options });
        },
      },
    });

    const { data: { user } } = await supabase.auth.getUser();

    // A list that asks for fresh numbers gets a plain answer, not a sign-in page.
    const asks = pathname.startsWith('/api/');
    if (!user) {
      if (asks) return NextResponse.json({ error: 'Sign in again.' }, { status: 401 });
      const loginUrl = request.nextUrl.clone();
      loginUrl.pathname = '/login';
      loginUrl.search = '';
      loginUrl.searchParams.set('next', pathname + request.nextUrl.search);
      return NextResponse.redirect(loginUrl);
    }

    // Shared desktops: a screen left alone for too long asks for the PIN again.
    const seen = Number(request.cookies.get(SEEN_COOKIE)?.value ?? 0);
    const now = Date.now();
    // A missing marker counts as idle too: it goes when the browser is closed, and it must not be possible to skip the PIN by removing it.
    if (!seen || now - seen > IDLE_MINUTES * 60_000) {
      if (asks) return NextResponse.json({ error: 'Sign in again.' }, { status: 401 });
      const outUrl = request.nextUrl.clone();
      outUrl.pathname = '/auth/sign-out';
      outUrl.search = `?${new URLSearchParams({ reason: 'idle', next: pathname + request.nextUrl.search })}`;
      return NextResponse.redirect(outUrl);
    }
    // A list that refreshes by itself, with nobody at the screen, does not keep the session open.
    if (request.headers.get(SELF_HEADER) !== '1') response.cookies.set({ name: SEEN_COOKIE, value: String(now), httpOnly: true, sameSite: 'lax', secure: true, path: '/' });

    return response;
  } catch (err) {
    // Defense-in-depth: never 500 the middleware.
    console.error('[middleware] error', err);
    const loginUrl = request.nextUrl.clone();
    loginUrl.pathname = '/login';
    loginUrl.searchParams.set('error', 'auth_error');
    return NextResponse.redirect(loginUrl);
  }
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|logo.svg|sw.js|offline.html|manifest.webmanifest|icon-192.png|icon-512.png|health1-logo.webp).*)'],
};
