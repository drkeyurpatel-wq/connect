import { notFound } from 'next/navigation';
import { Command } from '@/components/hq/Command';
import type { SearchParams } from '@/components/hq/QueuePage';
import { hospitalPicked } from '@/lib/hospital';
import { requireStaff } from '@/lib/staff';

/** The command centre for desks whose home is their own queue, and on the wall screen (?wall=1), where no patient is named. */
export default async function RoadPage({ searchParams }: { searchParams: SearchParams }) {
  const { role, permissions } = await requireStaff();
  if (!permissions.has('line.view')) notFound();
  const h = await hospitalPicked(role);
  return <Command centre={h.id} name={h.name} money={permissions.has('financial.view') && searchParams.wall !== '1'} wall={searchParams.wall === '1'} />;
}
