import { notFound } from 'next/navigation';
import { CallIn } from '@/components/hq/CallIn';
import type { CallDesk } from '@/lib/caller';
import { getFilters } from '@/lib/filters';
import { requireStaff } from '@/lib/staff';
import { createClient } from '@/lib/supabase/server';

const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** A patient is calling, or stands at the desk with a question: the enquiry and what was agreed, in one step. */
export default async function NewLeadPage({ searchParams }: { searchParams: { q?: string; person?: string } }) {
  const { role, permissions } = await requireStaff(); if (!permissions.has('lead.work')) notFound();
  const crm = createClient().schema('crm'); const person = searchParams.person && ID.test(searchParams.person) ? searchParams.person : null;
  const [{ data }, known] = await Promise.all([crm.rpc('enquiry_desk', { p_centre: role?.centre_id ?? getFilters().centre ?? null }), person ? crm.from('person').select('id, full_name').eq('id', person).is('deleted_at', null).maybeSingle() : Promise.resolve({ data: null })]);
  const d = data as CallDesk | null; if (!d) notFound(); const k = known.data as { id: string; full_name: string } | null;
  return <CallIn first={d} start={{ q: (searchParams.q ?? '').trim().slice(0, 80), known: k ? { id: k.id, name: k.full_name } : null }} source={role?.role_code === 'front_desk' ? 'WALK_IN' : 'INBOUND_CALL'} />;
}
