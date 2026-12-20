import Link from 'next/link';
import { createClient } from '@/lib/supabase/server';
import { requireStaff } from '@/lib/staff';
import { getFilters } from '@/lib/filters';
import { formatDateIST } from '@/lib/format';
import { addDays, todayIST } from '@/lib/appointments';
import { StaffShell } from '@/components/staff/StaffShell';
import { FilterBar } from '@/components/shared/FilterBar';

type Row = {
  id: string; full_name: string; consultant_name: string | null; step_code: string; title: string; kind: string; day_offset: number; due_on: string; status: string;
  outcome: string | null; attempts: number; red_flag: boolean; overdue: boolean; is_training: boolean; done_at: string | null;
};
const OUTCOME: Record<string, string> = { fine: 'Patient is fine', concern: 'Patient has a concern', no_answer: 'No answer', booked: 'Visit booked', declined: 'Will not come' };

/** The follow-up desk's list: calls due today and earlier, what is coming, and what was done today. */
export default async function FollowupsPage({ searchParams }: { searchParams: { show?: string } }) {
  const { profile, role, permissions } = await requireStaff();
  const canView = permissions.has('followup.view');
  const filters = getFilters();
  const today = todayIST();
  const show = searchParams.show === 'coming' || searchParams.show === 'closed' ? searchParams.show : 'due';
  let rows: Row[] = [];
  if (canView) {
    const crm = createClient().schema('crm');
    let q = crm.from('followup_live').select('id, full_name, consultant_name, step_code, title, kind, day_offset, due_on, status, outcome, attempts, red_flag, overdue, is_training, done_at')
      .gte('due_on', addDays(today, -60)).lte('due_on', addDays(today, 7)).order('due_on').limit(2000);
    if (filters.centre) q = q.eq('centre_id', filters.centre);
    if (filters.consultant) q = q.eq('consultant_id', filters.consultant);
    const { data } = await q;
    rows = (data ?? []) as Row[];
    if (rows.length > 0) await crm.rpc('log_read', { p_table: 'followup_task', p_row_id: null, p_person_id: null, p_centre_id: role?.centre_id ?? profile.home_centre_id });
  }
  const due = rows.filter((r) => r.status === 'due' && r.due_on <= today);
  const coming = rows.filter((r) => r.status === 'due' && r.due_on > today);
  const closed = rows.filter((r) => r.status !== 'due' && (r.done_at ?? '') >= `${addDays(today, -1)}T18:30:00`);
  const day1 = rows.filter((r) => r.step_code === 'DAY1_CALL' && r.due_on === today);
  const day1Done = day1.filter((r) => r.status === 'done').length;
  const shown = show === 'due' ? due : show === 'coming' ? coming : closed;
  const tabs: [string, string, number][] = [['due', 'To do now', due.length], ['coming', 'Next 7 days', coming.length], ['closed', 'Closed today', closed.length]];

  return (
    <StaffShell profile={profile} activeRole={role}>
      <h1 className="text-xl font-semibold">Follow-ups</h1>
      {!canView ? (
        <p className="mt-5 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">Your role does not include follow-ups.</p>
      ) : (
        <>
          <div className="mt-3"><FilterBar fields={['centre', 'consultant']} path="/followups" /></div>
          <p className="mt-3 text-sm">Day 1 calls due today: <span className="font-semibold">{day1Done} of {day1.length} done</span>{day1.length > 0 ? ` (${Math.round((100 * day1Done) / day1.length)}%)` : ''}</p>
          <div className="mt-3 grid grid-cols-3 gap-2">
            {tabs.map(([value, label, n]) => (
              <Link key={value} href={value === 'due' ? '/followups' : `/followups?show=${value}`} className={`rounded-xl border border-slate-200 bg-white p-3 ${show === value ? 'ring-2 ring-brand' : ''}`}>
                <span className="block text-2xl font-semibold">{n}</span><span className="block text-sm">{label}</span>
              </Link>
            ))}
          </div>
          {shown.length === 0 ? <p className="mt-4 rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-600">{show === 'due' ? 'No follow-up is waiting.' : show === 'coming' ? 'Nothing falls due in the next 7 days.' : 'Nothing was closed today.'}</p> : (
            <ul className="mt-4 space-y-2">
              {shown.map((r) => (
                <li key={r.id}>
                  <Link href={`/followups/${r.id}`} className={`block rounded-xl border p-4 ${r.overdue ? 'border-red-300 bg-red-50' : r.red_flag ? 'border-red-300 bg-white' : 'border-slate-200 bg-white'}`}>
                    <span className="block break-words text-base font-medium">{r.full_name}{r.is_training ? <span className="ml-2 rounded bg-slate-200 px-2 py-0.5 text-xs font-medium">Practice</span> : null}</span>
                    <span className="block break-words text-sm text-slate-800">{r.title}</span>
                    <span className={`block text-sm ${r.overdue ? 'font-semibold text-red-800' : 'text-slate-700'}`}>
                      {r.status === 'due' ? (r.due_on === today ? 'Due today' : r.overdue ? `Was due ${formatDateIST(r.due_on)}` : `Due ${formatDateIST(r.due_on)}`) : r.status === 'missed' ? 'Missed: no answer after 3 tries' : OUTCOME[r.outcome ?? ''] ?? 'Closed'}
                      {r.status === 'due' && r.attempts > 0 ? ` · tried ${r.attempts} ${r.attempts === 1 ? 'time' : 'times'}` : ''}{r.consultant_name ? ` · ${r.consultant_name}` : ''}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </StaffShell>
  );
}
