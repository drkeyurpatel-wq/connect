import { createClient } from '@/lib/supabase/server';

export const REFERRER_KIND: Record<string, string> = { doctor: 'Doctor', clinic: 'Clinic', hospital: 'Hospital or nursing home', other: 'Other' };
export const ACCOUNT_KIND: Record<string, string> = { corporate: 'Company', insurer: 'Insurer', tpa: 'TPA', government: 'Government scheme', other: 'Other' };

type Option = { value: string; label: string };

/** Hospitals, and the staff who may look after a referring doctor or a company, for the forms. */
export async function networkOptions(now?: string | null): Promise<{ centres: Option[]; staff: Option[] }> {
  const crm = createClient().schema('crm');
  const [c, s] = await Promise.all([
    crm.from('centre').select('id, name').eq('active', true).is('deleted_at', null).order('display_order'),
    crm.rpc('network_owners'),
  ]);
  const people = (s.data ?? []) as { id: string; full_name: string; place: string }[];
  // The one who has it now stays on the list, also after a change of role; otherwise saving would take it away without a word.
  if (now && !people.some((x) => x.id === now)) { const { data } = await crm.from('staff').select('id, full_name').eq('id', now).maybeSingle(); if (data) people.unshift({ ...(data as { id: string; full_name: string }), place: '' }); }
  return {
    centres: ((c.data ?? []) as { id: string; name: string }[]).map((x) => ({ value: x.id, label: x.name })),
    staff: people.map((x) => ({ value: x.id, label: [x.full_name, x.place.replace(/Health1 /g, '')].filter(Boolean).join(', ') })),
  };
}

/** A row from the database as the strings a form starts with. */
export function asFormValues(row: Record<string, unknown>): Record<string, string> {
  return Object.fromEntries(Object.entries(row).map(([k, v]) => [k, v === null || v === undefined ? '' : String(v)]));
}
