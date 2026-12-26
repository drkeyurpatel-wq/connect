'use client';

import { useEffect, useRef } from 'react';
import { AlertTriangle, ArrowRight, BrainCircuit, Check, ChevronDown, ChevronLeft, Minus, Phone } from 'lucide-react';
import Link from '@/components/shared/Link';
import { phoneText } from '@/lib/answers';
import type { Step } from '@/lib/ai';
import { dayWord, dueOf } from '@/lib/due';
import { plain, sexAge, singular, type Here } from '@/lib/line';
import { shortTitle } from '@/lib/task-title';
import type { Bit, LineStop, Reason } from '@/lib/patient-chart';
import { HereChip } from './Here';
import { PatientLine } from './Line';
import { PreparedStep } from './Prepared';
import { Say } from './Say';
import { btn, Chip, cx, Face, Panel, Risk } from './ui';

/**
 * The parts of a page about one thing of one patient: an operation, a stay, a request to an insurer, an enquiry. All of them have the same head
 * (who, what for, the four facts that matter, the way so far), a list of parts that open in place, and the next step beside it.
 */
export type RoomPerson = { id: string; name: string; h1: string | null; age: number | null; sex: string | null; language: string | null; mobile: string | null; practice?: boolean };
/** done: nothing is left. doing: a part is there. later: it starts another day. na: not needed. none: nothing to do. */
export type PartState = 'done' | 'doing' | 'open' | 'stop' | 'later' | 'na' | 'none';
export type PartRow = { key: string; label: string; state: PartState; say: Bit[]; also: { bits: Bit[]; bad?: boolean } | null; count: string | null; desk: string | null; staff: string | null; due: string | null; mine: boolean };
const LANG: Record<string, string> = { gu: 'Speaks Gujarati', hi: 'Speaks Hindi', en: 'Speaks English' };

export function RoomBack({ href, label, stale }: { href: string; label: string; stale?: boolean }) {
  return <p className="mb-1.5 flex items-center gap-3"><Link href={href} className="inline-flex min-h-11 items-center gap-1 text-grid font-medium text-teal-800 underline-offset-4 hover:underline xl:min-h-8"><ChevronLeft className="h-4 w-4" aria-hidden /><span>{label}</span></Link>{stale ? <span role="status" className="ml-auto text-xs font-medium text-amber-800">No connection. This may be old.</span> : null}</p>;
}

