import { notFound } from 'next/navigation';
import { X } from 'lucide-react';
import Link from '@/components/shared/Link';
import { createClient } from '@/lib/supabase/server';
import { requireStaff } from '@/lib/staff';
import { getFilters } from '@/lib/filters';
import { clock, dayMonth } from '@/lib/due';
import { G_CATEGORY, G_CHANNEL, G_SEVERITY, G_STATUS, type GrievanceRow } from '@/lib/grievance';
import { plain } from '@/lib/line';
import { addressOf, anyHas, pageOf, rowsOf, SIZE, textOf } from '@/lib/paged';
import { Failed } from '@/components/line/Slip';
import { Facts, Find, ListHead, Pager } from '@/components/hq/List';
import { MonthPick } from '@/components/hq/MonthPick';
import { Seg } from '@/components/hq/Seg';
import { PatientCell, Table } from '@/components/hq/Table';
import { btn, Chip, Panel, PanelHead } from '@/components/hq/ui';

const monthNow = () => new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 7);
const monthName = (m: string) => new Date(`${m}-01T12:00:00+05:30`).toLocaleDateString('en-IN', { month: 'long', year: 'numeric', timeZone: 'Asia/Kolkata' });
const after = (m: string) => { const [y, k] = m.split('-').map(Number); return new Date(Date.UTC(y, k, 1)).toISOString().slice(0, 10); };
const pct = (n: number, d: number) => (d === 0 ? '–' : `${Math.round((n / d) * 100)}%`);
type Row = Pick<GrievanceRow, 'id' | 'complainant' | 'ref_no' | 'severity' | 'category' | 'detail' | 'received_at' | 'channel' | 'owner_name' | 'overdue' | 'status'>;
type Numbers = { open: number; late: number; review: number; received: number; acked: number; acked_in_time: number; resolved: number; resolved_in_time: number; told: number; asked: number; satisfied: number; kinds: { key: string; n: number }[]; severity: Record<string, number>; months: string[] };
const NONE: Numbers = { open: 0, late: 0, review: 0, received: 0, acked: 0, acked_in_time: 0, resolved: 0, resolved_in_time: 0, told: 0, asked: 0, satisfied: 0, kinds: [], severity: {}, months: [] };

