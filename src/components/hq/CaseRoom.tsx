'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, Check, ClipboardList, MoveRight, Printer } from 'lucide-react';
import Link from '@/components/shared/Link';
import { agreeCost } from '@/app/(staff)/cases/actions';
import { AdviceForm, DiscountDecideForm, DiscountRequestForm, EstimateForm, TakeForm } from '@/app/(staff)/cases/CaseForms';
import { Decision } from '@/app/(staff)/cases/[id]/Decision';
import { caseLine, counts, firstLane, lanes, type CaseRoomData, type Lane, type LaneKey, type RoomPaper, type RoomTest } from '@/lib/case-room';
import { clock, dayMonth, daysFrom } from '@/lib/due';
import { formatRupees, formatRupeesShort } from '@/lib/format';
import { STATUS } from '@/lib/insurance';
import { PAYER, plain } from '@/lib/line';
import { CALLS } from '@/lib/work';
import { useFormState } from 'react-dom';
import type { CaseState } from '@/app/(staff)/cases/actions';
import { Paper, type Ticked } from './DeskSteps';
import { HereBar } from './Here';
import { AskInsurer, InsuranceStep, KeepBed } from './InsuranceStep';
import { useLive, useNow } from './live';
import { DayWords, NothingHere, PartHead, RoomBack, RoomFacts, RoomHead, RoomPart, showPart, Stat, StepHere, WhyBox, type PartRow } from './Room';
import { Side } from './Side';
import { Go } from './step-parts';
import { Timeline } from './Timeline';
import { btn, Chip, cx, Meter, Panel, PanelHead } from './ui';

/** Which other screens this reader may open from here. */
export type May = { chart: boolean; stay: boolean; ot: boolean; bookOt: boolean; visit: boolean; tests: boolean; request: boolean; print: boolean; list: boolean };
const URGENT: Record<string, string> = { urgent: 'Within days', emergency: 'Emergency' };
const TEST: Record<RoomTest['status'], [string, 'bad' | 'warn' | 'good' | 'none']> = { advised: ['Not done yet', 'warn'], ordered: ['To do now', 'warn'], taken: ['Report awaited', 'warn'], reported: ['Doctor to see', 'warn'], seen: ['Seen by the doctor', 'good'], closed: ['Seen by the doctor', 'good'], declined: ['Does not want it', 'bad'] };
const inDays = (on: string): [string, string] | null => { const n = daysFrom(on); return n > 1 ? ['in', `${n} days`] : null; };

/**
 * One operation on one screen, for every desk that prepares it: where it stands, what is ready and what is missing, who has it and by when, with every
 * step done in place. Counsellor, insurance desk, theatre, rooms, nursing and the unit head look at the same page.
 */
