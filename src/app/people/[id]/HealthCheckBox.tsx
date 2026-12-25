import Link from '@/components/shared/Link';
import { createClient } from '@/lib/supabase/server';
import { formatDateIST } from '@/lib/format';
import { HC_STATUS } from '@/lib/healthcheck';

/** Patient 360: health checks booked and done, with a button to book one. */
export async function HealthCheckBox({ personId, canBook }: { personId: string; canBook: boolean }) {
  const { data } = await createClient().schema('crm').from('health_check_live').select('id, plan_name, booked_for, status').eq('person_id', personId).order('booked_for', { ascending: false }).limit(4);
  const rows = (data ?? []) as { id: string; plan_name: string; booked_for: string; status: string }[];
  if (rows.length === 0 && !canBook) return null;
  return (
    <section className="card p-4">
      <h2 className="text-base font-semibold">Health checks</h2>
      {rows.length === 0 ? <p className="mt-1 text-sm text-slate-600">None yet.</p> : (
        <ul className="mt-2 space-y-1 text-sm">{rows.map((r) => <li key={r.id}><Link href={`/health-checks/${r.id}`} className="font-medium text-brand">{formatDateIST(`${r.booked_for}T12:00:00+05:30`)}</Link> · {r.plan_name} · {(HC_STATUS[r.status] ?? { label: r.status }).label}</li>)}</ul>
      )}
      {canBook ? <Link href={`/health-checks/new?person=${personId}`} className="mt-3 inline-flex h-11 items-center rounded-lg border border-slate-300 px-4 text-sm font-medium">Book a health check</Link> : null}
    </section>
  );
}
