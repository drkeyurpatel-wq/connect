import { notFound } from 'next/navigation';
import { BookCheck, type CheckPlan } from '@/components/hq/BookCheck';
import { getFilters } from '@/lib/filters';
import { requireStaff } from '@/lib/staff';
import { createClient } from '@/lib/supabase/server';

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i; const id = (v?: string) => (v && uuid.test(v) ? v : null);

/** Books a health check: the plans that suit the patient, the day, a quiet time and who pays. `again` is a missed check, or last year's one. */
export default async function NewHealthCheckPage({ searchParams }: { searchParams: { person?: string; again?: string; date?: string } }) {
  const { role, permissions } = await requireStaff();
  if (!permissions.has('appointment.manage')) notFound();
  const { data } = await createClient().schema('crm').rpc('check_plan', { p: { person: id(searchParams.person), again: id(searchParams.again), centre: role?.centre_id ?? getFilters().centre ?? null, day: /^\d{4}-\d{2}-\d{2}$/.test(searchParams.date ?? '') ? searchParams.date : null } });
  if (!data) notFound();
  const d = data as CheckPlan;
  return <BookCheck key={`${d.patient?.id ?? ''}|${d.again?.id ?? ''}`} first={d} add={permissions.has('person.edit') && permissions.has('contact.view') ? '/people/new?next=check' : null} />;
}
