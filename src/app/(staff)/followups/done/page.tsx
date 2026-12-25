import { notFound } from 'next/navigation';
import { Chip } from '@/components/hq/ui';
import { PatientCell, SubHead, Table } from '@/components/hq/Table';
import { ListFilter } from '@/components/line/ListFilter';
import { Failed } from '@/components/line/Slip';
import { readDay, todayIST } from '@/lib/appointments';
import { clock } from '@/lib/due';
import { getFilters } from '@/lib/filters';
import { FOLLOWUP_SAID } from '@/lib/followups';
import { plain } from '@/lib/line';
import { requireStaff } from '@/lib/staff';
import { createClient } from '@/lib/supabase/server';

type Row = { id: string; person_id: string; full_name: string; health1_id: string; consultant_name: string | null; title: string; status: string; outcome: string | null; attempts: number; red_flag: boolean; done_at: string | null };

/** What patients at home told us today. */
export default async function FollowupsDonePage({ searchParams }: { searchParams: { day?: string } }) {
  const { profile, role, permissions } = await requireStaff();
  if (!permissions.has('followup.view')) notFound();
  const centre = role?.centre_id ?? getFilters().centre ?? null; const day = searchParams.day ? readDay(searchParams.day) : todayIST(); const crm = createClient().schema('crm');
  let q = crm.from('followup_live').select('id, person_id, full_name, health1_id, consultant_name, title, status, outcome, attempts, red_flag, done_at').gte('done_at', `${day}T00:00:00+05:30`).lte('done_at', `${day}T23:59:59+05:30`).order('done_at', { ascending: false }).limit(500);
  if (centre) q = q.eq('centre_id', centre);
  const [{ data, error }] = await Promise.all([q, crm.rpc('log_read', { p_table: 'followup_task', p_row_id: null, p_person_id: null, p_centre_id: centre ?? profile.home_centre_id })]);
  const rows = (data ?? []) as Row[];
  return (
    <div>
      <SubHead back="Recovery at home" backTo="/followups" title="Done today" note={<><span data-keep-words>{rows.length}</span> <span>closed</span></>} />
      {error ? <Failed /> : <>
        {rows.length > 8 ? <ListFilter list="followups-done" label="Name or doctor" /> : null}
        <Table id="followups-done" rows={rows} none="No follow-up was closed today yet." href={(r) => `/followups/${r.id}`} cols={[
          { key: 'p', label: 'Patient', cell: (r) => <PatientCell name={r.full_name} h1={r.health1_id} /> }, { key: 'w', label: 'What', cell: (r) => <span><span>{r.title}</span><span className="block text-xs text-slate-500" data-keep-words>{plain(r.consultant_name)}</span></span> },
          { key: 's', label: 'What the patient said', cell: (r) => <span className="inline-flex items-center gap-1.5"><Chip tone={r.red_flag ? 'bad' : r.status === 'missed' ? 'warn' : 'none'}>{r.status === 'missed' ? 'Not reached' : FOLLOWUP_SAID[r.outcome ?? ''] ?? 'Closed'}</Chip></span> }, { key: 't', label: 'Tries', right: true, cell: (r) => r.attempts },
          { key: 'd', label: 'At', right: true, cell: (r) => <span data-keep-words>{r.done_at ? clock(r.done_at) : '–'}</span> },
        ]} />
      </>}
    </div>
  );
}