/** Who, what for, and the facts that matter, with the way so far under it. */
export function RoomHead({ who, what, under, chips, here, chart, stats, line, lineLabel, quiet }: { who: RoomPerson; what: React.ReactNode; /** Doctor, speciality, where the patient lives. */ under: (string | null | undefined)[]; chips?: React.ReactNode; here?: Here | null; chart: boolean; stats: React.ReactNode; line?: LineStop[]; lineLabel?: string; /** On a phone something else is the first thing to press: the name still leads to the chart. */ quiet?: boolean }) {
  return (
    <Panel>
      <div className="flex flex-wrap items-start gap-x-6 gap-y-3 p-3 xl:flex-nowrap">
        <div className="flex min-w-0 flex-1 basis-80 items-start gap-3 xl:min-w-[17rem]">
          <Face name={who.name} size="lg" />
          <div className="min-w-0"><h1 className="flex flex-wrap items-baseline gap-x-2 text-lg font-semibold leading-tight">{chart ? <Link href={`/people/${who.id}`} className="underline-offset-4 hover:underline" data-keep-words>{who.name}</Link> : <span data-keep-words>{who.name}</span>}<span className="text-grid font-normal text-slate-600" data-keep-words>{[sexAge(who.age, who.sex), who.h1].filter(Boolean).join(', ')}</span></h1>
            <p className="mt-0.5 text-head font-semibold">{what}</p>
            <p className="text-grid text-slate-600"><span data-keep-words>{under.filter(Boolean).join(', ')}</span>{who.language && LANG[who.language] ? <>{under.some(Boolean) ? ', ' : null}<span>{LANG[who.language]}</span></> : null}</p>
            <p className="mt-1 flex flex-wrap gap-1.5 empty:hidden">{chips}{here ? <HereChip h={here} /> : null}{who.practice ? <Chip><span>Practice</span></Chip> : null}</p></div>
        </div>
        <dl className="grid flex-auto grid-cols-2 gap-x-6 gap-y-3 sm:flex sm:min-w-0 sm:max-w-full sm:flex-none sm:shrink sm:gap-x-0 sm:divide-x sm:divide-line [&>div]:sm:px-4 [&>div:first-child]:sm:pl-0 [&>div:last-child]:sm:pr-0">{stats}</dl>
        {who.mobile || chart ? <div className={cx('flex w-full shrink-0 gap-2 sm:w-auto sm:flex-col', quiet && 'max-sm:hidden')}>
          {who.mobile ? <a href={`tel:${who.mobile}`} className={cx(btn('plain', 'md'), 'max-sm:flex-1')}><Phone className="h-4 w-4" aria-hidden /><span className="tabular-nums" data-keep-words>{phoneText(who.mobile)}</span></a> : null}
          {chart ? <Link href={`/people/${who.id}`} className={cx(btn('plain', who.mobile ? 'sm' : 'md'), 'max-sm:h-11 max-sm:flex-1')}>Chart</Link> : null}
        </div> : null}
      </div>
      {line && line.length > 1 ? <Way stops={line} label={lineLabel ?? 'The way so far'} /> : null}
    </Panel>
  );
}
/** The way so far. On a phone it is wider than the screen: it opens where the patient stands now. */
function Way({ stops, label }: { stops: LineStop[]; label: string }) {
  const box = useRef<HTMLDivElement>(null); const at = stops.findIndex((s) => s.state === 'here' || s.state === 'late');
  useEffect(() => { const el = box.current; const li = el?.querySelectorAll('li')[at]; if (el && li && el.scrollWidth > el.clientWidth) el.scrollLeft = li.offsetLeft - (el.clientWidth - li.offsetWidth) / 2; }, [at]);
  return <div ref={box} className="relative overflow-x-auto border-t border-line px-3 py-2.5" tabIndex={0} role="group" aria-label={label}><PatientLine stops={stops} /></div>;
}
export const Stat = ({ label, value, sub }: { label: string; value: React.ReactNode; sub?: React.ReactNode }) => <div className="min-w-0"><dt className="text-xs text-slate-600">{label}</dt><dd className="mt-0.5 truncate text-name font-semibold tabular-nums">{value}</dd>{sub ? <dd className="truncate text-xs text-slate-600">{sub}</dd> : null}</div>;
/** "Tomorrow" is a word to translate, "6 Jan" is not. */
export function DayWords({ day, small }: { day: string; small?: boolean }) { const w = dayWord(day); const word = /^(today|tomorrow|yesterday)$/.test(w); return word ? <span>{small ? w : w[0].toUpperCase() + w.slice(1)}</span> : <span data-keep-words>{w}</span>; }
export function Until({ due, now }: { due: string; now: number }) { const d = dueOf(due, null, now); return !d ? null : d.tone === 'late' ? <span className="font-semibold text-red-700"><span data-keep-words>{d.time}</span> <span>late</span></span> : <span className={d.tone === 'soon' ? 'font-medium text-amber-800' : ''}><span>{d.word}</span> <span data-keep-words>{d.time}</span></span>; }

/** The columns of the list on a computer: mark, part, what we have, how many are done, who has it and by when, arrow. */
const COLS = 'lg:grid-cols-[1.25rem_8.25rem_minmax(0,1fr)_3rem_11rem_1rem] gap-x-3';
const MARK: Record<PartState, string> = { done: 'border-brand bg-brand text-white', doing: 'border-amber-500 bg-amber-100 text-amber-800', open: 'border-slate-400 bg-white', stop: 'border-red-600 bg-red-100 text-red-700', later: 'border-dashed border-slate-300 bg-white', na: 'border-slate-300 bg-slate-200', none: 'border-slate-200 bg-slate-100 text-slate-400' };
const SAID: Record<PartState, string> = { done: 'Ready', doing: 'Under way', open: 'Open', stop: 'Stopped', later: 'Later', na: 'Not needed', none: 'Nothing open' };
export const PartHead = ({ what = 'What we have', count = 'Papers' }: { what?: string; count?: string }) => <div className={cx('hidden border-b border-line bg-slate-50 px-3 py-1 text-tiny font-medium text-slate-600 lg:grid', COLS)} aria-hidden><span /><span>Part</span><span>{what}</span><span className="text-right">{count}</span><span>Who has it, by when</span><span /></div>;

