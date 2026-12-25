import { notFound } from 'next/navigation';
import { PatientCell, SubHead, Table } from '@/components/hq/Table';
import { ListFilter } from '@/components/line/ListFilter';
import { Failed } from '@/components/line/Slip';
import { dayMonth } from '@/lib/due';
import { getFilters } from '@/lib/filters';
import { plain, sexAge } from '@/lib/line';
import { requireStaff } from '@/lib/staff';
import { createClient } from '@/lib/supabase/server';

type Row = { id: string; name: string; h1: string; age: number | null; sex: string | null; what: string | null; doctor: string | null; advised_at: string; lost_reason: string | null; lost_to: string | null; closed_at: string | null; counsellor: string | null };

/** Patients advised surgery who did not go ahead with us in the last 60 days: why, and where they went. */
export default async function LostPage() {
  const { role, permissions } = await requireStaff();
  if (!permissions.has('case.view') && !permissions.has('leak.view')) notFound();
  const { data, error } = await createClient().schema('crm').rpc('surgery_board', { p_centre: role?.centre_id ?? getFilters().centre ?? null, p_tab: 'lost' });
  const rows = (data as { rows: Row[] } | null)?.rows ?? [];
  return (
    <div>
      <SubHead back="Surgery and admission" backTo="/cases" title="Lost patients" note={<span>in the last 60 days</span>} />
      {error ? <Failed /> : <>
        {rows.length > 8 ? <ListFilter list="lost" label="Name, operation, doctor or reason" /> : null}
        <Table id="lost" rows={rows} none="Nobody was lost in the last 60 days." href={(r) => (permissions.has('case.view') ? `/cases/${r.id}` : null)} cols={[
          { key: 'p', label: 'Patient', cell: (r) => <PatientCell name={r.name} h1={r.h1} age={sexAge(r.age, r.sex)} /> }, { key: 'w', label: 'Advised', cell: (r) => <span data-keep-words>{r.what}<span className="block text-xs text-slate-500">{plain(r.doctor)}</span></span> },
          { key: 'r', label: 'Why', cell: (r) => <span><span className="font-medium">{r.lost_reason ?? 'No reason given'}</span>{r.lost_to ? <span className="block text-xs text-slate-500" data-keep-words>{r.lost_to}</span> : null}</span> }, { key: 'c', label: 'Counsellor', cell: (r) => <span data-keep-words>{plain(r.counsellor) || '–'}</span> },
          { key: 'a', label: 'Advised on', right: true, cell: (r) => <span data-keep-words>{dayMonth(r.advised_at)}</span> }, { key: 'd', label: 'Lost on', right: true, cell: (r) => <span data-keep-words>{r.closed_at ? dayMonth(r.closed_at) : '–'}</span> },
        ]} />
      </>}
    </div>
  );
}