export function CaseRoom({ first, at, me, may, start, back }: { /** The list this reader works from. */ back: { href: string; label: string }; first: CaseRoomData; /** When it was read. */ at: string; me: { staff: string; role: string | null }; may: May; start: { lane: LaneKey | null; advice: boolean } }) {
  const { data: r, load, stale } = useLive<CaseRoomData>(`/api/board?what=case&id=${first.case.id}`, first); const now = useNow(at, 30); const c = r.case;
  const parts = useMemo(() => lanes(r, me.role, now), [r, me.role, now]); const [open, setOpen] = useState<LaneKey | null>(() => start.lane ?? firstLane(lanes(first, me.role, Date.parse(at)), Date.parse(at)));
  const [step, setStep] = useState<string | null>(null); const [rev, setRev] = useState(0); const [advice, setAdvice] = useState(start.advice && first.can.work);
  const saved = useCallback(async () => { await load(); setStep(null); setRev((n) => n + 1); window.dispatchEvent(new Event('h1:changed')); }, [load]);
  const show = useCallback((lane: LaneKey) => { setOpen(lane); showPart(lane); }, []);
  // A step that lives on this page: the button in the panel opens its part instead of loading the page again.
  const go = useCallback((href: string) => { const discount = r.discounts.some((x) => x.status === 'pending') && r.can.approve; if (discount) document.getElementById('discount')?.scrollIntoView({ behavior: 'smooth', block: 'center' }); else show(/insurance/.test(href) ? 'insurance' : 'cost'); }, [r, show]);
  const openStep = (id: string) => { setStep(id); if (window.innerWidth < 1280) requestAnimationFrame(() => document.getElementById('step')?.scrollIntoView({ behavior: 'smooth', block: 'start' })); };
  // The insurer's request and a discount are worked on in the page itself: the panel only points there.
  const local = !step && r.step?.code.startsWith('CASHLESS_') ? r.tasks.find((t) => t.task_id === r.step?.id) ?? null : null; const onPage = r.step?.code === 'DISCOUNT_DECIDE' && r.can.approve;
  const panel = step ?? (r.step && !onPage ? `task:${r.step.id}` : r.arrive ? `case:${c.id}` : null); const call = r.step ? (CALLS as readonly string[]).includes(r.step.code) : false; const asked = r.discounts.find((x) => x.status === 'pending'); const talk = r.talks.find((t) => t.note);
  const next = parts.filter((l) => l.desk && l.due).sort((a, b) => (a.due as string).localeCompare(b.due as string))[0] ?? parts.find((l) => l.desk);
  return (
    <div>
      <RoomBack {...back} stale={stale} />
      <Head r={r} may={may} />

      {c.lost ? <section className="mt-3 flex flex-wrap items-baseline gap-x-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-head text-red-900"><b className="font-semibold">Not going ahead</b>{c.lost_reason ? <span>{c.lost_reason}</span> : null}{c.lost_to ? <span data-keep-words>{c.lost_to}</span> : null}{c.close_note ? <span data-keep-words>“{c.close_note}”</span> : null}{c.closed_at ? <span className="ml-auto text-xs" data-keep-words>{dayMonth(c.closed_at)}</span> : null}</section> : null}
      {r.stay && !r.stay.discharged_at ? <section className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border border-teal-300 bg-teal-50 px-3 py-2 text-head text-teal-950"><span className="min-w-0 flex-1">{r.here ? <HereBar h={r.here} talk={false} /> : <b className="font-semibold">The patient has come in</b>}</span>{may.stay ? <Link href={`/inpatients/${r.stay.id}`} className={btn('main')}><span>Open the stay</span><ArrowRight className="h-4 w-4" aria-hidden /></Link> : null}</section>
        : r.here && r.here.place === 'opd' ? <section className="mt-3 overflow-hidden rounded-lg border border-teal-300"><HereBar h={r.here} talk={call} /></section> : null}
      {asked && r.can.approve ? <section id="discount" className="mt-3 rounded-lg border border-amber-400 bg-amber-50 p-3"><h2 className="text-head font-semibold">A discount waits for your decision</h2>
        <p className="mb-2 mt-0.5 text-grid"><span data-keep-words>{plain(asked.by)}</span> <span>asks for</span> <b className="font-semibold" data-keep-words>{formatRupees(asked.amount_paise)}</b>{r.estimates[0]?.total_paise ? <> <span>off</span> <span data-keep-words>{formatRupees(r.estimates[0].total_paise)}</span></> : null}: <span data-keep-words>“{asked.reason}”</span></p>
        <DiscountDecideForm key={asked.id} caseId={c.id} requestId={asked.id} asked={formatRupees(asked.amount_paise)} onDone={() => void saved()} /></section> : null}

      <div className="mt-3 grid items-start gap-3 xl:grid-cols-[minmax(0,1fr)_348px] xl:grid-rows-[auto_1fr]">
        <div id="step" className="scroll-mt-20 xl:col-start-2 xl:row-start-1">
          {local ? <StepHere t={local} now={now} label="Open the request" onGo={() => show('insurance')} />
            : panel ? <Side key={panel} id={panel} rev={rev} row={null} run={false} bare room={{ id: c.id, go }} onClose={() => setStep(null)} onSaved={() => void saved()} onSkip={() => setStep(null)} onOpen={openStep} />
            : c.open && !onPage ? <NothingHere mine={parts.some((l) => l.mine) ? 'Your desk has papers here' : null} next={next ? row(next) : undefined} now={now} /> : null}
        </div>

        <div className="min-w-0 space-y-3 xl:col-start-1 xl:row-span-2 xl:row-start-1">
          <Panel>
            <Ready r={r} may={may} />
            <PartHead />
            <ul className="divide-y divide-line">{parts.filter((l) => l.state !== 'na' && l.state !== 'later').map((l) => <RoomPart key={l.key} l={row(l)} now={now} on={open === l.key} onToggle={() => setOpen(open === l.key ? null : l.key)}><Body l={l} r={r} may={may} me={me} onOpen={openStep} onSaved={saved} /></RoomPart>)}</ul>
            {([['later', 'When the admission date is fixed'], ['na', 'Not needed for this patient']] as const).map(([state, say]) => { const rest = parts.filter((l) => l.state === state); return rest.length > 0 ? <p key={state} className="border-t border-line px-3 py-2 text-grid text-slate-600 lg:pl-11"><span>{say}</span>: {rest.map((l, i) => <span key={l.key}>{i > 0 ? ', ' : ''}<span>{l.label}</span></span>)}</p> : null; })}
          </Panel>
          {r.log.length > 0 ? <Panel><PanelHead title="What happened" note={<span>All desks, since the advice</span>} /><Timeline log={r.log} all={may.chart ? `/people/${c.person_id}?tab=history` : undefined} /></Panel> : null}
        </div>

        <div className="min-w-0 space-y-3 xl:col-start-2 xl:row-start-2">
          {r.row?.open && c.open && (r.row.reasons.length > 0 || r.ai.length > 0) ? <WhyBox risk={r.row.risk} reasons={r.row.reasons} steps={r.ai} person={c.person_id} phone={c.mobile} onDone={() => void saved()} /> : null}
          {r.can.work && !call ? <Panel><PanelHead title="What did the family decide?" />{talk ? <LastTalk t={talk} /> : null}<div className="p-3"><Decision key={`${c.planned_on}-${r.talks.length}`} id={c.id} dated={Boolean(c.planned_on)} reasons={r.reasons} onDone={() => void saved()} /></div></Panel>
            : talk ? <Panel><PanelHead title="Last talk with the family" /><LastTalk t={talk} /></Panel> : null}
          <Panel><PanelHead title="What was advised">{r.can.work && !advice ? <button type="button" onClick={() => setAdvice(true)} className={cx(btn('quiet'), '-mr-1')}>Correct</button> : null}</PanelHead>
            {advice ? <div className="p-3"><AdviceForm caseId={c.id} v={{ procedure_id: c.procedure_id ?? '', procedure_text: c.procedure_text ?? '', urgency: c.urgency, expected_stay_days: c.stay_days === null ? '' : String(c.stay_days), room_type: c.room_type ?? '', special_items: c.special_items ?? '', payer_type: c.payer_type ?? '', needs_theatre: String(c.needs_theatre) }} onClose={() => setAdvice(false)} onDone={() => { setAdvice(false); void saved(); }} /></div> : <Facts r={r} may={may} />}
            {r.can.work && c.counsellor_id !== me.staff ? <div className="border-t border-line p-3"><TakeForm caseId={c.id} me={me.staff} onDone={() => void saved()} /></div> : null}</Panel>
        </div>
      </div>
    </div>
  );
}

