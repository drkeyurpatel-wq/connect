import Link from 'next/link';
import { createClient } from '@/lib/supabase/server';
import { requireStaff } from '@/lib/staff';
import { getFilters } from '@/lib/filters';
import { formatDateIST } from '@/lib/format';
import { StaffShell } from '@/components/staff/StaffShell';
import { FilterBar } from '@/components/shared/FilterBar';

type Row = { centre_id: string; centre_name: string; day: string; beds: number; expected_in: number; expected_out: number; in_bed_end: number };

/** Beds for the next 7 days: who is expected in and out, and how full each centre would be at the end of each day. */
export default async function BedForecast() {
  const { profile, role, permissions } = await requireStaff();
  const can = permissions.has('bed.view');
  const filters = getFilters();
  const { data } = can ? await createClient().schema('crm').rpc('occupancy_forecast', { p_centre: filters.centre ?? null, p_days: 7 }) : { data: [] };
  const rows = (data ?? []) as Row[];
  const centres = Array.from(new Map(rows.map((r) => [r.centre_id, r.centre_name])).entries());
  return (
    <StaffShell profile={profile} activeRole={role}>
      <Link href="/beds" className="text-sm font-medium text-brand">‹ Beds</Link>
      <h1 className="mt-2 text-xl font-semibold">Beds for the next 7 days</h1>
      {!can ? <p className="mt-5 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">Your role does not include beds.</p> : (
        <>
          <div className="mt-3"><FilterBar fields={['centre']} path="/beds/forecast" /></div>
          <p className="mt-3 text-sm">Coming in are the admission dates booked. Going home are the expected discharge dates; today also counts those that are overdue. A patient with no expected discharge date is counted as staying.</p>
          {centres.length === 0 ? <p className="mt-4 rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-600">No centre to show.</p> : centres.map(([id, name]) => (
            <section key={id} className="mt-4 rounded-xl border border-slate-200 bg-white p-4">
              <h2 className="text-base font-semibold">{name}</h2>
              <table className="mt-2 w-full text-sm">
                <thead><tr className="text-left text-xs text-slate-600"><th className="py-1 font-medium">Day</th><th className="py-1 text-right font-medium">Coming in</th><th className="py-1 text-right font-medium">Going home</th><th className="py-1 text-right font-medium">In bed at end</th></tr></thead>
                <tbody>
                  {rows.filter((r) => r.centre_id === id).map((r, i) => {
                    const over = r.beds > 0 && r.in_bed_end > r.beds;
                    return (
                      <tr key={r.day} className="border-t border-slate-100">
                        <td className="py-2">{i === 0 ? 'Today' : i === 1 ? 'Tomorrow' : formatDateIST(`${r.day}T12:00:00+05:30`)}</td>
                        <td className="py-2 text-right">{r.expected_in}</td>
                        <td className="py-2 text-right">{r.expected_out}</td>
                        <td className={`py-2 text-right font-semibold ${over ? 'text-red-700' : ''}`}>{r.in_bed_end} of {r.beds}{over ? ' · short of beds' : ''}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </section>
          ))}
        </>
      )}
    </StaffShell>
  );
}
