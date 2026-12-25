import { notFound } from 'next/navigation';
import { PatientCell, SubHead, Table } from '@/components/hq/Table';
import { ListFilter } from '@/components/line/ListFilter';
import { Failed } from '@/components/line/Slip';
import { dayMonth } from '@/lib/due';
import { getFilters } from '@/lib/filters';
import { place, sexAge } from '@/lib/line';
import { requireStaff } from '@/lib/staff';
import { createClient } from '@/lib/supabase/server';

type Row = { id: string; name: string; h1: string; age: number | null; sex: string | null; source: string; speciality: string | null; concern: string | null; centre: string | null; owner: string | null; closed_at: string; reason: string | null; until: string | null };

/** Enquiries closed in the last 60 days, with the reason. This is where the call centre learns why people say no. */
export default async function ClosedEnquiriesPage() {
  const { role, permissions } = await requireStaff();
  if (!permissions.has('lead.view')) notFound();
  const { data, error } = await createClient().schema('crm').rpc('leads_board', { p_centre: role?.centre_id ?? getFilters().centre ?? null, p_tab: 'closed', p_speciality: null, p_source: null, p_from: null, p_to: null });
  const rows = ((data as { rows: Row[] } | null)?.rows ?? []);
  return (
    <div>
      <SubHead back="Enquiries" backTo="/leads" title="Closed enquiries" note={<><span>in the last 60 days</span></>} />
      {error ? <Failed /> : <>
        {rows.length > 8 ? <ListFilter list="closed" label="Name, reason or source" /> : null}
        <Table id="closed" rows={rows} none="Nothing was closed in the last 60 days." href={(r) => `/leads/${r.id}`} cols={[
          { key: 'p', label: 'Patient', cell: (r) => <PatientCell name={r.name} h1={r.h1} age={sexAge(r.age, r.sex)} /> }, { key: 'w', label: 'Asked for', cell: (r) => <span data-keep-words={r.concern ? true : undefined}>{r.concern ?? r.speciality ?? '–'}</span> },
          { key: 's', label: 'Came from', cell: (r) => <span>{r.source}</span> }, { key: 'r', label: 'Reason', cell: (r) => <span><span className="font-medium">{r.reason ?? 'Came to us'}</span>{r.until ? <span className="block text-xs text-slate-500"><span>call again on</span> <span data-keep-words>{dayMonth(r.until)}</span></span> : null}</span> },
          { key: 'o', label: 'Person', cell: (r) => <span data-keep-words>{r.owner ?? '–'}</span> }, { key: 'c', label: 'Hospital', cell: (r) => <span data-keep-words>{place(r.centre)}</span> }, { key: 'd', label: 'Closed on', right: true, cell: (r) => <span data-keep-words>{dayMonth(r.closed_at)}</span> },
        ]} />
      </>}
    </div>
  );
}
