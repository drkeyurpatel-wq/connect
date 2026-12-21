import { notFound } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { requireStaff } from '@/lib/staff';
import { todayIST } from '@/lib/appointments';
import { AutoRefresh } from '@/components/shared/AutoRefresh';

/** The wall screen at the registration desk: how many have arrived. Numbers only, no names. */
export default async function EventWallPage({ params }: { params: { id: string } }) {
  await requireStaff();
  const crm = createClient().schema('crm');
  const { data } = await crm.from('programme_summary').select('id, name, registered, attended').eq('id', params.id).maybeSingle();
  const ev = data as { id: string; name: string; registered: number; attended: number } | null;
  if (!ev) notFound();
  const { count } = await crm.from('programme_checkin').select('id', { count: 'exact', head: true })
    .eq('programme_id', ev.id).eq('scan_type', 'checkin').is('deleted_at', null).gte('scanned_at', `${todayIST()}T00:00:00+05:30`);
  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-slate-900 p-6 text-center text-white">
      <AutoRefresh seconds={10} />
      <h1 className="text-3xl font-semibold">{ev.name}</h1>
      <p className="mt-10 text-2xl text-slate-300">Arrived today</p>
      <p className="text-[9rem] font-bold leading-none">{count ?? 0}</p>
      <p className="mt-8 text-2xl text-slate-300">{ev.attended} of {ev.registered} registered delegates have come so far</p>
    </main>
  );
}
