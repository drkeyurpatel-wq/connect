import { Plus } from 'lucide-react';
import { notFound } from 'next/navigation';
import Link from '@/components/shared/Link';
import { Bar, Facts, Find, ListHead, Pager } from '@/components/hq/List';
import { Seg } from '@/components/hq/Seg';
import { PatientCell, Table } from '@/components/hq/Table';
import { DayWords } from '@/components/hq/Room';
import { btn, Panel } from '@/components/hq/ui';
import { Failed } from '@/components/line/Slip';
import { todayIST } from '@/lib/appointments';
import { dayMonth, dayWord } from '@/lib/due';
import { getFilters } from '@/lib/filters';
import { serviceText } from '@/lib/homecare';
import { plain } from '@/lib/line';
import { addressOf, anyHas, pageOf, rowsOf, SIZE, textOf } from '@/lib/paged';
import { requireStaff } from '@/lib/staff';
import { createClient } from '@/lib/supabase/server';
import { VisitButtons } from './HomeForms';

type Req = { id: string; full_name: string; health1_id: string; services: string[]; address: string; start_on: string; visits_planned: number; visits_done: number; next_visit_on: string | null; owner_name: string | null; done_at: string | null };
type Visit = { id: string; request_id: string; visit_no: number; visit_on: string; person: { full_name: string; health1_id: string } | null };
type Asked = { id: string; services: string[]; address: string; visits_planned: number };
const SHOWS = ['visits', 'requested', 'active', 'done'] as const; type Show = (typeof SHOWS)[number];

