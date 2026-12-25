import { redirect } from 'next/navigation';
import { MyWork } from '@/components/line/MyWork';
import { requireStaff } from '@/lib/staff';
import { tabOf } from '@/lib/work';

/** My work for people whose home screen is something else: managers and doctors. */
export default async function WorkPage({ searchParams }: { searchParams: { tab?: string } }) {
  const { role } = await requireStaff();
  if (!role) redirect('/');
  return <MyWork role={role} tab={tabOf(searchParams.tab)} base="/work" />;
}
