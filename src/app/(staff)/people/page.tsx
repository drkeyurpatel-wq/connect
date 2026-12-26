import { notFound } from 'next/navigation';
import { FindPatient } from '@/components/hq/FindPatient';
import { Failed } from '@/components/line/Slip';
import type { Look } from '@/lib/caller';
import { getFilters } from '@/lib/filters';
import { requireStaff } from '@/lib/staff';
import { createClient } from '@/lib/supabase/server';

/** Finds anyone by name, mobile number, its last four digits, or Health1 ID, and says where the patient is now. */
export default async function PeoplePage({ searchParams }: { searchParams: { q?: string } }) {
  const { role, permissions, consultantId } = await requireStaff(); if (!permissions.has('person.view')) notFound();
  const q = (searchParams.q ?? '').trim().slice(0, 80); const centre = role?.centre_id ?? getFilters().centre ?? null; const has = (p: string) => permissions.has(p);
  const { data, error } = await createClient().schema('crm').rpc('patient_find', { p_q: q || null, p_centre: centre }); if (error) return <Failed />;
  const d = (data ?? {}) as Partial<Look>;
  return <FindPatient first={{ rows: d.rows ?? [], total: d.total ?? 0, by: d.by }} start={q} centre={centre} may={{ add: has('person.edit') && has('contact.view'), checkIn: has('opd.manage'), book: has('appointment.manage'), enquiry: has('lead.work'), admit: has('admission.manage'), own: Boolean(consultantId) }} />;
}
