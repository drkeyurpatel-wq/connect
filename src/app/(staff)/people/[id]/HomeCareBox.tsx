import type { Tone } from '@/components/hq/ui';
import { dayMonth } from '@/lib/due';
import { HC_REQ_STATUS, serviceText } from '@/lib/homecare';
import { createClient } from '@/lib/supabase/server';
import { BoxList } from './BoxList';

const TONE: Record<string, Tone> = { requested: 'warn', active: 'good', done: 'good' };
/** Care at home on the chart, with how many of the visits were made. */
export async function HomeCareBox({ personId, canAdd }: { personId: string; canAdd: boolean }) {
  const { data } = await createClient().schema('crm').from('home_care_live').select('id, services, start_on, status, visits_done, visits_planned').eq('person_id', personId).order('created_at', { ascending: false }).limit(5);
  const rows = (data ?? []) as { id: string; services: string[]; start_on: string; status: string; visits_done: number; visits_planned: number }[]; if (rows.length === 0 && !canAdd) return null;
  return <BoxList title="Care at home" none="None arranged." add={canAdd ? { href: `/home-care/new?person=${personId}`, label: 'Arrange care at home' } : null} rows={rows.map((r) => ({ id: r.id, href: `/home-care/${r.id}`, when: dayMonth(r.start_on), what: serviceText(r.services), more: r.visits_planned > 0 ? `${r.visits_done}/${r.visits_planned}` : null, state: HC_REQ_STATUS[r.status]?.label ?? r.status, tone: TONE[r.status] }))} />;
}
