'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, Check, ChevronRight, Minus, MoreHorizontal } from 'lucide-react';
import Link from '@/components/shared/Link';
import { tickPaper } from '@/app/(staff)/queue-actions';
import { dueOf } from '@/lib/due';
import { placeOf, type PapersPage } from '@/lib/papers';
import { WorkTitle } from './Grid';
import { AskInsurer, KeepBed } from './InsuranceStep';
import { Do, field, Go } from './step-parts';
import { btn, Chip, cx } from './ui';

/** One thing this desk has to do for the patient. A paper is ticked here; any other step opens in the panel. */
export type MyStep = { id: string; code: string; title: string; due: string | null; staff: string | null; subject_type: string | null; subject_id: string | null; paper: { id: string; name: string; status: string; note: string | null; auto: string | null } | null };
/** What was ticked while this patient is open. It is kept by the panel, so the list may move without losing it. */
export type Memory = { ticks: Record<string, Ticked>; seen: Map<string, MyStep> };
export const freshMemory = (): Memory => ({ ticks: {}, seen: new Map() });
export type PaperPlaces = Pick<PapersPage, 'can' | 'places'> & { case: { id: string }; /** Who gives anaesthesia here, for the theatre desk. */ team?: string[] | null };
export type Ticked = 'done' | 'waived' | 'pending' | 'blocked';
/** Steps behind a paper that can be done in the panel itself, instead of on another page. */
const inside = (auto: string | null, x?: PaperPlaces): 'ask' | 'insurance' | 'bed' | 'call' | 'implant' | 'team' | null => (!x ? null : (auto === 'PAYER_KNOWN' || auto === 'APPROVAL_ASKED' || auto === 'APPROVAL_RECEIVED') && x.can.insure ? (x.places.insurance ? 'insurance' : 'ask') : auto === 'BED_HELD' && x.can.bed ? 'bed' : auto === 'PATIENT_TOLD' && x.places.call && (x.can.case || x.can.admit) ? 'call' : auto === 'IMPLANT_READY' && x.places.theatre && x.can.theatre ? 'implant' : auto === 'THEATRE_TEAM' && x.places.theatre && x.can.theatre ? 'team' : null);

/**
 * Everything the desk still has to do for this patient, in one list. Papers are ticked in place and stay visible with a way back, so that
 * five papers are five taps. A paper that ticks itself says what ticks it and opens that step.
 */
export function DeskSteps({ steps: all, places, lead, request, memory, papers: withPapers = true, onOpen, onSaved }: { /** The page of an operation shows the papers itself. */ papers?: boolean; /** The request to the insurer that stands in the panel already. */ request?: string | null; steps: MyStep[]; places?: PaperPlaces; /** The step shown above this list, when there is one. */ lead: string | null; memory: Memory; onOpen: (id: string) => void; onSaved: (task: string) => void }) {
  const steps = useMemo(() => (withPapers ? all : all.filter((s) => !s.paper)), [all, withPapers]); const [, again] = useState(0); const at = useRef(places); if (places) at.current = places;
  // Papers keep their place while the patient is open: a ticked one stays with a way back, one that the app or a colleague ticked meanwhile shows as done.
  const open = useMemo(() => { for (const s of steps) if (s.paper) memory.seen.set(s.id, s); return new Set(steps.map((s) => s.id)); }, [steps, memory]);
  const papers = Array.from(memory.seen.values()); const others = steps.filter((s) => !s.paper && s.id !== lead);
  const stateOf = (s: MyStep): Ticked | 'open' | 'auto' => { const t = memory.ticks[s.id]; return t && t !== 'pending' ? t : t === 'pending' || open.has(s.id) ? 'open' : 'auto'; };
  // Three papers hang on the same request to the insurer: only the first of them offers to start it.
  const asks = papers.find((s) => ['open', 'blocked'].includes(stateOf(s)) && inside(s.paper?.auto ?? null, at.current) === 'ask')?.id;
  const total = papers.length + others.length; const done = papers.filter((s) => ['done', 'waived', 'auto'].includes(stateOf(s))).length;
  if (total === 0) return null;
  return (
    <section className="border-b border-line p-3">
      <p className="flex items-baseline gap-2 text-grid font-semibold"><span>{lead ? 'Also for your desk' : 'For your desk'}</span><span className="font-normal tabular-nums text-slate-600" data-keep-words>{done > 0 ? `${done} / ${total}` : total}</span></p>
      <ul className="mt-1 divide-y divide-line">
        {others.map((s) => { const due = dueOf(s.due); return (
          <li key={s.id}><button type="button" onClick={() => onOpen(`task:${s.id}`)} className="-mx-1 flex min-h-11 w-[calc(100%+0.5rem)] items-center gap-2 rounded px-1 py-1.5 text-left hover:bg-slate-50 xl:min-h-0">
            <span className={cx('h-4 w-4 shrink-0 rounded-full border', due?.tone === 'late' ? 'border-red-600 bg-red-50' : 'border-slate-400')} aria-hidden />
            <span className="min-w-0 flex-1"><span className="block text-grid font-medium leading-snug"><WorkTitle title={s.title} /></span><Due due={due} /></span><ChevronRight className="h-4 w-4 shrink-0 text-slate-400" aria-hidden /></button></li>); })}
        {papers.map((s) => <Paper key={s.id} s={s} places={at.current} request={request} asks={!asks || asks === s.id} state={stateOf(s)} onOpen={onOpen} onSaved={() => onSaved(s.id)} onTick={(how) => { memory.ticks[s.id] = how; again((n) => n + 1); onSaved(s.id); }} />)}
      </ul>
    </section>
  );
}