/** Care at home: the visits due today, requests nobody has accepted yet, and the care that is going on. */
export default async function HomeCarePage({ searchParams }: { searchParams: { show?: string; q?: string; page?: string } }) {
  const { profile, role, permissions } = await requireStaff();
  if (!permissions.has('followup.view') && !permissions.has('discharge.work') && !permissions.has('stay.plan')) notFound();
  const centre = role?.centre_id ?? getFilters().centre ?? null; const today = todayIST(); const crm = createClient().schema('crm'); const q = textOf(searchParams.q); const page = pageOf(searchParams.page); const [from, to] = rowsOf(page); const show: Show = SHOWS.find((k) => k === searchParams.show) ?? 'visits';
  const requests = (status: string) => { const x = crm.from('home_care_live').select('id', { count: 'exact', head: true }).eq('status', status); return centre ? x.eq('centre_id', centre) : x; };
  let due = crm.from('home_care_visit').select('id, request_id, visit_no, visit_on, person:person_id(full_name, health1_id)', { count: 'exact' }).eq('status', 'planned').lte('visit_on', today).is('deleted_at', null).order('visit_on').order('id');
  let late = crm.from('home_care_visit').select('id', { count: 'exact', head: true }).eq('status', 'planned').lt('visit_on', today).is('deleted_at', null);
  let list = crm.from('home_care_live').select('id, full_name, health1_id, services, address, start_on, visits_planned, visits_done, next_visit_on, owner_name, done_at', { count: 'exact' }).eq('status', show).order(show === 'done' ? 'done_at' : 'created_at', { ascending: show !== 'done' }).order('id').range(from, to);
  if (centre) { due = due.eq('centre_id', centre); late = late.eq('centre_id', centre); list = list.eq('centre_id', centre); } if (q) list = list.or(anyHas(['full_name', 'health1_id', 'address'], q));
  const [visits, behind, asked, going, found] = await Promise.all([show === 'visits' ? due.range(from, to) : due.limit(1), late, requests('requested'), requests('active'), show === 'visits' ? Promise.resolve({ data: [], count: 0, error: null }) : list,
    crm.rpc('log_read', { p_table: 'home_care_request', p_row_id: null, p_person_id: null, p_centre_id: centre ?? profile.home_centre_id })]);
  // The address comes from the view, which gives it only to those who may see it.
  const shown = show === 'visits' ? ((visits.data ?? []) as unknown as Visit[]) : []; const asks = shown.length > 0 ? await crm.from('home_care_live').select('id, services, address, visits_planned').in('id', [...new Set(shown.map((v) => v.request_id))]) : { data: [], error: null }; const askOf = new Map(((asks.data ?? []) as Asked[]).map((a) => [a.id, a]));
  const n = { visits: visits.count ?? 0, late: behind.count ?? 0, requested: asked.count ?? 0, active: going.count ?? 0 }; const at = (x: { show?: Show; page?: number }) => addressOf('/home-care', { show: (x.show ?? show) === 'visits' ? null : x.show ?? show, q: x.show ? null : q, page: x.page }); const work = permissions.has('followup.work');

  return (
    <div>
      <ListHead title="Home care" note="Nurse, physiotherapy and dressings at the patient's home, after going home.">{['discharge.work', 'followup.work', 'stay.plan', 'admission.manage'].some((k) => permissions.has(k)) ? <Link href="/home-care/new" className={btn('main')}><Plus className="h-4 w-4" aria-hidden /><span>Arrange care at home</span></Link> : null}</ListHead>
      <Facts items={[
        { label: 'Visits due', value: n.visits.toLocaleString('en-IN'), note: n.late > 0 ? <span className="font-semibold text-red-700"><span data-keep-words>{n.late}</span> <span>late</span></span> : 'today', href: at({ show: 'visits' }), on: show === 'visits' },
        { label: 'To accept', value: n.requested.toLocaleString('en-IN'), note: 'nobody has taken them yet', tone: n.requested > 0 ? 'warn' : undefined, href: at({ show: 'requested' }), on: show === 'requested' },
        { label: 'Care going on', value: n.active.toLocaleString('en-IN'), note: 'patients at home', href: at({ show: 'active' }), on: show === 'active' },
      ]} />
      <Bar>
        <Seg label="Home care" current={show} items={[{ key: 'visits', label: 'Visits due', href: at({ show: 'visits' }), n: n.visits, late: n.late > 0 }, { key: 'requested', label: 'To accept', href: at({ show: 'requested' }), n: n.requested, late: true }, { key: 'active', label: 'Going on', href: at({ show: 'active' }), n: n.active }, { key: 'done', label: 'Finished', href: at({ show: 'done' }) }]} />
        {show === 'visits' ? null : <Find path="/home-care" q={q} label="Patient or address" keep={{ show }} />}
      </Bar>
      {((show === 'visits' ? visits.error ?? asks.error : found.error) && page === 0) ? <Failed /> : show === 'visits' ? (
        n.visits === 0 ? <Panel className="mt-3"><p className="px-4 py-10 text-center text-head font-semibold">No visit is due.</p></Panel> : (
          <Panel className="mt-3"><ul className="divide-y divide-line text-grid">{shown.map((v) => { const ask = askOf.get(v.request_id); return (
            <li key={v.id} className="grid grid-cols-1 items-center gap-x-4 gap-y-1.5 px-3 py-2 md:grid-cols-[13rem_minmax(0,1fr)_7rem_minmax(0,24rem)]">
              <Link href={`/home-care/${v.request_id}`} className="hover:text-teal-800"><PatientCell name={v.person?.full_name ?? 'Patient'} h1={v.person?.health1_id ?? ''} /></Link>
              <span className="min-w-0"><span className="block font-medium">{ask ? serviceText(ask.services) : ''}</span><span className="block break-words text-xs text-slate-600" data-keep-words>{ask?.address}</span></span>
              <span className={v.visit_on < today ? 'font-semibold text-red-700' : ''}><DayWords day={v.visit_on} /><span className="block text-xs font-normal text-slate-500"><span>Visit</span> <span data-keep-words>{v.visit_no} / {ask?.visits_planned ?? '–'}</span></span></span>
              {work ? <VisitButtons id={v.id} /> : <span />}
            </li>); })}</ul></Panel>)
      ) : (
        <Table rows={(found.data ?? []) as unknown as Req[]} href={(r) => `/home-care/${r.id}`} none={q ? 'Nobody fits.' : show === 'requested' ? 'Every request is accepted.' : show === 'active' ? 'No care is going on.' : 'No care is finished yet.'} cols={[
          { key: 'p', label: 'Patient', cell: (r) => <PatientCell name={r.full_name} h1={r.health1_id} /> },
          { key: 'w', label: 'Care', cell: (r) => <span className="font-medium">{serviceText(r.services)}</span> },
          { key: 'a', label: 'Address', cell: (r) => <span className="break-words" data-keep-words>{r.address}</span> },
          { key: 'v', label: 'Visits done', right: true, cell: (r) => <span data-keep-words>{r.visits_done} / {r.visits_planned}</span> },
          show === 'done' ? { key: 'd', label: 'Finished', right: true, cell: (r) => (r.done_at ? <span data-keep-words>{dayMonth(r.done_at)}</span> : '–') } : { key: 'n', label: show === 'requested' ? 'Starts' : 'Next visit', right: true, cell: (r) => { const d = r.next_visit_on ?? r.start_on; return <span className={d < today ? 'font-semibold text-red-700' : ''} data-keep-words>{dayMonth(d)}</span>; } },
          { key: 'o', label: 'With', cell: (r) => (r.owner_name ? <span data-keep-words>{plain(r.owner_name)}</span> : <span className="font-medium text-amber-800">Nobody yet</span>) },
        ]} />)}
      <Pager page={page} size={SIZE} total={show === 'visits' ? n.visits : found.count ?? 0} to={(p) => at({ page: p })} />
    </div>
  );
}
