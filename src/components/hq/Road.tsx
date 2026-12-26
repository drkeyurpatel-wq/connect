'use client';

import { useState } from 'react';
import { ChevronDown, ChevronRight, X } from 'lucide-react';
import Link from '@/components/shared/Link';
import { clock, dayMonth, dueOf } from '@/lib/due';
import { plain, stageLabel } from '@/lib/line';
import type { Bit, LineStop, LogItem } from '@/lib/patient-chart';
import type { Mark } from '@/lib/road';
import { MiniLine, PatientLine } from './Line';
import { Say } from './Say';
import { LogText, lookOf } from './Timeline';
import { cx, Panel } from './ui';

const HUE: Record<LineStop['state'], string> = { done: 'border-brand bg-brand', here: 'border-brand bg-white ring-2 ring-teal-100', late: 'border-red-600 bg-red-600', next: 'border-slate-300 bg-white', skip: 'border-slate-300 bg-slate-200' };

/**
 * The patient's road across the top of the chart. The line alone says how far the patient has come and where it took long; a tap on a landmark opens
 * its headline, the few facts that matter and what happened there, and nothing else.
 */
export function Road({ person, line, marks, now }: { person: string; line: LineStop[]; marks: Partial<Record<string, Mark>>; /** When the chart was read. */ now: string }) {
  const [on, setOn] = useState<string | null>(null); const [all, setAll] = useState(false); const pick = (k: string) => setOn((x) => (x === k ? null : k)); const can = (k: string) => Boolean(marks[k]); const s = line.find((x) => x.key === on); const m = on ? marks[on] : undefined;
  // On a phone the line shows one stop: the furthest one where something is open, or else the last one that is done.
  const furthest = (ok: (x: LineStop) => boolean) => line.reduce((r, x, i) => (ok(x) ? i : r), -1); const open = furthest((x) => x.state === 'late' || x.state === 'here'); const at = open >= 0 ? open : Math.max(0, furthest((x) => x.state === 'done')); const here = line[at];
  return (
    <Panel>
      <div className="hidden overflow-x-auto px-2 pb-1.5 pt-2 sm:block"><PatientLine stops={line} on={on ?? undefined} onPick={pick} can={can} /></div>
      <button type="button" aria-expanded={all} aria-controls="road-all" onClick={() => setAll((v) => !v)} className="flex min-h-12 w-full items-center gap-3 px-3 py-2.5 text-left sm:hidden"><MiniLine at={at} of={line.length} tone={here?.state === 'late' ? 'bad' : 'none'} label={here?.label ?? ''} />{here?.sub ? <span className="ml-auto text-xs text-slate-600">{here.sub}</span> : null}<ChevronDown className={cx('h-4 w-4 shrink-0 text-slate-500', !here?.sub && 'ml-auto', all && 'rotate-180')} aria-hidden /><span className="sr-only">The whole journey</span></button>
      {all ? <ol id="road-all" className="border-t border-line sm:hidden">{line.filter((x) => x.state !== 'skip' || can(x.key)).map((x) => (
        <li key={x.key} className="border-b border-line last:border-b-0">
          <button type="button" disabled={!can(x.key)} aria-expanded={on === x.key} onClick={() => pick(x.key)} className={cx('flex min-h-12 w-full items-center gap-3 px-3 text-left text-head', on === x.key && 'bg-teal-50')}><span className={cx('h-3 w-3 shrink-0 rounded-full border-2', HUE[x.state])} aria-hidden /><span className={cx('min-w-0 flex-1', x.state === 'next' ? 'text-slate-500' : 'font-medium', x.state === 'late' && 'text-red-700')}>{x.label}</span><span className={cx('text-xs', x.state === 'late' ? 'font-medium text-red-700' : 'text-slate-600')}>{x.sub}</span>{can(x.key) ? <ChevronDown className={cx('h-4 w-4 shrink-0 text-slate-400', on === x.key && 'rotate-180')} aria-hidden /> : <span className="w-4" />}</button>
          {on === x.key && m ? <Inside person={person} m={m} now={now} /> : null}
        </li>))}</ol> : null}
      {m && s ? <section id="landmark" aria-label={s.label} className="hidden border-t border-line sm:block"><Inside person={person} m={m} now={now} label={s.label} onClose={() => setOn(null)} /></section> : null}
    </Panel>
  );
}

