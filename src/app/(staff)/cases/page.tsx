import { notFound } from 'next/navigation';
import Link from '@/components/shared/Link';
import { AutoRefresh } from '@/components/shared/AutoRefresh';
import { ListFilter } from '@/components/line/ListFilter';
import { PageHead } from '@/components/line/PageHead';
import { Empty, Failed, Go, Slip, Stub, Who } from '@/components/line/Slip';
import { Tabs } from '@/components/line/Tabs';
import { Ticks, type TickState } from '@/components/line/Ticks';
import { dayMonth, dayWord, daysFrom, span } from '@/lib/due';
import { getFilters } from '@/lib/filters';
import { requireStaff } from '@/lib/staff';
import { createClient } from '@/lib/supabase/server';
import { actionFor } from '@/lib/work';

type Holder = { task_id: string; code: string; subject_type: string | null; subject_id: string | null; desk: string; staff: string | null; since: string | null; due_at: string | null; late: boolean; detail: string | null; mine: boolean };
type Row = {
  id: string; person_id: string; name: string; h1: string; age: number | null; sex: string | null; what: string | null; doctor: string | null; urgency: string; advised_at: string; planned_on: string | null; missed: boolean; decision: string | null; practice: boolean;
  counsellor: string | null; lost_reason: string | null; lost_to: string | null; closed_at: string | null; last_contact: string | null; ticks: Record<string, TickState>; papers: { total: number; ok: number } | null; holder: Holder | null;
};
type Board = { counts: { open: number; dated: number; lost: number }; rows: Row[] };
type Tab = 'open' | 'dated' | 'lost';

const DECISION: Record<string, string> = { date_given: 'Gave a date', thinking: 'Still thinking', comparing: 'Asking other hospitals', declined: 'Said no' };
const HOW = ['Everyone a doctor advised an operation or admission stays on this list until they are admitted, or say no with a reason.', 'The six marks show what is ready. The red line says which desk is late.', 'No date yet: keep calling. Date fixed: finish the marks before the day.'];
const EMPTY: Record<Tab, string> = { open: 'Every surgery patient has a date', dated: 'No admission date is fixed', lost: 'Nobody was lost in the last 60 days' };

/** Patients advised an operation or admission: who has no date yet, what is still pending for those with a date, and which desk has it. */
export default async function SurgeryPage({ searchParams }: { searchParams: { tab?: string; view?: string } }) {
  const { role, permissions, consultantId } = await requireStaff();
  if (!['case.view', 'checklist.work', 'ot.view', 'cashless.view'].some((p) => permissions.has(p))) notFound();
  const asked = searchParams.tab ?? searchParams.view;
  const tab: Tab = asked === 'dated' || asked === 'lost' ? asked : asked === 'open' || ['case.work', 'line.view', 'leak.view'].some((x) => permissions.has(x)) || consultantId ? 'open' : 'dated';
  const { data, error } = await createClient().schema('crm').rpc('surgery_board', { p_centre: role?.centre_id ?? getFilters().centre ?? null, p_tab: tab });
  const d = data as Board | null;
  const late = d?.rows.filter((r) => r.holder?.late || r.missed || (!r.holder && tab !== 'lost')).length ?? 0;
  return (
    <div>
      <AutoRefresh seconds={60} />
      <PageHead title="Surgery patients" sub="Everyone advised an operation or admission, until they are admitted." how={{ id: 'surgery', steps: HOW }} />
      {error || !d ? <Failed /> : (
        <>
          <Tabs label="Surgery patients" current={tab} tabs={[
            { key: 'open', label: 'No date yet', href: '/cases?tab=open', n: d.counts.open, late: tab === 'open' ? late : 0 }, { key: 'dated', label: 'Date fixed', href: '/cases?tab=dated', n: d.counts.dated, late: tab === 'dated' ? late : 0 },
            { key: 'lost', label: 'Lost', href: '/cases?tab=lost', n: d.counts.lost },
          ]} />
          {d.rows.length === 0 ? <Empty title={EMPTY[tab]} /> : (
            <>
              {d.rows.length > 8 ? <ListFilter list="surgery" label="Name, operation or doctor" /> : null}
              <ul id="surgery" className="mt-4 space-y-2.5">{d.rows.map((r) => <SurgeryRow key={r.id} r={r} tab={tab} canOpen={permissions.has('case.view')} />)}</ul>
              {d.rows.length >= 200 ? <p className="mt-4 text-base text-slate-600">Only the first 200 are shown.</p> : null}
            </>
          )}
        </>
      )}
    </div>
  );
}

