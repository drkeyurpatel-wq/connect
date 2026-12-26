import { notFound } from 'next/navigation';
import { CheckIn } from '@/components/hq/CheckIn';
import { Failed } from '@/components/line/Slip';
import { getFilters } from '@/lib/filters';
import type { DeskData } from '@/lib/check-in';
import { requireStaff } from '@/lib/staff';
import { createClient } from '@/lib/supabase/server';

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The check-in desk: booked patients, known patients and new ones, with every doctor's queue beside it. */
export default async function CheckInPage({ searchParams }: { searchParams: { person?: string; q?: string } }) {
  const { profile, role, permissions } = await requireStaff();
  if (!permissions.has('opd.manage')) notFound();
  const centre = role?.centre_id ?? getFilters().centre ?? profile.home_centre_id; const crm = createClient().schema('crm');
  const id = searchParams.person && uuid.test(searchParams.person) ? searchParams.person : null;
  const [{ data, error }, { data: who }] = await Promise.all([crm.rpc('check_in_desk', { p_centre: centre, p_first: true }), id ? crm.from('person').select('id, full_name').eq('id', id).maybeSingle() : Promise.resolve({ data: null })]);
  if (error || !data) return <Failed />;
  if (id && !who) notFound();
  const person = who as { id: string; full_name: string } | null;
  return <CheckIn key={`${centre}${id ?? ''}`} first={data as DeskData} centre={centre} start={(searchParams.q ?? '').trim().slice(0, 80)} known={person ? { id: person.id, name: person.full_name } : null} />;
}
