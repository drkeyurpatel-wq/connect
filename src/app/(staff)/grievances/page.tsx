import Link from '@/components/shared/Link';
import { createClient } from '@/lib/supabase/server';
import { requireStaff } from '@/lib/staff';
import { getFilters } from '@/lib/filters';
import { formatDateTimeIST } from '@/lib/format';
import { G_CATEGORY, G_CHANNEL, G_SEVERITY, G_STATUS, severityTone, type GrievanceRow } from '@/lib/grievance';
import { StaffShell } from '@/components/staff/StaffShell';
import { FilterBar } from '@/components/shared/FilterBar';

const monthOf = (iso: string) => new Date(new Date(iso).getTime() + 330 * 60000).toISOString().slice(0, 7);
const monthName = (m: string) => new Date(`${m}-01T12:00:00+05:30`).toLocaleDateString('en-IN', { month: 'long', year: 'numeric', timeZone: 'Asia/Kolkata' });
const pct = (n: number, d: number) => (d === 0 ? '—' : `${Math.round((n / d) * 100)}%`);

/** The grievance register: what needs doing now, the month's numbers for the quality team, and every grievance with its outcome. */
export default async function GrievancesPage({ searchParams }: { searchParams: { show?: string; month?: string; category?: string; severity?: string } }) {
  const { profile, role, permissions } = await requireStaff();
  const can = permissions.has('grievance.view');
  const canAdd = permissions.has('grievance.manage');
  const canExport = permissions.has('export.bulk');
  const filters = getFilters();
  const thisMonth = monthOf(new Date().toISOString());
  const month = /^\d{4}-\d{2}$/.test(searchParams.month ?? '') ? searchParams.month! : thisMonth;
  let rows: GrievanceRow[] = [];
  if (can) {
    const crm = createClient().schema('crm');
    let q = crm.from('grievance_live').select('*').order('received_at', { ascending: false }).limit(3000);
    if (filters.centre) q = q.eq('centre_id', filters.centre);
    const { data } = await q;
    rows = (data ?? []) as GrievanceRow[];
    if (rows.length > 0) await crm.rpc('log_read', { p_table: 'grievance', p_row_id: null, p_person_id: null, p_centre_id: role?.centre_id ?? profile.home_centre_id });
  }
  const live = rows.filter((r) => ['open', 'acknowledged', 'investigating'].includes(r.status));
  const review = rows.filter((r) => r.status === 'resolved');
  const inMonth = rows.filter((r) => monthOf(r.received_at) === month);
  const acked = inMonth.filter((r) => r.acknowledged_at);
  const resolved = inMonth.filter((r) => r.resolved_at);
  const show = searchParams.show ?? 'now';
  let list = show === 'review' ? review : show === 'month' ? inMonth : [...live].sort((a, b) => Number(b.overdue) - Number(a.overdue) || Date.parse(a.received_at) - Date.parse(b.received_at));
  if (searchParams.category) list = list.filter((r) => r.category === searchParams.category);
  if (searchParams.severity) list = list.filter((r) => r.severity === searchParams.severity);
  const months = Array.from(new Set([thisMonth, ...rows.map((r) => monthOf(r.received_at))])).sort().reverse().slice(0, 24);
  const byCategory = Object.entries(inMonth.reduce<Record<string, number>>((m, r) => ({ ...m, [r.category]: (m[r.category] ?? 0) + 1 }), {})).sort((a, b) => b[1] - a[1]);
  const tab = (key: string, label: string, n: number) => (
    <Link href={`/grievances?show=${key}&month=${month}`} aria-current={show === key ? 'page' : undefined}
      className={`flex h-11 items-center rounded-lg border px-4 text-sm font-medium ${show === key ? 'border-brand bg-brand text-brand-fg' : 'border-slate-300 bg-white'}`}>{label} ({n})</Link>
  );
  const tile = 'card block p-4 hover:border-brand';

  return (
    <StaffShell profile={profile} activeRole={role}>
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="page-title">Grievance register</h1>
        {canAdd ? <Link href="/grievances/new" className="ml-auto flex h-12 items-center rounded-lg bg-brand px-5 text-base font-semibold text-brand-fg">Record a grievance</Link> : null}
      </div>
      {!can ? <p className="mt-5 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">Your role does not include the grievance register.</p> : (
        <>
          <p className="mt-1 text-sm text-slate-600">Every complaint from patients, families and visitors, by any channel. Ward complaints come in by themselves.</p>
          <div className="mt-3"><FilterBar fields={['centre']} path="/grievances" /></div>

          <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Link href={`/grievances?show=now&month=${month}`} className={tile}>
              <span className="block text-sm font-medium text-slate-700">Open now</span>
              <span className="mt-1 block text-3xl font-semibold">{live.length}</span>
              <span className={`block text-sm ${live.some((r) => r.overdue) ? 'font-semibold text-red-700' : 'text-slate-600'}`}>{live.filter((r) => r.overdue).length} late</span>
            </Link>
            <Link href={`/grievances?show=review&month=${month}`} className={tile}>
              <span className="block text-sm font-medium text-slate-700">Waiting for review</span>
              <span className="mt-1 block text-3xl font-semibold">{review.length}</span>
              <span className="block text-sm text-slate-600">major and critical</span>
            </Link>
            <Link href={`/grievances?show=month&month=${month}`} className={tile}>
              <span className="block text-sm font-medium text-slate-700">Acknowledged in 24 hours</span>
              <span className="mt-1 block text-3xl font-semibold">{pct(acked.filter((r) => r.acknowledged_in_time).length, acked.length)}</span>
              <span className="block text-sm text-slate-600">{monthName(month)}</span>
            </Link>
            <Link href={`/grievances?show=month&month=${month}`} className={tile}>
              <span className="block text-sm font-medium text-slate-700">Resolved in time</span>
              <span className="mt-1 block text-3xl font-semibold">{pct(resolved.filter((r) => r.resolved_in_time).length, resolved.length)}</span>
              <span className="block text-sm text-slate-600">{resolved.length} resolved of {inMonth.length} received</span>
            </Link>
          </div>

          <section className="mt-4 card p-4">
            <div className="flex flex-wrap items-center gap-3">
              <h2 className="text-base font-semibold">{monthName(month)}: by kind</h2>
              <form className="ml-auto flex items-center gap-2">
                <input type="hidden" hidden name="show" value={show} />
                <label htmlFor="month" className="text-sm text-slate-600">Month</label>
                <select id="month" name="month" defaultValue={month} className="h-11 rounded-lg border border-slate-300 bg-white px-2 text-sm">
                  {months.map((m) => <option key={m} value={m}>{monthName(m)}</option>)}
                </select>
                <button type="submit" className="h-11 rounded-lg border border-slate-300 bg-white px-3 text-sm font-medium">Show</button>
              </form>
              {canExport ? <a href={`/grievances/export?month=${month}${filters.centre ? `&centre=${filters.centre}` : ''}`} className="flex h-11 items-center rounded-lg border border-slate-300 px-3 text-sm font-medium">Download register (Excel)</a> : null}
            </div>
            {inMonth.length === 0 ? <p className="mt-2 text-sm text-slate-600">No grievance received this month.</p> : (
              <div className="mt-3 grid gap-4 sm:grid-cols-2">
                <ul className="space-y-1 text-sm">
                  {byCategory.map(([c, n]) => (
                    <li key={c}><Link href={`/grievances?show=month&month=${month}&category=${c}`} className="flex items-center gap-2 hover:text-brand">
                      <span className="w-40 shrink-0">{G_CATEGORY[c] ?? c}</span>
                      <span className="h-3 rounded bg-teal-600" style={{ width: `${Math.max(6, (n / inMonth.length) * 100)}%` }} aria-hidden />
                      <span className="font-semibold">{n}</span>
                    </Link></li>
                  ))}
                </ul>
                <ul className="space-y-1 text-sm">
                  {Object.entries(G_SEVERITY).map(([s, l]) => (
                    <li key={s}><Link href={`/grievances?show=month&month=${month}&severity=${s}`} className="hover:text-brand">
                      <span className={`mr-2 rounded px-2 py-0.5 text-xs font-semibold ${severityTone(s)}`}>{l}</span>{inMonth.filter((r) => r.severity === s).length}
                    </Link></li>
                  ))}
                  <li className="pt-2 text-slate-700">Complainant told the outcome: {pct(resolved.filter((r) => r.complainant_informed).length, resolved.length)}</li>
                  <li className="text-slate-700">Satisfied (of those asked): {pct(resolved.filter((r) => r.complainant_satisfied === 'yes').length, resolved.filter((r) => r.complainant_satisfied === 'yes' || r.complainant_satisfied === 'no').length)}</li>
                </ul>
              </div>
            )}
          </section>

          <div className="mt-5 flex flex-wrap gap-2">
            {tab('now', 'Open now', live.length)}{tab('review', 'Waiting for review', review.length)}{tab('month', `All in ${monthName(month)}`, inMonth.length)}
          </div>
          {searchParams.category || searchParams.severity ? (
            <p className="mt-2 text-sm">Only {searchParams.category ? G_CATEGORY[searchParams.category] : G_SEVERITY[searchParams.severity!]}. <Link href={`/grievances?show=${show}&month=${month}`} className="font-medium text-brand">Show all</Link></p>
          ) : null}
          {list.length === 0 ? <p className="mt-3 card p-4 text-sm text-slate-600">{show === 'now' ? 'No open grievance.' : 'None.'}</p> : (
            <ul className="mt-3 space-y-2">
              {list.map((r) => (
                <li key={r.id}>
                  <Link href={`/grievances/${r.id}`} className={`block rounded-xl border border-l-[6px] bg-white p-3 hover:border-brand ${r.overdue ? 'border-l-red-600' : r.severity === 'critical' ? 'border-l-red-400' : 'border-l-slate-200'} border-slate-200`}>
                    <span className="flex flex-wrap items-baseline gap-x-2">
                      <span className="text-base font-semibold">{r.complainant}</span>
                      <span className="text-sm text-slate-600">{r.ref_no}</span>
                      <span className={`rounded px-2 py-0.5 text-xs font-semibold ${severityTone(r.severity)}`}>{G_SEVERITY[r.severity]}</span>
                      <span className="ml-auto text-sm font-medium">{r.overdue ? <span className="text-red-700">Late · </span> : null}{G_STATUS[r.status]}</span>
                    </span>
                    <span className="block break-words text-sm text-slate-800">{G_CATEGORY[r.category]} · {r.detail}</span>
                    <span className="block text-sm text-slate-600">{G_CHANNEL[r.channel]} · {formatDateTimeIST(r.received_at)}{r.owner_name ? ` · with ${r.owner_name}` : ''}</span>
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
