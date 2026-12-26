import type { Tone } from '@/components/hq/ui';
import { dayMonth } from '@/lib/due';
import { HC_STATUS } from '@/lib/healthcheck';
import { createClient } from '@/lib/supabase/server';
import { BoxList } from './BoxList';

const TONE: Record<string, Tone> = { arrived: 'warn', tests_done: 'warn', reviewed: 'good', done: 'good', no_show: 'bad' };
/** Health checks on the chart, booked and done. */
export async function HealthCheckBox({ personId, canBook }: { personId: string; canBook: boolean }) {
  const { data } = await createClient().schema('crm').from('health_check_live').select('id, plan_name, booked_for, status').eq('person_id', personId).order('booked_for', { ascending: false }).limit(5);
  const rows = (data ?? []) as { id: string; plan_name: string; booked_for: string; status: string }[]; if (rows.length === 0 && !canBook) return null;
  return <BoxList title="Health checks" none="None yet." add={canBook ? { href: `/health-checks/new?person=${personId}`, label: 'Book a health check' } : null} rows={rows.map((r) => ({ id: r.id, href: `/health-checks/${r.id}`, when: dayMonth(r.booked_for), what: r.plan_name, state: HC_STATUS[r.status]?.label ?? r.status, tone: TONE[r.status] }))} />;
}
