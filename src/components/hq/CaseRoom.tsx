'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, ArrowRight, BrainCircuit, Check, ChevronDown, ChevronLeft, ClipboardList, Minus, MoveRight, Phone, Printer } from 'lucide-react';
import Link from '@/components/shared/Link';
import { agreeCost } from '@/app/(staff)/cases/actions';
import { AdviceForm, DiscountDecideForm, DiscountRequestForm, EstimateForm, TakeForm } from '@/app/(staff)/cases/CaseForms';
import { Decision } from '@/app/(staff)/cases/[id]/Decision';
import { phoneText } from '@/lib/answers';
import { caseLine, counts, firstLane, lanes, type CaseRoomData, type Lane, type LaneKey, type LaneState, type RoomPaper, type RoomTest } from '@/lib/case-room';
import { clock, dayMonth, daysFrom, dayWord, dueOf } from '@/lib/due';
import { formatRupees, formatRupeesShort } from '@/lib/format';
import { STATUS } from '@/lib/insurance';
import { PAYER, plain, sexAge, singular } from '@/lib/line';
import { CALLS } from '@/lib/work';
import { useFormState } from 'react-dom';
import type { CaseState } from '@/app/(staff)/cases/actions';
import { Paper, type Ticked } from './DeskSteps';
import { HereBar, HereChip } from './Here';
import { AskInsurer, InsuranceStep, KeepBed } from './InsuranceStep';
import { PatientLine } from './Line';
import { useLive, useNow } from './live';
import { PreparedStep } from './Prepared';
import { Say } from './Say';
import { Side } from './Side';
import { Go } from './step-parts';
import { Timeline } from './Timeline';
import { btn, Chip, cx, Face, Meter, Panel, PanelHead, Risk } from './ui';

