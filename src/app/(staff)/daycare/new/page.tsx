import { notFound } from 'next/navigation';
import { BookChair, type ChairPlan } from '@/components/hq/BookChair';
import { getFilters } from '@/lib/filters';
import { requireStaff } from '@/lib/staff';
import { createClient } from '@/lib/supabase/server';

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i; const id = (v?: string) => (v && uuid.test(v) ? v : null);

/** Books day-care with the day of every chair in view. `again` is a missed or cancelled session that gets a new day, `move` one that is still booked. */
export default async function NewDaycarePage({ searchParams }: { searchParams: { person?: string; again?: string; move?: string; date?: string } }) {
  const { role, permissions } = await requireStaff();
  if (!permissions.has('daycare.manage')) notFound();
  const { data } = await createClient().schema('crm').rpc('daycare_plan', { p: { person: id(searchParams.person), again: id(searchParams.again), move: id(searchParams.move), centre: role?.centre_id ?? getFilters().centre ?? null, day: /^\d{4}-\d{2}-\d{2}$/.test(searchParams.date ?? '') ? searchParams.date : null } });
  if (!data) notFound();
  const d = data as ChairPlan;
  return <BookChair key={`${d.patient?.id ?? ''}|${d.again?.id ?? d.moving?.id ?? ''}`} first={d} add={permissions.has('person.edit') && permissions.has('contact.view') ? '/people/new?next=daycare' : null} />;
}
