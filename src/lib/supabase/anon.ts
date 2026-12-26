import { createClient as createSupabaseClient } from '@supabase/supabase-js';
import { headers } from 'next/headers';
import { SUPABASE_URL, SUPABASE_ANON_KEY } from '@/lib/supabase/public-config';

/** The address of the visitor, as the hosting puts it on the request. The database counts by it how often one computer sends a form. */
function visitor(): Record<string, string> {
  const h = headers(); const ip = (h.get('x-real-ip') ?? h.get('x-forwarded-for')?.split(',')[0] ?? '').trim();
  return /^[0-9a-fA-F:.]{2,45}$/.test(ip) ? { 'x-h1-from': ip } : {};
}

/**
 * A client with no session, for public pages and for API routes called by other systems. It can reach only the
 * few database functions open to callers who are not signed in; each of those checks its own key or link.
 *
 * Every call goes to the database afresh. Without this, the server may hand back an earlier answer for the same
 * call, so a page that was taken down or a link that was already used could still look live.
 */
export function createAnonClient() {
  return createSupabaseClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: visitor(), fetch: (input: RequestInfo | URL, init?: RequestInit) => fetch(input, { ...init, cache: 'no-store' }) },
  });
}
