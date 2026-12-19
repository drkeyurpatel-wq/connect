import { createClient as createSupabaseClient } from '@supabase/supabase-js';

/**
 * A client with no session, for API routes that are called by other systems. It can reach only the
 * few database functions open to callers who are not signed in; each of those checks its own key.
 */
export function createAnonClient() {
  return createSupabaseClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
