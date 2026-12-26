import { notFound } from 'next/navigation';
import Link from '@/components/shared/Link';
import { Bar, Find, Pager } from '@/components/hq/List';
import { Seg } from '@/components/hq/Seg';
import { PatientCell, SubHead, Table } from '@/components/hq/Table';
import { btn, Chip, type Tone } from '@/components/hq/ui';
import { Failed } from '@/components/line/Slip';
import { dayMonth, dayWord, daysFrom, span } from '@/lib/due';
import { getFilters } from '@/lib/filters';
import { formatRupees } from '@/lib/format';
import { INSURANCE_COLUMNS, KIND, STATUS, type InsuranceRow } from '@/lib/insurance';
import { plain, sexAge } from '@/lib/line';
import { addressOf, anyHas, pageOf, rowsOf, SIZE, textOf } from '@/lib/paged';
import { requireStaff } from '@/lib/staff';
import { createClient } from '@/lib/supabase/server';

/** A surgery patient whose insurer has to be asked. */
type Need = { id: string; person_id: string; name: string; h1: string; age: number | null; sex: string | null; what: string | null; doctor: string | null; urgency: string; planned_on: string; room_type: string | null; bed: string | null; practice: boolean };

const share = (n: number, of: number) => (of === 0 ? '–' : `${Math.round((n / of) * 100)}%`);
const TONE: Record<string, Tone> = { approved: 'good', partly_approved: 'warn', refused: 'bad' };
const TITLE = { answered: 'Answers from insurers', insurers: 'How each insurer does', us: 'Patients to start' };

type Insurer = { id: string; name: string; n: number; open: number; usual: number | null; asked: number; done: number; refused: number; approved_share: number | null };

