import { notFound } from 'next/navigation';
import { Check } from 'lucide-react';
import Link from '@/components/shared/Link';
import { btn, cx } from '@/components/hq/ui';
import { State } from '@/components/line/LineRows';
import { Go, Stub, Who } from '@/components/line/Slip';
import type { Doctor } from '@/lib/answers';
import { clock, dayMonth, dayWord, span } from '@/lib/due';
import { testState, testToPlan, visitState, visitToPlan, VISIT_STATUS, type OpdTest, type OpdVisitDue } from '@/lib/opd';
import { requireStaff } from '@/lib/staff';
import { createClient } from '@/lib/supabase/server';
import { KIND } from '@/lib/work';
import { FinishButton, VisitButton } from '../OpdForms';
import { AdviceForm, type Advice } from './AdviceForm';
import { TestPlan, VisitPlan } from './ExitPlan';

type Page = {
  visit: { id: string; centre_id: string; token: number; status: string; day: string; today: boolean; walk_in: boolean; practice: boolean; consultant_id: string; doctor: string; speciality: string | null; arrived_at: string; vitals_at: string | null; called_at: string | null; consult_ended_at: string | null; left_at: string | null; advised: boolean; outcome: string | null; advice: Partial<Advice> | null; note: string | null; review_on: string | null; advised_by: string | null; advised_at: string | null };
  person: { id: string; name: string; h1: string; age: number | null; sex: string | null; language: string | null; tier: string | null };
  tests: OpdTest[]; visits: OpdVisitDue[]; case: { id: string; what: string | null; urgency: string; counsellor: string | null; open: boolean } | null;
  common_tests: { id: string; name: string; kind: string; fasting: boolean; own: boolean }[]; kinds: { code: string; name: string }[]; reasons: { code: string; name: string; tests: boolean; visits: boolean }[]; doctors: Doctor[];
  before: { kind: string; what: string | null; doctor: string | null; state: string; state_on: string | null }[]; can_advise: boolean; can_manage: boolean; can_plan: boolean;
};
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const recent = (iso: string | null) => Boolean(iso) && Date.now() - Date.parse(iso as string) < 10 * 60_000;

