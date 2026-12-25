import Link from '@/components/shared/Link';
import { createClient } from '@/lib/supabase/server';
import { requireStaff } from '@/lib/staff';
import { getFilters } from '@/lib/filters';
import { formatDateTimeIST, formatDuration } from '@/lib/format';
import { StaffShell } from '@/components/staff/StaffShell';
import { FilterBar } from '@/components/shared/FilterBar';

type Row = {
  id: string; admission_id: string; department: string; detail: string | null; origin: string; status: string; created_at: string; closed_at: string | null; close_note: string | null;
  person: { full_name: string; health1_id: string } | null;
};

const ORIGIN: Record<string, string> = { round: 'From a bedside round', staff: 'Told to staff', request: 'From a patient request' };
const DEPARTMENT: Record<string, string> = { doctor: 'Doctor', nursing: 'Nursing', room: 'Room', food: 'Food', billing: 'Billing', other: 'Other' };

/** Complaints from in-patients: open ones first, oldest first, each opening the patient's stay. */
export default async function ComplaintsPage({ searchParams }: { searchParams: { show?: string } }) {
  const { profile, role, permissions } = await requireStaff();
  const canView = permissions.has('bed.view');
  const filters = getFilters();
  const closed = searchParams.show === 'closed';
  let rows: Row[] = [];
  if (canView) {
    let q = createClient().schema('crm').from('complaint')
      .select('id, admission_id, department, detail, origin, status, created_at, closed_at, close_note, person:person_id(full_name, health1_id)')
      .is('deleted_at', null).eq('status', closed ? 'closed' : 'open')
      .order(closed ? 'closed_at' : 'created_at', { ascending: !closed }).limit(300);
    if (filters.centre) q = q.eq('centre_id', filters.centre);
    const { data } = await q;
    rows = (data ?? []) as unknown as Row[];
  }
  const now = Date.now();
  return (
    <StaffShell profile={profile} activeRole={role}>
      <h1 className="page-title">Complaints</h1>
      <p className="mt-1 text-sm text-slate-600">From patients in a bed. Open a complaint to see the stay and close it with a note. Each one is also in the <Link href="/grievances" className="font-medium text-brand">grievance register</Link>.</p>
      {!canView ? <p className="mt-5 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">Your role does not include in-patients.</p> : (
        <>
          <div className="mt-3"><FilterBar fields={['centre']} path="/complaints" /></div>
          <div className="mt-3 flex gap-2">
            <Link href="/complaints" aria-current={!closed ? 'page' : undefined} className={`flex h-11 items-center rounded-lg border px-4 text-sm font-medium ${!closed ? 'border-brand bg-brand text-brand-fg' : 'border-slate-300 bg-white'}`}>Open</Link>
            <Link href="/complaints?show=closed" aria-current={closed ? 'page' : undefined} className={`flex h-11 items-center rounded-lg border px-4 text-sm font-medium ${closed ? 'border-brand bg-brand text-brand-fg' : 'border-slate-300 bg-white'}`}>Closed</Link>
          </div>
          {rows.length === 0 ? (
            <p className="mt-4 card p-5 text-base text-slate-700">{closed ? 'No closed complaint yet.' : 'No open complaint. Complaints are opened from a patient’s stay or a bedside round.'}</p>
          ) : (
            <ul className="mt-4 space-y-2">
              {rows.map((r) => (
                <li key={r.id}>
                  <Link href={`/inpatients/${r.admission_id}?tab=needs#complaints`} className="block card p-4 hover:border-brand">
                    <span className="block text-base font-semibold">{DEPARTMENT[r.department] ?? r.department}{r.person ? ` · ${r.person.full_name} (${r.person.health1_id})` : ''}</span>
                    {r.detail ? <span className="block break-words text-sm text-slate-800">{r.detail}</span> : null}
                    <span className="block text-sm text-slate-600">
                      {ORIGIN[r.origin] ?? r.origin} · {closed && r.closed_at ? `closed ${formatDateTimeIST(r.closed_at)}` : `open for ${formatDuration(Math.max(0, Math.round((now - Date.parse(r.created_at)) / 1000)))}`}
                    </span>
                    {closed && r.close_note ? <span className="block text-sm text-slate-700">{r.close_note}</span> : null}
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </StaffShell>
  );
}
