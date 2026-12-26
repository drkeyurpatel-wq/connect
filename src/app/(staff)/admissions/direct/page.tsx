import { notFound } from 'next/navigation';
import { Emergency } from '@/components/hq/Emergency';
import type { DirectData } from '@/lib/direct';
import { getFilters } from '@/lib/filters';
import { requireStaff } from '@/lib/staff';
import { createClient } from '@/lib/supabase/server';

const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i; const id = (v?: string) => (v && ID.test(v) ? v : null);

/** Emergency and direct admissions: patient to the bed first, papers after. */
export default async function DirectAdmissionPage({ searchParams }: { searchParams: { centre?: string; person?: string } }) {
  const { role, permissions } = await requireStaff(); if (!permissions.has('admission.manage')) notFound();
  const crm = createClient().schema('crm'); const person = id(searchParams.person);
  const [{ data }, known] = await Promise.all([crm.rpc('direct_desk', { p_centre: id(searchParams.centre) ?? role?.centre_id ?? getFilters().centre ?? null }), person ? crm.from('person').select('id, full_name').eq('id', person).is('deleted_at', null).maybeSingle() : Promise.resolve({ data: null })]);
  const d = data as DirectData | null; if (!d) notFound(); const k = known.data as { id: string; full_name: string } | null;
  return <Emergency key={d.centre} first={d} known={k ? { id: k.id, name: k.full_name } : null} />;
}
