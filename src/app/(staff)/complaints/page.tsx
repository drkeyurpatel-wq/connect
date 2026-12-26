import { notFound } from 'next/navigation';
import Link from '@/components/shared/Link';
import { Bar, Pager } from '@/components/hq/List';
import { Seg } from '@/components/hq/Seg';
import { PatientCell, SubHead, Table } from '@/components/hq/Table';
import { Failed } from '@/components/line/Slip';
import { getFilters } from '@/lib/filters';
import { formatDateTimeIST, formatDuration } from '@/lib/format';
import { addressOf, pageOf, rowsOf, SIZE } from '@/lib/paged';
import { requireStaff } from '@/lib/staff';
import { createClient } from '@/lib/supabase/server';

type Row = { id: string; admission_id: string; department: string; detail: string | null; origin: string; created_at: string; closed_at: string | null; close_note: string | null; person: { full_name: string; health1_id: string } | null };
const ORIGIN: Record<string, string> = { round: 'From a bedside round', staff: 'Told to staff', request: 'From a patient request' };
const DEPARTMENT: Record<string, string> = { doctor: 'Doctor', nursing: 'Nursing', room: 'Room', food: 'Food', billing: 'Billing', other: 'Other' };

/** Complaints from patients in bed: open ones first, oldest first, each opening the patient's stay. */
export default async function ComplaintsPage({ searchParams }: { searchParams: { show?: string; page?: string } }) {
  const { role, permissions } = await requireStaff();
  if (!permissions.has('bed.view')) notFound();
  const centre = role?.centre_id ?? getFilters().centre ?? null; const closed = searchParams.show === 'closed'; const page = pageOf(searchParams.page); const [from, to] = rowsOf(page); const crm = createClient().schema('crm');
  let list = crm.from('complaint').select('id, admission_id, department, detail, origin, created_at, closed_at, close_note, person:person_id(full_name, health1_id)', { count: 'exact' }).is('deleted_at', null).eq('status', closed ? 'closed' : 'open').order(closed ? 'closed_at' : 'created_at', { ascending: !closed }).order('id').range(from, to);
  let other = crm.from('complaint').select('id', { count: 'exact', head: true }).is('deleted_at', null).eq('status', closed ? 'open' : 'closed');
  if (centre) { list = list.eq('centre_id', centre); other = other.eq('centre_id', centre); }
  const [found, rest] = await Promise.all([list, other]); const now = Date.now(); const n = { open: (closed ? rest.count : found.count) ?? 0, closed: (closed ? found.count : rest.count) ?? 0 };
  return (
    <div>
      <SubHead back="Patients in bed" backTo="/inpatients" title="Complaints from the wards" note={<><span>Each one is also in the</span> <Link href="/grievances" className="font-medium text-teal-800 hover:underline">grievance register</Link></>} />
      <Bar><Seg label="Complaints" current={closed ? 'closed' : 'open'} items={[{ key: 'open', label: 'Open', href: '/complaints', n: n.open, late: true }, { key: 'closed', label: 'Closed', href: '/complaints?show=closed', n: n.closed }]} /></Bar>
      {found.error && page === 0 ? <Failed /> : (
        <Table rows={(found.data ?? []) as unknown as Row[]} href={(r) => `/inpatients/${r.admission_id}?tab=needs#complaints`} none={closed ? 'No closed complaint yet.' : 'No open complaint. A complaint is opened from the page of a patient in bed, or on a bedside round.'} cols={[
          { key: 'p', label: 'Patient', cell: (r) => <PatientCell name={r.person?.full_name ?? 'Patient'} h1={r.person?.health1_id ?? ''} /> },
          { key: 'd', label: 'About', cell: (r) => <span><span className="font-medium">{DEPARTMENT[r.department] ?? r.department}</span><span className="block text-xs text-slate-500">{ORIGIN[r.origin] ?? r.origin}</span></span> },
          { key: 't', label: 'What was said', cell: (r) => <span className="break-words" data-keep-words>{r.detail ?? '–'}</span> },
          closed ? { key: 'c', label: 'How it was closed', cell: (r) => <span><span className="break-words" data-keep-words>{r.close_note ?? '–'}</span><span className="block text-xs text-slate-500" data-keep-words>{r.closed_at ? formatDateTimeIST(r.closed_at) : ''}</span></span> }
            : { key: 'o', label: 'Open for', right: true, cell: (r) => { const s = Math.max(0, Math.round((now - Date.parse(r.created_at)) / 1000)); return <span className={s > 86_400 ? 'font-semibold text-red-700' : ''}>{formatDuration(s)}</span>; } },
        ]} />)}
      <Pager page={page} size={SIZE} total={found.count ?? 0} to={(p) => addressOf('/complaints', { show: closed ? 'closed' : null, page: p })} />
    </div>
  );
}
