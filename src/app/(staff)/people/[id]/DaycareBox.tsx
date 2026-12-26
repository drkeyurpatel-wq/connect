import type { Tone } from '@/components/hq/ui';
import { DAYCARE_STATUS } from '@/lib/daycare';
import { clock, dayMonth } from '@/lib/due';
import { createClient } from '@/lib/supabase/server';
import { BoxList } from './BoxList';

type Row = { id: string; purpose: string; starts_at: string; status: string; cycle_no: number; cycles_total: number }; const TONE: Record<string, Tone> = { arrived: 'warn', in_chair: 'good', done: 'good', no_show: 'bad' };
/** Day-care on the chart: the next sessions first, then the last ones. Shows nothing when there is none and the desk cannot book. */
export async function DaycareBox({ personId, canManage, open }: { personId: string; canManage: boolean; open: boolean }) {
  const crm = createClient().schema('crm'); const all = () => crm.from('daycare_session_live').select('id, purpose, starts_at, status, cycle_no, cycles_total').eq('person_id', personId); const edge = new Date(Date.now() - 12 * 3600_000).toISOString();
  const [next, past] = await Promise.all([all().gte('ends_at', edge).neq('status', 'cancelled').order('starts_at').limit(5), all().lt('ends_at', edge).order('starts_at', { ascending: false }).limit(3)]); const rows = [...((next.data ?? []) as Row[]), ...((past.data ?? []) as Row[])];
  if (rows.length === 0 && !(canManage && open)) return null;
  return <BoxList title="Day-care" none="Nothing booked." add={canManage && open ? { href: `/daycare/new?person=${personId}`, label: 'Book day-care' } : null} rows={rows.map((r) => ({ id: r.id, href: `/daycare/${r.id}`, when: `${dayMonth(r.starts_at)}, ${clock(r.starts_at)}`, what: r.purpose, more: r.cycles_total > 1 ? `${r.cycle_no}/${r.cycles_total}` : null, state: DAYCARE_STATUS[r.status]?.label ?? r.status, tone: TONE[r.status] }))} />;
}
