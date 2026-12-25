'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { fieldClass } from '@/components/line/pick';
import { buttonClass, Go } from '@/components/line/Slip';
import { sendQueuedTick } from './actions';
import { addTick, onTicksChange, readTicks, removeTick, sendTicks, type QueuedTick } from '@/lib/checklist-queue';

const WORD: Record<QueuedTick['status'], string> = { done: 'Done', waived: 'Not needed', blocked: 'Stuck', pending: 'Not done' };

function useTicks(): QueuedTick[] {
  const [ticks, setTicks] = useState<QueuedTick[]>([]);
  useEffect(() => { const sync = () => setTicks(readTicks()); sync(); return onTicksChange(sync); }, []);
  return ticks;
}

/** Sends waiting ticks and refreshes the screen when something went through. */
async function sendAndRefresh(refresh: () => void): Promise<string> {
  const { sent, left } = await sendTicks(sendQueuedTick);
  if (sent > 0) refresh();
  return sent > 0 && left === 0 ? 'Saved.' : sent > 0 ? `${sent} sent. The rest will go when the network is steady.` : left > 0 ? 'No network. Saved on this phone; it will be sent later.' : '';
}

/**
 * The bar above the list: network, what waits on this phone, and what the server refused. Every tick is kept on the phone first and
 * then sent, so a dead network on the ward loses nothing.
 */
export function ChecklistSync({ caseId }: { caseId: string }) {
  const ticks = useTicks().filter((t) => t.case_id === caseId);
  const [online, setOnline] = useState(true);
  const [notice, setNotice] = useState('');
  const router = useRouter();
  useEffect(() => {
    const net = () => setOnline(navigator.onLine); net();
    const back = () => { net(); void sendAndRefresh(() => router.refresh()).then(setNotice); };
    window.addEventListener('online', back); window.addEventListener('offline', net);
    void sendAndRefresh(() => router.refresh()).then(setNotice);
    return () => { window.removeEventListener('online', back); window.removeEventListener('offline', net); };
  }, [router]);
  const waiting = ticks.filter((t) => !t.refused);
  const refused = ticks.filter((t) => t.refused);
  if (online && waiting.length === 0 && refused.length === 0 && !notice) return null;
  return (
    <div className="mt-4 space-y-3 text-base">
      <div role="status" className={`flex flex-wrap items-center justify-between gap-3 rounded-lg px-4 py-3 ${online ? 'bg-teal-50 text-teal-900' : 'bg-amber-50 text-amber-950'}`}>
        <p className="font-medium">{online ? notice || 'The network is back.' : 'No network. Carry on: everything is kept on this phone.'}{waiting.length > 0 ? <span className="block font-normal">{waiting.length} <span>waiting to be sent</span></span> : null}</p>
        {waiting.length > 0 ? <button type="button" onClick={() => void sendAndRefresh(() => router.refresh()).then(setNotice)} className={buttonClass('plain')}>Send now</button> : null}
      </div>
      {refused.length > 0 ? (
        <div role="alert" className="rounded-lg bg-red-50 px-4 py-3 text-red-900">
          <p className="font-semibold">These were not saved:</p>
          <ul className="mt-1 space-y-2">{refused.map((t) => <li key={t.client_ref} className="flex flex-wrap items-center gap-3"><span className="min-w-0 flex-1 break-words"><span>{t.label}</span>: <span>{t.refused}</span></span><button type="button" onClick={() => removeTick(t.client_ref)} className={buttonClass('plain')}>Remove</button></li>)}</ul>
        </div>) : null}
    </div>
  );
}

/**
 * One paper: Done in one tap; "Not needed" and "Stuck" ask why; a finished one can be put back. Works without a network.
 * A paper that ticks itself opens the screen where it is really done, so the theatre, the bed and the insurer are never only a tick.
 */
export function ItemActions({ itemId, caseId, status, label, staffId, mine, auto, place }: { itemId: string; caseId: string; status: string; label: string; staffId: string; mine?: boolean; auto?: boolean; place?: { verb?: string; href?: string } }) {
  const ticks = useTicks(); const router = useRouter();
  const [note, setNote] = useState(''); const [error, setError] = useState(''); const [busy, setBusy] = useState(false);
  const waiting = ticks.find((t) => t.item_id === itemId && !t.refused);

  async function tick(next: QueuedTick['status']) {
    if ((next === 'waived' || next === 'blocked' || (next === 'done' && place)) && note.trim().length < 2) { setError(next === 'done' ? 'Write how it was done.' : 'Write why.'); return; }
    setError(''); setBusy(true);
    addTick({ client_ref: crypto.randomUUID(), item_id: itemId, case_id: caseId, label, status: next, note: note.trim().slice(0, 300), changed_at: new Date().toISOString(), staff_id: staffId });
    setNote('');
    await sendAndRefresh(() => router.refresh());
    setBusy(false);
  }

  if (waiting) return (
    <div className="flex flex-wrap items-center gap-3 rounded-lg bg-amber-50 px-3 py-2 text-base text-amber-950"><span><span className="font-semibold">{WORD[waiting.status]}</span><span className="block text-sm">Kept on this phone</span></span><button type="button" onClick={() => removeTick(waiting.client_ref)} className={buttonClass('plain')}>Undo</button></div>
  );
  if (status === 'done' || status === 'waived') return auto ? null : <button type="button" disabled={busy} onClick={() => void tick('pending')} className="min-h-11 text-base font-medium text-teal-800 underline underline-offset-4 disabled:opacity-60">Undo</button>;
  const kind = mine ? 'main' : 'plain';
  return (
    <div className="flex flex-wrap items-start gap-x-3 gap-y-2">
      {!place ? <button type="button" disabled={busy} onClick={() => void tick('done')} className={buttonClass(kind)}>{busy ? 'Saving' : 'Done'}</button> : place.href && place.verb ? <Go href={place.href} kind={kind}>{place.verb}</Go> : null}
      <details className="text-base">
        <summary className="inline-flex min-h-12 cursor-pointer items-center px-1 font-medium text-teal-800">{place ? 'Something else' : 'Not needed, or stuck'}</summary>
        <div className="mt-1 w-72 max-w-full space-y-2.5">
          <label className="block"><span className="mb-1 block font-semibold">{place ? 'What happened?' : 'Why?'}</span><input value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} autoComplete="off" className={fieldClass} /></label>
          <div className="flex flex-wrap gap-2">{place ? <button type="button" disabled={busy} onClick={() => void tick('done')} className={buttonClass('plain')}>Done another way</button> : null}<button type="button" disabled={busy} onClick={() => void tick('waived')} className={buttonClass('plain')}>Not needed</button><button type="button" disabled={busy} onClick={() => void tick('blocked')} className={buttonClass('plain')}>Stuck</button></div>
        </div>
      </details>
      {error ? <p role="alert" className="w-full text-base font-medium text-red-700">{error}</p> : null}
    </div>
  );
}
