import Link from 'next/link';
import { createClient } from '@/lib/supabase/server';
import { requireStaff } from '@/lib/staff';
import { getFilters } from '@/lib/filters';
import { formatDateIST, formatDuration, formatTimeIST } from '@/lib/format';
import { todayIST } from '@/lib/appointments';
import { DISCHARGE_TYPE, PAYER_GROUP } from '@/lib/discharge';
import { StaffShell } from '@/components/staff/StaffShell';
import { FilterBar } from '@/components/shared/FilterBar';
import { AutoRefresh } from '@/components/shared/AutoRefresh';

type Row = {
  id: string; admission_id: string; full_name: string; discharge_type: string; payer_group: string; status: string; planned_on: string | null; fit_at: string | null;
  left_at: string | null; target_minutes: number | null; consultant_name: string; bed_code: string | null; ward_name: string | null; elapsed_seconds: number | null;
  steps_total: number; steps_closed: number; holding_step: string | null; holding_late_seconds: number | null; is_training: boolean;
};

function Practice() {
  return <span className="ml-2 rounded bg-slate-200 px-2 py-0.5 text-xs font-medium">Practice</span>;
}

/** The discharge board: every patient in discharge with the running clock and the step that is holding things up. */
export default async function DischargePage() {
  const { profile, role, permissions } = await requireStaff();
  const canView = permissions.has('bed.view');
  const filters = getFilters();
  const today = todayIST();
  let rows: Row[] = [];
  if (canView) {
    const crm = createClient().schema('crm');
    let q = crm.from('discharge_live')
      .select('id, admission_id, full_name, discharge_type, payer_group, status, planned_on, fit_at, left_at, target_minutes, consultant_name, bed_code, ward_name, elapsed_seconds, steps_total, steps_closed, holding_step, holding_late_seconds, is_training')
      .or(`status.neq.left,left_at.gte.${today}T00:00:00+05:30`).order('fit_at', { nullsFirst: false }).limit(1000);
    if (filters.centre) q = q.eq('centre_id', filters.centre);
    if (filters.consultant) q = q.eq('consultant_id', filters.consultant);
    const { data } = await q;
    rows = (data ?? []) as Row[];
    if (rows.length > 0) await crm.rpc('log_read', { p_table: 'discharge_case', p_row_id: null, p_person_id: null, p_centre_id: role?.centre_id ?? profile.home_centre_id });
  }
  const active = rows.filter((r) => r.status === 'in_progress');
  const planned = rows.filter((r) => r.status === 'planned').sort((a, b) => (a.planned_on ?? '').localeCompare(b.planned_on ?? ''));
  const left = rows.filter((r) => r.status === 'left');

  return (
    <StaffShell profile={profile} activeRole={role}>
      <AutoRefresh seconds={5} />
      <h1 className="text-xl font-semibold">Discharge</h1>
      {!canView ? (
        <p className="mt-5 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">Your role does not include the discharge board.</p>
      ) : (
        <>
          <div className="mt-3"><FilterBar fields={['centre', 'consultant']} path="/discharge" /></div>

          <h2 className="mt-5 text-base font-semibold">In discharge now ({active.length})</h2>
          {active.length === 0 ? <p className="mt-2 rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-600">Nobody is in discharge right now.</p> : (
            <ul className="mt-2 space-y-2">
              {active.map((r) => {
                const over = r.target_minutes !== null && (r.elapsed_seconds ?? 0) > r.target_minutes * 60;
                const stepLate = (r.holding_late_seconds ?? 0) > 0;
                return (
                  <li key={r.id}>
                    <Link href={`/discharge/${r.id}`} className={`block rounded-xl border p-4 ${over ? 'border-red-300 bg-red-50' : 'border-slate-200 bg-white'}`}>
                      <span className="flex flex-wrap items-baseline gap-x-2">
                        <span className={`text-2xl font-semibold ${over ? 'text-red-800' : ''}`}>{formatDuration(r.elapsed_seconds ?? 0)}</span>
                        <span className="text-sm text-slate-700">of {formatDuration((r.target_minutes ?? 0) * 60)} · {PAYER_GROUP[r.payer_group]}{r.discharge_type !== 'routine' ? ` · ${DISCHARGE_TYPE[r.discharge_type]}` : ''}</span>
                      </span>
                      <span className="mt-1 block break-words text-base font-medium">{r.full_name}{r.is_training ? <Practice /> : null}</span>
                      <span className="block text-sm text-slate-700">Bed {r.bed_code ?? '—'}{r.ward_name ? ` · ${r.ward_name}` : ''} · {r.consultant_name} · fit at {formatTimeIST(r.fit_at)}</span>
                      <span className="block text-sm text-slate-700">{r.steps_closed} of {r.steps_total} steps done</span>
                      {r.holding_step ? <span className={`mt-1 block break-words text-sm ${stepLate ? 'font-semibold text-red-800' : 'text-slate-800'}`}>Waiting on: {r.holding_step}{stepLate ? ` · ${formatDuration(r.holding_late_seconds ?? 0)} late` : ''}</span>
                        : <span className="mt-1 block text-sm font-semibold text-emerald-800">All steps done. Mark when the patient has left.</span>}
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}

          <h2 className="mt-6 text-base font-semibold">Planned ({planned.length})</h2>
          {planned.length === 0 ? <p className="mt-2 rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-600">No discharge is planned.</p> : (
            <ul className="mt-2 space-y-2">
              {planned.map((r) => (
                <li key={r.id}>
                  <Link href={`/inpatients/${r.admission_id}#discharge`} className="block rounded-xl border border-slate-200 bg-white p-4">
                    <span className="block break-words text-base font-medium">{r.full_name}{r.is_training ? <Practice /> : null}</span>
                    <span className="block text-sm text-slate-700">Bed {r.bed_code ?? '—'} · {r.consultant_name} · {r.planned_on === today ? 'today' : formatDateIST(r.planned_on)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}

          {left.length > 0 ? (
            <>
              <h2 className="mt-6 text-base font-semibold">Left today ({left.length})</h2>
              <ul className="mt-2 space-y-2">
                {left.map((r) => {
                  const over = r.target_minutes !== null && (r.elapsed_seconds ?? 0) > r.target_minutes * 60;
                  return (
                    <li key={r.id}>
                      <Link href={`/discharge/${r.id}`} className="block rounded-xl border border-slate-200 bg-white p-4">
                        <span className="block break-words text-base font-medium">{r.full_name}{r.is_training ? <Practice /> : null}</span>
                        <span className={`block text-sm ${over ? 'font-semibold text-red-800' : 'text-slate-700'}`}>Took {formatDuration(r.elapsed_seconds ?? 0)} of {formatDuration((r.target_minutes ?? 0) * 60)} · {PAYER_GROUP[r.payer_group]} · left {formatTimeIST(r.left_at)}</span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </>
          ) : null}
        </>
      )}
    </StaffShell>
  );
}
