import { notFound } from 'next/navigation';
import { AutoRefresh } from '@/components/shared/AutoRefresh';
import { ListFilter } from '@/components/line/ListFilter';
import { PageHead } from '@/components/line/PageHead';
import { SeeReport } from '@/components/line/SeeReport';
import { DueText, Empty, Failed, Go, Slip, Stub, Who } from '@/components/line/Slip';
import { Tabs } from '@/components/line/Tabs';
import type { Reason } from '@/lib/answers';
import { clock, dayWord, daysFrom, dueOf, span } from '@/lib/due';
import { getFilters } from '@/lib/filters';
import { requireStaff } from '@/lib/staff';
import { createClient } from '@/lib/supabase/server';
import { NotDone, ReportButtons, StepButton } from './TestForms';

type Tab = 'todo' | 'waiting' | 'see' | 'tell' | 'not_done' | 'done';
type Row = {
  id: string; person_id: string; name: string; h1: string; age: number | null; sex: string | null; ticket: string | null; test: string; kind: string; urgency: string; fasting: boolean; doctor: string | null; status: string; place: string | null;
  planned_on: string | null; since: string; advised_at: string; taken_at: string | null; reported_at: string | null; critical: boolean; next_step: string | null; doctor_note: string | null; due_at: string | null; task_id: string | null; task_code: string | null; desk: string | null;
  in_bed: boolean; visit_id: string | null; practice: boolean; reason: string | null;
};
type Board = { counts: Record<Tab, { n: number; late: number }>; kinds: { code: string; name: string; taken_label: string; ready_label: string }[]; reasons: Reason[]; rows: Row[] };

const TABS: { key: Tab; label: string; empty: string }[] = [
  { key: 'todo', label: 'To do', empty: 'No test is waiting to be done' }, { key: 'waiting', label: 'Waiting for report', empty: 'No report is awaited' }, { key: 'see', label: 'For the doctor', empty: 'The doctors have seen every report' },
  { key: 'tell', label: 'Tell the patient', empty: 'Every patient knows their result' }, { key: 'not_done', label: 'Not done yet', empty: 'Every advised test is done or being done' }, { key: 'done', label: 'Finished', empty: 'Nothing finished in the last two days' },
];
const NEXT: Record<string, string> = { fine: 'All fine', call_now: 'The doctor wants to speak to the patient today', come_back: 'Come back to the doctor', surgery: 'Needs an operation' };
const HOW = ['A test the doctor advised comes here by itself. "Not done yet" means the patient still has to do it.', 'Tap the button when the sample is taken or the scan is done, and again when the report is ready.', 'The doctor sees the report and says what is next. The last step is telling the patient.'];
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const AT: Record<string, Tab> = { ordered: 'todo', taken: 'waiting', reported: 'see', seen: 'tell', advised: 'not_done' };

/** Every advised test, from "the doctor said so" to "the patient knows the result", with one button for the next step. */
export default async function TestsPage({ searchParams }: { searchParams: { tab?: string; find?: string } }) {
  const { role, permissions, consultantId } = await requireStaff();
  if (!permissions.has('order.view') && !permissions.has('opd.view')) notFound();
  const crm = createClient().schema('crm');
  const find = searchParams.find && uuid.test(searchParams.find) ? searchParams.find : null;
  let tab: Tab = TABS.find((t) => t.key === searchParams.tab)?.key ?? (consultantId ? 'see' : permissions.has('order.manage') ? 'todo' : 'not_done');
  if (find && !searchParams.tab) {
    const { data } = await crm.from('care_order').select('status').eq('id', find).maybeSingle();
    if (data) tab = AT[(data as { status: string }).status] ?? 'done';
  }
  const { data, error } = await crm.rpc('tests_board', { p_centre: role?.centre_id ?? getFilters().centre ?? null, p_tab: tab });
  const d = data as Board | null;
  const can = {
    step: permissions.has('order.manage'), see: permissions.has('opd.outcome') || permissions.has('stay.plan'),
    plan: ['opd.manage', 'opd.outcome', 'lead.work', 'followup.work', 'case.work'].some((x) => permissions.has(x)) && !consultantId,
  };
  const kinds = new Map(d?.kinds.map((k) => [k.code, k]) ?? []);
  const groups = d ? d.kinds.map((k) => ({ key: k.code, label: k.name, n: d.rows.filter((r) => r.kind === k.code).length })).filter((g) => g.n > 0) : [];
  const rows = find && d ? [...d.rows].sort((a, b) => Number(b.id === find) - Number(a.id === find)) : d?.rows ?? [];

  return (
    <div>
      <AutoRefresh seconds={30} />
      <PageHead title="Tests" sub={consultantId ? 'The tests you advised, and the reports waiting for you.' : 'From advised by the doctor to told to the patient.'} how={{ id: 'tests', steps: HOW }} />
      {error || !d ? <Failed /> : (
        <>
          <Tabs label="Tests" current={tab} tabs={TABS.map((t) => ({ key: t.key, label: t.label, href: `/diagnostics?tab=${t.key}`, n: d.counts[t.key]?.n ?? 0, late: d.counts[t.key]?.late ?? 0 }))} />
          {rows.length === 0 ? <Empty title={TABS.find((t) => t.key === tab)?.empty ?? 'Nothing here'} /> : (
            <>
              {rows.length > 8 || groups.length > 1 ? <ListFilter list="tests" label="Name, test or bed" groups={groups} /> : null}
              <ul id="tests" className="mt-4 space-y-2.5">{rows.map((r) => <TestRow key={r.id} r={r} tab={tab} kind={kinds.get(r.kind)} reasons={d.reasons} can={can} doctor={Boolean(consultantId)} marked={r.id === find} />)}</ul>
              {rows.length >= 200 ? <p className="mt-4 text-base text-slate-600">Only the 200 most urgent are shown.</p> : null}
            </>
          )}
        </>
      )}
    </div>
  );
}

