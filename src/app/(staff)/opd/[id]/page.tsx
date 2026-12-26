import { notFound } from 'next/navigation';
import { Check, ChevronLeft } from 'lucide-react';
import Link from '@/components/shared/Link';
import { Story } from '@/components/hq/Consult';
import { Wanted } from '@/components/hq/Here';
import { btn, Chip, cx, Face, Panel, PanelHead } from '@/components/hq/ui';
import { State } from '@/components/hq/State';
import { startFrom, type VisitPage } from '@/lib/doctor-day';
import { clock, dayMonth, dayWord, span } from '@/lib/due';
import { plain, sexAge } from '@/lib/line';
import { testState, testToPlan, VISIT_STATUS, visitName, visitState, visitToPlan } from '@/lib/opd';
import { requireStaff } from '@/lib/staff';
import { createClient } from '@/lib/supabase/server';
import { KIND } from '@/lib/work';
import { FinishButton, LeftUnseen, VisitButton } from '../OpdForms';
import { AdviceForm } from './AdviceForm';
import { DoctorVisit } from './DoctorVisit';
import { TestPlan, VisitPlan } from './ExitPlan';

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const recent = (iso: string | null) => Boolean(iso) && Date.now() - Date.parse(iso as string) < 10 * 60_000;
const LANG: Record<string, string> = { gu: 'Speaks Gujarati', hi: 'Speaks Hindi', en: 'Speaks English' };

