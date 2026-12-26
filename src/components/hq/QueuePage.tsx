import { notFound } from 'next/navigation';
import { Failed } from '@/components/line/Slip';
import { getFilters } from '@/lib/filters';
import { firstSort, readParams, stopOf, type ListKey, type QueueData } from '@/lib/line';
import { requireStaff } from '@/lib/staff';
import { startsFor } from '@/lib/start';
import { createClient } from '@/lib/supabase/server';
import Link from '@/components/shared/Link';
import { Queue } from './Queue';

export type SearchParams = Record<string, string | string[] | undefined>;
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TITLES: Record<'mine' | 'late' | 'risk', [string, string]> = { mine: ['My work', 'Nothing is waiting for you.'], late: ['Not followed up', 'Every patient has been followed up.'], risk: ['Most likely to be lost', 'Nobody is at high risk.'] };

/** A work queue as a screen: the first page comes with the screen, everything after that is fetched by the list itself. */
export async function QueuePage({ list, params, actions, above }: { list: ListKey; params: SearchParams; actions?: (has: (p: string) => boolean) => React.ReactNode; above?: React.ReactNode }) {
  const { role, permissions } = await requireStaff(); const has = (p: string) => permissions.has(p);
  // A manager looks at the list of another desk. Whether that is allowed is decided in the database.
  const code = list === 'mine' && typeof params.desk === 'string' && /^[a-z_]{2,40}$/.test(params.desk) ? params.desk : null;
  const desk = code && has('journey.manage') ? ((await createClient().schema('crm').from('role').select('id, name').eq('code', code).is('deleted_at', null).maybeSingle()).data as { id: string; name: string } | null) : null;
  if (code && !desk) notFound();
  const as = desk?.id ?? role?.role_id ?? null;
  const centre = role?.centre_id ?? getFilters().centre ?? null; const one = (k: string) => { const v = params[k]; return typeof v === 'string' ? v : null; };
  const p = readParams(one); const id = (v: string) => (uuid.test(v) ? v : null); const open = one('open'); const s = p.sort ? { sort: p.sort, up: p.up } : firstSort(list);
  const { data, error } = await createClient().schema('crm').rpc('queue', { p: { ...p, ...s, stop: list, centre, role: as, doctor: id(p.doctor), staff: id(p.staff), speciality: id(p.speciality), facets: true, size: 50 } });
  if (error?.code === '42501') notFound();
  if (error || !data) return <Failed />;
  const stop = stopOf(list); const [title, none] = stop ? [stop.title, stop.none] : TITLES[list as 'mine' | 'late' | 'risk'];
  return <Queue key={`${list}|${centre}|${role?.staff_role_id}|${code ?? ''}`} list={list} title={desk ? desk.name : title} none={desk ? 'Nothing is waiting at this desk.' : none} centre={centre} network={!centre} role={as} desk={desk ? code : null} first={data as QueueData} params={p} start={list === 'mine' && !desk ? startsFor(role?.role_code ?? null, has) : undefined} open={open && /^[a-z_]{2,20}:[0-9a-f-]{36}$/i.test(open) ? open : null}
    can={{ give: has('journey.manage') || has('lead.assign') || list === 'mine', download: has('export.bulk'), money: has('financial.view') }} actions={actions?.(has)} above={desk ? <p className="mt-1 text-grid text-slate-600"><span>You are looking at the work of this desk.</span> <Link href="/work" className="font-medium text-teal-800 underline underline-offset-2">Back to my own work</Link></p> : above} />;
}