/** Beside the insurance list: patients whose request has not been started, what insurers answered, and how each insurer does. */
export default async function InsuranceAnswersPage({ searchParams }: { searchParams: { tab?: string; q?: string; page?: string } }) {
  const { role, permissions } = await requireStaff();
  if (!permissions.has('cashless.view')) notFound();
  const tab = searchParams.tab === 'us' || searchParams.tab === 'insurers' ? searchParams.tab : 'answered'; const q = textOf(searchParams.q); const page = pageOf(searchParams.page); const [from, to] = rowsOf(page);
  const centre = role?.centre_id ?? getFilters().centre ?? null; const crm = createClient().schema('crm'); const month = new Date(Date.now() - 30 * 86_400_000).toISOString();
  let list = crm.from('insurance_request_live').select(INSURANCE_COLUMNS, { count: 'exact' }).gte('decided_at', month).neq('status', 'withdrawn').order('decided_at', { ascending: false }).order('id').range(from, to);
  if (centre) list = list.eq('centre_id', centre); if (q) list = list.or(anyHas(['full_name', 'health1_id', 'payer_name', 'tpa_name', 'consultant_name', 'claim_ref'], q));
  const [found, wanted, each] = await Promise.all([tab === 'answered' ? list : Promise.resolve({ data: [], error: null, count: 0 }), crm.rpc('surgery_needs', { p_what: 'insurance', p_centre: centre }), tab === 'insurers' ? crm.rpc('insurer_numbers', { p_centre: centre, p_days: 30 }) : Promise.resolve({ data: [], error: null })]);
  const toStart = (wanted.data ?? []) as Need[]; const answered = (found.data ?? []) as unknown as InsuranceRow[]; const insurers = (each.data ?? []) as Insurer[];

  return (
    <div>
      <SubHead back="Insurance" backTo="/cashless" title={TITLE[tab]} note={tab === 'us' ? <span>surgery and in-patients who are insured, with no request yet</span> : <span>in the last 30 days</span>}>
        <Seg label="Insurance" current={tab} items={[{ key: 'us', label: 'Patients to start', href: '/cashless/answers?tab=us', n: toStart.length, late: toStart.some((n) => daysFrom(n.planned_on) <= 1) }, { key: 'answered', label: 'Answers', href: '/cashless/answers' }, { key: 'insurers', label: 'Insurers', href: '/cashless/answers?tab=insurers' }]} />
      </SubHead>
      {(found.error && page === 0) || wanted.error || each.error ? <Failed /> : tab === 'us' ? (
        <Table rows={toStart} none="Every insured patient has a request." href={(n) => `/people/${n.person_id}`} cols={[
          { key: 'p', label: 'Patient', cell: (n) => <PatientCell name={n.name} h1={n.h1} age={sexAge(n.age, n.sex)} /> }, { key: 'w', label: 'What for', cell: (n) => <span data-keep-words>{n.what ?? '–'}<span className="block text-xs text-slate-500">{plain(n.doctor)}</span></span> },
          { key: 'c', label: 'Comes in', cell: (n) => { const away = daysFrom(n.planned_on); return n.bed ? <span className="font-medium text-red-700"><span>In bed</span> <span data-keep-words>{n.bed}</span></span> : <span className={away <= 1 ? 'font-medium text-red-700' : away <= 3 ? 'font-medium text-amber-800' : ''} data-keep-words>{dayWord(n.planned_on)}</span>; } },
          { key: 'r', label: 'Room', cell: (n) => <span data-keep-words>{n.room_type ?? '–'}</span> }, { key: 'u', label: 'Urgency', cell: (n) => (n.urgency === 'planned' ? <span className="text-slate-500">Planned</span> : <Chip tone="warn">{n.urgency === 'emergency' ? 'Emergency' : 'Urgent'}</Chip>) },
          ...(permissions.has('cashless.manage') ? [{ key: 'go', label: '', act: true, cell: (n: Need) => <Link href={`/cashless/new?case=${n.id}`} className={btn('main')}>Start the request</Link> }] : []),
        ]} />
      ) : tab === 'insurers' ? (
        <Table rows={insurers} none="No request in the last 30 days." cols={[
          { key: 'n', label: 'Insurer', cell: (i) => <b className="font-semibold" data-keep-words>{i.name}</b> }, { key: 'r', label: 'Requests', right: true, cell: (i) => i.n }, { key: 'o', label: 'Open now', right: true, cell: (i) => i.open },
          { key: 'u', label: 'Usual time to answer', right: true, cell: (i) => (i.usual === null ? '–' : span(i.usual * 1000)) }, { key: 'q', label: 'Asked a question', right: true, cell: (i) => share(i.asked, i.n) },
          { key: 'x', label: 'Refused', right: true, cell: (i) => <span className={i.done > 0 && i.refused / i.done > 0.2 ? 'font-semibold text-red-700' : ''}>{share(i.refused, i.done)}</span> }, { key: 'g', label: 'Approved of what we asked', right: true, cell: (i) => (i.approved_share === null ? '–' : <span data-keep-words>{i.approved_share}%</span>) },
        ]} />
      ) : (
        <>
          <Bar><Find path="/cashless/answers" q={q} label="Name, insurer or doctor" /></Bar>
          <Table rows={answered} none={q ? 'No answer fits.' : 'No insurer answered in the last 30 days.'} href={(x) => `/cashless/${x.id}`} cols={[
            { key: 'p', label: 'Patient', cell: (x) => <PatientCell name={x.full_name} h1={x.health1_id} /> }, { key: 'k', label: 'Request', cell: (x) => <span><span>{KIND[x.kind] ?? x.kind}</span><span className="block text-xs text-slate-500" data-keep-words>{plain(x.consultant_name)}</span></span> },
            { key: 'i', label: 'Insurer', cell: (x) => <span data-keep-words>{x.payer_name}{x.tpa_name ? <span className="block text-xs text-slate-500">{x.tpa_name}</span> : null}</span> },
            { key: 'a', label: 'Asked', right: true, cell: (x) => (x.requested_paise ? formatRupees(x.requested_paise) : '–') }, { key: 'g', label: 'Approved', right: true, cell: (x) => (x.status === 'refused' || x.approved_paise === null ? '–' : formatRupees(x.approved_paise)) },
            { key: 's', label: 'Answer', cell: (x) => <Chip tone={TONE[x.status] ?? 'none'}>{STATUS[x.status]}</Chip> }, { key: 't', label: 'Took', right: true, cell: (x) => (x.turnaround_seconds === null ? '–' : span(x.turnaround_seconds * 1000)) }, { key: 'd', label: 'Answered on', right: true, cell: (x) => <span data-keep-words>{x.decided_at ? dayMonth(x.decided_at) : '–'}</span> },
          ]} />
          <Pager page={page} size={SIZE} total={found.count ?? 0} to={(p) => addressOf('/cashless/answers', { q, page: p })} />
        </>
      )}
    </div>
  );
}