/** One OPD visit, from the token to the door: send in, write the advice, plan each part with the patient, and only then let them go. */
export default async function VisitPage({ params, searchParams }: { params: { id: string }; searchParams: { notice?: string; edit?: string } }) {
  const { permissions, consultantId } = await requireStaff();
  if (!uuid.test(params.id)) notFound();
  const { data } = await createClient().schema('crm').rpc('opd_page', { p_visit: params.id });
  const d = data as Page | null;
  if (!d) notFound();
  const { visit: v, person: pe } = d;
  const open = v.status !== 'left' && v.status !== 'cancelled';
  const waits = v.status === 'waiting' || v.status === 'vitals_done';
  const doctorHere = consultantId === v.consultant_id;
  const edit = open && d.can_advise && (searchParams.edit === '1' || (!v.advised && (!waits || doctorHere)));
  const toTest = d.tests.filter(testToPlan); const toVisit = d.visits.filter(visitToPlan); const left = toTest.length + toVisit.length;
  const planned = [...d.tests.filter((t) => !testToPlan(t)).map((t) => ({ id: t.id, what: t.name, ...testState(t) })), ...d.visits.filter((x) => !visitToPlan(x)).map((x) => ({ id: x.id, what: visitName(x), ...visitState(x) }))];
  const times: [string, string | null][] = [['Arrived', v.arrived_at], ['Vitals done', v.vitals_at], ['Called in', v.called_at], ['Doctor finished', v.consult_ended_at], ['Left', v.left_at]];
  const back = doctorHere && !d.can_manage ? { href: '/', label: 'My day' } : { href: '/opd', label: 'OPD today' };

  return (
    <div>
      <Link href={back.href} className="inline-flex min-h-11 items-center text-base font-medium text-teal-800">‹ <span className="ml-1">{back.label}</span></Link>
      {searchParams.notice === 'token' ? <p role="status" className="mb-3 rounded-lg bg-teal-50 px-4 py-3 text-lg font-semibold text-teal-900"><span>Checked in. Tell the patient: token</span> {v.token} <span>for</span> <span data-keep-words>{v.doctor}</span></p> : null}
      <header className="slip mt-1">
        <Stub ticket={`Token ${v.token}`} icon="opd" tone={open && !v.today ? 'late' : undefined} />
        <div className="min-w-0 flex-1 p-3 sm:px-4">
          <h1><Who id={pe.id} name={pe.name} age={pe.age} sex={pe.sex} h1={pe.h1} practice={v.practice} /></h1>
          <p className="text-base text-slate-900" data-keep-words>{v.doctor}{v.speciality ? `, ${v.speciality}` : ''}</p>
          <p className="text-base text-slate-600"><span>{VISIT_STATUS[v.status]}</span>{waits ? <>, <span>since</span> {clock(v.arrived_at)} ({span(Date.now() - Date.parse(v.arrived_at))})</> : null}{open && !v.today ? <span className="font-semibold text-red-700">, <span>not finished on</span> {dayMonth(v.day)}</span> : null}{pe.tier ? <>, <span>{pe.tier}</span> <span>card</span></> : null}</p>
        </div>
      </header>

      <div className="mt-3 grid items-start gap-3 lg:grid-cols-[minmax(0,1fr)_19rem]">
      <div className="min-w-0 lg:rounded-lg lg:border lg:border-line lg:bg-white lg:p-4 lg:[&>section:first-child]:mt-0">
      {waits && !v.advised && d.can_manage && v.today ? (
        <section className="mt-6 flex flex-wrap items-start gap-2.5"><VisitButton visit={v.id} step="called_in">Send in to the doctor</VisitButton>{v.status === 'waiting' ? <VisitButton visit={v.id} step="vitals_done" kind="plain">Vitals done</VisitButton> : null}</section>
      ) : null}
      {waits && doctorHere && !d.can_manage && !v.advised ? <section className="mt-6"><VisitButton visit={v.id} step="called_in" kind="plain">Call in</VisitButton></section> : null}

      {edit ? (
        <section className="mt-7"><h2 className="text-xl font-bold">{doctorHere ? 'What did you advise?' : 'What did the doctor advise?'}</h2><p className="mb-4 text-base text-slate-600">Tick everything. Each part goes to its own desk by itself.</p>
          <AdviceForm visit={v.id} common={d.common_tests} kinds={d.kinds} doctors={d.doctors.filter((x) => x.id !== v.consultant_id)} doctorName={v.doctor} start={v.advised ? startFrom(v, d) : null} /></section>
      ) : !v.advised && open && !waits ? <p className="mt-6 text-base text-slate-600">The doctor or the front desk writes the advice here.</p> : null}

      {v.advised && !edit ? (
        <>
          <section className="mt-7"><h2 className="text-xl font-bold">{open ? 'Before the patient leaves' : 'What was advised'}</h2>
            {open && left > 0 ? <p className="text-base text-slate-600">{d.can_plan && !doctorHere ? <><span>Plan each one with the patient.</span> <span>{left} {left === 1 ? 'is left' : 'are left'}.</span></> : 'The front desk plans these with the patient.'}</p> : null}
            {planned.length + (d.case ? 1 : 0) > 0 ? (
              <ul className="mt-3 divide-y divide-slate-200 border-y border-slate-200">
                {d.case ? <li className="flex items-start gap-3 py-3"><Done /><div className="min-w-0 flex-1"><p className="text-lg font-semibold" data-keep-words>{d.case.what ?? 'Admission'}</p><p className="text-base text-slate-600">{d.case.counsellor ? <><span>Counsellor</span> <span data-keep-words>{d.case.counsellor}</span> <span>takes it from here.</span></> : 'The counsellor takes it from here.'} {open ? <span>Take the patient to the counsellor now.</span> : null}</p></div>{permissions.has('case.view') ? <Link href={`/cases/${d.case.id}`} className="inline-flex min-h-11 items-center text-base font-medium text-teal-800">Open</Link> : null}</li> : null}
                {planned.map((x) => <li key={x.id} className="flex items-start gap-3 py-3"><Done /><div className="min-w-0"><p className="text-lg font-semibold" data-keep-words>{x.what}</p><p className="text-base text-slate-600"><span>{x.word}</span>{x.rest ? <> <span data-keep-words>{x.rest}</span></> : null}</p></div></li>)}
              </ul>
            ) : null}
          </section>
          {open && toTest.length > 0 ? <section className="mt-5 rounded-lg border border-slate-300 bg-white p-4"><h3 className="text-base font-semibold text-slate-600">{toTest.length === 1 ? 'Test' : 'Tests'}</h3>{d.can_plan && !doctorHere ? <TestPlan key={toTest.map((t) => t.id).join()} visit={v.id} tests={toTest} reasons={d.reasons.filter((r) => r.tests)} /> : <Plain items={toTest.map((t) => t.name)} />}</section> : null}
          {open ? toVisit.map((x) => <section key={x.id} className="mt-5 rounded-lg border border-slate-300 bg-white p-4"><h3 className="mb-3 text-lg font-semibold" data-keep-words>{visitName(x)}</h3>{x.note ? <p className="-mt-2 mb-3 text-base text-slate-600" data-keep-words>{x.note}</p> : null}{d.can_plan && !doctorHere ? <VisitPlan visit={v.id} due={x} centre={v.centre_id} doctors={d.doctors} reasons={d.reasons.filter((r) => r.visits)} canCheckIn={d.can_manage} /> : null}</section>) : null}
          {d.tests.length === 0 && d.visits.length === 0 && !d.case ? <p className="mt-3 text-lg font-semibold">{v.outcome}</p> : null}
          {v.note ? <p className="mt-4 text-base" data-keep-words>{v.note}</p> : null}
          <div className="mt-6 flex flex-wrap items-start gap-2.5">
            {open && d.can_manage && left === 0 ? <FinishButton visit={v.id} /> : null}
            {doctorHere && !d.can_manage ? <Go href="/">Next patient</Go> : null}
            {open && d.can_advise ? <Go href={`/opd/${v.id}?edit=1`} kind="plain">Correct the advice</Go> : null}
          </div>
          {v.advised_by ? <p className="mt-4 text-sm text-slate-500"><span>Written by</span> <span data-keep-words>{v.advised_by}, {v.advised_at ? `${dayWord(v.advised_at)}, ${clock(v.advised_at)}` : ''}</span></p> : null}
        </>
      ) : null}

      {open && d.can_manage && !v.advised ? (
        <div className="mt-10 flex flex-wrap items-center gap-x-6 gap-y-2 border-t border-slate-200 pt-4 text-base text-slate-600">
          {(v.status === 'in_consult' && recent(v.called_at)) || (v.status === 'vitals_done' && recent(v.vitals_at)) ? <VisitButton visit={v.id} step="undo" kind="plain">Take back the last step</VisitButton> : null}
          {waits ? <VisitButton visit={v.id} step="cancelled" kind="plain" then="list">Checked in by mistake</VisitButton> : null}
        </div>
      ) : null}
      </div>
      <aside className="grid gap-3">
        {open && d.before.length > 0 ? (
          <section className="rounded-lg border border-amber-300 bg-amber-50 p-3"><h2 className="text-head font-semibold">Still open from before</h2>
            <ul className="mt-1 space-y-1.5 text-grid text-slate-800">{d.before.map((b, i) => <li key={i}><span className="font-medium">{KIND[b.kind] ?? b.kind}</span>{b.what ? <span data-keep-words>, {b.what}</span> : null}<span className="block text-slate-600"><State state={b.state} on={b.state_on} /></span></li>)}</ul></section>
        ) : null}
        <section className="rounded-lg border border-line bg-white p-3"><h2 className="text-head font-semibold">This visit</h2>
          <dl className="mt-1 divide-y divide-line text-grid">{times.map(([k, t]) => <div key={k} className="flex justify-between gap-4 py-1.5"><dt className="text-slate-600">{k}</dt><dd className="tabular-nums" data-keep-words>{t ? clock(t) : '–'}</dd></div>)}
            {v.called_at ? <div className="flex justify-between gap-4 py-1.5"><dt className="text-slate-600">Waited</dt><dd className="tabular-nums">{span(Math.max(0, Date.parse(v.called_at) - Date.parse(v.arrived_at)))}</dd></div> : null}</dl>
          <Link href={`/people/${pe.id}`} className={cx(btn(), 'mt-2 w-full')}>Open the patient’s chart</Link></section>
      </aside>
      </div>
    </div>
  );
}

