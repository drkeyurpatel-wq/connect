import { notFound } from 'next/navigation';
import { QueuePage, type SearchParams } from '@/components/hq/QueuePage';
import { requireStaff } from '@/lib/staff';

/** The safety net: every patient whose next step is late or who is with nobody, across all departments; or those most likely to be lost. */
export default async function SlippingPage({ searchParams }: { searchParams: SearchParams }) {
  const { permissions } = await requireStaff();
  if (!permissions.has('line.view')) notFound();
  return <QueuePage list={searchParams.by === 'risk' ? 'risk' : 'late'} params={searchParams} />;
}
