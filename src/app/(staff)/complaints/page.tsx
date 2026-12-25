import Link from '@/components/shared/Link';
import { createClient } from '@/lib/supabase/server';
import { requireStaff } from '@/lib/staff';
import { getFilters } from '@/lib/filters';
import { formatDateTimeIST, formatDuration } from '@/lib/format';
import { StaffShell } from '@/components/staff/StaffShell';
import { Seg } from '@/components/hq/Seg';
import { PatientCell, SubHead, Table } from '@/components/hq/Table';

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
      <SubHead back="Patients in bed" backTo="/inpatients" title="Complaints from the wards" note={<><span>Each one is also in the</span> <Link href="/grievances" className="font-medium text-teal-800 hover:underline">grievance register</Link></>}>
        <Seg label="Complaints" current={closed ? 'closed' : 'open'} items={[{ key: 'open', label: 'Open', href: '/complaints' }, { key: 'closed', label: 'Closed', href: '/complaints?show=closed' }]} />
      </SubHead>
      {!canView ? <p className="mt-5 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">Your role does not include in-patients.</p> : (
        <Table rows={rows} href={(r) => `/inpatients/${r.admission_id}?tab=needs#complaints`} none={closed ? 'No closed complaint yet.' : 'No open complaint. A complaint is opened from the page of a patient in bed, or on a bedside round.'} cols={[
          { key: 'p', label: 'Patient', cell: (r) => <PatientCell name={r.person?.full_name ?? 'Patient'} h1={r.person?.health1_id ?? ''} /> },
          { key: 'd', label: 'About', cell: (r) => <span><span className="font-medium">{DEPARTMENT[r.department] ?? r.department}</span><span className="block text-xs text-slate-500">{ORIGIN[r.origin] ?? r.origin}</span></span> },
          { key: 't', label: 'What was said', cell: (r) => <span className="break-words" data-keep-words>{r.detail ?? '–'}</span> },
          closed ? { key: 'c', label: 'How it was closed', cell: (r) => <span><span className="break-words" data-keep-words>{r.close_note ?? '–'}</span><span className="block text-xs text-slate-500" data-keep-words>{r.closed_at ? formatDateTimeIST(r.closed_at) : ''}</span></span> }
            : { key: 'o', label: 'Open for', right: true, cell: (r) => { const s = Math.max(0, Math.round((now - Date.parse(r.created_at)) / 1000)); return <span className={s > 86_400 ? 'font-semibold text-red-700' : ''}>{formatDuration(s)}</span>; } },
        ]} />
      )}
    </StaffShell>
  );
}