/** Which other screens this reader may open from here. */
export type May = { chart: boolean; stay: boolean; ot: boolean; bookOt: boolean; visit: boolean; tests: boolean; request: boolean; print: boolean; list: boolean };
const LANG: Record<string, string> = { gu: 'Speaks Gujarati', hi: 'Speaks Hindi', en: 'Speaks English' };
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
  const show = useCallback((lane: LaneKey) => { setOpen(lane); requestAnimationFrame(() => document.getElementById(`part-${lane}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' })); }, []);
  // A step that lives on this page: the button in the panel opens its part instead of loading the page again.
  const go = useCallback((href: string) => { const discount = r.discounts.some((x) => x.status === 'pending') && r.can.approve; if (discount) document.getElementById('discount')?.scrollIntoView({ behavior: 'smooth', block: 'center' }); else show(/insurance/.test(href) ? 'insurance' : 'cost'); }, [r, show]);
  const openStep = (id: string) => { setStep(id); if (window.innerWidth < 1280) requestAnimationFrame(() => document.getElementById('step')?.scrollIntoView({ behavior: 'smooth', block: 'start' })); };
  // The insurer's request and a discount are worked on in the page itself: the panel only points there.
  const local = !step && r.step?.code.startsWith('CASHLESS_') ? r.tasks.find((t) => t.task_id === r.step?.id) ?? null : null; const onPage = r.step?.code === 'DISCOUNT_DECIDE' && r.can.approve;
  const panel = step ?? (r.step && !onPage ? `task:${r.step.id}` : r.arrive ? `case:${c.id}` : null); const call = r.step ? (CALLS as readonly string[]).includes(r.step.code) : false; const asked = r.discounts.find((x) => x.status === 'pending'); const talk = r.talks.find((t) => t.note);
  const next = parts.filter((l) => l.desk && l.due).sort((a, b) => (a.due as string).localeCompare(b.due as string))[0] ?? parts.find((l) => l.desk);
  return (
    <div>
      <p className="mb-1.5 flex items-center gap-3"><Link href={back.href} className="inline-flex min-h-11 items-center gap-1 text-grid font-medium text-teal-800 underline-offset-4 hover:underline xl:min-h-8"><ChevronLeft className="h-4 w-4" aria-hidden /><span>{back.label}</span></Link>{stale ? <span role="status" className="ml-auto text-xs font-medium text-amber-800">No connection. This may be old.</span> : null}</p>
      <Head r={r} may={may} />

      {c.lost ? <section className="mt-3 flex flex-wrap items-baseline gap-x-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-head text-red-900"><b className="font-semibold">Not going ahead</b>{c.lost_reason ? <span>{c.lost_reason}</span> : null}{c.lost_to ? <span data-keep-words>{c.lost_to}</span> : null}{c.close_note ? <span data-keep-words>“{c.close_note}”</span> : null}{c.closed_at ? <span className="ml-auto text-xs" data-keep-words>{dayMonth(c.closed_at)}</span> : null}</section> : null}
      {r.stay && !r.stay.discharged_at ? <section className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border border-teal-300 bg-teal-50 px-3 py-2 text-head text-teal-950"><span className="min-w-0 flex-1">{r.here ? <HereBar h={r.here} talk={false} /> : <b className="font-semibold">The patient has come in</b>}</span>{may.stay ? <Link href={`/inpatients/${r.stay.id}`} className={btn('main')}><span>Open the stay</span><ArrowRight className="h-4 w-4" aria-hidden /></Link> : null}</section>
        : r.here && r.here.place === 'opd' ? <section className="mt-3 overflow-hidden rounded-lg border border-teal-300"><HereBar h={r.here} talk={call} /></section> : null}
      {asked && r.can.approve ? <section id="discount" className="mt-3 rounded-lg border border-amber-400 bg-amber-50 p-3"><h2 className="text-head font-semibold">A discount waits for your decision</h2>
        <p className="mb-2 mt-0.5 text-grid"><span data-keep-words>{plain(asked.by)}</span> <span>asks for</span> <b className="font-semibold" data-keep-words>{formatRupees(asked.amount_paise)}</b>{r.estimates[0]?.total_paise ? <> <span>off</span> <span data-keep-words>{formatRupees(r.estimates[0].total_paise)}</span></> : null}: <span data-keep-words>“{asked.reason}”</span></p>
        <DiscountDecideForm key={asked.id} caseId={c.id} requestId={asked.id} asked={formatRupees(asked.amount_paise)} onDone={() => void saved()} /></section> : null}

      <div className="mt-3 grid items-start gap-3 xl:grid-cols-[minmax(0,1fr)_348px] xl:grid-rows-[auto_1fr]">
        <div id="step" className="scroll-mt-20 xl:col-start-2 xl:row-start-1">
          {local ? <Panel className="p-3 text-grid"><p className="font-semibold">Next step</p><p>{local.name}</p><p className="text-xs text-slate-600"><span>{local.desk}</span>{local.staff ? <span data-keep-words>, {plain(local.staff)}</span> : null}{local.due_at ? <>, <Until due={local.due_at} now={now} /></> : null}</p><button type="button" onClick={() => show('insurance')} className={cx(btn('main', 'md'), 'mt-2 w-full')}><span>Open the request</span><ArrowRight className="h-4 w-4" aria-hidden /></button></Panel>
            : panel ? <Side key={panel} id={panel} rev={rev} row={null} run={false} bare room={{ id: c.id, go }} onClose={() => setStep(null)} onSaved={() => void saved()} onSkip={() => setStep(null)} onOpen={openStep} />
            : c.open && !onPage ? <Panel className="px-3 py-2.5 text-grid"><p className="flex items-center gap-2 font-semibold"><span className="grid h-5 w-5 shrink-0 place-items-center rounded-full bg-brand text-white" aria-hidden><Check className="h-3 w-3" strokeWidth={3} /></span><span>{parts.some((l) => l.mine) ? 'Your desk has papers here' : 'Nothing for your desk now'}</span></p>
              {next ? <p className="mt-1 text-slate-600"><span>Next</span>: <span className="font-medium text-slate-900">{next.label}</span>, <span>{next.desk}</span>{next.staff ? <span data-keep-words>, {plain(next.staff)}</span> : null}{next.due ? <>, <Until due={next.due} now={now} /></> : null}</p> : null}</Panel> : null}
        </div>

        <div className="min-w-0 space-y-3 xl:col-start-1 xl:row-span-2 xl:row-start-1">
          <Panel>
            <Ready r={r} may={may} />
            <div className={cx('hidden border-b border-line bg-slate-50 px-3 py-1 text-tiny font-medium text-slate-600 lg:grid', COLS)} aria-hidden><span /><span>Part</span><span>What we have</span><span className="text-right">Papers</span><span>Who has it, by when</span><span /></div>
            <ul className="divide-y divide-line">{parts.filter((l) => l.state !== 'na' && l.state !== 'later').map((l) => <Part key={l.key} l={l} r={r} now={now} on={open === l.key} may={may} me={me} onToggle={() => setOpen(open === l.key ? null : l.key)} onOpen={openStep} onSaved={saved} />)}</ul>
            {([['later', 'When the admission date is fixed'], ['na', 'Not needed for this patient']] as const).map(([state, say]) => { const rest = parts.filter((l) => l.state === state); return rest.length > 0 ? <p key={state} className="border-t border-line px-3 py-2 text-grid text-slate-600 lg:pl-11"><span>{say}</span>: {rest.map((l, i) => <span key={l.key}>{i > 0 ? ', ' : ''}<span>{l.label}</span></span>)}</p> : null; })}
          </Panel>
          {r.log.length > 0 ? <Panel><PanelHead title="What happened" note={<span>All desks, since the advice</span>} /><Timeline log={r.log} all={may.chart ? `/people/${c.person_id}?tab=history` : undefined} /></Panel> : null}
        </div>

        <div className="min-w-0 space-y-3 xl:col-start-2 xl:row-start-2">
          {r.row?.open && c.open && (r.row.reasons.length > 0 || r.ai.length > 0) ? <Why r={r} onDone={() => void saved()} /> : null}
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
    <Panel>
      <div className="flex flex-wrap items-start gap-x-6 gap-y-3 p-3">
        <div className="flex min-w-0 flex-1 basis-80 items-start gap-3">
          <Face name={c.name} size="lg" />
          <div className="min-w-0"><h1 className="flex flex-wrap items-baseline gap-x-2 text-lg font-semibold leading-tight">{may.chart ? <Link href={`/people/${c.person_id}`} className="underline-offset-4 hover:underline" data-keep-words>{c.name}</Link> : <span data-keep-words>{c.name}</span>}<span className="text-grid font-normal text-slate-600" data-keep-words>{[sexAge(c.age, c.sex), c.h1].filter(Boolean).join(', ')}</span></h1>
            <p className="mt-0.5 text-head font-semibold">{c.what ? <span data-keep-words>{c.what}</span> : <span className="text-amber-800">What was advised is not filled in</span>}</p>
            <p className="text-grid text-slate-600"><span data-keep-words>{[plain(c.doctor), c.speciality, [c.area, c.city].filter(Boolean).join(', ')].filter(Boolean).join(', ')}</span>{c.language ? <>, <span>{LANG[c.language]}</span></> : null}</p>
            <p className="mt-1 flex flex-wrap gap-1.5 empty:hidden">{URGENT[c.urgency] ? <Chip tone={c.urgency === 'emergency' ? 'bad' : 'warn'}><span>{URGENT[c.urgency]}</span></Chip> : null}{r.here ? <HereChip h={r.here} /> : null}{r.row?.nobody && c.open ? <Chip tone="bad"><span>No desk has this</span></Chip> : null}{c.practice ? <Chip><span>Practice</span></Chip> : null}</p></div>
        </div>
        <dl className="grid flex-auto grid-cols-2 gap-x-6 gap-y-3 sm:flex sm:flex-none sm:gap-x-0 sm:divide-x sm:divide-line [&>div]:sm:px-4 [&>div:first-child]:sm:pl-0 [&>div:last-child]:sm:pr-0">
          <Stat label={r.stay ? 'Came in' : 'Comes in'} value={r.stay ? <span data-keep-words>{dayMonth(r.stay.admitted_at ?? c.planned_on ?? c.advised_at)}</span> : c.planned_on ? <Words day={c.planned_on} /> : <span className={c.open ? 'text-amber-800' : 'text-slate-500'}>No date yet</span>} sub={c.missed ? <span className="font-semibold text-red-700">did not come in</span> : r.stay ? null : soon ? <><span>{soon[0]}</span> <span data-keep-words>{soon[1]}</span></> : null} />
          {c.needs_theatre ? <Stat label="Operation" value={r.op ? <span data-keep-words>{clock(r.op.at)}</span> : <span className="text-slate-500">No time yet</span>} sub={r.op ? <><Words day={r.op.at} small />, <span data-keep-words>{r.op.room}</span></> : null} /> : null}
          <Stat label={sum ? 'Cost' : 'Who pays'} value={sum ? <span data-keep-words>{formatRupeesShort(sum)}</span> : <span>{c.payer_type ? PAYER[c.payer_type] : 'Not known yet'}</span>} sub={r.payer ? <span className="block max-w-[11rem] truncate" data-keep-words>{r.payer}</span> : sum && c.payer_type ? <span>{PAYER[c.payer_type]}</span> : null} />
          {n.total > 0 ? <Stat label="Papers" value={<span data-keep-words>{n.ok} / {n.total}</span>} sub={n.late + n.stuck > 0 ? <span className="font-semibold text-red-700">{n.late > 0 ? <><span data-keep-words>{n.late}</span> <span>late</span></> : <><span data-keep-words>{n.stuck}</span> <span>stuck</span></>}</span> : <span>on time</span>} /> : null}
        </dl>
        <div className="flex w-full gap-2 sm:w-auto sm:flex-col">
          {c.mobile ? <a href={`tel:${c.mobile}`} className={cx(btn('plain', 'md'), 'max-sm:flex-1')}><Phone className="h-4 w-4" aria-hidden /><span className="tabular-nums" data-keep-words>{phoneText(c.mobile)}</span></a> : null}
          {may.chart ? <Link href={`/people/${c.person_id}`} className={cx(btn('plain', c.mobile ? 'sm' : 'md'), 'max-sm:h-11 max-sm:flex-1')}>Chart</Link> : null}
        </div>
      </div>
      <Way r={r} />
    </Panel>
  );
}
/** The way so far. On a phone it is wider than the screen: it opens where the patient stands now. */
function Way({ r }: { r: CaseRoomData }) {
  const box = useRef<HTMLDivElement>(null); const stops = caseLine(r); const at = stops.findIndex((s) => s.state === 'here' || s.state === 'late');
  useEffect(() => { const el = box.current; const li = el?.querySelectorAll('li')[at]; if (el && li && el.scrollWidth > el.clientWidth) el.scrollLeft = li.offsetLeft - (el.clientWidth - li.offsetWidth) / 2; }, [at]);
  return <div ref={box} className="relative overflow-x-auto border-t border-line px-3 py-2.5" tabIndex={0} role="group" aria-label="The way of this operation"><PatientLine stops={stops} /></div>;
}
const Stat = ({ label, value, sub }: { label: string; value: React.ReactNode; sub: React.ReactNode }) => <div className="min-w-0"><dt className="text-xs text-slate-600">{label}</dt><dd className="mt-0.5 whitespace-nowrap text-name font-semibold tabular-nums">{value}</dd>{sub ? <dd className="text-xs text-slate-600">{sub}</dd> : null}</div>;
/** "Tomorrow" is a word to translate, "6 Jan" is not. */
function Words({ day, small }: { day: string; small?: boolean }) { const w = dayWord(day); const word = /^(today|tomorrow|yesterday)$/.test(w); return word ? <span>{small ? w : w[0].toUpperCase() + w.slice(1)}</span> : <span data-keep-words>{w}</span>; }
function Until({ due, now }: { due: string; now: number }) { const d = dueOf(due, null, now); return !d ? null : d.tone === 'late' ? <span className="font-semibold text-red-700"><span data-keep-words>{d.time}</span> <span>late</span></span> : <span className={d.tone === 'soon' ? 'font-medium text-amber-800' : ''}><span>{d.word}</span> <span data-keep-words>{d.time}</span></span>; }

/** The head of the list: how many papers are there, and the way to the list that works without a network and prints. */
function Ready({ r, may }: { r: CaseRoomData; may: May }) {
  const n = counts(r);
  return (
    <PanelHead title="What is ready" note={n.total > 0 ? <span className="inline-flex items-center gap-2"><Meter v={(n.ok / n.total) * 100} tone={n.late + n.stuck > 0 ? 'bad' : 'none'} className="hidden w-24 sm:block" /><span><span data-keep-words>{n.ok}</span> <span>of</span> <span data-keep-words>{n.total}</span> <span>papers</span></span></span> : null}>
      {n.total > 0 && may.list ? <Link href={`/cases/${r.case.id}/checklist`} className={cx(btn('quiet'), '-mr-1')} title="Works without a network, and prints"><ClipboardList className="h-4 w-4" aria-hidden /><span>Paper list</span></Link> : null}
    </PanelHead>
  );
}

/** The columns of the list on a computer: mark, part, what we have, papers, who has it and by when, arrow. */
const COLS = 'lg:grid-cols-[1.25rem_8.25rem_minmax(0,1fr)_3rem_11rem_1rem] gap-x-3';
const MARK: Record<LaneState, string> = { done: 'border-brand bg-brand text-white', doing: 'border-amber-500 bg-amber-100 text-amber-800', open: 'border-slate-400 bg-white', stop: 'border-red-600 bg-red-100 text-red-700', later: 'border-dashed border-slate-300 bg-white', na: 'border-slate-300 bg-slate-200' };
const SAID: Record<LaneState, string> = { done: 'Ready', doing: 'Under way', open: 'Open', stop: 'Stopped', later: 'Later', na: 'Not needed' };

function Part({ l, r, now, on, may, me, onToggle, onOpen, onSaved }: { l: Lane; r: CaseRoomData; now: number; on: boolean; may: May; me: { role: string | null }; onToggle: () => void; onOpen: (id: string) => void; onSaved: () => Promise<void> }) {
  return (
    <li id={`part-${l.key}`} className="scroll-mt-20">
      <button type="button" aria-expanded={on} aria-controls={`open-${l.key}`} onClick={onToggle} className={cx('grid w-full grid-cols-[1.25rem_minmax(0,1fr)_auto] items-start px-3 py-2.5 text-left lg:items-center lg:py-2', COLS, on ? 'bg-teal-50/60' : 'hover:bg-slate-50')}>
        <span className={cx('mt-px grid h-5 w-5 place-items-center rounded-full border lg:mt-0', MARK[l.state])}><span className="sr-only">{SAID[l.state]}</span>{l.state === 'done' ? <Check className="h-3 w-3" strokeWidth={3} aria-hidden /> : l.state === 'stop' ? <AlertTriangle className="h-3 w-3" aria-hidden /> : l.state === 'doing' ? <span className="h-1.5 w-1.5 rounded-full bg-amber-600" aria-hidden /> : null}</span>
        <span className="text-grid font-semibold leading-tight"><span>{l.label}</span>{l.mine ? <span className="ml-1.5 inline-block rounded bg-brand px-1 text-tiny font-semibold text-white lg:ml-0 lg:mt-0.5 lg:block lg:w-fit">Your desk</span> : null}</span>
        <span className="col-start-2 row-start-2 min-w-0 text-grid leading-snug lg:col-start-3 lg:row-start-1"><span className={cx('block', l.state === 'stop' ? 'font-medium text-red-700' : l.state === 'done' ? 'text-slate-700' : 'text-slate-900')}><Say bits={l.say} /></span>{l.also ? <span className={cx('block text-xs', l.also.bad ? 'font-medium text-red-700' : 'text-slate-600')}><Say bits={l.also.bits} /></span> : null}
          {l.desk ? <span className="mt-0.5 block text-xs text-slate-600 lg:hidden"><span>{l.desk}</span>{l.due ? <>, <Until due={l.due} now={now} /></> : null}</span> : null}</span>
        <span className="col-start-3 row-start-1 text-right text-xs tabular-nums text-slate-600 lg:col-start-4 lg:text-grid" data-keep-words>{l.papers.length > 0 ? `${l.ok}/${l.papers.length}` : ''}</span>
        <span className="hidden min-w-0 leading-tight lg:block">{l.desk ? <><span className="block truncate text-grid">{l.desk}</span><span className="block truncate text-xs text-slate-600">{l.due ? <Until due={l.due} now={now} /> : null}{l.staff ? <span data-keep-words>{l.due ? ', ' : ''}{plain(l.staff)}</span> : null}</span></> : null}</span>
        <ChevronDown className={cx('col-start-3 row-start-2 h-4 w-4 justify-self-end text-slate-400 transition-transform lg:col-start-6 lg:row-start-1', on && 'rotate-180')} aria-hidden />
      </button>
      {on ? <div id={`open-${l.key}`} className="border-t border-line px-3 py-3 lg:pl-11"><Body l={l} r={r} may={may} me={me} onOpen={onOpen} onSaved={onSaved} /></div> : null}
    </li>
  );
}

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

/** What the rules of the AI layer see in this patient, and what to do about it. */
function Why({ r, onDone }: { r: CaseRoomData; onDone: () => void }) {
  const w = r.row!; const advice = Array.from(new Set(w.reasons.map((x) => x.advice).filter(Boolean))).slice(0, 2) as string[];
  return (
    <section className="rounded-lg border border-ai-200 bg-ai-50 p-3">
      <h2 className="flex items-center gap-1.5 text-head font-semibold text-ai-800"><BrainCircuit className="h-4 w-4" aria-hidden /><span>Why this patient needs us</span><span className="ml-auto"><Risk v={w.risk} wide /></span></h2>
      {w.reasons.length > 0 ? <ul className="mt-1.5 space-y-1 text-grid leading-snug text-slate-800">{w.reasons.slice(0, 5).map((x) => <li key={x.text} className="flex gap-1.5"><span className="mt-[7px] h-1 w-1 shrink-0 rounded-full bg-ai-600" aria-hidden /><span className="min-w-0 flex-1">{singular(x.text)}</span></li>)}</ul> : null}
      {advice.length > 0 ? <div className="mt-2 border-t border-ai-200 pt-2 text-grid leading-snug"><p className="font-semibold">Do this now</p>{advice.map((a) => <p key={a} className="mt-0.5">{a}</p>)}</div> : null}
      {r.ai.length > 0 ? <div className="mt-2.5 space-y-2">{r.ai.map((s) => <PreparedStep key={s.id} s={s} person={r.case.person_id} phone={r.case.mobile} onDone={onDone} />)}</div> : null}
    </section>
  );
}

const DECIDED: Record<string, string> = { thinking: 'still thinking', comparing: 'comparing with another hospital', declined: 'does not want it', date_given: 'agreed to a date' };
function LastTalk({ t }: { t: CaseRoomData['talks'][number] }) {
  return <p className="border-b border-line bg-slate-50 px-3 py-2 text-grid leading-snug"><span className="text-slate-600" data-keep-words>{dayMonth(t.at)}{t.by ? `, ${plain(t.by)}` : ''}</span>{t.decision ? <>: <span className="font-medium">{DECIDED[t.decision] ?? ''}</span></> : null}<span className="block" data-keep-words>“{t.note}”</span></p>;
}

function Facts({ r, may }: { r: CaseRoomData; may: May }) {
  const c = r.case;
  const rows = ([['Doctor', <span key="d" data-keep-words>{plain(c.doctor)}</span>, c.doctor], ['Days in hospital', <span key="s" data-keep-words>{c.stay_days}</span>, c.stay_days], ['Room', <span key="r">{c.room_type}</span>, c.room_type], ['Implant or special items', <span key="i" data-keep-words>{c.special_items}</span>, c.special_items], ['Who pays', <span key="p">{PAYER[c.payer_type ?? '']}</span>, c.payer_type], ['Counsellor', <span key="c" data-keep-words>{plain(c.counsellor)}</span>, c.counsellor],
    ['Advised', <span key="a" data-keep-words>{dayMonth(c.advised_at)}</span>, c.advised_at]] as [string, React.ReactNode, unknown][]).filter(([, , v]) => v !== null && v !== '');
  return <dl className="divide-y divide-line px-3 text-grid">{rows.map(([k, v]) => <div key={k} className="flex justify-between gap-4 py-1.5"><dt className="text-slate-600">{k}</dt><dd className="min-w-0 text-right font-medium">{k === 'Advised' && c.visit_id && may.visit ? <Link href={`/opd/${c.visit_id}`} className="text-teal-800 underline-offset-4 hover:underline">{v}</Link> : v}</dd></div>)}</dl>;
}
