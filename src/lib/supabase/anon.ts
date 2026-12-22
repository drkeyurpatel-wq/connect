import { createClient as createSupabaseClient } from '@supabase/supabase-js';
import { SUPABASE_URL, SUPABASE_ANON_KEY } from '@/lib/supabase/public-config';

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
    global: { fetch: (input: RequestInfo | URL, init?: RequestInit) => fetch(input, { ...init, cache: 'no-store' }) },
  });
}