/** One OPD visit, from the token to the door: send in, write the advice, plan each part with the patient, and only then let them go. */
export default async function VisitPageView({ params, searchParams }: { params: { id: string }; searchParams: { notice?: string; edit?: string } }) {
  const { permissions, consultantId } = await requireStaff();
  if (!uuid.test(params.id)) notFound();
  const { data } = await createClient().schema('crm').rpc('opd_page', { p_visit: params.id });
  const d = data as VisitPage | null;
  if (!d) notFound();
  const { visit: v, person: pe } = d; const doctorHere = consultantId === v.consultant_id && !d.can_manage;
  const back = doctorHere ? { href: '/', label: 'My day' } : { href: '/opd', label: 'OPD now' };
  const Back = <p className="mb-1.5"><Link href={back.href} className="inline-flex min-h-11 items-center gap-1 text-grid font-medium text-teal-800 underline-offset-4 hover:underline xl:min-h-8"><ChevronLeft className="h-4 w-4" aria-hidden /><span>{back.label}</span></Link></p>;
  if (doctorHere) return <div>{Back}<DoctorVisit key={v.id} d={d} /></div>;

  const open = v.status !== 'left' && v.status !== 'cancelled'; const waits = v.status === 'waiting' || v.status === 'vitals_done';
  const edit = open && d.can_advise && (searchParams.edit === '1' || (!v.advised && (!waits || Boolean(v.video))));
  const toTest = d.tests.filter(testToPlan); const toVisit = d.visits.filter(visitToPlan); const left = toTest.length + toVisit.length;
  const planned = [...d.tests.filter((t) => !testToPlan(t)).map((t) => ({ id: t.id, what: t.name, ...testState(t) })), ...d.visits.filter((x) => !visitToPlan(x)).map((x) => ({ id: x.id, what: visitName(x), ...visitState(x) }))];
  const times: [string, string | null][] = v.video ? [['In the call since', v.called_at ?? v.arrived_at], ['Doctor finished', v.consult_ended_at], ...(v.unseen_at ? [['Closed without the doctor', v.left_at] as [string, string | null]] : [])] : [['Arrived', v.arrived_at], ['Vitals done', v.vitals_at], ['Called in', v.called_at], ...(v.recalled_at ? [['Called again', v.recalled_at] as [string, string]] : []), ...(v.missed_call_at ? [['Called, and not there', v.missed_call_at] as [string, string]] : []), ['Doctor finished', v.consult_ended_at], [v.unseen_at ? 'Left without seeing the doctor' : 'Left', v.left_at]]; const shown = open ? times : times.filter(([, t]) => t);
  /** The visit that takes the place of one the patient gave up waiting for. */
  const again = d.visits.find((x) => x.step === 'REVIEW') ?? null; const visitToCall = (x: typeof again) => Boolean(x && x.status === 'due' && !x.appointment_at);
  const wait = v.called_at ? Date.parse(v.called_at) - Date.parse(v.arrived_at) : Date.now() - Date.parse(v.arrived_at);

  return (
    <div>
      {Back}
      {searchParams.notice === 'token' ? <p role="status" className="mb-3 rounded-md border border-teal-200 bg-teal-50 px-3 py-2 text-head font-semibold text-teal-900"><span>Checked in. Tell the patient: token</span> <span data-keep-words>{v.token}</span> <span>for</span> <span data-keep-words>{plain(v.doctor)}</span></p> : null}
      <Panel className="flex flex-wrap items-start gap-3 p-3">
        <Face name={pe.name} size="lg" />
        <div className="min-w-0 flex-1"><h1 className="text-lg font-semibold leading-tight" data-keep-words>{pe.name}</h1><p className="text-grid text-slate-600"><span data-keep-words>{[sexAge(pe.age, pe.sex), pe.h1, pe.city, plain(v.doctor), v.speciality].filter(Boolean).join(', ')}</span>{pe.language ? <>, <span>{LANG[pe.language]}</span></> : null}</p>
          <p className="mt-1 flex flex-wrap gap-1.5">{v.video ? <Chip tone={open && !v.today ? 'bad' : 'good'}><span>Video visit</span></Chip> : <Chip tone={open && !v.today ? 'bad' : 'good'}><span>Token</span> <b className="font-bold" data-keep-words>{v.token}</b></Chip>}<Chip tone={v.unseen_at ? 'bad' : waits && v.missed_call_at ? 'warn' : 'none'}><span>{v.unseen_at ? (v.video ? 'The doctor was not in the call' : VISIT_STATUS.unseen) : waits && v.video ? 'Not written down yet' : waits && v.missed_call_at ? 'Called, and not there' : VISIT_STATUS[v.status]}</span></Chip>{waits && !v.video ? <Chip tone={wait > 45 * 60_000 ? 'bad' : wait > 20 * 60_000 ? 'warn' : 'none'}><span>Waiting</span> <span data-keep-words>{span(wait)}</span></Chip> : null}{open && !v.today ? <Chip tone="bad"><span>Not finished on</span> <span data-keep-words>{dayMonth(v.day)}</span></Chip> : null}{pe.tier ? <Chip><span>{pe.tier}</span></Chip> : null}{v.practice ? <Chip><span>Practice</span></Chip> : null}</p></div>
        <div className="flex flex-wrap items-start gap-2 max-sm:w-full">
          {waits && !v.video && !v.advised && d.can_manage && v.today ? <>{v.missed_call_at ? <VisitButton visit={v.id} step="here_again">Is here now</VisitButton> : null}<VisitButton visit={v.id} step="called_in" kind={v.missed_call_at ? 'plain' : 'main'}>Send in to the doctor</VisitButton>{v.status === 'waiting' && !v.missed_call_at ? <VisitButton visit={v.id} step="vitals_done" kind="plain">Vitals done</VisitButton> : null}</> : null}
          {v.status === 'in_consult' && !v.advised && d.can_manage && v.today ? v.video ? <VisitButton visit={v.id} step="not_here" kind="plain">Not in the call</VisitButton> : <><VisitButton visit={v.id} step="called_again" kind="plain">Call again</VisitButton><VisitButton visit={v.id} step="not_here" kind="plain">Not here</VisitButton></> : null}
          <Link href={`/people/${pe.id}`} className={btn('plain', 'md')}>Chart</Link></div>
      </Panel>
      {open && d.calls?.length ? <Wanted calls={d.calls} className="mt-3 rounded-lg border border-teal-300" /> : null}

      <div className="mt-3 grid grid-cols-1 items-start gap-3 lg:grid-cols-[minmax(0,1fr)_23rem]">
        <div className="min-w-0 space-y-3">
          {v.unseen_at && again ? (
            <Panel><PanelHead title={v.video ? 'The doctor was not in the call' : 'Left without seeing the doctor'} note={visitToCall(again) ? <span className="font-medium text-amber-800">No new time yet</span> : <><span>{visitState(again).word}</span>{visitState(again).rest ? <span data-keep-words> {visitState(again).rest}</span> : null}</>} />
              {visitToCall(again) ? <><p className="px-3 py-2 text-grid text-slate-700">{v.video ? 'The call centre calls the patient today. Do you know a new time already? Then give it now.' : 'The call centre calls the patient today. Is the patient still here? Then give the new time now.'}</p>{d.can_plan ? <section className="dense border-t border-line p-3"><VisitPlan visit={v.id} due={again} centre={v.centre_id} doctors={d.doctors} reasons={d.reasons.filter((r) => r.visits)} canCheckIn={d.can_manage} /></section> : null}</> : null}</Panel>
          ) : null}
          {edit ? (
            <Panel><PanelHead title="What did the doctor advise?" note={<span>Tick everything. Each part goes to its own desk by itself.</span>} />
              <div className="p-3"><AdviceForm visit={v.id} common={d.common_tests} kinds={d.kinds} doctors={d.doctors.filter((x) => x.id !== v.consultant_id)} doctorName={plain(v.doctor)} start={v.advised ? startFrom(d) : null} /></div></Panel>
          ) : !v.advised && open ? <Panel className="px-4 py-8 text-center"><p className="text-head font-semibold">{waits && !v.video ? 'The patient is waiting for the doctor' : 'No advice yet'}</p><p className="mt-1 text-grid text-slate-600">The doctor or the front desk writes the advice here.</p></Panel> : null}

          {v.advised && !edit ? (
            <Panel><PanelHead title={open ? 'Before the patient leaves' : 'What was advised'} note={open && left > 0 ? <span className="font-medium text-amber-800"><span data-keep-words>{left}</span> <span>to plan</span></span> : open ? <span className="font-medium text-teal-800">Everything is planned</span> : null}>{open && d.can_advise ? <Link href={`/opd/${v.id}?edit=1`} className={cx(btn('quiet'), '-mr-1')}>Correct the advice</Link> : null}</PanelHead>
              {open && left > 0 ? <p className="px-3 py-2 text-grid text-slate-600">{d.can_plan ? 'Plan each one with the patient. Whatever has no plan is lost.' : 'The front desk plans these with the patient.'}</p> : null}
              {open && toTest.length > 0 ? <section className="dense border-t border-line p-3"><h2 className="mb-2 text-head font-semibold">{toTest.length === 1 ? 'Test' : 'Tests'}</h2>{d.can_plan ? <TestPlan key={toTest.map((t) => t.id).join()} visit={v.id} tests={toTest} reasons={d.reasons.filter((r) => r.tests)} /> : <ul className="text-grid">{toTest.map((t) => <li key={t.id} className="font-medium" data-keep-words>{t.name}</li>)}</ul>}</section> : null}
              {open ? toVisit.map((x) => <section key={x.id} className="dense border-t border-line p-3"><h2 className="mb-2 text-head font-semibold" data-keep-words>{visitName(x)}</h2>{x.note ? <p className="-mt-1 mb-2 text-grid text-slate-600" data-keep-words>{x.note}</p> : null}{d.can_plan ? <VisitPlan visit={v.id} due={x} centre={v.centre_id} doctors={d.doctors} reasons={d.reasons.filter((r) => r.visits)} canCheckIn={d.can_manage} /> : null}</section>) : null}
              {planned.length + (d.case ? 1 : 0) > 0 ? <ul className="divide-y divide-line border-t border-line text-grid first:border-t-0">
                {d.case ? <li className="flex items-center gap-2.5 px-3 py-2"><Done /><span className="min-w-0 flex-1"><b className="block font-semibold" data-keep-words>{d.case.what ?? 'Admission'}</b><span className="block text-slate-600">{d.case.counsellor ? <><span>Counsellor</span> <span data-keep-words>{plain(d.case.counsellor)}</span>. </> : null}{open ? <span>Take the patient to the counsellor now.</span> : <span>The counsellor takes it from here.</span>}</span></span>{permissions.has('case.view') ? <Link href={`/cases/${d.case.id}`} className={btn()}>Open</Link> : null}</li> : null}
                {planned.map((x) => <li key={x.id} className="flex items-center gap-2.5 px-3 py-2"><Done /><span className="min-w-0 flex-1 font-medium" data-keep-words>{x.what}</span><span className="text-right text-slate-600"><span>{x.word}</span>{x.rest ? <span data-keep-words> {plain(x.rest)}</span> : null}</span></li>)}</ul> : null}
              {d.tests.length === 0 && d.visits.length === 0 && !d.case ? <p className="px-3 py-3 text-head font-semibold">{v.outcome}</p> : null}
              {v.note ? <p className="border-t border-line px-3 py-2 text-grid text-slate-700" data-keep-words>{v.note}</p> : null}
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-line px-3 py-3">{open && d.can_manage && left === 0 ? <FinishButton visit={v.id} /> : null}{v.advised_by ? <p className="text-xs text-slate-600"><span>Written by</span> <span data-keep-words>{plain(v.advised_by)}{v.advised_at ? `, ${dayWord(v.advised_at)}, ${clock(v.advised_at)}` : ''}</span></p> : null}</div>
            </Panel>
          ) : null}

          {open && d.can_manage && !v.advised ? (
            <div className="flex flex-wrap items-center gap-2 text-grid text-slate-600">
              {(v.status === 'in_consult' && recent(v.called_at)) || (v.status === 'vitals_done' && recent(v.vitals_at)) ? <VisitButton visit={v.id} step="undo" kind="plain">Take back the last step</VisitButton> : null}
              {waits ? <LeftUnseen visit={v.id} video={v.video} /> : null}{waits && v.today && !v.video ? <VisitButton visit={v.id} step="wrong" kind="plain" then="list">Checked in by mistake</VisitButton> : null}
            </div>
          ) : null}
        </div>

        <aside className="grid gap-3">
          {open && d.before.length > 0 ? (
            <section className="rounded-lg border border-amber-300 bg-amber-50 p-3"><h2 className="text-head font-semibold">Still open from before</h2>
              <ul className="mt-1 space-y-1.5 text-grid text-slate-800">{d.before.map((b, i) => <li key={i}><span className="font-medium">{KIND[b.kind] ?? b.kind}</span>{b.what ? <span data-keep-words>, {b.what}</span> : null}<span className="block text-slate-600"><State state={b.state} on={b.state_on} /></span></li>)}</ul></section>
          ) : null}
          {d.brief ? <Panel><PanelHead title="About this patient" /><Story b={d.brief} person={pe.id} /></Panel> : null}
          <Panel><PanelHead title="This visit" />
            <dl className="divide-y divide-line px-3 text-grid">{shown.map(([k, t]) => <div key={k} className="flex justify-between gap-4 py-1.5"><dt className="text-slate-600">{k}</dt><dd className="tabular-nums" data-keep-words>{t ? clock(t) : '–'}</dd></div>)}
              {v.called_at && !v.video ? <div className="flex justify-between gap-4 py-1.5"><dt className="text-slate-600">Waited</dt><dd className="tabular-nums" data-keep-words>{span(Math.max(0, wait))}</dd></div> : null}</dl></Panel>
        </aside>
      </div>
    </div>
  );
}

const Done = () => <span className="grid h-5 w-5 shrink-0 place-items-center rounded-full bg-brand text-white"><Check className="h-3 w-3" strokeWidth={3} aria-hidden /></span>;
