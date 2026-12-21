import Link from 'next/link';
import { createClient } from '@/lib/supabase/server';
import { requireStaff } from '@/lib/staff';
import { getFilters } from '@/lib/filters';
import { formatDateTimeIST, formatDuration } from '@/lib/format';
import { StaffShell } from '@/components/staff/StaffShell';
import { FilterBar } from '@/components/shared/FilterBar';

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
export default async function CallsPage({ searchParams }: { searchParams: { view?: string; upload?: string } }) {
  const { profile, role, permissions } = await requireStaff();
  const canView = permissions.has('lead.view') || permissions.has('call.view_all');
  const seesAll = permissions.has('call.view_all');
  const view: View = VIEWS.find((v) => v.key === searchParams.view)?.key ?? 'all';
  const upload = searchParams.upload && uuid.test(searchParams.upload) ? searchParams.upload : null;
  const filters = getFilters();
  let rows: Row[] = [];
  let failed = false;
  if (canView) {
    const crm = createClient().schema('crm');
    let query = crm.from('call_live')
      .select('id, full_name, health1_id, person_id, lead_id, staff_name, agent_ref, direction, status, started_at, duration_seconds, party_masked, match_status, waiting_for_call_back, centre_name, provider, has_recording, score_total, score_critical')
      .order('started_at', { ascending: false }).limit(300);
    if (view === 'waiting') query = query.eq('waiting_for_call_back', true);
    if (view === 'in' || view === 'out') query = query.eq('direction', view);
    if (upload) query = query.eq('import_batch_id', upload);
    if (filters.centre) query = query.eq('centre_id', filters.centre);
    if (filters.from) query = query.gte('started_at', `${filters.from}T00:00:00+05:30`);
    if (filters.to) query = query.lte('started_at', `${filters.to}T23:59:59+05:30`);
    const { data, error } = await query;
    failed = Boolean(error);
    rows = (data ?? []) as Row[];
    if (rows.length > 0) await crm.rpc('log_read', { p_table: 'call', p_row_id: null, p_person_id: null, p_centre_id: role?.centre_id ?? profile.home_centre_id });
  }
  const link = (v: View) => `/calls?view=${v}${upload ? `&upload=${upload}` : ''}`;

  return (
    <StaffShell profile={profile} activeRole={role}>
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-xl font-semibold">Calls</h1>
        <div className="ml-auto flex flex-wrap gap-2">
          {canView ? <Link href="/calls/agents" className="flex h-11 items-center rounded-lg border border-slate-300 px-4 text-sm font-medium">Agents</Link> : null}
          {permissions.has('call.import') ? (
            <>
              <Link href="/calls/import" className="flex h-11 items-center rounded-lg border border-slate-300 px-4 text-sm font-medium">Upload call log</Link>
              <Link href="/calls/recordings" className="flex h-11 items-center rounded-lg border border-slate-300 px-4 text-sm font-medium">Upload recordings</Link>
            </>
          ) : null}
        </div>
      </div>
      {!canView ? (
        <p className="mt-5 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">Your role does not include calls.</p>
      ) : (
        <>
          <p className="mt-1 text-sm text-slate-600">{seesAll ? 'Calls of every agent.' : 'Your own calls, and calls on leads you hold.'}{upload ? ' Showing one upload only.' : ''}</p>
          <div className="mt-3 flex flex-wrap gap-2">
            {VIEWS.map((v) => (
              <Link key={v.key} href={link(v.key)}
                className={`flex h-11 items-center rounded-lg px-4 text-sm font-medium ${v.key === view ? 'bg-brand text-brand-fg' : 'border border-slate-300 bg-white'}`}>
                {v.label}
              </Link>
            ))}
            {upload ? <Link href={`/calls?view=${view}`} className="flex h-11 items-center px-2 text-sm font-medium text-brand">Show all uploads</Link> : null}
          </div>
          <div className="mt-3"><FilterBar fields={['centre', 'from', 'to']} path="/calls" /></div>
          {failed ? <p role="alert" className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">The list could not be loaded. Try again.</p> : null}
          {rows.length === 0 && !failed ? (
            <p className="mt-4 rounded-xl border border-slate-200 bg-white p-5 text-sm text-slate-600">
              {view === 'waiting' ? 'No missed call is waiting for a call back.' : 'No calls here yet. Calls appear when an agent logs one on a lead, or when the call log is uploaded.'}
            </p>
          ) : (
            <ul className="mt-4 space-y-2">
              {rows.map((r) => {
                const href = `/calls/${r.id}`;
                const body = (
                  <>
                    <span className="min-w-0 flex-1">
                      <span className="block break-words text-base font-medium">
                        {r.full_name ?? 'Number not on record'} <span className="font-normal text-slate-600">{r.health1_id ?? r.party_masked ?? ''}</span>
                      </span>
                      <span className="mt-0.5 block text-sm text-slate-700">
                        {r.direction === 'in' ? 'Incoming' : 'Outgoing'} · {OUTCOME[r.status] ?? r.status}
                        {r.status === 'answered' && r.duration_seconds ? ` · ${formatDuration(r.duration_seconds)}` : ''}
                        {' · '}{r.staff_name ?? (r.agent_ref ? `${r.agent_ref} (agent not matched)` : 'no agent')}
                      </span>
                      <span className="mt-0.5 block text-xs text-slate-500">
                        {formatDateTimeIST(r.started_at)} · {r.centre_name}{r.match_status === 'several' ? ' · more than one person on this number' : ''}{r.provider === 'manual' ? ' · logged by hand' : ''}{r.has_recording ? ' · recording' : ''}
                      </span>
                    </span>
                    {r.waiting_for_call_back ? <span className="shrink-0 rounded-lg bg-red-50 px-2 py-1 text-xs font-semibold text-red-800">Call back</span> : null}
                    {r.score_total !== null ? (
                      <span className={`shrink-0 rounded-lg px-2 py-1 text-xs font-semibold ${r.score_critical || r.score_total < 60 ? 'bg-red-50 text-red-800' : 'bg-emerald-50 text-emerald-800'}`}>Score {r.score_total}</span>
                    ) : null}
                  </>
                );
                return (
                  <li key={r.id}>
                    <Link href={href} className="flex items-start gap-3 rounded-xl border border-slate-200 bg-white p-4 hover:border-brand">{body}</Link>
                  </li>
                );
              })}
            </ul>
          )}
        </>
      )}
    </StaffShell>
  );
}
