import { notFound } from 'next/navigation';
import { BookTheatre, type Plan } from '@/components/hq/BookTheatre';
import { getFilters } from '@/lib/filters';
import { requireStaff } from '@/lib/staff';
import { createClient } from '@/lib/supabase/server';

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Books an operation with the day of every theatre in view, or puts a booked one at another time (`move`). The patient comes with the link: c: from the surgery line, a: from a bed. */
export default async function OtNewPage({ searchParams }: { searchParams: { centre?: string; patient?: string; move?: string; date?: string } }) {
  const { role, permissions } = await requireStaff();
  if (!permissions.has('ot.manage')) notFound();
  const [, kind, id] = /^(a|c):(.+)$/.exec(searchParams.patient ?? '') ?? []; const key = id && uuid.test(id) ? id : null; const move = searchParams.move && uuid.test(searchParams.move) ? searchParams.move : null;
  const centre = searchParams.centre && uuid.test(searchParams.centre) ? searchParams.centre : role?.centre_id ?? getFilters().centre ?? null;
  const { data } = await createClient().schema('crm').rpc('ot_plan', { p_case: kind === 'c' ? key : null, p_stay: kind === 'a' ? key : null, p_booking: move, p_centre: centre, p_day: /^\d{4}-\d{2}-\d{2}$/.test(searchParams.date ?? '') ? searchParams.date : null });
  if (!data) notFound();
  return <BookTheatre first={data as Plan} />;
}