/** Who, what for, when, for how much: the head of the page, with the way so far under it. */
function Head({ r, may }: { r: CaseRoomData; may: May }) {
  const c = r.case; const n = counts(r); const soon = c.planned_on ? inDays(c.planned_on) : null; const sum = r.can.money && c.estimate_paise ? c.estimate_paise - (c.discount_paise || 0) : null;
  return (
    <RoomHead who={{ id: c.person_id, name: c.name, h1: c.h1, age: c.age, sex: c.sex, language: c.language, mobile: c.mobile, practice: c.practice }} chart={may.chart} here={r.here} line={caseLine(r)} lineLabel="The way of this operation"
      what={c.what ? <span data-keep-words>{c.what}</span> : <span className="text-amber-800">What was advised is not filled in</span>} under={[plain(c.doctor), c.speciality, c.area, c.city]}
      chips={<>{URGENT[c.urgency] ? <Chip tone={c.urgency === 'emergency' ? 'bad' : 'warn'}><span>{URGENT[c.urgency]}</span></Chip> : null}{r.row?.nobody && c.open ? <Chip tone="bad"><span>No desk has this</span></Chip> : null}</>}
      stats={<>
        <Stat label={r.stay ? 'Came in' : 'Comes in'} value={r.stay ? <span data-keep-words>{dayMonth(r.stay.admitted_at ?? c.planned_on ?? c.advised_at)}</span> : c.planned_on ? <DayWords day={c.planned_on} /> : <span className={c.open ? 'text-amber-800' : 'text-slate-500'}>No date yet</span>} sub={c.missed ? <span className="font-semibold text-red-700">did not come in</span> : r.stay ? null : soon ? <><span>{soon[0]}</span> <span data-keep-words>{soon[1]}</span></> : null} />
        {c.needs_theatre ? <Stat label="Operation" value={r.op ? <span data-keep-words>{clock(r.op.at)}</span> : <span className="text-slate-500">No time yet</span>} sub={r.op ? <><DayWords day={r.op.at} small />, <span data-keep-words>{r.op.room}</span></> : null} /> : null}
        <Stat label={sum ? 'Cost' : 'Who pays'} value={sum ? <span data-keep-words>{formatRupeesShort(sum)}</span> : <span>{c.payer_type ? PAYER[c.payer_type] : 'Not known yet'}</span>} sub={r.payer ? <span className="block max-w-[11rem] truncate" data-keep-words>{r.payer}</span> : sum && c.payer_type ? <span>{PAYER[c.payer_type]}</span> : null} />
        {n.total > 0 ? <Stat label="Papers" value={<span data-keep-words>{n.ok} / {n.total}</span>} sub={n.late + n.stuck > 0 ? <span className="font-semibold text-red-700">{n.late > 0 ? <><span data-keep-words>{n.late}</span> <span>late</span></> : <><span data-keep-words>{n.stuck}</span> <span>stuck</span></>}</span> : <span>on time</span>} /> : null}</>} />
  );
}

