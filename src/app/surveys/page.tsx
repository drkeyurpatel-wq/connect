import Link from 'next/link';
import { createClient } from '@/lib/supabase/server';
import { requireStaff } from '@/lib/staff';
import { getFilters } from '@/lib/filters';
import { formatDateTimeIST, formatDuration } from '@/lib/format';
import { addDays, todayIST } from '@/lib/appointments';
import { StaffShell } from '@/components/staff/StaffShell';
import { FilterBar } from '@/components/shared/FilterBar';

type Row = {
  id: string; full_name: string; consultant_name: string | null; moment: string; score: number; tags: string[]; comment: string | null; taken_at: string;
  recovery_status: string | null; recovery_open_seconds: number | null; is_training: boolean;
};
const MOMENT: Record<string, string> = { discharge: 'At discharge', day30: 'Day 30' };

function Card({ r, tagName }: { r: Row; tagName: (c: string) => string }) {
  const low = r.score <= 6;
  const late = (r.recovery_open_seconds ?? 0) > 86400;
  return (
    <Link href={`/surveys/${r.id}`} className={`flex gap-3 rounded-xl border p-4 ${r.recovery_status === 'open' ? 'border-red-300 bg-red-50' : 'border-slate-200 bg-white'}`}>
      <span className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-lg text-lg font-semibold ${low ? 'bg-red-100 text-red-900' : r.score >= 9 ? 'bg-emerald-100 text-emerald-900' : 'bg-slate-100'}`}>{r.score}</span>
      <span className="min-w-0 flex-1">
        <span className="block break-words text-base font-medium">{r.full_name}{r.is_training ? <span className="ml-2 rounded bg-slate-200 px-2 py-0.5 text-xs font-medium">Practice</span> : null}</span>
        <span className="block text-sm text-slate-700">{MOMENT[r.moment]} · {formatDateTimeIST(r.taken_at)}{r.consultant_name ? ` · ${r.consultant_name}` : ''}</span>
        {r.tags.length ? <span className="block break-words text-sm text-slate-700">{r.tags.map(tagName).join(', ')}</span> : null}
        {r.comment ? <span className="block break-words text-sm text-slate-800">“{r.comment}”</span> : null}
        {r.recovery_status === 'open' ? <span className={`block text-sm font-semibold ${late ? 'text-red-800' : 'text-red-900'}`}>Waiting for a call from the unit head · {formatDuration(r.recovery_open_seconds ?? 0)}{late ? ' · late' : ''}</span> : null}
        {r.recovery_status === 'closed' ? <span className="block text-sm text-slate-600">Called and closed</span> : null}
      </span>
    </Link>
  );
}

/** Feedback scores for the last 30 days, with the unhappy patients still waiting for a call on top. */
export default async function SurveysPage() {
  const { profile, role, permissions } = await requireStaff();
  const canView = permissions.has('survey.view');
  const filters = getFilters();
  let rows: Row[] = [];
  let tagNames = new Map<string, string>();
  if (canView) {
    const crm = createClient().schema('crm');
    let q = crm.from('survey_live').select('id, full_name, consultant_name, moment, score, tags, comment, taken_at, recovery_status, recovery_open_seconds, is_training')
      .gte('taken_at', `${addDays(todayIST(), -30)}T00:00:00+05:30`).order('taken_at', { ascending: false }).limit(1000);
    if (filters.centre) q = q.eq('centre_id', filters.centre);
    if (filters.consultant) q = q.eq('consultant_id', filters.consultant);
    const [{ data }, { data: tagRows }] = await Promise.all([q, crm.from('survey_reason_tag').select('code, name')]);
    rows = (data ?? []) as Row[];
    tagNames = new Map(((tagRows ?? []) as { code: string; name: string }[]).map((t) => [t.code, t.name]));
    if (rows.length > 0) await crm.rpc('log_read', { p_table: 'survey_response', p_row_id: null, p_person_id: null, p_centre_id: role?.centre_id ?? profile.home_centre_id });
  }
  const tagName = (c: string) => tagNames.get(c) ?? c;
  const open = rows.filter((r) => r.recovery_status === 'open');
  const average = rows.length ? Math.round((10 * rows.reduce((n, r) => n + r.score, 0)) / rows.length) / 10 : null;
  const low = rows.filter((r) => r.score <= 6).length;

  return (
    <StaffShell profile={profile} activeRole={role}>
      <h1 className="text-xl font-semibold">Feedback</h1>
      {!canView ? (
        <p className="mt-5 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">Your role does not include feedback scores.</p>
      ) : (
        <>
          <div className="mt-3"><FilterBar fields={['centre', 'consultant']} path="/surveys" /></div>
          <div className="mt-4 grid grid-cols-3 gap-2">
            <div className="rounded-xl border border-slate-200 bg-white p-3"><span className="block text-2xl font-semibold">{average ?? '—'}</span><span className="block text-sm">Average of 10, last 30 days</span></div>
            <div className="rounded-xl border border-slate-200 bg-white p-3"><span className="block text-2xl font-semibold">{rows.length}</span><span className="block text-sm">Scores taken</span></div>
            <div className="rounded-xl border border-red-200 bg-red-50 p-3"><span className="block text-2xl font-semibold">{low}</span><span className="block text-sm">Scored 6 or lower</span></div>
          </div>
          <h2 className="mt-5 text-base font-semibold">Unhappy patients waiting for a call ({open.length})</h2>
          {open.length === 0 ? <p className="mt-2 rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-600">Nobody is waiting for a call.</p>
            : <ul className="mt-2 space-y-2">{open.map((r) => <li key={r.id}><Card r={r} tagName={tagName} /></li>)}</ul>}
          <h2 className="mt-6 text-base font-semibold">All feedback, newest first</h2>
          {rows.length === 0 ? <p className="mt-2 rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-600">No feedback in the last 30 days. It is taken at discharge and on the day 30 call.</p>
            : <ul className="mt-2 space-y-2">{rows.map((r) => <li key={r.id}><Card r={r} tagName={tagName} /></li>)}</ul>}
        </>
      )}
    </StaffShell>
  );
}
