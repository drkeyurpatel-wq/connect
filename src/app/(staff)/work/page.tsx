import { redirect } from 'next/navigation';
import { QueuePage, type SearchParams } from '@/components/hq/QueuePage';
import { requireStaff } from '@/lib/staff';

/** The work of the person's own desk, for those whose home is something else: managers and doctors. */
export default async function WorkPage({ searchParams }: { searchParams: SearchParams }) {
  const { role } = await requireStaff();
  if (!role) redirect('/');
  return <QueuePage list="mine" params={searchParams} />;
}