/** The head of the list: how many papers are there, and the way to the list that works without a network and prints. */
function Ready({ r, may }: { r: CaseRoomData; may: May }) {
  const n = counts(r);
  return (
    <PanelHead title="What is ready" note={n.total > 0 ? <span className="inline-flex items-center gap-2"><Meter v={(n.ok / n.total) * 100} tone={n.late + n.stuck > 0 ? 'bad' : 'none'} className="hidden w-24 sm:block" /><span><span data-keep-words>{n.ok}</span> <span>of</span> <span data-keep-words>{n.total}</span> <span>papers</span></span></span> : null}>
      {n.total > 0 && may.list ? <Link href={`/cases/${r.case.id}/checklist`} className={cx(btn('quiet'), '-mr-1')} title="Works without a network, and prints"><ClipboardList className="h-4 w-4" aria-hidden /><span>Paper list</span></Link> : null}
    </PanelHead>
  );
}

/** A part as a row of the list. */
const row = (l: Lane): PartRow => ({ key: l.key, label: l.label, state: l.state, say: l.say, also: l.also, count: l.papers.length > 0 ? `${l.ok}/${l.papers.length}` : null, desk: l.desk, staff: l.staff, due: l.due, mine: l.mine });

/** One part, opened: its step first, then its papers. */
function Body({ l, r, may, me, onOpen, onSaved }: { l: Lane; r: CaseRoomData; may: May; me: { role: string | null }; onOpen: (id: string) => void; onSaved: () => Promise<void> }) {
  const c = r.case; const done = () => void onSaved(); const [ask, setAsk] = useState(false);
  const top = l.key === 'cost' ? <Cost r={r} may={may} onSaved={done} />
    : l.key === 'insurance' ? (
      <div className="space-y-2.5">
        {r.request ? <div className="overflow-hidden rounded-md border border-line bg-white [&>div]:border-b-0"><InsuranceStep key={`${r.request.id}${r.request.status}`} q={r.request} onDone={done} /></div>
          : r.can.insure && c.open ? ask ? <AskInsurer caseId={c.id} onClose={() => setAsk(false)} onDone={() => { setAsk(false); done(); }} /> : <button type="button" onClick={() => setAsk(true)} className={cx(btn('main', 'md'))}>Start the request</button> : <p className="text-grid text-slate-600">The insurance desk starts the request.</p>}
        {(r.insurance ?? []).filter((q) => q.id !== r.request?.id).length > 0 ? <div><p className="text-xs font-medium text-slate-600">Other requests</p><ul className="mt-1 divide-y divide-line text-grid">{(r.insurance ?? []).filter((q) => q.id !== r.request?.id).map((q) => <li key={q.id} className="flex flex-wrap items-center gap-x-3 py-1.5"><span className="min-w-0 flex-1" data-keep-words>{q.payer}</span><span className="text-slate-600">{STATUS[q.status] ?? q.status}</span>{q.approved_paise ? <span data-keep-words>{formatRupees(q.approved_paise)}</span> : null}{may.request ? <Link href={`/cashless/${q.id}`} className="font-medium text-teal-800 underline-offset-4 hover:underline">Open</Link> : null}</li>)}</ul></div> : null}
      </div>)
    : l.key === 'fitness' ? r.tests && r.tests.length > 0 ? <div><p className="text-xs font-medium text-slate-600">Tests</p><ul className="mt-1 grid gap-x-6 text-grid sm:grid-cols-2">{r.tests.map((t) => { const [w, tone] = TEST[t.status] ?? ['Open', 'none']; const row = <><span className="min-w-0 flex-1 truncate" data-keep-words>{t.name}</span>{t.critical ? <Chip tone="bad"><span>Critical</span></Chip> : null}<Chip tone={tone}><span>{w}</span></Chip></>; return <li key={t.id}>{may.tests ? <Link href={`/diagnostics?open=order:${t.id}`} className="flex min-h-9 items-center gap-2 hover:bg-slate-50">{row}</Link> : <span className="flex min-h-9 items-center gap-2">{row}</span>}</li>; })}</ul></div> : null
    : l.key === 'theatre' ? <Theatre r={r} may={may} />
    : l.key === 'bed' ? r.kept ? <p className="text-grid"><b className="font-semibold" data-keep-words>{r.kept.bed}</b><span data-keep-words>, {[r.kept.ward, r.kept.room].filter(Boolean).join(', ')}</span></p> : ask && r.desk.can.bed ? <KeepBed caseId={c.id} onClose={() => setAsk(false)} onDone={() => { setAsk(false); done(); }} /> : r.desk.can.bed && c.planned_on && c.open ? <button type="button" onClick={() => setAsk(true)} className={btn('main', 'md')}>Keep a bed</button> : null
    : l.key === 'told' ? r.dates.called ? null : <p className="text-grid text-slate-600">On the day before, the admission desk calls the patient: when to stop eating, what to bring, when to come and where.</p> : null;
  return (
    <div className="space-y-3">{top}
      {l.papers.length > 0 ? <Papers key={l.key} l={l} r={r} me={me} onOpen={onOpen} onSaved={onSaved} /> : null}</div>
  );
}

