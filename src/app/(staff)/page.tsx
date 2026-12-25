import { redirect } from 'next/navigation';
import { Command } from '@/components/hq/Command';
import { QueuePage, type SearchParams } from '@/components/hq/QueuePage';
import { DoctorDesk } from '@/components/hq/DoctorDesk';
import { PageHead } from '@/components/line/PageHead';
import { Failed } from '@/components/line/Slip';
import type { Day } from '@/lib/doctor-day';
import { homeOf } from '@/lib/menu';
import { requireStaff } from '@/lib/staff';
import { hospitalPicked } from '@/lib/hospital';
import { createClient } from '@/lib/supabase/server';

/** Home: the screen a person starts from. Managers see the whole network, desks see their queue, doctors see their day. */
export default async function HomePage({ searchParams }: { searchParams: SearchParams }) {
  const { role, permissions, consultantId } = await requireStaff();
  if (!role) return <PageHead title="Welcome" sub="You are signed in, but no role has been given to you yet. Ask your supervisor to add your role." />;
  const home = homeOf(role.role_code, Boolean(consultantId));
  if (home === 'visitors') redirect('/visitors');
  if (home === 'day') { const { data } = await createClient().schema('crm').rpc('doctor_day'); return data ? <DoctorDesk first={data as Day} open={typeof searchParams.open === 'string' ? searchParams.open : null} /> : <div><PageHead title="My day" /><Failed /></div>; }
  if (home === 'road') { const h = await hospitalPicked(role); return <Command centre={h.id} name={h.name} money={permissions.has('financial.view')} wall={searchParams.wall === '1'} />; }
  return <QueuePage list="mine" params={searchParams} />;
}
