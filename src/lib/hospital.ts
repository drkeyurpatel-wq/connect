import { getFilters } from './filters';
import { place } from './line';
import type { StaffRole } from './staff';
import { createClient } from './supabase/server';

/** The hospital the person is looking at: their own, the one picked in the top bar, or all of them. */
export async function hospitalPicked(role: StaffRole | null): Promise<{ id: string | null; name: string }> {
  if (role?.centre_id) return { id: role.centre_id, name: place(role.centre_name) };
  const id = getFilters().centre ?? null; if (!id) return { id: null, name: 'All hospitals' };
  const { data } = await createClient().schema('crm').from('centre').select('name').eq('id', id).maybeSingle();
  return data ? { id, name: place((data as { name: string }).name) } : { id: null, name: 'All hospitals' };
}
