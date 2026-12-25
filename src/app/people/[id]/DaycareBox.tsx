import Link from '@/components/shared/Link';
import { createClient } from '@/lib/supabase/server';
import { formatDateTimeIST } from '@/lib/format';
import { DAYCARE_STATUS } from '@/lib/daycare';

/** Patient 360: the next day-care sessions, and a button to book. Shows nothing when there is none and the role cannot book. */
export async function DaycareBox({ personId, canManage, open }: { personId: string; canManage: boolean; open: boolean }) {
  const { data } = await createClient().schema('crm').from('daycare_session_live').select('id, purpose, starts_at, status, cycle_no, cycles_total')
    .eq('person_id', personId).gte('ends_at', new Date(Date.now() - 12 * 3600_000).toISOString()).neq('status', 'cancelled').order('starts_at').limit(4);
  const rows = (data ?? []) as { id: string; purpose: string; starts_at: string; status: string; cycle_no: number; cycles_total: number }[];
  if (rows.length === 0 && !(canManage && open)) return null;
  return (
    <section className="card p-4">
      <h2 className="text-base font-semibold">Day-care</h2>
      {rows.length === 0 ? <p className="mt-1 text-sm text-slate-600">Nothing booked.</p> : (
        <ul className="mt-2 space-y-1">
          {rows.map((r) => (
            <li key={r.id} className="text-sm">
              <Link href={`/daycare/${r.id}`} className="font-medium text-brand">{formatDateTimeIST(r.starts_at)}</Link>
              <span className="text-slate-700"> · {r.purpose}{r.cycles_total > 1 ? ` (${r.cycle_no} of ${r.cycles_total})` : ''} · {(DAYCARE_STATUS[r.status] ?? { label: r.status }).label}</span>
            </li>
          ))}
        </ul>
      )}
      {canManage && open ? <Link href={`/daycare/new?person=${personId}`} className="mt-3 inline-flex h-11 items-center rounded-lg border border-slate-300 px-4 text-sm font-medium">Book day-care</Link> : null}
    </section>
  );
}
