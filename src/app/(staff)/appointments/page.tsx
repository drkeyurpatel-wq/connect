import { redirect } from 'next/navigation';
import { CalendarDays, Plus } from 'lucide-react';
import Link from '@/components/shared/Link';
import { QueuePage, type SearchParams } from '@/components/hq/QueuePage';
import { btn } from '@/components/hq/ui';

/** Everyone with an appointment: not confirmed, not here yet, did not come. The day of one doctor is on the day sheet. */
export default function AppointmentsPage({ searchParams }: { searchParams: SearchParams }) {
  if (searchParams.date || searchParams.day || searchParams.tab) redirect(`/appointments/day?${new URLSearchParams(Object.entries(searchParams).filter((e): e is [string, string] => typeof e[1] === 'string'))}`);
  return <QueuePage list="appointment" params={searchParams} actions={(has) => (
    <>
      <Link href="/appointments/day" className={btn()}><CalendarDays className="h-4 w-4" aria-hidden /><span>Day sheet</span></Link>
      {has('appointment.manage') ? <Link href="/appointments/new" className={btn()}><Plus className="h-4 w-4" aria-hidden /><span>Book</span></Link> : null}
    </>)} />;
}
