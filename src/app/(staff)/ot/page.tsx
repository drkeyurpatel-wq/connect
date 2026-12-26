import { notFound } from 'next/navigation';
import { CalendarRange } from 'lucide-react';
import Link from '@/components/shared/Link';
import { QueuePage, type SearchParams } from '@/components/hq/QueuePage';
import { TheatreBoard, type TheatreData } from '@/components/hq/Theatre';
import { btn } from '@/components/hq/ui';
import { Failed } from '@/components/line/Slip';
import { readDay } from '@/lib/appointments';
import { getFilters } from '@/lib/filters';
import { requireStaff } from '@/lib/staff';
import { createClient } from '@/lib/supabase/server';

/** The theatre day of the hospital, or of the whole network; or the same operations as a queue, for the days ahead. */
export default async function OtPage({ searchParams }: { searchParams: SearchParams }) {
  const { role, permissions } = await requireStaff();
  if (!permissions.has('ot.view')) notFound();
  if (searchParams.list || searchParams.view || searchParams.stage) return <QueuePage list="theatre" params={searchParams} actions={() => <Link href="/ot" className={btn()}><CalendarRange className="h-4 w-4" aria-hidden /><span>Theatre day</span></Link>} />;
  const centre = role?.centre_id ?? getFilters().centre ?? null; const day = readDay(typeof searchParams.date === 'string' ? searchParams.date : undefined); const open = typeof searchParams.open === 'string' && /^[a-z]{2,12}:[0-9a-f-]{36}$/i.test(searchParams.open) ? searchParams.open : null;
  const { data, error } = await createClient().schema('crm').rpc('theatre_day', { p_centre: centre, p_day: day });
  if (error || !data) return <Failed />;
  return <TheatreBoard key={`${centre ?? 'all'}|${day}`} first={data as TheatreData} centre={centre} open={open} />;
}