/** The grievance register: what needs doing now, the month's numbers for the quality team, and every grievance with its outcome. The database counts and searches. */
export default async function GrievancesPage({ searchParams }: { searchParams: { show?: string; month?: string; category?: string; severity?: string; q?: string; page?: string } }) {
  const { profile, role, permissions } = await requireStaff();
  if (!permissions.has('grievance.view')) notFound();
  const centre = role?.centre_id ?? getFilters().centre ?? null; const thisMonth = monthNow(); const month = /^\d{4}-(0[1-9]|1[0-2])$/.test(searchParams.month ?? '') ? searchParams.month! : thisMonth; const crm = createClient().schema('crm');
  const show = searchParams.show === 'review' || searchParams.show === 'month' ? searchParams.show : 'now'; const q = textOf(searchParams.q); const page = pageOf(searchParams.page); const [from, to] = rowsOf(page);
  const category = G_CATEGORY[searchParams.category ?? ''] ? searchParams.category! : null; const severity = G_SEVERITY[searchParams.severity ?? ''] ? searchParams.severity! : null;
  let list = crm.from('grievance_live').select('id, complainant, ref_no, severity, category, detail, received_at, channel, owner_name, overdue, status', { count: 'exact' }).range(from, to);
  if (show === 'now') list = list.in('status', ['open', 'acknowledged', 'investigating']).order('overdue', { ascending: false }).order('received_at');
  if (show === 'review') list = list.eq('status', 'resolved').order('received_at');
  if (show === 'month') list = list.gte('received_at', `${month}-01T00:00:00+05:30`).lt('received_at', `${after(month)}T00:00:00+05:30`).order('received_at', { ascending: false });
  if (centre) list = list.eq('centre_id', centre); if (category) list = list.eq('category', category); if (severity) list = list.eq('severity', severity); if (q) list = list.or(anyHas(['complainant', 'ref_no', 'detail', 'owner_name'], q));
  const [found, numbers] = await Promise.all([list.order('id'), crm.rpc('grievance_numbers', { p_centre: centre, p_month: `${month}-01` }), crm.rpc('log_read', { p_table: 'grievance', p_row_id: null, p_person_id: null, p_centre_id: centre ?? profile.home_centre_id })]);
  const n = (numbers.data ?? NONE) as Numbers; const months = Array.from(new Set([thisMonth, month, ...n.months])).sort().reverse();
  const at = (x: { show?: string; category?: string | null; severity?: string | null; page?: number }) => addressOf('/grievances', { show: x.show ?? show, month: month === thisMonth ? null : month, category: x.category, severity: x.severity, q: x.page ? q : null, page: x.page });

  return (
    <div>
      <ListHead title="Grievance register" note={<span>Every complaint from patients, families and visitors. Ward complaints come in by themselves.</span>}>
        {permissions.has('export.bulk') ? <a href={`/grievances/export?month=${month}${centre ? `&centre=${centre}` : ''}`} className={btn('quiet')}>Download register (Excel)</a> : null}
        {permissions.has('grievance.manage') ? <Link href="/grievances/new" className={btn('main')}>Record a grievance</Link> : null}
      </ListHead>
      <Facts items={[
        { label: 'Open now', value: n.open.toLocaleString('en-IN'), note: <span className={n.late > 0 ? 'font-semibold text-red-700' : ''}><span data-keep-words>{n.late}</span> <span>late</span></span>, href: at({ show: 'now' }), on: show === 'now' },
        { label: 'Waiting for review', value: n.review.toLocaleString('en-IN'), note: 'major and critical', href: at({ show: 'review' }), on: show === 'review' },
        { label: 'Acknowledged in 24 hours', value: pct(n.acked_in_time, n.acked), note: <><span data-keep-words>{n.acked}</span> <span>acknowledged</span></>, href: at({ show: 'month' }) },
        { label: 'Resolved in time', value: pct(n.resolved_in_time, n.resolved), note: <><span data-keep-words>{n.resolved}</span> <span>of</span> <span data-keep-words>{n.received}</span></>, href: at({ show: 'month' }) },
        { label: 'Told the outcome', value: pct(n.told, n.resolved), note: 'of those resolved', href: at({ show: 'month' }) },
        { label: 'Satisfied', value: pct(n.satisfied, n.asked), note: <><span data-keep-words>{n.asked}</span> <span>asked</span></>, href: at({ show: 'month' }) },
      ]} />

      <div className="mt-3 grid grid-cols-1 items-start gap-3 lg:grid-cols-[minmax(0,1fr)_18rem]">
        <section className="min-w-0">
          <div className="flex flex-wrap items-center gap-2 [&>form]:sm:ml-auto">
            <Seg label="Grievances" current={show} items={[{ key: 'now', label: 'Open now', href: at({ show: 'now' }), n: n.open, late: n.late > 0 }, { key: 'review', label: 'Waiting for review', href: at({ show: 'review' }), n: n.review }, { key: 'month', label: `All in ${monthName(month)}`, href: at({ show: 'month' }), n: n.received }]} />
            {category || severity ? <Link href={at({})} className={btn('quiet')}><span>Only</span> <span>{category ? G_CATEGORY[category] : G_SEVERITY[severity!]}</span> <X className="h-3.5 w-3.5" aria-hidden /><span className="sr-only">Show all</span></Link> : null}
            <Find path="/grievances" q={q} label="Name, number or words" keep={{ show, month: month === thisMonth ? null : month, category, severity }} />
          </div>
          {found.error && page === 0 ? <Failed /> : (
            <Table rows={(found.data ?? []) as Row[]} href={(r) => `/grievances/${r.id}`} none={q || category || severity ? 'No grievance fits.' : show === 'now' ? 'No open grievance.' : show === 'review' ? 'Nothing waits for review.' : 'No grievance was received in this month.'} cols={[
              { key: 'c', label: 'Complainant', cell: (r) => <PatientCell name={r.complainant} h1={r.ref_no} /> },
              { key: 's', label: 'Severity', cell: (r) => <Chip tone={r.severity === 'critical' ? 'bad' : r.severity === 'major' ? 'warn' : 'none'}>{G_SEVERITY[r.severity]}</Chip> },
              { key: 'd', label: 'About', cell: (r) => <span><span className="font-medium">{G_CATEGORY[r.category]}</span><span className="line-clamp-2 break-words text-slate-600" data-keep-words>{r.detail}</span></span> },
              { key: 'h', label: 'Received', cell: (r) => <span className="whitespace-nowrap"><span data-keep-words>{dayMonth(r.received_at)}</span><span className="block text-xs text-slate-500"><span data-keep-words>{clock(r.received_at)}</span>, <span>{G_CHANNEL[r.channel]}</span></span></span> },
              { key: 'w', label: 'With', cell: (r) => (r.owner_name ? <span data-keep-words>{plain(r.owner_name)}</span> : <span className="text-slate-500">Nobody yet</span>) },
              { key: 't', label: 'State', cell: (r) => (r.overdue ? <span><b className="font-semibold text-red-700">Late</b><span className="block text-xs text-slate-600">{G_STATUS[r.status]}</span></span> : <span>{G_STATUS[r.status]}</span>) },
            ]} />)}
          <Pager page={page} size={SIZE} total={found.count ?? 0} to={(p) => at({ category, severity, page: p })} />
        </section>
        <Panel>
          <PanelHead title="By kind" note={monthName(month)} />
          <div className="p-3">
            <MonthPick value={month} months={months.map((m) => ({ value: m, label: monthName(m) }))} keep={{ show }} />
            {n.received === 0 ? <p className="mt-3 text-grid text-slate-600">No grievance received this month.</p> : (
              <>
                <ul className="mt-3 space-y-1.5 text-grid">{n.kinds.map((k) => (
                  <li key={k.key}><Link href={at({ show: 'month', category: k.key })} className="block hover:text-teal-800"><span className="flex justify-between gap-3"><span>{G_CATEGORY[k.key] ?? k.key}</span><b className="font-semibold tabular-nums">{k.n}</b></span><span className="mt-0.5 block h-1.5 rounded-sm bg-slate-100"><span className="block h-full rounded-sm bg-teal-700" style={{ width: `${Math.max(4, (k.n / n.received) * 100)}%` }} /></span></Link></li>))}</ul>
                <ul className="mt-4 flex flex-wrap gap-1.5">{Object.entries(G_SEVERITY).map(([k, l]) => <li key={k}><Link href={at({ show: 'month', severity: k })} className={btn()}><span>{l}</span> <b className="tabular-nums">{n.severity[k] ?? 0}</b></Link></li>)}</ul>
              </>)}
          </div>
        </Panel>
      </div>
    </div>
  );
}
