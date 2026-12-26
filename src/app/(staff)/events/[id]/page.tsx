import { Plus } from 'lucide-react';
import { notFound } from 'next/navigation';
import { Bar, Facts, Find, Pager } from '@/components/hq/List';
import { PickGo } from '@/components/hq/PickGo';
import { Seg } from '@/components/hq/Seg';
import { SubHead, Table } from '@/components/hq/Table';
import { btn, Chip } from '@/components/hq/ui';
import { Failed } from '@/components/line/Slip';
import Link from '@/components/shared/Link';
import { dayMonth } from '@/lib/due';
import { EVENT_TABS, EVENT_TYPE, REG_STATUS, tabByKey, type Row } from '@/lib/events';
import { formatRupees } from '@/lib/format';
import { place } from '@/lib/line';
import { partOf } from '@/lib/num-table';
import { addressOf, pageOf, rowsOf, SIZE, textOf } from '@/lib/paged';
import { requireStaff } from '@/lib/staff';
import { createClient } from '@/lib/supabase/server';

type Ev = { id: string; centre_id: string; name: string; programme_type: string; tagline: string | null; venue_name: string | null; venue_city: string | null; start_date: string | null; end_date: string | null; centre_name: string; registrations: number; registered: number; pending: number; attended: number; registration_open: boolean; capacity: number | null; budget_paise: number | null; organiser_name: string | null };
type Delegate = { id: string; full_name: string; health1_id: string; status: string; organisation: string | null; city: string | null; speciality_text: string | null; category_name: string | null; checkins: number; needs_review: boolean };
const some = (n: number) => <span data-keep-words>{Number(n).toLocaleString('en-IN')}</span>; const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** One event with everything inside it: delegates, attendance, the programme, faculty, messages, prints, feedback, sponsors and money. */
export default async function EventPage({ params, searchParams: s }: { params: { id: string }; searchParams: { tab?: string; q?: string; status?: string; page?: string } }) {
  const { permissions } = await requireStaff(); if (!ID.test(params.id)) notFound(); const crm = createClient().schema('crm');
  const { data } = await crm.from('programme_summary').select('id, centre_id, name, programme_type, tagline, venue_name, venue_city, start_date, end_date, centre_name, registrations, registered, pending, attended, registration_open, capacity, budget_paise, organiser_name').eq('id', params.id).maybeSingle();
  const ev = data as Ev | null; if (!ev) notFound();
  const run = permissions.has('programme.manage'); const market = permissions.has('marketing.manage'); const key = s.tab ?? 'delegates'; const tab = tabByKey(key); if (key !== 'delegates' && !tab) notFound();
  const lp = market ? ((await crm.from('landing_page').select('id').eq('programme_id', ev.id).is('deleted_at', null).order('created_at').limit(1).maybeSingle()).data as { id: string } | null)?.id ?? null : null;
  const q = textOf(s.q); const page = pageOf(s.page); const [from, to] = rowsOf(page); const status = s.status && REG_STATUS[s.status] ? s.status : ''; const like = `%${q.replace(/[%_,()]/g, ' ')}%`; const path = `/events/${ev.id}`; let failed = false; let total = 0; let delegates: Delegate[] = []; let rows: (Row & { id: string })[] = [];
  if (key === 'delegates') {
    let dq = crm.from('programme_registration_live').select('id, full_name, health1_id, status, organisation, city, speciality_text, category_name, checkins, needs_review', { count: 'exact' }).eq('programme_id', ev.id).order('registered_at', { ascending: false }).order('id').range(from, to);
    if (status) dq = dq.eq('status', status); if (q) dq = dq.ilike('full_name', like);
    const r = await dq; failed = Boolean(r.error) && r.error?.code !== 'PGRST103'; delegates = (r.data ?? []) as Delegate[]; total = r.count ?? 0;
    if (delegates.length > 0) await crm.rpc('log_read', { p_table: 'programme_registration', p_row_id: null, p_person_id: null, p_centre_id: ev.centre_id });
  } else if (tab) {
    let tq = crm.from(tab.table).select(tab.select, { count: 'exact' }).eq('programme_id', ev.id).is('deleted_at', null).range(from, to);
    for (const o of tab.order) tq = tq.order(o.column, { ascending: o.ascending, nullsFirst: false }); tq = tq.order('id'); if (q && tab.search) tq = tq.ilike(tab.search, like);
    const r = await tq; failed = Boolean(r.error) && r.error?.code !== 'PGRST103'; rows = (r.data ?? []) as unknown as (Row & { id: string })[]; total = r.count ?? 0;
    if (rows.length > 0) await crm.rpc('log_read', { p_table: tab.table, p_row_id: null, p_person_id: null, p_centre_id: ev.centre_id });
  }
  const at = (p: number) => addressOf(path, { tab: key === 'delegates' ? null : key, q, status, page: p });
  return (
    <>
      <SubHead back="Events" backTo="/events" title={ev.name} note={<span data-keep-words>{[ev.start_date ? `${dayMonth(ev.start_date)}${ev.end_date && ev.end_date !== ev.start_date ? ` – ${dayMonth(ev.end_date)}` : ''}` : null, [ev.venue_name, ev.venue_city].filter(Boolean).join(', ') || place(ev.centre_name)].filter(Boolean).join(', ')}</span>}>
        {run ? <><Link href={`${path}/wall`} className={btn()}>Wall screen</Link><Link href={`${path}/badges`} className={btn()}>Print badges</Link><Link href={`${path}/certificates`} className={btn()}>Certificates</Link><Link href={`${path}/scan`} className={btn('main')}>Scan badges</Link></> : null}
      </SubHead>
      <p className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-grid text-slate-700">
        <span>{EVENT_TYPE[ev.programme_type] ?? ev.programme_type}</span>{ev.organiser_name ? <span data-keep-words>{ev.organiser_name}</span> : null}{ev.budget_paise ? <span><span>Budget</span> <span data-keep-words>{formatRupees(Number(ev.budget_paise))}</span></span> : null}
        {run ? <Link href={`${path}/edit`} className="inline-flex min-h-8 items-center font-medium text-teal-800 hover:underline">Change the details</Link> : null}
        {market ? <Link href={lp ? `/marketing/pages/${lp}` : `/marketing/pages/new?event=${ev.id}`} className="inline-flex min-h-8 items-center font-medium text-teal-800 hover:underline">{lp ? 'Registration page' : 'Make a registration page'}</Link> : null}
        {run && permissions.has('export.bulk') ? <a href={`${path}/export`} className="inline-flex min-h-8 items-center font-medium text-teal-800 hover:underline">Download the delegate list</a> : null}
      </p>
      <Facts items={[
        { label: 'Delegates', value: some(ev.registrations), note: ev.capacity ? <><span>places:</span> {some(ev.capacity)}</> : undefined, href: path, on: key === 'delegates' && !status }, { label: 'Registered', value: some(ev.registered), href: addressOf(path, { status: 'registered' }), on: status === 'registered' },
        { label: 'Waiting for approval', value: some(ev.pending), tone: Number(ev.pending) > 0 ? 'warn' : undefined, href: addressOf(path, { status: 'pending' }), on: status === 'pending' },
        { label: 'Came', value: some(ev.attended), note: Number(ev.registered) > 0 && Number(ev.attended) > 0 ? <span data-keep-words>{partOf(Number(ev.attended), Number(ev.registered))}%</span> : undefined }, { label: 'Registration', value: ev.registration_open ? 'Open' : 'Closed' }]} />
      <div className="mt-3"><Seg label="Inside this event" current={key} items={[{ key: 'delegates', label: 'Delegates', href: path }, ...EVENT_TABS.map((t) => ({ key: t.key, label: t.label, href: addressOf(path, { tab: t.key }) }))]} /></div>
      <Bar>
        {key === 'delegates' ? <PickGo label="Status" name="status" value={status} options={Object.entries(REG_STATUS).map(([value, label]) => ({ value, label }))} path={path} keep={{ q }} all="Every status" /> : null}
        {run && key === 'delegates' ? <Link href={`${path}/delegates/new`} className={btn()}><Plus className="h-4 w-4" aria-hidden /><span>Add a delegate</span></Link> : null}{run && tab?.fields ? <Link href={`${path}/row/${tab.key}/new`} className={btn()}><Plus className="h-4 w-4" aria-hidden /><span>{tab.addLabel ?? 'Add'}</span></Link> : null}
        {key === 'delegates' || tab?.search ? <Find path={path} q={q} label="Name" keep={{ tab: key === 'delegates' ? null : key, status }} /> : null}
      </Bar>
      {failed ? <Failed /> : key === 'delegates' ? (
        <Table rows={delegates} href={(d) => `${path}/delegates/${d.id}`} none={q || status ? 'No delegate matches.' : 'No delegates yet.'} cols={[
          { key: 'name', label: 'Delegate', cell: (d) => <span className="block"><span className="block font-semibold" data-keep-words>{d.full_name}</span><span className="block text-xs text-slate-600" data-keep-words>{d.health1_id}</span></span> },
          { key: 'from', label: 'From', cell: (d) => { const t = [d.organisation, d.city].filter(Boolean).join(', '); return t ? <span data-keep-words>{t}</span> : null; } }, { key: 'spec', label: 'Speciality', w: 190, cell: (d) => (d.speciality_text ? <span data-keep-words>{d.speciality_text}</span> : null) },
          { key: 'cat', label: 'Kind', w: 150, cell: (d) => (d.category_name ? <span data-keep-words>{d.category_name}</span> : null) }, { key: 'days', label: 'Days there', w: 100, right: true, cell: (d) => (d.checkins > 0 ? some(d.checkins) : null) },
          { key: 'status', label: 'Status', w: 210, cell: (d) => <span className="flex flex-wrap gap-1"><Chip tone={d.status === 'registered' ? 'good' : d.status === 'pending' ? 'warn' : 'none'}>{REG_STATUS[d.status] ?? d.status}</Chip>{d.needs_review ? <Chip tone="warn">Check the details</Chip> : null}</span> }]} />
      ) : tab ? (
        <Table rows={rows} href={run && tab.fields ? (r) => `${path}/row/${tab.key}/${r.id}` : undefined} none={q ? 'Nothing matches.' : tab.empty} cols={[
          { key: 'title', label: tab.label, w: 320, cell: (r) => <span className="font-semibold" data-keep-words>{tab.title(r)}</span> },
          { key: 'more', label: '', cell: (r) => <span className="block" data-keep-words>{tab.lines(r).filter(Boolean).map((l, i) => <span key={i} className="block">{l}</span>)}</span> }]} />
      ) : null}
      <Pager page={page} size={SIZE} total={total} to={at} />
    </>
  );
}
