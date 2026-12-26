'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowRight, Check, Minus } from 'lucide-react';
import Link from '@/components/shared/Link';
import { field } from '@/components/hq/ui';
import { btn, cx, Panel } from '@/components/hq/ui';
import { clock, dayWord } from '@/lib/due';
import type { Paper, Place } from '@/lib/papers';
import { sendQueuedTick } from './actions';
import { addTick, onTicksChange, readTicks, removeTick, sendTicks, type QueuedTick } from '@/lib/checklist-queue';

const WORD: Record<QueuedTick['status'], string> = { done: 'Done', waived: 'Not needed', blocked: 'Stuck', pending: 'Not done' };

function useTicks(): QueuedTick[] {
  const [ticks, setTicks] = useState<QueuedTick[]>([]);
  useEffect(() => { const sync = () => setTicks(readTicks()); sync(); return onTicksChange(sync); }, []);
  return ticks;
}

function useOnline(): boolean {
  const [on, setOn] = useState(true);
  useEffect(() => { const net = () => setOn(navigator.onLine); net(); window.addEventListener('online', net); window.addEventListener('offline', net); return () => { window.removeEventListener('online', net); window.removeEventListener('offline', net); }; }, []);
  return on;
}
/** Sends waiting ticks and refreshes the screen when something went through. */
async function sendAndRefresh(refresh: () => void) { const { sent } = await sendTicks(sendQueuedTick); if (sent > 0) refresh(); }

/**
 * The bar above the list. It is there only when something is wrong: no network, ticks that have waited for more than three seconds, or ticks the server refused. Every tick is kept on the
 * phone first and then sent, so a dead network on the ward loses nothing, and an ordinary tick does not move the list under the finger.
 */
export function ChecklistSync({ caseId }: { caseId: string }) {
  const ticks = useTicks().filter((t) => t.case_id === caseId); const online = useOnline(); const router = useRouter(); const [slow, setSlow] = useState(false); const [busy, setBusy] = useState(false);
  const waiting = ticks.filter((t) => !t.refused); const refused = ticks.filter((t) => t.refused); const any = waiting.length > 0;
  useEffect(() => { if (!any) { setSlow(false); return; } const t = setTimeout(() => setSlow(true), 3000); return () => clearTimeout(t); }, [any]);
  const now = async () => { setBusy(true); await sendAndRefresh(() => router.refresh()); setBusy(false); };
  if (online && !slow && refused.length === 0) return null;
  return (
    <div className="space-y-2 text-grid">
      {!online || slow ? <div role="status" className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-amber-950">
        <p className="font-medium">{online ? 'The network is slow. Carry on: everything is kept on this phone.' : 'No network. Carry on: everything is kept on this phone.'}{any ? <span className="block font-normal"><span data-keep-words>{waiting.length}</span> <span>waiting to be sent</span></span> : null}</p>
        {any && online ? <button type="button" disabled={busy} onClick={() => void now()} className={cx(btn('plain', 'md'), 'disabled:opacity-60')}>{busy ? 'Sending' : 'Send now'}</button> : null}
      </div> : null}
      {refused.length > 0 ? (
        <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-red-900">
          <p className="font-semibold">These were not saved:</p>
          <ul className="mt-1 space-y-1.5">{refused.map((t) => <li key={t.client_ref} className="flex flex-wrap items-center gap-3"><span className="min-w-0 flex-1 break-words"><span>{t.label}</span>: <span>{t.refused}</span></span><button type="button" onClick={() => removeTick(t.client_ref)} className={btn('plain', 'md')}>Remove</button></li>)}</ul>
        </div>) : null}
    </div>
  );
}

/** The columns of the list on a computer: mark, paper, desk, when, what can be done. */
export const PAPER_COLS = 'lg:grid-cols-[1.25rem_minmax(0,1fr)_10rem_9.75rem_14rem] gap-x-3';

/**
 * One paper on one line. Done in one tap; "Not needed" and "Stuck" ask why in a strip under the line; a finished one can be put back. Works
 * without a network. A paper that ticks itself opens the screen where it is really done, so the theatre, the bed and the insurer are never only a tick.
 */
