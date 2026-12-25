import { X } from 'lucide-react';
import Link from '@/components/shared/Link';
import { createClient } from '@/lib/supabase/server';
import { requireStaff } from '@/lib/staff';
import { getFilters } from '@/lib/filters';
import { clock, dayMonth } from '@/lib/due';
import { G_CATEGORY, G_CHANNEL, G_SEVERITY, G_STATUS, type GrievanceRow } from '@/lib/grievance';
import { plain } from '@/lib/line';
import { StaffShell } from '@/components/staff/StaffShell';
import { MonthPick } from '@/components/hq/MonthPick';
import { Seg } from '@/components/hq/Seg';
import { PatientCell, Table } from '@/components/hq/Table';
import { btn, Chip, cx, Panel, PanelHead } from '@/components/hq/ui';

const monthOf = (iso: string) => new Date(new Date(iso).getTime() + 330 * 60000).toISOString().slice(0, 7);
const monthName = (m: string) => new Date(`${m}-01T12:00:00+05:30`).toLocaleDateString('en-IN', { month: 'long', year: 'numeric', timeZone: 'Asia/Kolkata' });
const pct = (n: number, d: number) => (d === 0 ? '–' : `${Math.round((n / d) * 100)}%`);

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
  const at = (key: string) => `/grievances?show=${key}&month=${month}`;
  const asked = resolved.filter((r) => r.complainant_satisfied === 'yes' || r.complainant_satisfied === 'no');
  const facts = [
    { label: 'Open now', value: String(live.length), note: `${live.filter((r) => r.overdue).length} late`, bad: live.some((r) => r.overdue), href: at('now') },
    { label: 'Waiting for review', value: String(review.length), note: 'major and critical', href: at('review') },
    { label: 'Acknowledged in 24 hours', value: pct(acked.filter((r) => r.acknowledged_in_time).length, acked.length), note: `${acked.length} acknowledged`, href: at('month') },
    { label: 'Resolved in time', value: pct(resolved.filter((r) => r.resolved_in_time).length, resolved.length), note: `${resolved.length} resolved of ${inMonth.length} received`, href: at('month') },
    { label: 'Told the outcome', value: pct(resolved.filter((r) => r.complainant_informed).length, resolved.length), note: 'of those resolved', href: at('month') },
    { label: 'Satisfied', value: pct(asked.filter((r) => r.complainant_satisfied === 'yes').length, asked.length), note: `${asked.length} asked`, href: at('month') },
  ];

  return (
    <StaffShell profile={profile} activeRole={role}>
      <header className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <h1 className="text-xl font-semibold tracking-tight">Grievance register</h1><p className="text-grid text-slate-600">Every complaint from patients, families and visitors. Ward complaints come in by themselves.</p>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          {canExport ? <a href={`/grievances/export?month=${month}${filters.centre ? `&centre=${filters.centre}` : ''}`} className={btn('quiet')}>Download register (Excel)</a> : null}
          {canAdd ? <Link href="/grievances/new" className={btn('main')}>Record a grievance</Link> : null}
        </div>
      </header>
      {!can ? <p className="mt-5 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">Your role does not include the grievance register.</p> : (
        <>
          <Panel className="mt-3 grid grid-cols-2 gap-px overflow-hidden bg-line sm:grid-cols-3 xl:grid-cols-6">{facts.map((f) => (
            <Link key={f.label} href={f.href} className="bg-white px-3 py-2.5 hover:bg-slate-50"><span className="block text-xs text-slate-600">{f.label}</span><span className="block text-num font-semibold tabular-nums">{f.value}</span><span className={cx('block text-xs', f.bad ? 'font-semibold text-red-700' : 'text-slate-500')}>{f.note}</span></Link>))}</Panel>

          <div className="mt-3 grid items-start gap-3 lg:grid-cols-[minmax(0,1fr)_18rem]">
            <section className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <Seg label="Grievances" current={show} items={[{ key: 'now', label: 'Open now', href: at('now'), n: live.length, late: live.some((r) => r.overdue) }, { key: 'review', label: 'Waiting for review', href: at('review'), n: review.length }, { key: 'month', label: `All in ${monthName(month)}`, href: at('month'), n: inMonth.length }]} />
                {searchParams.category || searchParams.severity ? <Link href={at(show)} className={btn('quiet')}><span>Only {searchParams.category ? G_CATEGORY[searchParams.category] : G_SEVERITY[searchParams.severity!]}</span> <X className="h-3.5 w-3.5" aria-hidden /><span className="sr-only">Show all</span></Link> : null}
              </div>
              <Table rows={list} href={(r) => `/grievances/${r.id}`} none={show === 'now' ? 'No open grievance.' : show === 'review' ? 'Nothing waits for review.' : 'No grievance was received in this month.'} cols={[
                { key: 'c', label: 'Complainant', cell: (r) => <PatientCell name={r.complainant} h1={r.ref_no} /> },
                { key: 's', label: 'Severity', cell: (r) => <Chip tone={r.severity === 'critical' ? 'bad' : r.severity === 'major' ? 'warn' : 'none'}>{G_SEVERITY[r.severity]}</Chip> },
                { key: 'd', label: 'About', cell: (r) => <span><span className="font-medium">{G_CATEGORY[r.category]}</span><span className="block break-words text-slate-600" data-keep-words>{r.detail}</span></span> },
                { key: 'h', label: 'Received', cell: (r) => <span data-keep-words>{dayMonth(r.received_at)}, {clock(r.received_at)}<span className="block text-xs text-slate-500" data-words>{G_CHANNEL[r.channel]}</span></span> },
                { key: 'w', label: 'With', cell: (r) => (r.owner_name ? <span data-keep-words>{plain(r.owner_name)}</span> : <span className="text-slate-500">Nobody yet</span>) },
                { key: 't', label: 'State', cell: (r) => <span className={r.overdue ? 'font-semibold text-red-700' : ''}>{r.overdue ? <><span>Late</span>, </> : null}<span>{G_STATUS[r.status]}</span></span> },
              ]} />
            </section>
            <Panel>
              <PanelHead title="By kind" note={monthName(month)} />
              <div className="p-3">
                <MonthPick value={month} months={months.map((m) => ({ value: m, label: monthName(m) }))} keep={{ show }} />
                {inMonth.length === 0 ? <p className="mt-3 text-grid text-slate-600">No grievance received this month.</p> : (
                  <>
                    <ul className="mt-3 space-y-1.5 text-grid">{byCategory.map(([c, n]) => (
                      <li key={c}><Link href={`${at('month')}&category=${c}`} className="block hover:text-teal-800"><span className="flex justify-between gap-3"><span>{G_CATEGORY[c] ?? c}</span><b className="font-semibold tabular-nums">{n}</b></span><span className="mt-0.5 block h-1.5 rounded-sm bg-slate-100"><span className="block h-full rounded-sm bg-teal-700" style={{ width: `${Math.max(4, (n / inMonth.length) * 100)}%` }} /></span></Link></li>))}</ul>
                    <ul className="mt-4 flex flex-wrap gap-1.5">{Object.entries(G_SEVERITY).map(([k, l]) => <li key={k}><Link href={`${at('month')}&severity=${k}`} className={btn()}><span>{l}</span> <b className="tabular-nums">{inMonth.filter((r) => r.severity === k).length}</b></Link></li>)}</ul>
                  </>)}
              </div>
            </Panel>
          </div>
        </>
      )}
    </StaffShell>
  );
}
