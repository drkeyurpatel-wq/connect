'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState, useTransition } from 'react';
import { BrainCircuit, Check, ChevronRight, FlaskConical, HeartPulse } from 'lucide-react';
import Link from '@/components/shared/Link';
import { dayMonth, dayWord, dueOf } from '@/lib/due';
import { formatRupeesShort } from '@/lib/format';
import { plain, stageLabel, stopOf } from '@/lib/line';
import { nextMoves, summary, type ChartData, type OpenItem, type TestItem } from '@/lib/patient-chart';
import { PreparedStep } from './Prepared';
import { Say } from './Say';
import { useNow } from './live';
import { Side } from './Side';
import { Timeline } from './Timeline';
import { btn, Chip, cx, Panel, PanelHead, type Tone } from './ui';

const TEST: Record<string, [string, Tone]> = { advised: ['Not done yet', 'warn'], ordered: ['To do now', 'none'], taken: ['Report awaited', 'none'], reported: ['Doctor to see', 'warn'], seen: ['Tell the patient', 'warn'], closed: ['Seen by the doctor', 'good'], declined: ['Does not want it', 'bad'], cancelled: ['Cancelled', 'none'] };
const TICK: [string, string][] = [['estimate', 'Cost agreed'], ['insurance', 'Insurance'], ['fitness', 'Fitness'], ['papers', 'Papers and consent'], ['theatre', 'Theatre'], ['room', 'Bed'], ['told', 'Patient told']];
const TICK_WORD: Record<string, [string, Tone]> = { done: ['done', 'good'], doing: ['under way', 'warn'], open: ['open', 'none'], na: ['not needed', 'none'], stop: ['stopped', 'bad'] };

/**
 * The working part of the chart: what the record says, everything that is open with the desk that has it, and the next step itself.
 * Pressing an open thing brings its step up on the right; saving it reads the chart again.
 */
