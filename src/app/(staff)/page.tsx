import { redirect } from 'next/navigation';
import { DoctorDay } from '@/components/line/DoctorDay';
import { HospitalNow } from '@/components/line/HospitalNow';
import { MyWork } from '@/components/line/MyWork';
import { PageHead } from '@/components/line/PageHead';
import { homeOf } from '@/lib/menu';
import { showOf, tabOf } from '@/lib/work';
import { requireStaff } from '@/lib/staff';

type Params = { tab?: string; stop?: string; show?: string };

/** Home: the one screen a person starts from. Desks see their list, managers see the whole hospital, doctors see their day. */
export default async function HomePage({ searchParams }: { searchParams: Params }) {
  const { role, consultantId } = await requireStaff();
  if (!role) return <PageHead title="Welcome" sub="You are signed in, but no role has been given to you yet. Ask your supervisor to add your role." />;
  const home = homeOf(role.role_code, Boolean(consultantId));
  if (home === 'visitors') redirect('/visitors');
  if (home === 'day') return <DoctorDay />;
  if (home === 'road') return <HospitalNow role={role} stop={searchParams.stop ?? null} show={showOf(searchParams.show)} base="/" />;
  return <MyWork role={role} tab={tabOf(searchParams.tab)} base="/" />;
}
