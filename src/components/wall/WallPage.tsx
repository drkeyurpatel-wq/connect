import { notFound } from 'next/navigation';
import { hospitalPicked } from '@/lib/hospital';
import { place } from '@/lib/line';
import { IDLE_MINUTES, requireStaff } from '@/lib/staff';
import { createClient } from '@/lib/supabase/server';
import type { WallData, WallKind } from '@/lib/wall';
import { WallStaff } from './WallStaff';

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** Who may look at which picture; for an event the database decides. */
const DOOR: Record<WallKind, string | null> = { opd: 'opd.view', beds: 'bed.view', stays: 'bed.view', command: 'line.view', event: null };
const NAME: Partial<Record<WallKind, string>> = { opd: 'Waiting room', beds: 'Beds', stays: 'In-patients' }; const PATH: Partial<Record<WallKind, string>> = { opd: '/opd/wall', beds: '/beds/wall', stays: '/inpatients/wall' };

/** A wall screen seen by a colleague: the hospital in the address, else their own, else they pick one. The command centre also shows all of them. */
export async function WallPage({ kind, centre: asked, event }: { kind: WallKind; centre?: string; event?: string }) {
  const { role, permissions } = await requireStaff(); const door = DOOR[kind]; if ((door && !permissions.has(door)) || (kind === 'event' && !uuid.test(event ?? ''))) notFound();
  const crm = createClient().schema('crm'); const centre = asked && uuid.test(asked) ? asked : kind === 'event' ? null : (await hospitalPicked(role)).id;
  if (!centre && kind !== 'command' && kind !== 'event') {
    const { data } = await crm.from('centre').select('id, name').eq('active', true).is('deleted_at', null).order('display_order').order('name');
    return (
      <main className="grid min-h-screen place-items-center bg-ink-900 p-6 text-white"><div className="w-full max-w-md"><h1 className="text-xl font-semibold"><span>{NAME[kind]}</span>: <span>which hospital?</span></h1>
        <ul className="mt-4 grid gap-2">{((data ?? []) as { id: string; name: string }[]).map((c) => <li key={c.id}><a href={`${PATH[kind]}?centre=${c.id}`} data-keep-words className="block rounded-md bg-white/10 px-4 py-3 text-lg font-medium hover:bg-white/20">{place(c.name)}</a></li>)}</ul></div></main>
    );
  }
  const { data, error } = await crm.rpc('wall_now', { p_kind: kind, p_centre: centre, p_programme: event ?? null }); if (error || !data) notFound();
  return <WallStaff first={data as WallData} kind={kind} centre={centre} event={event ?? null} idle={IDLE_MINUTES} setUp={permissions.has('masters.manage')} />;
}
