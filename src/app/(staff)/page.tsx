import { redirect } from 'next/navigation';
import { Command } from '@/components/hq/Command';
import { QueuePage, type SearchParams } from '@/components/hq/QueuePage';
import { DoctorDesk } from '@/components/hq/DoctorDesk';
import { ListHead } from '@/components/hq/List';
import { Panel } from '@/components/hq/ui';
import { Failed } from '@/components/line/Slip';
import type { Day } from '@/lib/doctor-day';
import { homeOf } from '@/lib/menu';
import { requireStaff } from '@/lib/staff';
import { firstWays } from '@/lib/start';
import { hospitalPicked } from '@/lib/hospital';
import { createClient } from '@/lib/supabase/server';

/** Home: the screen a person starts from. Managers see the whole network, desks see their queue, doctors see their day. */
export default async function HomePage({ searchParams }: { searchParams: SearchParams }) {
  const { role, permissions, consultantId } = await requireStaff();
  if (!role) return <Panel className="mx-auto mt-6 max-w-lg px-6 py-8 text-center lg:mt-14"><h1 className="text-xl font-semibold tracking-tight">Welcome</h1><p className="mt-2 text-grid text-slate-700">You are signed in, but no role has been given to you yet. Ask your supervisor to add your role.</p></Panel>;
  // A doctor's sign-in that nobody has joined to a doctor sees no patient at all: say so, and say who can put it right.
  if (role.role_code === 'consultant' && !consultantId) return <Panel className="mx-auto mt-6 max-w-lg px-6 py-8 text-center lg:mt-14"><h1 className="text-xl font-semibold tracking-tight">Your sign-in is not joined to a doctor yet</h1><p className="mt-2 text-grid text-slate-700">Until then you see no patients. Ask the unit head or the app admin to open Settings, Staff, your name, and choose the doctor.</p></Panel>;
  const home = homeOf(role.role_code, Boolean(consultantId));
  if (home === 'visitors') redirect('/visitors');
  if (home === 'day') { const { data } = await createClient().schema('crm').rpc('doctor_day'); return data ? <DoctorDesk first={data as Day} open={typeof searchParams.open === 'string' ? searchParams.open : null} /> : <div><ListHead title="My day" /><Failed /></div>; }
  if (home === 'road') { const h = await hospitalPicked(role); return <Command centre={h.id} name={h.name} money={permissions.has('financial.view')} wall={searchParams.wall === '1'} setup={permissions.has('masters.manage')} ways={firstWays((p) => permissions.has(p))} />; }
  return <QueuePage list="mine" params={searchParams} />;
}