function TestRow({ r, tab, kind, reasons, can, doctor, marked }: { r: Row; tab: Tab; kind: Board['kinds'][number] | undefined; reasons: Reason[]; can: { step: boolean; see: boolean; plan: boolean }; doctor: boolean; marked: boolean }) {
  const due = dueOf(r.due_at); const planned = r.planned_on ? daysFrom(r.planned_on) : null;
  const missed = tab === 'not_done' && planned !== null && planned < 0;
  const outside = r.place === 'outside';
  const tone = r.critical && tab !== 'done' ? 'late' : missed ? 'late' : due?.tone;
  const action = tab === 'todo' ? (can.step ? <StepButton order={r.id} step="taken">{kind?.taken_label ?? 'Done'}</StepButton> : null)
    : tab === 'waiting' ? (can.step ? <ReportButtons order={r.id} label={kind?.ready_label ?? 'Report ready'} /> : null)
    : tab === 'tell' ? (r.task_id && can.plan ? <Go href={`/do/${r.task_id}`}>Call</Go> : null)
    : tab === 'not_done' && can.plan ? <NotDone order={r.id} outside={outside} reasons={reasons} /> : null;
  return (
    <Slip id={`t-${r.id}`} group={r.kind} marked={marked} stub={<Stub ticket={r.ticket} icon="tests" tone={tone} />} action={action}
      side={tab === 'done' ? <span className="text-slate-600">{r.status === 'declined' ? 'Not done' : 'Done'}</span> : tab === 'not_done' ? (
        planned === null ? <span className="font-semibold text-red-700">No plan yet</span> : <span className={missed ? 'font-semibold text-red-700' : 'text-slate-600'}><span>{outside ? (missed ? 'Report was due' : 'Report expected') : missed ? 'Was to come' : 'Coming'}</span> {dayWord(r.planned_on)}</span>
      ) : <><DueText due={due} />{!due ? <span className="text-slate-600">{span(Date.now() - Date.parse(r.since))}</span> : null}{r.desk && !action ? <span className="block text-sm text-slate-600">{r.desk}</span> : null}</>}
      below={tab === 'see' && can.see ? <details className="mt-3 border-t border-slate-200 pt-1" open={marked || doctor}><summary className="flex min-h-11 cursor-pointer items-center text-base font-medium text-teal-800">{doctor ? 'Say what is next' : 'The doctor has told you what is next'}</summary><div className="pb-1 pt-2"><SeeReport id={r.id} inBed={r.in_bed} desk={!doctor} /></div></details> : null}>
      <Who id={r.person_id} name={r.name} age={r.age} sex={r.sex} h1={r.h1} practice={r.practice} />
      <span className="block break-words text-base text-slate-900"><span className="font-semibold" data-keep-words>{r.test}</span>
        {r.critical ? <span className="ml-2 rounded bg-red-100 px-2 py-0.5 text-sm font-semibold text-red-800">Critical</span> : r.urgency !== 'routine' && tab !== 'done' ? <span className="ml-2 rounded bg-amber-100 px-2 py-0.5 text-sm font-semibold text-amber-900">{r.urgency === 'stat' ? 'At once' : 'Urgent'}</span> : null}</span>
      <span className="block text-base text-slate-600"><span data-keep-words>{r.doctor}</span>
        {tab === 'todo' && r.fasting ? <>, <span>needs an empty stomach</span></> : null}
        {tab === 'waiting' && r.taken_at ? <>, <span>taken</span> {dayWord(r.taken_at)}, {clock(r.taken_at)}</> : null}
        {tab === 'see' && r.reported_at ? <>, <span>report ready</span> {dayWord(r.reported_at)}, {clock(r.reported_at)}</> : null}
        {tab === 'not_done' ? <>, <span>advised</span> {dayWord(r.advised_at)}{outside ? <>, <span>doing it somewhere else</span></> : null}</> : null}</span>
      {tab === 'tell' && r.next_step ? <span className="block text-base font-medium">{NEXT[r.next_step]}{r.doctor_note ? <span className="font-normal" data-keep-words>: {r.doctor_note}</span> : null}</span> : null}
      {tab === 'done' ? <span className="block text-base text-slate-600">{r.status === 'declined' ? r.reason : r.next_step ? NEXT[r.next_step] : null}</span> : null}
    </Slip>
  );
}
