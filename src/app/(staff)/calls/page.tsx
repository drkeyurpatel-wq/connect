import Link from '@/components/shared/Link';
import { createClient } from '@/lib/supabase/server';
import { requireStaff } from '@/lib/staff';
import { getFilters } from '@/lib/filters';
import { formatDateTimeIST, formatDuration } from '@/lib/format';
import { StaffShell } from '@/components/staff/StaffShell';
import { FilterBar } from '@/components/shared/FilterBar';
import { Seg } from '@/components/hq/Seg';
import { PatientCell, SubHead, Table } from '@/components/hq/Table';
import { btn, Chip } from '@/components/hq/ui';
import { Bar, Find, Pager } from '@/components/hq/List';
import { Failed } from '@/components/line/Slip';
import { addressOf, anyHas, pageOf, rowsOf, SIZE, textOf } from '@/lib/paged';
import { plain, place } from '@/lib/line';

const VIEWS = [
  { key: 'all', label: 'All calls' }, { key: 'waiting', label: 'Missed, not called back' }, { key: 'in', label: 'Incoming' }, { key: 'out', label: 'Outgoing' },
] as const;
type View = (typeof VIEWS)[number]['key'];
type Row = {
  id: string; full_name: string | null; health1_id: string | null; person_id: string | null; lead_id: string | null; staff_name: string | null; agent_ref: string | null;
  direction: 'in' | 'out'; status: string; started_at: string; duration_seconds: number | null; party_masked: string | null; match_status: string;
  waiting_for_call_back: boolean; centre_name: string; provider: string; has_recording: boolean; score_total: number | null; score_critical: boolean | null;
};
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const OUTCOME: Record<string, string> = { answered: 'Spoke', missed: 'Missed', not_answered: 'No answer', failed: 'Did not connect' };