const Done = () => <span className="mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-full bg-teal-700 text-white"><Check className="h-4 w-4" strokeWidth={3} aria-hidden /></span>;
const Plain = ({ items }: { items: string[] }) => <ul className="mt-1">{items.map((i) => <li key={i} className="text-lg font-semibold" data-keep-words>{i}</li>)}</ul>;
const visitName = (x: OpdVisitDue) => (x.step === 'REFERRAL' ? `See ${x.doctor ?? (x.speciality ? `a doctor of ${x.speciality}` : 'another doctor')}` : `Come back to ${x.doctor ?? 'the doctor'} on ${dayMonth(x.due_on)}`);

/** The saved advice, to correct it. Tests are read from what is on record, so a cancelled one does not come back. */
function startFrom(v: Page['visit'], d: Page): Advice {
  const a = v.advice ?? {};
  return {
    tests: d.tests.map((t) => ({ name: t.name, kind: t.kind, item_id: t.item_id, urgency: t.urgency })), medicines: a.medicines ?? false, review_on: v.review_on, refer_out: a.refer_out ?? null, note: v.note,
    surgery: d.case ? { text: d.case.what ?? '', urgency: d.case.urgency, is_procedure: a.surgery?.is_procedure ?? true } : null, refer: a.refer ?? null,
  };
}
