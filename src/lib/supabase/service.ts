import { createClient as createSupabaseClient } from '@supabase/supabase-js';
import { SUPABASE_URL } from '@/lib/supabase/public-config';

/**
 * Service-role client — bypasses RLS. Server-side only. Never ship to browser.
 * Use sparingly: webhook ingestion, audit writes, admin jobs.
 */
export function createServiceClient() {
  return createSupabaseClient(
    SUPABASE_URL,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { persistSession: false, autoRefreshToken: false } }
  );
}