/** Every call, newest first. Agents see their own; the call centre head and unit heads see all. */
export default async function CallsPage({ searchParams }: { searchParams: { view?: string; upload?: string; q?: string; page?: string } }) {
  const { profile, role, permissions } = await requireStaff();
  const canView = permissions.has('lead.view') || permissions.has('call.view_all');
  const seesAll = permissions.has('call.view_all');
  const view: View = VIEWS.find((v) => v.key === searchParams.view)?.key ?? 'all';
  const upload = searchParams.upload && uuid.test(searchParams.upload) ? searchParams.upload : null;
  const filters = getFilters(); const centre = role?.centre_id ?? filters.centre ?? null;
  const q = textOf(searchParams.q); const page = pageOf(searchParams.page); const [from, to] = rowsOf(page);
  let rows: Row[] = []; let total = 0; let missed = 0; let failed = false;
  if (canView) {
    const crm = createClient().schema('crm');
    let query = crm.from('call_live')
      .select('id, full_name, health1_id, person_id, lead_id, staff_name, agent_ref, direction, status, started_at, duration_seconds, party_masked, match_status, waiting_for_call_back, centre_name, provider, has_recording, score_total, score_critical', { count: 'exact' })
      .order('started_at', { ascending: false }).order('id').range(from, to);
    let waiting = crm.from('call_live').select('id', { count: 'exact', head: true }).eq('waiting_for_call_back', true);
    if (view === 'waiting') query = query.eq('waiting_for_call_back', true);
    if (view === 'in' || view === 'out') query = query.eq('direction', view);
    if (upload) { query = query.eq('import_batch_id', upload); waiting = waiting.eq('import_batch_id', upload); }
    if (centre) { query = query.eq('centre_id', centre); waiting = waiting.eq('centre_id', centre); }
    if (filters.from) { query = query.gte('started_at', `${filters.from}T00:00:00+05:30`); waiting = waiting.gte('started_at', `${filters.from}T00:00:00+05:30`); }
    if (filters.to) { query = query.lte('started_at', `${filters.to}T23:59:59+05:30`); waiting = waiting.lte('started_at', `${filters.to}T23:59:59+05:30`); }
    if (q) query = query.or(anyHas(['full_name', 'health1_id', 'party_masked', 'staff_name', 'agent_ref'], q));
    const [found, back] = await Promise.all([query, waiting]);
    failed = Boolean(found.error) && page === 0; rows = (found.data ?? []) as Row[]; total = found.count ?? 0; missed = back.count ?? 0;
    if (rows.length > 0) await crm.rpc('log_read', { p_table: 'call', p_row_id: null, p_person_id: null, p_centre_id: centre ?? profile.home_centre_id });
  }
  const link = (v: View, p?: number) => addressOf('/calls', { view: v === 'all' ? null : v, upload, q, page: p });

  return (
    <StaffShell profile={profile} activeRole={role}>
      <SubHead back="Enquiries" backTo="/leads" title="Calls" note={<><span>{seesAll ? 'Calls of every agent' : 'Your own calls, and calls on enquiries you hold'}</span>{upload ? <span>, one upload only</span> : null}</>}>
        {canView ? <Link href="/calls/agents" className={btn('quiet')}>{seesAll ? 'Call team' : 'My calls in numbers'}</Link> : null}
        {permissions.has('call.import') ? <><Link href="/calls/import" className={btn()}>Upload call log</Link><Link href="/calls/recordings" className={btn()}>Upload recordings</Link></> : null}
      </SubHead>
      {!canView ? (
        <p className="mt-5 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">Your role does not include calls.</p>
      ) : (
        <>
          <div className="mt-3"><FilterBar fields={['from', 'to']} path="/calls" /></div>
          <Bar>
            <Seg label="Calls" current={view} items={VIEWS.map((v) => ({ key: v.key, label: v.label, href: link(v.key), n: v.key === 'waiting' ? missed : v.key === view ? total : undefined, late: v.key === 'waiting' }))} />
            {upload ? <Link href={addressOf('/calls', { view: view === 'all' ? null : view })} className={btn('quiet')}>Show all uploads</Link> : null}
            <Find path="/calls" q={q} label="Name, number or agent" keep={{ view: view === 'all' ? null : view, upload }} />
          </Bar>
          {failed ? <Failed /> : (
            <>
              <Table rows={rows} href={(r) => `/calls/${r.id}`} none={q ? 'No call fits.' : view === 'waiting' ? 'No missed call is waiting for a call back.' : 'No calls here yet. Calls appear when an agent logs one, or when the call log is uploaded.'} cols={[
                { key: 'p', label: 'Patient or number', cell: (r) => <PatientCell name={r.full_name ?? 'Number not on record'} h1={r.health1_id ?? r.party_masked ?? ''} /> },
                { key: 'w', label: 'When', cell: (r) => <span data-keep-words>{formatDateTimeIST(r.started_at)}<span className="block text-xs text-slate-500">{place(r.centre_name)}</span></span> },
                { key: 'd', label: 'Direction', cell: (r) => (r.direction === 'in' ? 'Incoming' : 'Outgoing') },
                { key: 'o', label: 'Result', cell: (r) => <span><span className={r.status === 'answered' ? '' : 'text-slate-600'}>{OUTCOME[r.status] ?? r.status}</span>{r.match_status === 'several' ? <span className="block text-xs text-amber-800">more than one person on this number</span> : null}</span> },
                { key: 'l', label: 'Length', right: true, cell: (r) => (r.status === 'answered' && r.duration_seconds ? formatDuration(r.duration_seconds) : '–') },
                { key: 'a', label: 'Agent', cell: (r) => <span>{r.staff_name ? <span data-keep-words>{plain(r.staff_name)}</span> : r.agent_ref ? <><span data-keep-words>{r.agent_ref}</span> <span className="text-xs text-slate-500">agent not matched</span></> : 'No agent'}<span className="block text-xs text-slate-500">{r.provider === 'manual' ? 'Logged by hand' : r.has_recording ? 'Recording' : ''}</span></span> },
                { key: 's', label: 'Score', right: true, cell: (r) => (r.score_total === null ? '–' : <span className={r.score_critical || r.score_total < 60 ? 'font-semibold text-red-700' : 'font-semibold text-emerald-700'}>{r.score_total}</span>) },
                { key: 'c', label: '', act: true, cell: (r) => (r.waiting_for_call_back ? <Chip tone="bad">Call back</Chip> : null) },
              ]} />
              <Pager page={page} size={SIZE} total={total} to={(p) => link(view, p)} />
            </>)}
        </>
      )}
    </StaffShell>
  );
}