/** One part of the page: what it is, what we have, who has the rest and by when. It opens in place. */
export function RoomPart({ l, now, on, onToggle, children }: { l: PartRow; now: number; on: boolean; onToggle: () => void; children: React.ReactNode }) {
  return (
    <li id={`part-${l.key}`} className="scroll-mt-20">
      <button type="button" aria-expanded={on} aria-controls={`open-${l.key}`} onClick={onToggle} className={cx('grid w-full grid-cols-[1.25rem_minmax(0,1fr)_auto] items-start px-3 py-2.5 text-left lg:items-center lg:py-2', COLS, on ? 'bg-teal-50/60' : 'hover:bg-slate-50')}>
        <span className={cx('mt-px grid h-5 w-5 place-items-center rounded-full border lg:mt-0', MARK[l.state])}><span className="sr-only">{SAID[l.state]}</span>{l.state === 'done' ? <Check className="h-3 w-3" strokeWidth={3} aria-hidden /> : l.state === 'stop' ? <AlertTriangle className="h-3 w-3" aria-hidden /> : l.state === 'doing' ? <span className="h-1.5 w-1.5 rounded-full bg-amber-600" aria-hidden /> : l.state === 'none' ? <Minus className="h-3 w-3" aria-hidden /> : null}</span>
        <span className="text-grid font-semibold leading-tight"><span>{l.label}</span>{l.mine ? <span className="ml-1.5 inline-block rounded bg-brand px-1 text-tiny font-semibold text-white lg:ml-0 lg:mt-0.5 lg:block lg:w-fit">Your desk</span> : null}</span>
        <span className="col-start-2 row-start-2 min-w-0 text-grid leading-snug lg:col-start-3 lg:row-start-1"><span className={cx('block', l.state === 'stop' ? 'font-medium text-red-700' : l.state === 'done' ? 'text-slate-700' : l.state === 'none' ? 'text-slate-600' : 'text-slate-900')}><Say bits={l.say} /></span>{l.also ? <span className={cx('block text-xs', l.also.bad ? 'font-medium text-red-700' : 'text-slate-600')}><Say bits={l.also.bits} /></span> : null}
          {l.desk ? <span className="mt-0.5 block text-xs text-slate-600 lg:hidden"><span>{l.desk}</span>{l.due ? <>, <Until due={l.due} now={now} /></> : null}</span> : null}</span>
        <span className="col-start-3 row-start-1 text-right text-xs tabular-nums text-slate-600 lg:col-start-4 lg:text-grid" data-keep-words>{l.count ?? ''}</span>
        <span className="hidden min-w-0 leading-tight lg:block">{l.desk ? <><span className="block truncate text-grid">{l.desk}</span><span className="block truncate text-xs text-slate-600">{l.due ? <Until due={l.due} now={now} /> : null}{l.staff ? <span data-keep-words>{l.due ? ', ' : ''}{plain(l.staff)}</span> : null}</span></> : null}</span>
        <ChevronDown className={cx('col-start-3 row-start-2 h-4 w-4 justify-self-end text-slate-400 transition-transform lg:col-start-6 lg:row-start-1', on && 'rotate-180')} aria-hidden />
      </button>
      {on ? <div id={`open-${l.key}`} className="border-t border-line px-3 py-3 lg:pl-11">{children}</div> : null}
    </li>
  );
}
/** Opens a part and brings it into view. */
export const showPart = (key: string) => requestAnimationFrame(() => document.getElementById(`part-${key}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' }));

/** The next step of this desk, when it is done in a part of the page itself. */
export function StepHere({ t, now, label, onGo, children }: { t: { name: string; desk: string; staff: string | null; due_at: string | null }; now: number; label: string; onGo: () => void; /** The step itself, where one tap is enough. */ children?: React.ReactNode }) {
  return <Panel className="p-3 text-grid"><p className="font-semibold">Next step</p><p>{shortTitle(plain(t.name))}</p><p className="text-xs text-slate-600"><span>{t.desk}</span>{t.staff ? <span data-keep-words>, {plain(t.staff)}</span> : null}{t.due_at ? <>, <Until due={t.due_at} now={now} /></> : null}</p>{children ? <div className="mt-2">{children}</div> : <button type="button" onClick={onGo} className={cx(btn('main', 'md'), 'mt-2 w-full')}><span>{label}</span><ArrowRight className="h-4 w-4" aria-hidden /></button>}</Panel>;
}
/** Nothing for the reader's desk: who has the next part. */
export function NothingHere({ mine, next, now }: { mine: string | null; next: PartRow | undefined; now: number }) {
  return (
    <Panel className="px-3 py-2.5 text-grid"><p className="flex items-center gap-2 font-semibold"><span className="grid h-5 w-5 shrink-0 place-items-center rounded-full bg-brand text-white" aria-hidden><Check className="h-3 w-3" strokeWidth={3} /></span><span>{mine ?? 'Nothing for your desk now'}</span></p>
      {next ? <p className="mt-1 text-slate-600"><span>Next</span>: <span className="font-medium text-slate-900">{next.label}</span>, <span>{next.desk}</span>{next.staff ? <span data-keep-words>, {plain(next.staff)}</span> : null}{next.due ? <>, <Until due={next.due} now={now} /></> : null}</p> : null}</Panel>
  );
}

/** What the rules of the AI layer see in this patient, and what to do about it. */
export function WhyBox({ risk, reasons, steps, person, phone, onDone }: { risk: number; reasons: Reason[]; steps: Step[]; person: string; phone: string | null; onDone: () => void }) {
  const advice = Array.from(new Set(reasons.map((x) => x.advice).filter(Boolean))).slice(0, 2) as string[];
  return (
    <section className="rounded-lg border border-ai-200 bg-ai-50 p-3">
      <h2 className="flex items-center gap-1.5 text-head font-semibold text-ai-800"><BrainCircuit className="h-4 w-4" aria-hidden /><span>Why this patient needs us</span><span className="ml-auto"><Risk v={risk} wide /></span></h2>
      {reasons.length > 0 ? <ul className="mt-1.5 space-y-1 text-grid leading-snug text-slate-800">{reasons.slice(0, 5).map((x) => <li key={x.text} className="flex gap-1.5"><span className="mt-[7px] h-1 w-1 shrink-0 rounded-full bg-ai-600" aria-hidden /><span className="min-w-0 flex-1">{singular(x.text)}</span></li>)}</ul> : null}
      {advice.length > 0 ? <div className="mt-2 border-t border-ai-200 pt-2 text-grid leading-snug"><p className="font-semibold">Do this now</p>{advice.map((a) => <p key={a} className="mt-0.5">{a}</p>)}</div> : null}
      {steps.length > 0 ? <div className="mt-2.5 space-y-2">{steps.map((s) => <PreparedStep key={s.id} s={s} person={person} phone={phone} onDone={onDone} />)}</div> : null}
    </section>
  );
}

/** Facts in two columns: label and value. Empty ones are left out. */
export function RoomFacts({ rows }: { rows: [string, React.ReactNode, unknown?][] }) {
  return <dl className="divide-y divide-line px-3 text-grid">{rows.filter(([, v, has]) => (has === undefined ? v : has) !== null && (has === undefined ? v : has) !== '' && (has === undefined ? v : has) !== undefined).map(([k, v]) => <div key={k} className="flex justify-between gap-4 py-1.5"><dt className="text-slate-600">{k}</dt><dd className="min-w-0 text-right font-medium">{v}</dd></div>)}</dl>;
}