export function PaperLine({ i, caseId, staffId, mine, can, place }: { i: Paper; caseId: string; staffId: string; mine: boolean; can: boolean; place: Place | null }) {
  const ticks = useTicks(); const online = useOnline(); const router = useRouter(); const [open, setOpen] = useState(false); const [note, setNote] = useState(''); const [error, setError] = useState('');
  // What was tapped shows at once; the server's answer only confirms it.
  const waiting = ticks.find((t) => t.item_id === i.id && !t.refused); const status = waiting?.status ?? i.status; const ok = status === 'done' || status === 'waived'; const stuck = status === 'blocked';

  async function tick(next: QueuedTick['status']) {
    if ((next === 'waived' || next === 'blocked' || (next === 'done' && place)) && note.trim().length < 2) { setError(next === 'done' ? 'Write how it was done.' : 'Write why.'); return; }
    setError('');
    addTick({ client_ref: crypto.randomUUID(), item_id: i.id, case_id: caseId, label: i.name, status: next, note: note.trim().slice(0, 300), changed_at: new Date().toISOString(), staff_id: staffId });
    setNote(''); setOpen(false);
    await sendAndRefresh(() => router.refresh());
  }

  return (
    <li id={i.id} className="scroll-mt-24 [&:target]:bg-teal-50">
      <div className={cx('grid grid-cols-[1.25rem_minmax(0,1fr)] items-start px-3 py-2.5 lg:items-center lg:py-1.5', PAPER_COLS)}>
        <span className={cx('mt-0.5 grid h-5 w-5 place-items-center rounded-full border lg:mt-0', status === 'done' ? 'border-brand bg-brand text-white' : status === 'waived' ? 'border-slate-300 bg-slate-200 text-slate-700' : i.late || stuck ? 'border-red-600 bg-white' : 'border-slate-400 bg-white')}><span className="sr-only">{status === 'done' ? 'Done' : status === 'waived' ? 'Not needed' : stuck ? 'Stuck' : 'Still to do'}</span>{status === 'done' ? <Check className="h-3 w-3" strokeWidth={3} aria-hidden /> : status === 'waived' ? <Minus className="h-3 w-3" aria-hidden /> : null}</span>
        <span className="min-w-0 text-grid leading-snug"><span className={cx('break-words', ok ? 'text-slate-700' : 'font-semibold')}>{i.name}</span>{i.note ? <span className="block break-words text-xs font-medium" data-keep-words>{i.note}</span> : null}{!ok && place ? <span className="block text-xs text-slate-600">{place.say}</span> : null}</span>
        <span className="col-start-2 text-xs text-slate-600 lg:col-start-3 lg:text-grid lg:text-slate-800">{i.desk}</span>
        <span className="col-start-2 text-xs leading-snug lg:col-start-4 lg:text-grid">{waiting ? <span className="text-slate-600">{WORD[waiting.status]}</span> : ok ? <span className="text-slate-600">{i.status === 'waived' ? <span>Not needed</span> : i.by_app ? <span>Ticked by the app</span> : <span data-keep-words>{i.by}</span>}{i.done_at ? <span className="lg:block lg:text-xs"><span className="lg:hidden">, </span><span data-keep-words>{dayWord(i.done_at)}, {clock(i.done_at)}</span></span> : null}</span> : stuck ? <span className="font-semibold text-red-700">Stuck</span> : <span className={i.late ? 'font-semibold text-red-700' : 'text-slate-700'}><span>{i.late ? 'was due' : 'due'}</span> <span data-keep-words>{dayWord(i.due_at)}, {clock(i.due_at)}</span></span>}</span>
        <span className="col-start-2 mt-1.5 flex flex-wrap items-center gap-2 empty:hidden lg:col-start-5 lg:mt-0 lg:justify-end">
          {waiting ? (online ? <span role="status" className="px-2.5 text-xs text-slate-600">Saving</span> : <><span className="rounded bg-amber-50 px-1.5 py-0.5 text-xs font-medium text-amber-900 ring-1 ring-inset ring-amber-200">kept on this phone</span><button type="button" onClick={() => removeTick(waiting.client_ref)} className={cx(btn('quiet'), 'max-lg:h-11')}>Undo</button></>)
            : !can ? null : ok ? (i.by_app ? null : <button type="button" onClick={() => void tick('pending')} className={cx(btn('quiet'), 'max-lg:h-11')}>Undo</button>)
            : <>{!place ? <button type="button" onClick={() => void tick('done')} className={cx(btn(mine ? 'main' : 'plain'), 'min-w-20 max-lg:h-11 max-lg:flex-1')}>Done</button> : place.href && place.verb ? <Link href={place.href} className={cx(btn(mine ? 'main' : 'plain'), 'max-lg:h-11 max-lg:flex-1')}><span>{place.verb}</span><ArrowRight className="h-3.5 w-3.5" aria-hidden /></Link> : null}
              <button type="button" aria-expanded={open} aria-controls={`why-${i.id}`} onClick={() => { setOpen((v) => !v); setError(''); }} className={cx(btn('quiet'), 'max-lg:h-11')}>Something else</button></>}
        </span>
      </div>
      {open && !waiting && !ok ? (
        <div id={`why-${i.id}`} className="flex flex-wrap items-end gap-2 bg-slate-50 px-3 pb-3 pt-2 lg:pl-11">
          <label className="min-w-0 flex-1 basis-64"><span className="mb-1 block text-xs font-medium text-slate-600">{place ? 'What happened?' : 'Why?'}</span><input value={note} autoFocus onChange={(e) => setNote(e.target.value)} maxLength={300} autoComplete="off" className={field} /></label>
          {place ? <button type="button" onClick={() => void tick('done')} className={btn('plain', 'md')}>Done another way</button> : null}<button type="button" onClick={() => void tick('waived')} className={btn('plain', 'md')}>Not needed</button><button type="button" onClick={() => void tick('blocked')} className={btn('plain', 'md')}>Stuck</button>
          {error ? <p role="alert" className="w-full text-grid font-medium text-red-700">{error}</p> : null}
        </div>) : null}
    </li>
  );
}

/** Papers under one heading. The finished ones are folded: they are looked up, not worked on. */
export function PaperGroup({ title, note, folded, children }: { title: string; note?: React.ReactNode; folded?: boolean; children: React.ReactNode }) {
  const [open, setOpen] = useState(!folded);
  return (
    <Panel className="overflow-hidden">
      <header className="flex min-h-10 items-center gap-2 border-b border-line px-3 py-1.5"><h2 className="text-head font-semibold">{title}</h2>{note ? <span className="text-xs text-slate-600">{note}</span> : null}{folded ? <button type="button" aria-expanded={open} onClick={() => setOpen((v) => !v)} className={cx(btn('quiet'), 'ml-auto max-lg:h-11')}>{open ? 'Hide' : 'Show'}</button> : null}</header>
      {open ? children : null}
    </Panel>
  );
}