function Due({ due }: { due: ReturnType<typeof dueOf> }) {
  if (!due) return null;
  return <span className={cx('block text-xs', due.tone === 'late' ? 'font-semibold text-red-700' : 'text-slate-600')}>{due.tone === 'late' ? <><span data-keep-words>{due.time}</span> <span>late</span></> : <><span>{due.word}</span> <span data-keep-words>{due.time}</span></>}</span>;
}

export function Paper({ s, places, request, asks, state, who, locked, bareStep, onTick, onOpen, onSaved }: { s: MyStep; places?: PaperPlaces; request?: string | null; asks: boolean; state: Ticked | 'open' | 'auto'; /** The desk that has it, or who did it and when. */ who?: React.ReactNode; /** For readers who may not tick. */ locked?: boolean; /** The step behind this paper stands right above it. */ bareStep?: boolean; onTick: (how: Ticked) => void; onOpen: (id: string) => void; onSaved: () => void }) {
  const p = s.paper!; const [more, setMore] = useState(false); const [note, setNote] = useState(''); const [busy, setBusy] = useState<Ticked | null>(null); const [say, setSay] = useState<string | null>(null); const [form, setForm] = useState<'ask' | 'bed' | null>(null); const why = useRef<HTMLInputElement>(null);
  const place = places ? placeOf(p.auto, places) : null; const here = inside(p.auto, places); const ok = state === 'done' || state === 'waived' || state === 'auto'; const due = ok ? null : dueOf(s.due); const stuck = (state === 'open' ? p.status : state) === 'blocked';
  useEffect(() => { if (more) why.current?.focus(); }, [more]);
  const save = async (how: Ticked) => {
    const words = note.trim(); const must = how === 'waived' || how === 'blocked' || (how === 'done' && place);
    if (must && words.length < 2) { setSay(how === 'done' ? 'Write how it was done.' : 'Write why.'); why.current?.focus(); return; }
    setSay(null); setBusy(how); const r = await tickPaper(p.id, how, words); setBusy(null);
    if (r.error) { setSay(r.error); return; }
    setMore(false); setNote(''); onTick(how);
  };
  return (
    <li className="py-1.5">
      <div className="flex items-start gap-2">
        <span className={cx('mt-0.5 grid h-4 w-4 shrink-0 place-items-center rounded-full border', state === 'done' || state === 'auto' ? 'border-brand bg-brand text-white' : state === 'waived' ? 'border-slate-300 bg-slate-200 text-slate-600' : stuck || due?.tone === 'late' ? 'border-red-600 bg-red-50' : 'border-slate-400')} aria-hidden>{state === 'done' || state === 'auto' ? <Check className="h-3 w-3" strokeWidth={3} /> : state === 'waived' ? <Minus className="h-3 w-3" strokeWidth={3} /> : null}</span>
        <span className="min-w-0 flex-1"><span className={cx('block text-grid leading-snug', ok ? 'text-slate-500' : 'font-medium')}>{p.name}{stuck ? <Chip tone="bad" className="ml-1.5"><span>Stuck</span></Chip> : null}</span>
          {stuck && (note || p.note) ? <span className="block text-xs text-slate-700" data-keep-words>{p.note}</span> : null}{ok ? <span className="block text-xs text-slate-500"><span>{state === 'waived' ? 'Not needed' : 'Done'}</span>{who ? <>, {who}</> : null}</span> : <>{place ? <span className="block text-xs leading-snug text-slate-600">{place.say}</span> : null}{who ? <span className="flex flex-wrap gap-x-1.5 text-xs text-slate-600">{who}<Due due={due} /></span> : place ? null : <Due due={due} />}</>}</span>
        {locked || state === 'auto' ? null : ok ? <button type="button" disabled={busy !== null} onClick={() => void save('pending')} className={cx(btn('quiet'), 'h-9 shrink-0 px-2 text-xs xl:h-7')}>{busy ? 'Saving' : 'Undo'}</button> : (
          <span className="flex shrink-0 items-center gap-1">
            {!place ? <button type="button" disabled={busy !== null} onClick={() => void save('done')} className={cx(btn('main'), 'h-10 px-3 xl:h-7')} aria-label={`Done: ${p.name}`}>{busy === 'done' ? 'Saving' : 'Done'}</button> : null}
            <button type="button" aria-expanded={more} aria-label={`Something else: ${p.name}`} onClick={() => setMore(!more)} className="grid h-10 w-10 place-items-center rounded-md text-slate-600 hover:bg-slate-100 xl:h-7 xl:w-7"><MoreHorizontal className="h-4 w-4" aria-hidden /></button></span>)}
      </div>
      {locked || bareStep || ok || form || !place?.href || !place.verb || (here === 'insurance' && places?.places.insurance === request) || (here === 'ask' && !asks) || here === 'implant' || here === 'team' ? null : here ? <button type="button" onClick={() => (here === 'ask' || here === 'bed' ? setForm(here) : onOpen(here === 'insurance' ? `insurance:${places?.places.insurance}` : `task:${places?.places.call}`))} className={cx(btn('plain'), 'ml-6 mt-1.5 h-10 xl:h-8')}>{place.verb}</button>
        : <Link href={place.href} className={cx(btn('plain'), 'ml-6 mt-1.5 h-10 xl:h-8')}><span>{place.verb}</span><ArrowRight className="h-3.5 w-3.5" aria-hidden /></Link>}
      {locked || ok ? null : here === 'implant' ? <Do what="implant" id={places?.places.theatre ?? ''} onDone={onSaved} className="ml-6 mt-1.5 flex flex-wrap gap-1.5"><Go name="step" value="here" small wide={false}>It is here</Go><Go name="step" value="no" kind="plain" small wide={false}>Not needed for this operation</Go></Do>
        : here === 'team' ? <Do what="anaesthetist" id={places?.places.theatre ?? ''} onDone={onSaved} className="ml-6 mt-1.5 flex gap-1.5"><input name="who" required minLength={3} maxLength={120} list="h1-anaesthesia" placeholder="Anaesthetist" aria-label="Anaesthetist" autoComplete="off" className={cx(field, 'min-w-0 flex-1 xl:h-8')} /><datalist id="h1-anaesthesia">{places?.team?.map((n) => <option key={n} value={n} />)}</datalist><Go small wide={false}>Save</Go></Do> : null}
      {!ok && form === 'ask' ? <AskInsurer caseId={places?.case.id ?? null} onClose={() => setForm(null)} onDone={() => { setForm(null); onSaved(); }} /> : !ok && form === 'bed' && places ? <KeepBed caseId={places.case.id} onClose={() => setForm(null)} onDone={() => { setForm(null); onSaved(); }} /> : null}
      {more && !ok ? (
        <div className="ml-6 mt-1.5 space-y-1.5 rounded-md bg-slate-50 p-2">
          <label className="block text-xs font-medium text-slate-700"><span>{place ? 'What happened?' : 'Why?'}</span><input ref={why} value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} autoComplete="off" className="mt-1 h-10 w-full rounded-md border border-slate-300 bg-white px-2 text-base font-normal xl:h-8 xl:text-grid" /></label>
          <div className="flex flex-wrap gap-1.5">{place ? <button type="button" disabled={busy !== null} onClick={() => void save('done')} className={cx(btn('plain'), 'h-10 xl:h-7')}>{busy === 'done' ? 'Saving' : 'Done another way'}</button> : null}<button type="button" disabled={busy !== null} onClick={() => void save('waived')} className={cx(btn('plain'), 'h-10 xl:h-7')}>{busy === 'waived' ? 'Saving' : 'Not needed'}</button><button type="button" disabled={busy !== null} onClick={() => void save('blocked')} className={cx(btn('plain'), 'h-10 xl:h-7')}>{busy === 'blocked' ? 'Saving' : 'Stuck'}</button></div>
        </div>) : null}
      {say ? <p role="alert" className="ml-6 mt-1 text-xs font-medium text-red-700">{say}</p> : null}
    </li>
  );
}
