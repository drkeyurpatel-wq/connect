import { createClient } from '@/lib/supabase/server';

export const REFERRER_KIND: Record<string, string> = { doctor: 'Doctor', clinic: 'Clinic', hospital: 'Hospital or nursing home', other: 'Other' };
export const ACCOUNT_KIND: Record<string, string> = { corporate: 'Company', insurer: 'Insurer', tpa: 'TPA', government: 'Government scheme', other: 'Other' };

type Option = { value: string; label: string };

/** Centres and staff for the Network forms. */
export async function networkOptions(): Promise<{ centres: Option[]; staff: Option[] }> {
  const crm = createClient().schema('crm');
  const [c, s] = await Promise.all([
    crm.from('centre').select('id, name').eq('active', true).is('deleted_at', null).order('display_order'),
    crm.from('staff').select('id, full_name').eq('active', true).is('deleted_at', null).order('full_name'),
  ]);
  return {
    centres: ((c.data ?? []) as { id: string; name: string }[]).map((x) => ({ value: x.id, label: x.name })),
    staff: ((s.data ?? []) as { id: string; full_name: string }[]).map((x) => ({ value: x.id, label: x.full_name })),
  };
}

/** A row from the database as the strings a form starts with. */
export function asFormValues(row: Record<string, unknown>): Record<string, string> {
  return Object.fromEntries(Object.entries(row).map(([k, v]) => [k, v === null || v === undefined ? '' : String(v)]));
}
