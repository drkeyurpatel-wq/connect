import Link from 'next/link';
import { createClient } from '@/lib/supabase/server';
import { requireStaff } from '@/lib/staff';
import { getFilters } from '@/lib/filters';
import { addDays, readDay, todayIST } from '@/lib/appointments';
import { formatDateTimeIST } from '@/lib/format';
import { StaffShell } from '@/components/staff/StaffShell';
import { FilterBar } from '@/components/shared/FilterBar';
import { DayRange } from '../../cockpit/Parts';

type Low = { call_id: string; total: number; critical_fail: boolean; started_at: string };
type Card = { staff_id: string; staff_name: string; calls_handled: number; calls_scored: number; average_score: number | null; appointments: number; booking_percent: number | null; lowest: Low[] };

/** One card per agent for the days chosen (the last 7 days to start with). */
export default async function AgentsPage({ searchParams }: { searchParams: { from?: string; to?: string } }) {
  const { profile, role, permissions } = await requireStaff();
  const canView = permissions.has('lead.view') || permissions.has('call.view_all');
  const today = todayIST();
  const to = searchParams.to ? readDay(searchParams.to) : today;
  const from = searchParams.from ? readDay(searchParams.from) : addDays(to, -6);
  const filters = getFilters();
  let cards: Card[] = [];
  let failed = false;
  if (canView) {
    const { data, error } = await createClient().schema('crm').rpc('call_agent_cards', { p_from: from, p_to: to, p_centre: filters.centre ?? null });
    failed = Boolean(error);
    cards = (data ?? []) as Card[];
  }
  return (
    <StaffShell profile={profile} activeRole={role}>
      <Link href="/calls" className="text-sm font-medium text-brand">← Calls</Link>
      <h1 className="mt-2 text-xl font-semibold">Agents</h1>
      {!canView ? (
        <p className="mt-5 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">Your role does not include calls.</p>
      ) : (
        <>
          <p className="mt-1 text-sm text-slate-600">{permissions.has('call.view_all') ? 'Each agent’s answered calls for the days chosen.' : 'Your own answered calls for the days chosen.'}</p>
          <DayRange from={from} to={to} today={today} />
          <div className="mt-3"><FilterBar fields={['centre']} path="/calls/agents" /></div>
          {failed ? <p role="alert" className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">The cards could not be loaded. Try again.</p> : null}
          {cards.length === 0 && !failed ? (
            <p className="mt-4 rounded-xl border border-slate-200 bg-white p-5 text-sm text-slate-600">No answered calls in these days.</p>
          ) : (
            <ul className="mt-4 grid gap-3 sm:grid-cols-2">
              {cards.map((c) => (
                <li key={c.staff_id} className="rounded-xl border border-slate-200 bg-white p-4">
                  <div className="text-base font-semibold">{c.staff_name}</div>
                  <dl className="mt-3 grid grid-cols-3 gap-2 text-center">
                    <div><dt className="text-xs text-slate-600">Calls handled</dt><dd className="text-2xl font-semibold">{c.calls_handled}</dd></div>
                    <div><dt className="text-xs text-slate-600">Average score</dt><dd className="text-2xl font-semibold">{c.average_score ?? '—'}</dd></div>
                    <div><dt className="text-xs text-slate-600">Booked</dt><dd className="text-2xl font-semibold">{c.booking_percent === null ? '—' : `${c.booking_percent}%`}</dd></div>
                  </dl>
                  <p className="mt-2 text-xs text-slate-500">{c.calls_scored} of {c.calls_handled} calls scored · {c.appointments} appointments booked</p>
                  {c.lowest.length > 0 ? (
                    <>
                      <h2 className="mt-3 text-sm font-semibold text-slate-700">Lowest scores</h2>
                      <ul className="mt-1 space-y-1">
                        {c.lowest.map((l) => (
                          <li key={l.call_id}>
                            <Link href={`/calls/${l.call_id}`} className="flex min-h-11 items-center justify-between gap-3 rounded-lg border border-slate-200 px-3 text-sm hover:border-brand">
                              <span>{formatDateTimeIST(l.started_at)}</span>
                              <span className={`font-semibold ${l.critical_fail ? 'text-red-700' : ''}`}>{l.total}{l.critical_fail ? ' · critical fail' : ''}</span>
                            </Link>
                          </li>
                        ))}
                      </ul>
                    </>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </StaffShell>
  );
}