/** The papers of one part, ticked here. A ticked paper shows at once and stays with a way back. */
function Papers({ l, r, me, onOpen, onSaved }: { l: Lane; r: CaseRoomData; me: { role: string | null }; onOpen: (id: string) => void; onSaved: () => Promise<void> }) {
  const [quick, setQuick] = useState<Record<string, Ticked>>({}); const seen = useRef(r.items); useEffect(() => { if (seen.current !== r.items) { seen.current = r.items; setQuick({}); } }, [r.items]);
  const stateOf = (p: RoomPaper): Ticked | 'open' | 'auto' => { const t = quick[p.id]; const s = t ?? p.status; return s === 'done' ? (p.by_app && !t ? 'auto' : 'done') : s === 'waived' ? 'waived' : 'open'; };
  const order = [...l.papers].sort((a, b) => Number(a.status === 'done' || a.status === 'waived') - Number(b.status === 'done' || b.status === 'waived')); const bare = l.key === 'cost' || l.key === 'insurance' || (l.key === 'bed' && r.kept === null); const locked = !r.desk.can.work;
  return (
    <div><p className="text-xs font-medium text-slate-600">Papers</p>
      <ul className={cx('mt-0.5', order.length > 2 ? 'gap-x-8 lg:columns-2 [&>li]:break-inside-avoid' : 'divide-y divide-line')}>{order.map((p) => {
        const state = stateOf(p); const over = state === 'done' || state === 'waived' || state === 'auto';
        return <Paper key={p.id} s={{ id: p.task ?? p.id, code: 'CHECKLIST_ITEM', title: p.name, due: over ? null : p.due_at, staff: null, subject_type: null, subject_id: p.id, paper: { id: p.id, name: p.name, status: p.status, note: p.note, auto: p.auto } }} places={r.desk} asks={false} request={r.request?.id ?? null} state={state} locked={locked} bareStep={bare}
          who={over ? p.by || p.done_at ? <span data-keep-words>{[plain(p.by), p.done_at ? dayMonth(p.done_at) : ''].filter(Boolean).join(', ')}</span> : null : <span className={p.role_id === me.role ? 'font-medium text-teal-800' : undefined}>{p.desk}</span>}
          onTick={(how) => { setQuick((q) => ({ ...q, [p.id]: how })); void onSaved(); }} onOpen={onOpen} onSaved={() => void onSaved()} />;
      })}</ul></div>
  );
}

