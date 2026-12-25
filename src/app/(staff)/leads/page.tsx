import { simpleKind } from '@/lib/simple-mode';
import Link from '@/components/shared/Link';
import { createClient } from '@/lib/supabase/server';
import { requireStaff } from '@/lib/staff';
import { getFilters } from '@/lib/filters';
import { formatDateTimeIST, formatDuration } from '@/lib/format';
import { StaffShell } from '@/components/staff/StaffShell';
import { FilterBar } from '@/components/shared/FilterBar';
import { loadLeads, type LeadView } from './lead-query';

const VIEWS: { key: LeadView; label: string }[] = [
  { key: 'mine', label: 'Mine' }, { key: 'unassigned', label: 'Not given to anyone' }, { key: 'open', label: 'All open' }, { key: 'closed', label: 'Closed' },
];
const dot = { green: 'bg-emerald-500', amber: 'bg-amber-500', red: 'bg-red-600', none: 'bg-slate-300' };

/** Lead inbox: every enquiry, highest score first, with its clock. */
export default async function LeadsPage({ searchParams }: { searchParams: { view?: string; q?: string } }) {
  const { profile, role, permissions } = await requireStaff();
  const canView = permissions.has('lead.view');
  const view = (VIEWS.find((v) => v.key === searchParams.view)?.key ?? 'mine') as LeadView;
  const q = (searchParams.q ?? '').trim().slice(0, 80);
  const { rows, failed } = canView ? await loadLeads({ view, staffId: profile.staff_id, filters: getFilters(), q }) : { rows: [], failed: false };
  if (rows.length > 0) {
    await createClient().schema('crm').rpc('log_read', { p_table: 'lead', p_row_id: null, p_person_id: null, p_centre_id: role?.centre_id ?? profile.home_centre_id });
  }
  const now = Date.now();
  const simple = simpleKind(role?.role_code);

  return (
    <StaffShell profile={profile} activeRole={role}>
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="page-title">Enquiries</h1>
        <span className="ml-auto" />
        {simple ? null : <Link href="/leads/board" className="flex h-11 items-center rounded-lg border border-slate-300 px-4 text-sm font-medium">Board</Link>}
        {!simple && permissions.has('lead.import') ? (
          <Link href="/leads/import" className="flex h-11 items-center rounded-lg border border-slate-300 px-4 text-sm font-medium">Upload</Link>
        ) : null}
        {permissions.has('lead.work') ? (
          <Link href="/leads/new" className="flex h-12 items-center rounded-lg bg-brand px-5 text-base font-semibold text-brand-fg">Add an enquiry</Link>
        ) : null}
      </div>

      {!canView ? (
        <p className="mt-5 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">Your role does not include leads.</p>
      ) : (
        <>
          <nav className="mt-3 flex flex-wrap gap-2">
            {VIEWS.map((v) => (
              <Link key={v.key} href={`/leads?view=${v.key}`}
                className={`flex h-11 items-center rounded-lg border px-4 text-sm font-medium ${v.key === view ? 'border-brand bg-brand text-brand-fg' : 'border-slate-300 bg-white'}`}>
                {v.label}
              </Link>
            ))}
          </nav>
          <form method="get" className="mt-3 flex gap-2">
            <input type="hidden" name="view" value={view} />
            <input name="q" defaultValue={q} placeholder="Name, Health1 ID or last 4 digits of mobile"
              className="h-12 min-w-0 flex-1 rounded-lg border border-slate-300 px-3 text-base outline-none focus:border-brand" />
            <button type="submit" className="h-12 shrink-0 rounded-lg bg-brand px-5 text-base font-semibold text-brand-fg">Find</button>
          </form>
          {simple ? null : <div className="mt-3"><FilterBar fields={['centre', 'speciality', 'source', 'from', 'to']} path="/leads" /></div>}

          {failed ? (
            <p className="mt-5 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">The list could not be loaded. Refresh the page.</p>
          ) : rows.length === 0 ? (
            <p className="mt-5 card p-6 text-base text-slate-700">
              {view === 'mine' ? 'No open enquiries are with you right now.' : 'No enquiries here.'}
            </p>
          ) : (
            <>
              <p className="mt-4 text-sm text-slate-600">{rows.length === 100 ? 'Showing the first 100.' : `${rows.length} ${rows.length === 1 ? 'enquiry' : 'enquiries'}`}</p>
              <ul className="mt-2 space-y-2">
                {rows.map((l) => {
                  const left = l.next_due_at ? (new Date(l.next_due_at).getTime() - now) / 1000 : null;
                  const clock = l.closed_at ? `Closed ${formatDateTimeIST(l.closed_at)}`
                    : l.next_task ? `${l.next_task} · ${left === null ? 'no time limit' : left >= 0 ? `${formatDuration(left)} left` : `${formatDuration(-left)} late`}`
                    : 'Nothing waiting';
                  return (
                    <li key={l.id}>
                      <Link href={`/leads/${l.id}`} className="block card p-4 hover:border-brand">
                        <div className="flex items-start gap-3">
                          <span className={`mt-1.5 h-3 w-3 shrink-0 rounded-full ${dot[l.closed_at ? 'none' : l.colour]}`} aria-hidden />
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-baseline gap-x-3">
                              <span className="break-words text-base font-medium">{l.full_name}</span>
                              <span className="text-sm text-slate-600">{l.stage_name}</span>
                              {l.is_training ? <span className="rounded bg-slate-200 px-2 py-0.5 text-xs font-medium">Practice</span> : null}
                            </div>
                            <div className="mt-0.5 text-sm text-slate-700">{clock}</div>
                            <div className="mt-0.5 text-sm text-slate-600">
                              {[l.source_name, l.speciality_name ?? l.concern_text, l.centre_name, l.owner_name ? `With ${l.owner_name}` : 'Not given to anyone'].filter(Boolean).join(' · ')}
                            </div>
                          </div>
                          <span className="shrink-0 rounded-lg bg-slate-100 px-2 py-1 text-sm font-semibold" title="Lead score">{l.score}</span>
                        </div>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </>
          )}
        </>
      )}
    </StaffShell>
  );
}
