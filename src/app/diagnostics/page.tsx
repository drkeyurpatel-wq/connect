import Link from 'next/link';
import { createClient } from '@/lib/supabase/server';
import { requireStaff } from '@/lib/staff';
import { getFilters } from '@/lib/filters';
import { formatDuration, formatTimeIST } from '@/lib/format';
import { ORDER_STATUS, URGENCY, orderNextSteps } from '@/lib/orders';
import { StaffShell } from '@/components/staff/StaffShell';
import { FilterBar } from '@/components/shared/FilterBar';
import { AutoRefresh } from '@/components/shared/AutoRefresh';
import { OrderStepButton } from './OrderForms';

type Row = {
  id: string; admission_id: string; full_name: string; order_kind: string; test_name: string; urgency: string; status: string; ordered_at: string;
  bed_code: string | null; ward_name: string | null; consultant_name: string; seconds_left: number | null; is_training: boolean;
};

/** The diagnostics desk's queue: open lab and radiology orders, most urgent first, with one button for the next step. */
export default async function DiagnosticsPage({ searchParams }: { searchParams: { kind?: string } }) {
  const { profile, role, permissions } = await requireStaff();
  const canView = permissions.has('order.view');
  const canManage = permissions.has('order.manage');
  const filters = getFilters();
  const kind = searchParams.kind === 'lab' || searchParams.kind === 'radiology' ? searchParams.kind : null;
  let rows: Row[] = [];
  if (canView) {
    const crm = createClient().schema('crm');
    let q = crm.from('order_live').select('id, admission_id, full_name, order_kind, test_name, urgency, status, ordered_at, bed_code, ward_name, consultant_name, seconds_left, is_training')
      .in('status', ['ordered', 'collected', 'done']).order('urgency_order').order('due_at', { nullsFirst: false }).limit(1000);
    if (filters.centre) q = q.eq('centre_id', filters.centre);
    if (filters.consultant) q = q.eq('consultant_id', filters.consultant);
    const { data } = await q;
    rows = (data ?? []) as Row[];
    if (rows.length > 0) await crm.rpc('log_read', { p_table: 'order_status', p_row_id: null, p_person_id: null, p_centre_id: role?.centre_id ?? profile.home_centre_id });
  }
  const shown = kind ? rows.filter((r) => r.order_kind === kind) : rows;
  const tabs: [string | null, string, number][] = [[null, 'All', rows.length], ['lab', 'Lab', rows.filter((r) => r.order_kind === 'lab').length], ['radiology', 'Radiology', rows.filter((r) => r.order_kind === 'radiology').length]];

  return (
    <StaffShell profile={profile} activeRole={role}>
      <AutoRefresh seconds={10} />
      <h1 className="text-xl font-semibold">Lab and radiology</h1>
      {!canView ? (
        <p className="mt-5 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">Your role does not include lab and radiology orders.</p>
      ) : (
        <>
          <div className="mt-3"><FilterBar fields={['centre', 'consultant']} path="/diagnostics" /></div>
          <div className="mt-4 grid grid-cols-3 gap-2">
            {tabs.map(([value, label, n]) => (
              <Link key={label} href={value ? `/diagnostics?kind=${value}` : '/diagnostics'} className={`rounded-xl border border-slate-200 bg-white p-3 ${kind === value ? 'ring-2 ring-brand' : ''}`}>
                <span className="block text-2xl font-semibold">{n}</span><span className="block text-sm">{label}</span>
              </Link>
            ))}
          </div>
          {shown.length === 0 ? <p className="mt-4 rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-600">No order is waiting.</p> : (
            <ul className="mt-4 space-y-2">
              {shown.map((r) => {
                const late = r.seconds_left !== null && r.seconds_left < 0;
                return (
                  <li key={r.id} className={`rounded-xl border p-4 ${late ? 'border-red-300 bg-red-50' : 'border-slate-200 bg-white'}`}>
                    <p className="flex flex-wrap items-baseline gap-x-2">
                      <span className="break-words text-base font-semibold">{r.test_name}</span>
                      <span className="text-sm">{r.order_kind === 'lab' ? 'Lab' : 'Radiology'}</span>
                      {r.urgency !== 'routine' ? <span className={`rounded px-2 py-0.5 text-xs font-semibold ${r.urgency === 'stat' ? 'bg-red-100 text-red-900' : 'bg-amber-100 text-amber-900'}`}>{URGENCY[r.urgency]}</span> : null}
                      {r.is_training ? <span className="rounded bg-slate-200 px-2 py-0.5 text-xs font-medium">Practice</span> : null}
                    </p>
                    <p className="break-words text-sm text-slate-700"><Link href={`/inpatients/${r.admission_id}`} className="font-medium text-brand">{r.full_name}</Link> · bed {r.bed_code ?? '—'}{r.ward_name ? ` · ${r.ward_name}` : ''} · {r.consultant_name}</p>
                    <p className={`text-sm ${late ? 'font-semibold text-red-800' : 'text-slate-700'}`}>{ORDER_STATUS[r.order_kind][r.status]} · ordered {formatTimeIST(r.ordered_at)}
                      {r.seconds_left === null ? '' : r.seconds_left >= 0 ? ` · ${formatDuration(r.seconds_left)} left` : ` · ${formatDuration(-r.seconds_left)} late`}</p>
                    {canManage ? (
                      <div className="mt-3 grid gap-2 sm:grid-cols-2">
                        {orderNextSteps(r.order_kind, r.status).map((s) => <OrderStepButton key={s.label} orderId={r.id} step={s.step} label={s.label} tone={s.tone} critical={s.critical} />)}
                      </div>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          )}
        </>
      )}
    </StaffShell>
  );
}
