import { notFound } from 'next/navigation';
import { Failed } from '@/components/line/Slip';
import { getFilters } from '@/lib/filters';
import type { GrievanceDesk as Desk } from '@/lib/grievance';
import { requireStaff } from '@/lib/staff';
import { createClient } from '@/lib/supabase/server';
import { GrievanceDesk } from '../GrievanceForms';

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Record a grievance of a patient, a family member or a visitor. */
export default async function NewGrievancePage({ searchParams }: { searchParams: { person?: string } }) {
  const { role, permissions } = await requireStaff(); if (!permissions.has('grievance.manage')) notFound();
  const crm = createClient().schema('crm'); const person = searchParams.person && uuid.test(searchParams.person) ? searchParams.person : null;
  const [desk, who] = await Promise.all([crm.rpc('grievance_desk', { p_centre: role?.centre_id ?? getFilters().centre ?? null }), person ? crm.from('person').select('id, full_name').eq('id', person).is('deleted_at', null).maybeSingle() : null]);
  if (desk.error || !desk.data) return <Failed />;
  const p = who?.data as { id: string; full_name: string } | null | undefined;
  return <GrievanceDesk first={desk.data as Desk} start={p ? { id: p.id, name: p.full_name } : null} />;
}