function SurgeryRow({ r, tab, canOpen }: { r: Row; tab: Tab; canOpen: boolean }) {
  const h = r.holder; const open = canOpen ? `/cases/${r.id}` : `/people/${r.person_id}`;
  const act = h?.mine ? actionFor({ task_id: h.task_id, code: h.code, subject_type: h.subject_type, subject_id: h.subject_id, person_id: r.person_id }) : null;
  const red = tab !== 'lost' && (r.missed || h?.late || !h);
  const away = r.planned_on ? daysFrom(r.planned_on) : null;
  return (
    <Slip stub={<Stub ticket={null} icon="surgery" time={r.planned_on && tab !== 'lost' ? dayMonth(r.planned_on) : undefined} tone={red ? 'late' : r.urgency !== 'planned' && tab !== 'lost' ? 'soon' : undefined} />}
      side={tab === 'lost' ? <span className="text-slate-600">{r.closed_at ? dayWord(r.closed_at) : null}</span> : (
        <>
          {r.missed ? <span className="block font-semibold text-red-700">The date has passed</span> : null}
          {!h ? <span className="block font-semibold text-red-700">Nobody has this</span> : (
            <><span className={`block ${h.late ? 'font-semibold text-red-700' : 'text-slate-900'}`}>{h.late && h.due_at ? <><span>Late by</span> {span(Date.now() - Date.parse(h.due_at))}</> : <><span>With</span> <span>{h.desk}</span></>}</span>
              {h.late ? <span className="block text-sm text-slate-600">{h.desk}</span> : null}{h.staff ? <span className="block text-sm text-slate-600" data-keep-words>{h.staff}</span> : null}</>
          )}
        </>
      )}
      action={act?.href ? <Go href={act.href}>{act.verb}</Go> : <Go href={open} kind="plain">Open</Go>}
      below={tab === 'lost' ? null : <><Ticks ticks={r.ticks} />{r.papers ? <p className="mt-1.5 text-base text-slate-600"><span>Papers ready</span>: {r.papers.ok} / {r.papers.total}</p> : null}</>}>
      <Who id={r.person_id} name={r.name} age={r.age} sex={r.sex} h1={r.h1} practice={r.practice} />
      <span className="block break-words text-base font-semibold text-slate-900" data-keep-words={r.what ? true : undefined}>{canOpen ? <Link href={open} className="underline-offset-4 hover:underline">{r.what ?? 'What was advised is not filled in'}</Link> : r.what}</span>
      <span className="block text-base text-slate-600"><span data-keep-words>{r.doctor}</span>{r.urgency !== 'planned' && tab !== 'lost' ? <>, <span className="font-semibold text-amber-800">{r.urgency === 'emergency' ? 'emergency' : 'urgent'}</span></> : null}</span>
      {tab === 'lost' ? <span className="block text-base font-medium"><span>{r.lost_reason}</span>{r.lost_to ? <span data-keep-words>, {r.lost_to}</span> : null}</span> : (
        <span className="block text-base text-slate-600"><span>Advised</span> {dayWord(r.advised_at)}{away !== null && away >= 0 ? <>, <span>admission</span> {dayWord(r.planned_on)}</> : null}
          {r.decision && !r.planned_on ? <>, <span>{DECISION[r.decision]?.toLowerCase()}</span></> : null}{tab === 'open' ? r.last_contact ? <>, <span>last talk</span> {dayWord(r.last_contact)}</> : <>, <span className="font-semibold text-red-700">no talk yet</span></> : null}</span>
      )}
    </Slip>
  );
}
