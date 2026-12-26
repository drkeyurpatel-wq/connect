import { createClient } from './supabase/server';

/** Names of colleagues by their id. Every signed-in person may read a name; the rest of the staff list stays with the managers. */
export async function staffNames(ids: (string | null | undefined)[]): Promise<Record<string, string>> {
  const p = Array.from(new Set(ids.filter(Boolean))) as string[]; if (p.length === 0) return {};
  const { data } = await createClient().schema('crm').rpc('staff_names', { p }); return (data ?? {}) as Record<string, string>;
}