export function ChartNow({ c, at, start, asks, ask }: { c: ChartData; /** When the chart was read. */ at: string; start: string | null; asks: React.ReactNode; ask: React.ReactNode }) {
  const now = useNow(at, 30); const router = useRouter(); const [, go] = useTransition(); const [on, setOn] = useState<string | null>(start ?? c.open.find((o) => o.may && o.mine)?.id ?? c.open.find((o) => o.may)?.id ?? null); const [rev, setRev] = useState(0);
  const saved = () => { setRev((n) => n + 1); window.dispatchEvent(new Event('h1:changed')); go(() => router.refresh()); }; const says = summary(c, now); const moves = nextMoves(c).slice(0, c.ai?.length ? 2 : 3); const k = c.facts.case; const late = c.open.filter((o) => o.late || o.nobody).length;
  // An emergency that was announced just now comes up at once: it goes before everything else that is open.
  const urgent = c.open.find((o) => o.kind === 'emergency' && o.may)?.id ?? null; useEffect(() => { if (urgent && !start) setOn(urgent); }, [urgent, start]);
  // A landmark of the road opens one of these steps by its address.
  useEffect(() => { if (start) { setOn(start); if (window.innerWidth < 1280) document.getElementById('step')?.scrollIntoView({ block: 'start' }); } }, [start]);
  const pick = (id: string) => { setOn(id); if (window.innerWidth < 1280) requestAnimationFrame(() => document.getElementById('step')?.scrollIntoView({ behavior: 'smooth', block: 'start' })); };
  return (
    <div className="mt-3 grid grid-cols-1 items-start gap-3 xl:grid-cols-[minmax(0,1fr)_348px]">
      <div className="space-y-3 xl:col-start-2 xl:row-span-2 xl:row-start-1">
        <section className="rounded-lg border border-ai-200 bg-ai-50 p-3">
          <h2 className="flex items-center gap-1.5 text-head font-semibold text-ai-800"><BrainCircuit className="h-4 w-4" aria-hidden /><span>Summary</span></h2>
          <ul className="mt-1.5 space-y-1 text-grid leading-snug">{says.map((s, i) => <li key={i} className="flex gap-1.5"><span className={cx('mt-[7px] h-1 w-1 shrink-0 rounded-full', s.strong ? 'bg-red-600' : 'bg-ai-600')} aria-hidden /><span className={cx('min-w-0', s.strong && 'font-semibold')}><Say bits={s.bits} /></span></li>)}</ul>
          {c.ai && c.ai.length > 0 ? <div className="mt-2.5 space-y-2">{c.ai.map((s) => <PreparedStep key={s.id} s={s} person={c.person.id} phone={c.facts.phones?.[0] ?? c.person.mobile} onDone={saved} />)}</div> : null}
          {moves.length > 0 ? <ol className="mt-2.5 space-y-1.5 border-t border-ai-200 pt-2.5">{moves.map((m, i) => <li key={m.text}><button type="button" onClick={() => pick(m.id)} className="flex w-full items-center gap-2 rounded-md border border-ai-200 bg-white px-2 py-1.5 text-left text-grid leading-snug hover:border-ai-600"><span className="grid h-5 w-5 shrink-0 place-items-center rounded-full bg-ai-700 text-tiny font-semibold text-white">{i + 1}</span><span className="min-w-0 flex-1">{m.text}</span><ChevronRight className="h-3.5 w-3.5 shrink-0 text-ai-700" aria-hidden /></button></li>)}</ol> : null}
        </section>
        <div id="step" className="scroll-mt-20">{on ? <Side key={on} id={on} rev={rev} row={null} run={false} bare onClose={() => setOn(null)} onSaved={() => saved()} onSkip={() => setOn(null)} onOpen={(x) => setOn(x)} /> : null}</div>
      </div>

      <div className="min-w-0 space-y-3 xl:col-start-1 xl:row-start-1">
        <Panel><PanelHead title="Open now" note={c.open.length > 0 ? <><span data-keep-words>{c.open.length}</span>{late > 0 ? <>, <span className="font-medium text-red-700"><span data-keep-words>{late}</span> <span>late</span></span></> : null}</> : null} />
          {c.open.length === 0 ? <p className="px-3 py-6 text-center text-grid text-slate-600">Nothing needs doing for this patient now.</p> : <ul className="divide-y divide-line">{c.open.map((o) => <Open key={o.id} o={o} now={now} on={on === o.id} onPick={() => pick(o.id)} money={c.money} />)}</ul>}
          {ask ? <div className="border-t border-line px-3 py-2">{ask}</div> : null}
        </Panel>
        {k?.open || (c.tests && c.tests.length > 0) ? <div className={cx('grid gap-3', k?.open && c.tests && c.tests.length > 0 && 'lg:grid-cols-2')}>
          {k?.open ? <Panel><PanelHead title="Ready for the operation" icon={HeartPulse} note={<span data-keep-words>{TICK.filter(([x]) => ['done', 'na'].includes(k.ticks?.[x] ?? '')).length} / {TICK.length}</span>} />
            <ul className={cx('text-grid', c.tests && c.tests.length > 0 ? 'divide-y divide-line' : 'grid sm:grid-cols-2')}>{TICK.map(([x, l]) => { const [w, t] = TICK_WORD[k.ticks?.[x] ?? 'open']; return <li key={x} className="flex items-center gap-2 px-3 py-1.5"><span className={cx('grid h-4 w-4 shrink-0 place-items-center rounded-full border', t === 'good' ? 'border-brand bg-brand text-white' : t === 'warn' ? 'border-amber-500 bg-amber-100' : t === 'bad' ? 'border-red-600 bg-red-100' : 'border-slate-300')} aria-hidden>{t === 'good' ? <Check className="h-3 w-3" strokeWidth={3} /> : null}</span><span className="font-medium">{l}</span><span className={cx('ml-auto text-xs', t === 'bad' ? 'font-semibold text-red-700' : 'text-slate-600')}>{x === 'estimate' && k.amount ? <span data-keep-words>{formatRupeesShort(k.amount)}, </span> : null}<span>{w}</span></span></li>; })}
              <li className="px-3 py-1.5 sm:col-span-2"><Link href={`/cases/${k.id}`} className={cx(btn('quiet'), '-ml-2.5')}><span>Cost, papers and dates</span>{k.papers ? <span className="font-normal text-slate-600" data-keep-words>{k.papers.ok} / {k.papers.total}</span> : null}</Link></li></ul></Panel> : null}
          {c.tests && c.tests.length > 0 ? <Tests rows={c.tests} open={new Set(c.open.filter((o) => o.may).map((o) => o.id))} onPick={pick} /> : null}
        </div> : null}
        {asks}
        <Panel><PanelHead title="What happened" /><Timeline log={c.log} all={`/people/${c.person.id}?tab=history`} /></Panel>
      </div>
    </div>
  );
}

