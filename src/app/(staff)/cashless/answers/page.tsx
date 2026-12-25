import { notFound } from 'next/navigation';
import Link from '@/components/shared/Link';
import { Seg } from '@/components/hq/Seg';
import { PatientCell, SubHead, Table } from '@/components/hq/Table';
import { btn, Chip, type Tone } from '@/components/hq/ui';
import { ListFilter } from '@/components/line/ListFilter';
import type { Need } from '@/components/line/NeedRow';
import { Failed } from '@/components/line/Slip';
import { dayMonth, dayWord, daysFrom, span } from '@/lib/due';
import { getFilters } from '@/lib/filters';
import { formatRupees } from '@/lib/format';
import { INSURANCE_COLUMNS, KIND, STATUS, type InsuranceRow } from '@/lib/insurance';
import { plain, sexAge } from '@/lib/line';
import { requireStaff } from '@/lib/staff';
import { createClient } from '@/lib/supabase/server';

const middle = (xs: number[]) => (xs.length === 0 ? null : [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)]);
const share = (n: number, of: number) => (of === 0 ? '–' : `${Math.round((n / of) * 100)}%`);
const TONE: Record<string, Tone> = { approved: 'good', partly_approved: 'warn', refused: 'bad' };
const TITLE = { answered: 'Answers from insurers', insurers: 'How each insurer does', us: 'Patients to start' };

/** Beside the insurance list: patients whose request has not been started, what insurers answered, and how each insurer does. */
export default async function InsuranceAnswersPage({ searchParams }: { searchParams: { tab?: string } }) {
  const { role, permissions } = await requireStaff();
  if (!permissions.has('cashless.view')) notFound();
  const tab = searchParams.tab === 'us' || searchParams.tab === 'insurers' ? searchParams.tab : 'answered';
  const centre = role?.centre_id ?? getFilters().centre ?? null; const crm = createClient().schema('crm'); const month = new Date(Date.now() - 30 * 86_400_000).toISOString();
  let q = crm.from('insurance_request_live').select(INSURANCE_COLUMNS).or(`created_at.gte.${month},status.in.(to_send,sent,query)`).order('decided_at', { ascending: false, nullsFirst: false }).limit(1000);
  if (centre) q = q.eq('centre_id', centre);
  const [found, wanted] = await Promise.all([tab === 'us' ? Promise.resolve({ data: [], error: null }) : q, crm.rpc('surgery_needs', { p_what: 'insurance', p_centre: centre })]);
  const toStart = (wanted.data ?? []) as Need[]; const rows = (found.data ?? []) as InsuranceRow[]; const answered = rows.filter((x) => x.decided_at && x.status !== 'withdrawn');
  const insurers = Array.from(new Map(rows.map((x) => [x.payer_id, x.payer_name])).entries()).map(([id, name]) => {
    const mine = rows.filter((x) => x.payer_id === id); const done = answered.filter((x) => x.payer_id === id); const sum = (xs: InsuranceRow[], k: 'requested_paise' | 'approved_paise') => xs.reduce((n, x) => n + Number(x[k] ?? 0), 0);
    return { id, name, n: mine.length, open: mine.filter((x) => ['to_send', 'sent', 'query'].includes(x.status)).length, usual: middle(done.flatMap((x) => (x.turnaround_seconds === null ? [] : [x.turnaround_seconds]))), asked: mine.filter((x) => x.query_at).length, done: done.length, refused: done.filter((x) => x.status === 'refused').length, wanted: sum(done, 'requested_paise'), got: sum(done, 'approved_paise') };
  }).sort((a, b) => b.n - a.n || a.name.localeCompare(b.name));

  return (
    <div>
      <SubHead back="Insurance" backTo="/cashless" title={TITLE[tab]} note={tab === 'us' ? <span>surgery and in-patients who are insured, with no request yet</span> : <span>in the last 30 days</span>}>
        <Seg label="Insurance" current={tab} items={[{ key: 'us', label: 'Patients to start', href: '/cashless/answers?tab=us', n: toStart.length, late: toStart.some((n) => daysFrom(n.planned_on) <= 1) }, { key: 'answered', label: 'Answers', href: '/cashless/answers' }, { key: 'insurers', label: 'Insurers', href: '/cashless/answers?tab=insurers' }]} />
      </SubHead>
      {found.error || wanted.error ? <Failed /> : tab === 'us' ? (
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
          { key: 'x', label: 'Refused', right: true, cell: (i) => <span className={i.done > 0 && i.refused / i.done > 0.2 ? 'font-semibold text-red-700' : ''}>{share(i.refused, i.done)}</span> }, { key: 'g', label: 'Approved of what we asked', right: true, cell: (i) => share(i.got, i.wanted) },
        ]} />
      ) : (
        <>
          {answered.length > 8 ? <ListFilter list="insurance-answers" label="Name, insurer or doctor" /> : null}
          <Table id="insurance-answers" rows={answered} none="No insurer answered in the last 30 days." href={(x) => `/cashless/${x.id}`} cols={[
            { key: 'p', label: 'Patient', cell: (x) => <PatientCell name={x.full_name} h1={x.health1_id} /> }, { key: 'k', label: 'Request', cell: (x) => <span><span>{KIND[x.kind] ?? x.kind}</span><span className="block text-xs text-slate-500" data-keep-words>{plain(x.consultant_name)}</span></span> },
            { key: 'i', label: 'Insurer', cell: (x) => <span data-keep-words>{x.payer_name}{x.tpa_name ? <span className="block text-xs text-slate-500">{x.tpa_name}</span> : null}</span> },
            { key: 'a', label: 'Asked', right: true, cell: (x) => (x.requested_paise ? formatRupees(x.requested_paise) : '–') }, { key: 'g', label: 'Approved', right: true, cell: (x) => (x.status === 'refused' || x.approved_paise === null ? '–' : formatRupees(x.approved_paise)) },
            { key: 's', label: 'Answer', cell: (x) => <Chip tone={TONE[x.status] ?? 'none'}>{STATUS[x.status]}</Chip> }, { key: 't', label: 'Took', right: true, cell: (x) => (x.turnaround_seconds === null ? '–' : span(x.turnaround_seconds * 1000)) }, { key: 'd', label: 'Answered on', right: true, cell: (x) => <span data-keep-words>{x.decided_at ? dayMonth(x.decided_at) : '–'}</span> },
          ]} />
        </>
      )}
    </div>
  );
}
