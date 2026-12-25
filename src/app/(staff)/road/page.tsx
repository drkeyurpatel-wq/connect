import { notFound } from 'next/navigation';
import { HospitalNow } from '@/components/line/HospitalNow';
import { requireStaff } from '@/lib/staff';
import { showOf } from '@/lib/work';

/** Hospital now, for people whose home screen is their own list. */
export default async function RoadPage({ searchParams }: { searchParams: { stop?: string; show?: string } }) {
  const { role, permissions } = await requireStaff();
  if (!permissions.has('line.view')) notFound();
  return <HospitalNow role={role} stop={searchParams.stop ?? null} show={showOf(searchParams.show)} base="/road" />;
}