function Open({ o, now, on, onPick, money }: { o: OpenItem; now: number; on: boolean; onPick: () => void; money: boolean }) {
  const due = dueOf(o.due, null, now); const red = o.late || o.nobody;
  return (
    <li><button type="button" disabled={!o.may} aria-pressed={on} onClick={onPick} className={cx('flex w-full items-center gap-3 px-3 py-2 text-left', on ? 'bg-teal-50 shadow-[inset_3px_0_0_#0f766e]' : 'enabled:hover:bg-slate-50')}>
      <span className={cx('h-9 w-1 shrink-0 rounded-full', red ? 'bg-red-600' : due?.tone === 'soon' ? 'bg-amber-500' : 'bg-slate-300')} aria-hidden />
      <span className="min-w-0 flex-1"><span className="flex items-baseline gap-2 text-grid"><span className="shrink-0 font-semibold">{o.kind === 'emergency' ? 'Emergency' : stopOf(o.stop)?.label}</span><span className="min-w-0 truncate">{plain(o.what)}</span></span><span className="block truncate text-xs text-slate-600"><span>{stageLabel(o.stop, o.stage)}</span>{o.plan_on ? <span data-keep-words>, {dayWord(o.plan_on)}</span> : null}{o.doctor ? <span data-keep-words>, {plain(o.doctor)}</span> : null}{money && o.value ? <span data-keep-words>, {formatRupeesShort(o.value)}</span> : null}</span></span>
      <span className="hidden w-[9.5rem] shrink-0 text-xs leading-snug sm:block">{o.nobody ? <span className="font-semibold text-red-700">No desk has this</span> : <><span className="block truncate font-medium">{o.desk ?? 'Not due yet'}</span>{o.staff ? <span className="block truncate text-slate-500" data-keep-words>{plain(o.staff)}</span> : null}</>}</span>
      <span className={cx('w-[5.5rem] shrink-0 text-right text-xs', due?.tone === 'late' ? 'font-semibold text-red-700' : due?.tone === 'soon' ? 'font-medium text-amber-800' : 'text-slate-600')}>{due ? due.tone === 'late' ? <><span data-keep-words>{due.time}</span> <span>late</span></> : <><span>{due.word}</span> <span data-keep-words>{due.time}</span></> : red ? <span className="font-semibold text-red-700">Late</span> : null}</span>
      {o.may ? <ChevronRight className="h-4 w-4 shrink-0 text-slate-400" aria-hidden /> : <span className="w-4 shrink-0" />}
    </button></li>
  );
}

function Tests({ rows, open, onPick }: { rows: TestItem[]; open: Set<string>; onPick: (id: string) => void }) {
  const [more, setMore] = useState(false); const shown = more ? rows : rows.slice(0, 7);
  return (
    <Panel><PanelHead title="Tests" icon={FlaskConical} note={<><span data-keep-words>{rows.filter((t) => t.done).length} / {rows.length}</span> <span>done</span></>} />
      <ul className="divide-y divide-line text-grid">{shown.map((t) => {
        const [w, tone] = TEST[t.status] ?? ['Open', 'none']; const bad = t.critical && t.status === 'reported'; const id = `order:${t.id}`;
        const body = <><span className="min-w-0 flex-1 truncate font-medium" data-keep-words>{t.name}</span><span className="shrink-0 text-xs text-slate-500" data-keep-words>{dayMonth(t.done ?? t.advised)}</span><Chip tone={bad ? 'bad' : tone}><span>{bad ? 'Critical' : w}</span></Chip></>;
        return <li key={t.id}>{open.has(id) ? <button type="button" onClick={() => onPick(id)} className="flex w-full items-center gap-2 px-3 py-1.5 text-left hover:bg-slate-50">{body}</button> : <div className="flex items-center gap-2 px-3 py-1.5">{body}</div>}</li>;
      })}
        {rows.length > shown.length ? <li><button type="button" onClick={() => setMore(true)} className="w-full px-3 py-2 text-left font-medium text-teal-800"><span>Show more</span> <span data-keep-words>({rows.length - shown.length})</span></button></li> : null}</ul></Panel>
  );
}