/** What it costs, what the insurer gives, what is left to pay; and the three things a counsellor does with it. */
function Cost({ r, may, onSaved }: { r: CaseRoomData; may: May; onSaved: () => void }) {
  const c = r.case; const e = r.estimates[0]; const [form, setForm] = useState<'' | 'cost' | 'discount'>(!e && r.can.work && r.can.money ? 'cost' : ''); const pending = r.discounts.find((x) => x.status === 'pending'); const agreed = r.ticks.estimate === 'done'; const given = r.request?.given ?? 0; const sum = (e?.total_paise ?? 0) - (c.discount_paise || 0);
  const done = () => { setForm(''); onSaved(); };
  if (!r.can.money) return <div className="text-grid"><p>{!e ? <span>No cost has been told to the patient yet.</span> : <><span>The cost was told</span> <span data-keep-words>{dayMonth(e.at)}{e.by ? `, ${plain(e.by)}` : ''}</span>. <span>{agreed ? 'The family agreed.' : 'The family has not agreed yet.'}</span></>}</p><p className="mt-1 text-slate-600">Your role does not show amounts. The counsellor and the billing desk see them.</p></div>;
  if (form === 'cost') return <EstimateForm caseId={c.id} hasEarlier={Boolean(e)} room={c.room_type ?? ''} payer={c.payer_type ?? ''} procedureId={c.procedure_id ?? ''} start={e ? e.lines.map((l) => ({ label: l.label, amount: String(Number(l.amount_paise) / 100) })) : []} onDone={done} onClose={e ? () => setForm('') : undefined} />;
  if (!e) return <p className="text-grid text-slate-600">No cost has been told to the patient yet.</p>;
  const line = 'flex justify-between gap-4 py-1';
  return (
    <div className="grid gap-x-8 gap-y-3 md:grid-cols-[minmax(0,1fr)_13.5rem]">
      <div className="min-w-0 text-grid"><p className="text-xs text-slate-600"><span>Told</span> <span data-keep-words>{dayMonth(e.at)}{e.by ? `, ${plain(e.by)}` : ''}</span>{e.change ? <span data-keep-words>, {e.change > 0 ? '+' : ''}{Math.round(e.change)}%</span> : null}{e.room_type ? <>, <span>{e.room_type}</span></> : null}</p>
        <ul className="mt-1 divide-y divide-line border-y border-line tabular-nums">{e.lines.map((l, i) => <li key={i} className={line}><span className="min-w-0" data-keep-words>{l.label}</span><span data-keep-words>{formatRupees(Number(l.amount_paise))}</span></li>)}
          {c.discount_paise > 0 ? <li className={cx(line, 'text-slate-600')}><span>Discount</span><span data-keep-words>−{formatRupees(c.discount_paise)}</span></li> : null}
          <li className={cx(line, 'font-semibold')}><span>Total</span><span data-keep-words>{formatRupees(sum)}</span></li>
          {given > 0 ? <><li className={cx(line, 'text-slate-600')}><span>The insurer gives</span><span data-keep-words>−{formatRupees(Math.min(given, sum))}</span></li><li className={cx(line, 'font-semibold')}><span>Left for the patient</span><span data-keep-words>{formatRupees(Math.max(0, sum - given))}</span></li></> : null}</ul>
        {e.note ? <p className="mt-1.5 text-slate-700" data-keep-words>{e.note}</p> : null}
        {r.discounts.length > 0 ? <ul className="mt-2 space-y-0.5 text-xs text-slate-700">{r.discounts.map((x) => <li key={x.id}><span>Discount</span> <b className="font-semibold" data-keep-words>{formatRupees(x.status === 'approved' ? x.approved_paise ?? x.amount_paise : x.amount_paise)}</b> <span>{x.status === 'pending' ? 'waits for the unit head' : x.status === 'approved' ? 'approved' : 'refused'}</span>, <span data-keep-words>{[x.reason, x.note].filter(Boolean).join('. ')}</span></li>)}</ul> : null}
        {r.estimates.length > 1 ? <details className="mt-2 text-xs"><summary className="inline-flex min-h-9 cursor-pointer items-center font-medium text-teal-800"><span>Earlier</span> <span className="ml-1" data-keep-words>({r.estimates.length - 1})</span></summary><ul className="space-y-0.5 text-slate-700">{r.estimates.slice(1).map((x) => <li key={x.no} data-keep-words>{formatRupees(x.total_paise ?? 0)}, {dayMonth(x.at)}{x.by ? `, ${plain(x.by)}` : ''}</li>)}</ul></details> : null}
      </div>
      <div className="space-y-1.5">{r.can.work && !agreed ? <Agree id={c.id} onSaved={onSaved} /> : agreed ? <p className="flex items-center gap-2 text-grid font-semibold text-teal-900"><Check className="h-4 w-4" aria-hidden /><span>The family agreed</span></p> : null}
        {may.print ? <Link href={`/cases/${c.id}/estimate`} className={cx(btn('plain', 'md'), 'w-full')}><Printer className="h-4 w-4" aria-hidden /><span>Show or print it</span></Link> : null}
        {r.can.work ? <button type="button" onClick={() => setForm('cost')} className={cx(btn('plain', 'md'), 'w-full')}>Change the cost</button> : null}
        {r.can.work && !pending && form !== 'discount' ? <button type="button" onClick={() => setForm('discount')} className={cx(btn('quiet', 'md'), 'w-full')}>Ask for a discount</button> : null}</div>
      {form === 'discount' ? <div className="md:col-span-2"><DiscountRequestForm caseId={c.id} onDone={done} onClose={() => setForm('')} /></div> : null}
    </div>
  );
}
function Agree({ id, onSaved }: { id: string; onSaved: () => void }) {
  const [state, action] = useFormState<CaseState, FormData>(agreeCost, {}); const done = useRef(onSaved); done.current = onSaved;
  useEffect(() => { if (state.stamp && !state.error) done.current(); }, [state.stamp, state.error]);
  return <form action={action}><input type="hidden" hidden name="case_id" value={id} /><Go>The family agrees</Go>{state.error ? <p role="alert" className="mt-1 text-xs font-medium text-red-700">{state.error}</p> : null}</form>;
}

