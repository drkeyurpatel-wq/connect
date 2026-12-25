import { notFound } from 'next/navigation';
import { PatientCell, SubHead, Table } from '@/components/hq/Table';
import { ListFilter } from '@/components/line/ListFilter';
import { Failed } from '@/components/line/Slip';
import { dayWord } from '@/lib/due';
import { getFilters } from '@/lib/filters';
import { plain, sexAge } from '@/lib/line';
import { requireStaff } from '@/lib/staff';
import { createClient } from '@/lib/supabase/server';

type Row = { id: string; person_id: string; name: string; h1: string; age: number | null; sex: string | null; test: string; doctor: string | null; status: string; next_step: string | null; since: string; reason: string | null };
const NEXT: Record<string, string> = { fine: 'All fine', call_now: 'The doctor spoke to the patient', come_back: 'Comes back to the doctor', surgery: 'Needs an operation' };

/** Tests that went all the way in the last two days: done, seen by the doctor, and the patient knows. */
export default async function TestsDonePage() {
  const { role, permissions } = await requireStaff();
  if (!permissions.has('order.view') && !permissions.has('opd.view')) notFound();
  const { data, error } = await createClient().schema('crm').rpc('tests_board', { p_centre: role?.centre_id ?? getFilters().centre ?? null, p_tab: 'done' });
  const rows = (data as { rows: Row[] } | null)?.rows ?? [];
  return (
    <div>
      <SubHead back="Tests" backTo="/diagnostics" title="Finished tests" note={<span>in the last two days</span>} />
      {error ? <Failed /> : <>
        {rows.length > 8 ? <ListFilter list="tests-done" label="Name, test or doctor" /> : null}
        <Table id="tests-done" rows={rows} none="Nothing was finished in the last two days." href={(r) => `/people/${r.person_id}`} cols={[
          { key: 'p', label: 'Patient', cell: (r) => <PatientCell name={r.name} h1={r.h1} age={sexAge(r.age, r.sex)} /> }, { key: 't', label: 'Test', cell: (r) => <span className="font-medium" data-keep-words>{r.test}</span> }, { key: 'd', label: 'Doctor', cell: (r) => <span data-keep-words>{plain(r.doctor)}</span> },
          { key: 'n', label: 'Result', cell: (r) => <span>{r.status === 'declined' ? r.reason ?? 'Did not want it' : NEXT[r.next_step ?? ''] ?? 'Done'}</span> }, { key: 'w', label: 'Finished', right: true, cell: (r) => <span data-keep-words>{dayWord(r.since)}</span> },
        ]} />
      </>}
    </div>
  );
}
