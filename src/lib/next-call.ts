import { getFilters } from '@/lib/filters';
import { getActiveRole, getStaffProfile } from '@/lib/staff';
import { createClient } from '@/lib/supabase/server';
import { CALLS } from '@/lib/work';

/** The next call waiting for this person's desk, or null when there is none. */
export async function nextCall(not: string | null): Promise<string | null> {
  const profile = await getStaffProfile(); const role = profile ? getActiveRole(profile) : null;
  if (!role) return null;
  const { data } = await createClient().schema('crm').rpc('next_call', { p_role: role.role_id, p_centre: role.centre_id ?? getFilters().centre ?? null, p_codes: [...CALLS], p_not: not });
  return (data as string | null) ?? null;
}
/** Where to go after a call is saved: the next call, or the list. */
export async function afterCall(not: string | null): Promise<string> {
  const next = await nextCall(not);
  return next ? `/do/${next}?ok=1` : '/';
}