function Theatre({ r, may }: { r: CaseRoomData; may: May }) {
  const o = r.op; const c = r.case;
  if (!o) return may.bookOt && c.open && c.planned_on ? <Link href={`/ot/new?patient=c:${c.id}`} className={btn('main', 'md')}><span>Book the theatre</span><ArrowRight className="h-4 w-4" aria-hidden /></Link> : <p className="text-grid text-slate-600">The theatre desk books the time.</p>;
  const rows: [string, React.ReactNode, boolean?][] = [['Time', <span key="t" data-keep-words>{clock(o.at)} – {clock(o.end)}</span>], ['Surgeon', <span key="s" data-keep-words>{plain(c.doctor)}</span>], ['Anaesthetist', o.anaesthetist ? <span key="a" data-keep-words>{plain(o.anaesthetist)}</span> : <span key="a">Not written yet</span>, !o.anaesthetist],
    ...(o.implant_needed ? [['Implant', <span key="i">{o.implant_ready ? 'Here' : 'Not here yet'}</span>, !o.implant_ready] as [string, React.ReactNode, boolean]] : []), ...(o.equipment ? [['Equipment', <span key="e" data-keep-words>{o.equipment}</span>] as [string, React.ReactNode]] : [])];
  return (
    <div className="flex flex-col gap-x-8 gap-y-2.5 sm:flex-row sm:items-start"><dl className="grid min-w-0 flex-1 grid-cols-2 gap-x-6 gap-y-1.5 text-grid sm:flex sm:flex-wrap">{rows.map(([k, v, bad]) => <div key={k}><dt className="text-xs text-slate-600">{k}</dt><dd className={cx('font-medium', bad && 'text-amber-800')}>{v}</dd></div>)}</dl>
      {may.ot ? <Link href={`/ot/${o.id}`} className={btn('plain')}><span>{r.can.theatre ? 'Time, team and implant' : 'Open the operation'}</span><MoveRight className="h-4 w-4" aria-hidden /></Link> : null}</div>
  );
}

