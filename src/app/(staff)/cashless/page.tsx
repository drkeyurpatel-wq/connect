import { notFound } from 'next/navigation';
import { Group } from '@/components/line/Group';
import { ListFilter } from '@/components/line/ListFilter';
import { NeedRow, type Need } from '@/components/line/NeedRow';
import { PageHead } from '@/components/line/PageHead';
import { DueText, Empty, Failed, Go, Slip, Stub, Who } from '@/components/line/Slip';
import { Tabs } from '@/components/line/Tabs';
import { dayWord, dueOf, span } from '@/lib/due';
import { getFilters } from '@/lib/filters';
import { formatRupees } from '@/lib/format';
import { INSURANCE_COLUMNS, KIND, STATUS, type InsuranceRow } from '@/lib/insurance';
import { requireStaff } from '@/lib/staff';
import { createClient } from '@/lib/supabase/server';

const HOW = ['"For us" are patients to start, requests to send and questions to answer. Do these first.', '"With the insurer" shows the longest wait first. Red means: call them now.', 'When the answer comes, open the request and pick what they said. The counsellor then tells the patient.'];
const middle = (xs: number[]) => (xs.length === 0 ? null : [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)]);

/** The insurance desk: what waits for us, what waits for the insurer, what was answered, and how each insurer does. */
export default async function CashlessPage({ searchParams }: { searchParams: { tab?: string } }) {
  const { role, permissions } = await requireStaff();
  if (!permissions.has('cashless.view')) notFound();
  const tab = searchParams.tab === 'them' || searchParams.tab === 'answered' || searchParams.tab === 'insurers' ? searchParams.tab : 'us';
  const centre = role?.centre_id ?? getFilters().centre ?? null; const crm = createClient().schema('crm');
  let q = crm.from('insurance_request_live').select(INSURANCE_COLUMNS).in('status', ['to_send', 'sent', 'query']).order('created_at').limit(500);
  let r = crm.from('insurance_request_live').select(INSURANCE_COLUMNS).gte('created_at', new Date(Date.now() - 30 * 86_400_000).toISOString()).order('decided_at', { ascending: false }).limit(1000);
  if (centre) { q = q.eq('centre_id', centre); r = r.eq('centre_id', centre); }
  const [open, month, wanted] = await Promise.all([q, tab === 'answered' || tab === 'insurers' ? r : Promise.resolve({ data: [] }), crm.rpc('surgery_needs', { p_what: 'insurance', p_centre: centre })]);
  const toStart = (wanted.data ?? []) as Need[]; const canManage = permissions.has('cashless.manage');
  const rows = (open.data ?? []) as InsuranceRow[]; const recent = (month.data ?? []) as InsuranceRow[]; const now = Date.now();
  const us = rows.filter((x) => x.status !== 'sent'); const them = rows.filter((x) => x.status === 'sent').sort((a, b) => b.waiting_seconds - a.waiting_seconds); const late = (xs: InsuranceRow[]) => xs.filter((x) => x.due_at && Date.parse(x.due_at) < now).length;
  const shown = tab === 'us' ? us : tab === 'them' ? them : tab === 'answered' ? recent.filter((x) => x.decided_at).slice(0, 200) : [];
  const EMPTY = { us: ['Nothing waits for us', 'A request is started on the surgery patient’s page, or on the page of a patient in bed.'], them: ['No request is with an insurer', ''], answered: ['Nothing was answered in the last 30 days', ''], insurers: ['No request in the last 30 days', ''] }[tab];
  const insurers = Array.from(new Map([...rows, ...recent].map((x) => [x.payer_id, x.payer_name])).entries()).map(([id, name]) => {
    const mine = recent.filter((x) => x.payer_id === id); const decided = mine.filter((x) => x.decided_at && x.status !== 'withdrawn');
    return { id, name, open: rows.filter((x) => x.payer_id === id).length, usual: middle(decided.flatMap((x) => (x.turnaround_seconds === null ? [] : [x.turnaround_seconds]))), asked: mine.filter((x) => x.query_at).length, decided: decided.length, refused: decided.filter((x) => x.status === 'refused').length };
  }).sort((a, b) => b.open - a.open || a.name.localeCompare(b.name));

  return (
    <div>
      <PageHead title="Insurance" how={{ id: 'insurance', steps: HOW }} sub={<><span>{us.length + toStart.length} for us</span>, <span>{them.length} with insurers</span></>} />
      <Tabs label="Insurance" current={tab} tabs={[{ key: 'us', label: 'For us', href: '/cashless', n: us.length + toStart.length, late: late(us) }, { key: 'them', label: 'With the insurer', href: '/cashless?tab=them', n: them.length, late: late(them) }, { key: 'answered', label: 'Answered', href: '/cashless?tab=answered' }, { key: 'insurers', label: 'Insurers', href: '/cashless?tab=insurers' }]} />
      {open.error ? <Failed /> : tab === 'insurers' ? (
        insurers.length === 0 ? <Empty title={EMPTY[0]} /> : (
          <div className="mt-5 overflow-x-auto"><table className="w-full min-w-[38rem] text-left text-base"><thead className="border-b border-slate-300 text-slate-600"><tr>{['In the last 30 days', 'Open now', 'Usual time to answer', 'Asked a question', 'Refused'].map((h) => <th key={h} className="py-2.5 pr-4 font-medium">{h}</th>)}</tr></thead>
            <tbody className="divide-y divide-slate-200">{insurers.map((i) => <tr key={i.id}><td className="py-3 pr-4 font-semibold" data-keep-words>{i.name}</td><td className="py-3 pr-4">{i.open}</td><td className="py-3 pr-4">{i.usual === null ? '-' : span(i.usual * 1000)}</td><td className="py-3 pr-4">{i.asked}</td><td className="py-3">{i.decided ? `${i.refused} / ${i.decided}` : '-'}</td></tr>)}</tbody></table></div>)
      ) : shown.length === 0 && (tab !== 'us' || toStart.length === 0) ? <Empty title={EMPTY[0]}>{EMPTY[1]}</Empty> : (
        <>
          {tab === 'us' && toStart.length > 0 ? <Group id="to-start" title="To start" n={toStart.length}>{toStart.map((n) => <NeedRow key={n.id} n={n} icon="insurance" href={canManage ? `/cashless/new?case=${n.id}` : null} verb="Start" />)}</Group> : null}
          {tab === 'us' && toStart.length > 0 && shown.length > 0 ? <h2 className="mt-7 text-lg font-semibold">Send or answer</h2> : null}
          {shown.length > 8 ? <ListFilter list="insurance-list" label="Name, insurer or doctor" /> : null}
          <ul id="insurance-list" className="mt-4 space-y-2.5">{shown.map((x) => {
            const due = x.decided_at ? null : dueOf(x.due_at, x.colour);
            return (
              <Slip key={x.id} stub={<Stub ticket={null} icon="insurance" tone={due?.tone} />}
                side={x.decided_at ? <span className={x.status === 'refused' ? 'font-semibold text-red-700' : 'font-semibold text-teal-800'}><span>{STATUS[x.status]}</span>{x.approved_paise !== null && x.status !== 'refused' ? <span className="block text-slate-900">{formatRupees(x.approved_paise)}</span> : null}</span> : <><DueText due={due} />{x.requested_paise ? <span className="block text-slate-600">{formatRupees(x.requested_paise)}</span> : null}</>}
                action={<Go href={`/cashless/${x.id}`} kind={x.decided_at ? 'plain' : 'main'}>{x.status === 'to_send' ? 'Send' : x.status === 'query' ? 'Answer' : x.status === 'sent' ? 'Answer came' : 'Open'}</Go>}>
                <Who id={x.person_id} name={x.full_name} h1={x.health1_id} practice={x.is_training} />
                <span className="block text-base text-slate-900"><span>{KIND[x.kind] ?? x.kind}</span><span data-keep-words>, {x.payer_name}{x.tpa_name ? `, ${x.tpa_name}` : ''}</span></span>
                <span className="block text-base text-slate-600">{x.status === 'query' && x.query_text ? <><span>They ask</span>: <span data-keep-words>{x.query_text}</span></> : x.decided_at ? <><span>answered</span> {dayWord(x.decided_at)}</> : x.status === 'sent' && x.sent_at ? <><span>sent</span> {dayWord(x.sent_at)}</> : <span>not sent yet</span>}{x.consultant_name ? <span data-keep-words>, {x.consultant_name}</span> : null}</span>
              </Slip>);
          })}</ul>
        </>)}
    </div>
  );
}
