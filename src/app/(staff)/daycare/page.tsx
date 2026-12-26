import { notFound } from 'next/navigation';
import { ChairBoard, type ChairDay } from '@/components/hq/Chairs';
import { Failed } from '@/components/line/Slip';
import { readDay } from '@/lib/appointments';
import { getFilters } from '@/lib/filters';
import { requireStaff } from '@/lib/staff';
import { createClient } from '@/lib/supabase/server';

/** The day of every day-care chair of the hospital, or of all hospitals. "day" is the older name of the date in saved links. */
export default async function DaycarePage({ searchParams }: { searchParams: { date?: string; day?: string; open?: string } }) {
  const { role, permissions } = await requireStaff();
  if (!permissions.has('daycare.view')) notFound();
  const centre = role?.centre_id ?? getFilters().centre ?? null; const day = readDay(searchParams.date ?? searchParams.day); const open = searchParams.open && /^[a-z_]{2,20}:[0-9a-f-]{36}$/i.test(searchParams.open) ? searchParams.open : null;
  const { data, error } = await createClient().schema('crm').rpc('daycare_day', { p_centre: centre, p_day: day });
  if (error || !data) return <Failed />;
  return <ChairBoard key={`${centre ?? 'all'}|${day}`} first={data as ChairDay} centre={centre} open={open} />;
}