const DECIDED: Record<string, string> = { thinking: 'still thinking', comparing: 'comparing with another hospital', declined: 'does not want it', date_given: 'agreed to a date' };
function LastTalk({ t }: { t: CaseRoomData['talks'][number] }) {
  return <p className="border-b border-line bg-slate-50 px-3 py-2 text-grid leading-snug"><span className="text-slate-600" data-keep-words>{dayMonth(t.at)}{t.by ? `, ${plain(t.by)}` : ''}</span>{t.decision ? <>: <span className="font-medium">{DECIDED[t.decision] ?? ''}</span></> : null}<span className="block" data-keep-words>“{t.note}”</span></p>;
}

function Facts({ r, may }: { r: CaseRoomData; may: May }) {
  const c = r.case; const day = <span data-keep-words>{dayMonth(c.advised_at)}</span>;
  return <RoomFacts rows={[['Doctor', <span key="d" data-keep-words>{plain(c.doctor)}</span>, c.doctor], ['Days in hospital', <span key="s" data-keep-words>{c.stay_days}</span>, c.stay_days], ['Room', c.room_type], ['Implant or special items', <span key="i" data-keep-words>{c.special_items}</span>, c.special_items], ['Who pays', PAYER[c.payer_type ?? ''] ?? null], ['Counsellor', <span key="c" data-keep-words>{plain(c.counsellor)}</span>, c.counsellor],
    ['Advised', c.visit_id && may.visit ? <Link key="a" href={`/opd/${c.visit_id}`} className="text-teal-800 underline-offset-4 hover:underline">{day}</Link> : day, c.advised_at]]} />;
}
