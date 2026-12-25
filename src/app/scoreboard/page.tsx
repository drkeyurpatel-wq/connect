import Link from '@/components/shared/Link';
import { createClient } from '@/lib/supabase/server';
import { requireStaff } from '@/lib/staff';
import { todayIST } from '@/lib/appointments';
import { SCORE_COLS, inTimePct, periodFor, type ScoreRow } from '@/lib/scoreboard';
import { StaffShell } from '@/components/staff/StaffShell';

/** Staff scoreboard: work done and in time, work late now, and the main things each person did in the period. */
export default async function ScoreboardPage({ searchParams }: { searchParams: { p?: string } }) {
  const { profile, role, permissions } = await requireStaff();
  const manager = permissions.has('cockpit.view');
  const choice = ['7', '30', 'month'].includes(searchParams.p ?? '') ? searchParams.p! : '7';
  const period = periodFor(choice, todayIST());
  const { data, error } = await createClient().schema('crm').rpc('staff_scoreboard', { p_from: period.from, p_to: period.to, p_centre: role?.centre_id ?? null });
  const rows = ((data ?? []) as ScoreRow[]).map((r) => ({ ...r, pct: inTimePct(Number(r.tasks_done), Number(r.done_in_time)) }));
  const tabs = [['7', 'Last 7 days'], ['30', 'Last 30 days'], ['month', 'This month']] as const;
  return (
    <StaffShell profile={profile} activeRole={role}>
      <h1 className="page-title">{manager ? 'Staff scoreboard' : 'My scoreboard'}</h1>
      <p className="mt-1 text-sm text-slate-600">{manager ? `Everyone who did work${role?.centre_name ? ` at ${role.centre_name}` : ''}, most work done first.` : 'Your own work. Your manager sees the whole team.'}</p>
      <nav className="mt-3 flex flex-wrap gap-2">{tabs.map(([k, l]) => <Link key={k} href={`/scoreboard?p=${k}`} className={`inline-flex h-11 items-center rounded-lg px-4 text-sm font-medium ${choice === k ? 'bg-brand text-brand-fg' : 'border border-slate-300 bg-white'}`}>{l}</Link>)}</nav>
      {error ? <p className="mt-4 rounded-lg bg-red-50 p-3 text-sm text-red-800">The scoreboard could not be loaded. Refresh the page.</p> : rows.length === 0 ? <p className="mt-4 card p-4 text-sm text-slate-600">No work recorded in this period.</p> : (
        <ul className="mt-4 grid gap-3 lg:grid-cols-2">
          {rows.map((r) => (
            <li key={r.staff_id} className={`card p-4 ${r.staff_id === profile.staff_id ? 'border-brand' : ''}`}>
              <p className="text-base font-semibold">{r.full_name}{r.staff_id === profile.staff_id ? ' (you)' : ''}</p>
              {r.roles ? <p className="text-xs text-slate-600">{r.roles}</p> : null}
              <div className="mt-3 grid grid-cols-3 gap-2">
                <div><span className="block text-2xl font-semibold">{r.tasks_done}</span><span className="text-xs text-slate-600">work done</span></div>
                <div><span className={`block text-2xl font-semibold ${r.pct !== null && r.pct < 80 ? 'text-amber-700' : 'text-emerald-700'}`}>{r.pct === null ? '—' : `${r.pct}%`}</span><span className="text-xs text-slate-600">in time</span></div>
                <div><span className={`block text-2xl font-semibold ${Number(r.late_now) > 0 ? 'text-red-700' : ''}`}>{r.late_now}</span><span className="text-xs text-slate-600">late now</span></div>
              </div>
              <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-sm text-slate-700">
                {SCORE_COLS.filter(([k]) => Number(r[k]) > 0).map(([k, l]) => <li key={k}><span className="font-semibold">{r[k]}</span> {l}</li>)}
              </ul>
            </li>
          ))}
        </ul>
      )}
      <p className="mt-4 text-xs text-slate-500">{period.label}, {period.from} to {period.to}. &quot;In time&quot; is work finished before its target time.</p>
    </StaffShell>
  );
}
