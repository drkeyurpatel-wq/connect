'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { sendQueuedTick } from './actions';
import { addTick, onTicksChange, readTicks, removeTick, sendTicks, type QueuedTick } from '@/lib/checklist-queue';

const WORD: Record<QueuedTick['status'], string> = { done: 'Done', waived: 'Not needed', blocked: 'Stuck', pending: 'Put back as not done' };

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
 * The bar at the top of the checklist: network state, ticks waiting on this phone, and any the server refused.
 * Every tick is saved on the phone first and then sent, so a dead network on the ward loses nothing.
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
    <div className="mt-3 space-y-2">
      <div role="status" className={`rounded-xl border p-3 text-sm ${online ? 'border-slate-200 bg-white text-slate-700' : 'border-amber-300 bg-amber-50 text-amber-900'}`}>
        <p className="font-semibold">{online ? 'Network is on.' : 'No network. Carry on: ticks are saved on this phone.'}</p>
        {waiting.length > 0 ? (
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <span>{waiting.length} {waiting.length === 1 ? 'tick is' : 'ticks are'} waiting to be sent.</span>
            <button type="button" onClick={() => void sendAndRefresh(() => router.refresh()).then(setNotice)} className="h-11 rounded-lg border border-slate-400 bg-white px-4 text-sm font-semibold text-slate-900">Send now</button>
          </div>
        ) : null}
        {notice ? <p className="mt-1">{notice}</p> : null}
      </div>
      {refused.length > 0 ? (
        <div role="alert" className="rounded-xl border border-red-300 bg-red-50 p-3 text-sm text-red-900">
          <p className="font-semibold">These ticks were not saved:</p>
          <ul className="mt-1 space-y-2">
            {refused.map((t) => (
              <li key={t.client_ref} className="flex flex-wrap items-center gap-2">
                <span className="min-w-0 flex-1 break-words">{t.label} ({WORD[t.status]}): {t.refused}</span>
                <button type="button" onClick={() => removeTick(t.client_ref)} className="h-11 rounded-lg border border-red-300 bg-white px-3 text-sm font-semibold">Remove</button>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}

/** One checklist item: Done in one tap; "Not needed" and "Stuck" ask for a reason; a finished item can be put back. Works with no network. */
export function ItemActions({ itemId, caseId, status, label, staffId }: { itemId: string; caseId: string; status: string; label: string; staffId: string }) {
  const ticks = useTicks();
  const router = useRouter();
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const waiting = ticks.find((t) => t.item_id === itemId && !t.refused);

  async function tick(next: QueuedTick['status']) {
    if ((next === 'waived' || next === 'blocked') && note.trim().length < 2) { setError('Write the reason.'); return; }
    setError(''); setBusy(true);
    addTick({ client_ref: crypto.randomUUID(), item_id: itemId, case_id: caseId, label, status: next, note: note.trim().slice(0, 300), changed_at: new Date().toISOString(), staff_id: staffId });
    setNote('');
    await sendAndRefresh(() => router.refresh());
    setBusy(false);
  }

  if (waiting) {
    return (
      <div className="mt-2 flex flex-wrap items-center gap-2 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">
        <span className="min-w-0 flex-1">Saved on this phone: <span className="font-semibold">{WORD[waiting.status]}</span>. It will be sent when the network is back.</span>
        <button type="button" onClick={() => removeTick(waiting.client_ref)} className="h-11 rounded-lg border border-amber-300 bg-white px-3 text-sm font-semibold">Undo</button>
      </div>
    );
  }
  if (status === 'done' || status === 'waived') {
    return (
      <div className="mt-2">
        <button type="button" disabled={busy} onClick={() => void tick('pending')} className="text-sm font-medium text-brand underline disabled:opacity-60">Put back as not done</button>
      </div>
    );
  }
  return (
    <div className="mt-2">
      <button type="button" disabled={busy} onClick={() => void tick('done')} className="h-12 shrink-0 rounded-lg bg-brand px-4 text-base font-semibold text-brand-fg disabled:opacity-60">{busy ? '…' : 'Done'}</button>
      <details className="mt-2">
        <summary className="cursor-pointer text-sm font-medium text-brand">Not needed, or stuck</summary>
        <div className="mt-2 space-y-2">
          <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} placeholder="Write the reason" autoComplete="off" aria-label="Reason"
            className="h-12 w-full rounded-lg border border-slate-300 bg-white px-3 text-base" />
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={busy} onClick={() => void tick('waived')} className="h-12 rounded-lg border border-slate-400 bg-white px-4 text-base font-semibold disabled:opacity-60">Not needed</button>
            <button type="button" disabled={busy} onClick={() => void tick('blocked')} className="h-12 rounded-lg border border-slate-400 bg-white px-4 text-base font-semibold disabled:opacity-60">Stuck</button>
          </div>
        </div>
      </details>
      {error ? <p role="alert" className="mt-2 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{error}</p> : null}
    </div>
  );
}