/** A sentence somebody wrote gets the whole width. */
const long = (v: Bit[]) => v.reduce((n, b) => n + (typeof b === 'string' ? b.length : b.d.length), 0) > 30;
function Inside({ person, m, now, label, onClose }: { person: string; m: Mark; now: string; label?: string; onClose?: () => void }) {
  const [more, setMore] = useState(false); const t = Date.parse(now); const rows = more ? m.log : m.log.slice(0, 5);
  return (
    <div className="relative grid gap-x-8 gap-y-3 px-3 py-3 lg:grid-cols-2">
      <div className="min-w-0">
        {label ? <p className="text-xs font-medium text-slate-600">{label}</p> : null}
        {m.head.length > 0 ? <p className="text-name font-semibold leading-snug"><Say bits={m.head} /></p> : null}
        {m.facts.length > 0 ? <dl className="mt-1.5 grid grid-cols-2 gap-x-6 gap-y-1.5 text-grid">{m.facts.map(([k, v]) => <div key={k} className={cx('min-w-0', long(v) && 'col-span-2')}><dt className="text-xs text-slate-600">{k}</dt><dd className="break-words font-medium leading-snug"><Say bits={v} /></dd></div>)}</dl> : null}
        {m.open.length > 0 ? <ul className="mt-2.5 space-y-1.5">{m.open.slice(0, 4).map((o) => { const due = dueOf(o.due, null, t); const late = o.late || o.nobody; const words = <><span className={cx('h-2 w-2 shrink-0 rounded-full', late ? 'bg-red-600' : 'bg-brand')} aria-hidden /><span className="min-w-0 flex-1 truncate"><span className="font-medium">{stageLabel(o.stop, o.stage)}</span>{o.desk ? <span className="text-slate-600">, <span>{o.desk}</span></span> : null}</span>{late ? <span className="shrink-0 text-xs font-medium text-red-700">{o.nobody ? <span>Nobody has it</span> : <><span data-keep-words>{due?.time}</span> <span>late</span></>}</span> : due ? <span className="shrink-0 text-xs text-slate-600" data-keep-words>{due.time}</span> : null}</>;
          return <li key={o.id}>{o.may ? <Link href={`/people/${person}?open=${encodeURIComponent(o.id)}`} scroll={false} className="flex min-h-11 items-center gap-2 rounded-md border border-line px-2.5 text-grid hover:border-brand lg:min-h-9">{words}<ChevronRight className="h-4 w-4 shrink-0 text-slate-400" aria-hidden /></Link> : <span className="flex min-h-9 items-center gap-2 rounded-md bg-slate-50 px-2.5 text-grid">{words}</span>}</li>; })}</ul> : null}
      </div>
      <div className="min-w-0 lg:pr-8">
        {rows.length > 0 ? <ol className="space-y-1.5">{rows.map((l, i) => <Step key={`${l.at}${l.kind}${i}`} l={l} />)}</ol> : <p className="text-grid text-slate-600">Nothing else is written down here.</p>}
        {m.log.length > rows.length ? <button type="button" onClick={() => setMore(true)} className="mt-1.5 inline-flex min-h-9 items-center text-grid font-medium text-teal-800 underline-offset-4 hover:underline"><span>Show more</span>&nbsp;<span data-keep-words>({m.log.length - rows.length})</span></button> : null}
      </div>
      {onClose ? <button type="button" onClick={onClose} className="absolute right-1.5 top-1.5 grid h-8 w-8 place-items-center rounded-md text-slate-500 hover:bg-slate-100"><X className="h-4 w-4" aria-hidden /><span className="sr-only">Close</span></button> : null}
    </div>
  );
}
function Step({ l }: { l: LogItem }) {
  const k = lookOf(l.kind); const time = clock(l.at) === '12:00 am' ? null : clock(l.at);
  const body = <><span className={cx('mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full', l.tone === 'bad' ? 'bg-red-100 text-red-700' : l.tone === 'warn' ? 'bg-amber-100 text-amber-800' : 'bg-slate-100 text-slate-600')}><k.icon className="h-3 w-3" aria-hidden /></span><span className="min-w-0 flex-1 text-grid leading-snug"><LogText l={l} /><span className="block text-xs text-slate-600" data-keep-words>{[dayMonth(l.at), time, plain(l.by)].filter(Boolean).join(', ')}</span></span></>;
  return <li>{l.href ? <Link href={l.href} className="-mx-1.5 flex items-start gap-2.5 rounded-md px-1.5 py-0.5 hover:bg-slate-50">{body}</Link> : <span className="flex items-start gap-2.5 py-0.5">{body}</span>}</li>;
}
