import { createClient } from '@/lib/supabase/server';
import { requireStaff } from '@/lib/staff';
import { initials } from '@/lib/format';
import { dayLine, flagNames, type StayRow } from '@/lib/stay';
import { AutoRefresh } from '@/components/shared/AutoRefresh';

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The patient board for the nursing station or command room: bed numbers and initials only, never full names. */
export default async function InpatientWallPage({ searchParams }: { searchParams: { centre?: string } }) {
  const { permissions } = await requireStaff();
  const centre = searchParams.centre && uuid.test(searchParams.centre) ? searchParams.centre : null;
  type Row = StayRow & { id: string; full_name: string; consultant_name: string; bed_code: string | null; ward_name: string | null; pending_tasks: number; late_tasks: number };
  let rows: Row[] = [];
  if (permissions.has('bed.view') && centre) {
    const { data } = await createClient().schema('crm').from('inpatient_live')
      .select('id, full_name, consultant_name, bed_code, ward_name, pending_tasks, late_tasks, day_of_stay, expected_stay_days, expected_discharge_on, long_stay, no_discharge_date, no_plan_today, manual_flags')
      .eq('centre_id', centre).order('ward_order').order('ward_name').order('bed_code').limit(2000);
    rows = (data ?? []) as Row[];
  }
  return (
    <main className="min-h-screen bg-slate-900 p-6 text-white">
      <AutoRefresh seconds={5} />
      <h1 className="text-3xl font-semibold">Health1 in-patients · {rows.length}</h1>
      {!centre || !permissions.has('bed.view') ? <p className="mt-6 text-xl">Open this screen from In-patients.</p>
        : rows.length === 0 ? <p className="mt-6 text-2xl text-slate-300">No patient is admitted.</p> : (
        <table className="mt-5 w-full text-left text-xl">
          <thead className="text-base text-slate-300"><tr><th className="py-2 pr-4">Bed</th><th className="pr-4">Patient</th><th className="pr-4">Doctor</th><th className="pr-4">Day</th><th className="pr-4">Pending</th><th>Flags</th></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} className="border-t border-slate-700 align-top">
                <td className="py-3 pr-4 font-bold">{r.bed_code ?? '—'}<span className="block text-sm font-normal text-slate-400">{r.ward_name}</span></td>
                <td className="pr-4 pt-3">{initials(r.full_name)}</td>
                <td className="pr-4 pt-3">{r.consultant_name}</td>
                <td className={`pr-4 pt-3 ${r.long_stay ? 'font-bold text-red-300' : ''}`}>{dayLine(r).replace('Day ', '')}</td>
                <td className={`pr-4 pt-3 ${r.late_tasks > 0 ? 'font-bold text-red-300' : ''}`}>{r.pending_tasks}{r.late_tasks > 0 ? ` (${r.late_tasks} late)` : ''}</td>
                <td className="pt-3 text-base text-red-200">{flagNames(r).join(' · ')}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </main>
  );
}
