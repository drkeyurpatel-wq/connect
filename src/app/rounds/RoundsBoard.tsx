'use client';

import { useEffect, useMemo, useState } from 'react';
import { sendQueuedRound } from '@/app/inpatients/actions';
import { addToQueue, onQueueChange, readQueue, removeFromQueue, sendQueue, type QueuedRound } from '@/lib/round-queue';

export type RoundPatient = { id: string; name: string; bed: string | null; ward: string | null; doneToday: boolean };
const ITEMS: [keyof Ratings, string][] = [['doctor', 'Doctor'], ['nursing', 'Nursing'], ['room', 'Room'], ['food', 'Food'], ['billing', 'Billing clarity']];
type Ratings = { doctor: number; nursing: number; room: number; food: number; billing: number };

/** Bedside rounds for the whole ward on one screen. Every round is saved on the phone first, then sent, so a dead network loses nothing. */
export function RoundsBoard({ patients, loadedAt, staffId }: { patients: RoundPatient[]; loadedAt: string; staffId: string }) {
  const [queue, setQueue] = useState<QueuedRound[]>([]);
  const [online, setOnline] = useState(true);
  const [open, setOpen] = useState<string | null>(null);
  const [ratings, setRatings] = useState<Partial<Ratings>>({});
  const [comment, setComment] = useState('');
  const [find, setFind] = useState('');
  const [doneHere, setDoneHere] = useState<string[]>([]);
  const [notice, setNotice] = useState('');

  useEffect(() => {
    const sync = () => setQueue(readQueue());
    const net = () => setOnline(navigator.onLine);
    sync(); net();
    const off = onQueueChange(sync);
    window.addEventListener('online', net); window.addEventListener('offline', net);
    return () => { off(); window.removeEventListener('online', net); window.removeEventListener('offline', net); };
  }, []);

  const shown = useMemo(() => {
    const q = find.trim().toLowerCase();
    return q ? patients.filter((p) => `${p.name} ${p.bed ?? ''} ${p.ward ?? ''}`.toLowerCase().includes(q)) : patients;
  }, [patients, find]);
  const waiting = queue.filter((i) => !i.refused);
  const refused = queue.filter((i) => i.refused);
  const complete = ITEMS.every(([k]) => ratings[k]);

  async function sendNow() {
    const { sent, left } = await sendQueue(sendQueuedRound);
    setNotice(sent > 0 && left === 0 ? 'All rounds are sent.' : sent > 0 ? `${sent} sent. The rest will go when the network is steady.` : left > 0 ? 'Still no network. The rounds are safe on this phone.' : '');
  }
  async function save(p: RoundPatient) {
    if (!complete) return;
    const item: QueuedRound = {
      client_ref: crypto.randomUUID(), staff_id: staffId, admission_id: p.id, label: `${p.bed ? `Bed ${p.bed} · ` : ''}${p.name}`, done_at: new Date().toISOString(),
      ...(ratings as Ratings), comment: comment.trim().slice(0, 500),
    };
    addToQueue(item);
    setDoneHere((d) => [...d, p.id]); setOpen(null); setRatings({}); setComment('');
    setNotice('Saved on this phone.');
    await sendNow();
  }

  return (
    <div>
      <div role="status" className={`mt-3 rounded-xl border p-3 text-sm ${online ? 'border-slate-200 bg-white text-slate-700' : 'border-amber-300 bg-amber-50 text-amber-900'}`}>
        <p className="font-semibold">{online ? 'Network is on.' : 'No network. Carry on: rounds are saved on this phone.'}</p>
        {waiting.length > 0 ? (
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <span>{waiting.length} {waiting.length === 1 ? 'round is' : 'rounds are'} waiting to be sent.</span>
            <button type="button" onClick={sendNow} className="h-11 rounded-lg border border-slate-400 bg-white px-4 text-sm font-semibold text-slate-900">Send now</button>
          </div>
        ) : null}
        {notice ? <p className="mt-1">{notice}</p> : null}
        <p className="mt-1 text-xs text-slate-500">Patient list as of {loadedAt}.</p>
      </div>
      {refused.length > 0 ? (
        <div role="alert" className="mt-3 rounded-xl border border-red-300 bg-red-50 p-3 text-sm text-red-900">
          <p className="font-semibold">These rounds could not be saved on the server:</p>
          <ul className="mt-1 space-y-2">
            {refused.map((i) => (
              <li key={i.client_ref} className="flex flex-wrap items-center gap-2" data-keep-words>
                <span className="min-w-0 flex-1 break-words">{i.label}: {i.refused}</span>
                <button type="button" onClick={() => removeFromQueue(i.client_ref)} className="h-11 rounded-lg border border-red-300 bg-white px-3 text-sm font-semibold">Remove</button>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      <label className="mt-3 block">
        <span className="mb-1 block text-sm font-medium">Find by name or bed</span>
        <input value={find} onChange={(e) => setFind(e.target.value)} className="h-12 w-full rounded-lg border border-slate-300 bg-white px-3 text-base" />
      </label>
      {shown.length === 0 ? <p className="mt-3 rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-600">{patients.length === 0 ? 'No patient is admitted.' : 'No patient matches.'}</p> : null}
      <ul className="mt-3 space-y-2">
        {shown.map((p) => {
          const done = p.doneToday || doneHere.includes(p.id);
          return (
            <li key={p.id} className="rounded-xl border border-slate-200 bg-white">
              <button type="button" onClick={() => { setOpen(open === p.id ? null : p.id); setRatings({}); setComment(''); }} aria-expanded={open === p.id}
                className="flex min-h-14 w-full items-center gap-3 p-3 text-left">
                <span className="min-w-0 flex-1" data-keep-words>
                  <span className="block break-words text-base font-medium">{p.name}</span>
                  <span className="block text-sm text-slate-600">{[p.bed ? `Bed ${p.bed}` : null, p.ward].filter(Boolean).join(' · ') || 'Not in a bed'}</span>
                </span>
                <span className={`shrink-0 rounded-lg px-2 py-1 text-xs font-semibold ${done ? 'bg-emerald-50 text-emerald-800' : 'bg-slate-100 text-slate-700'}`}>{done ? 'Round done today' : 'No round today'}</span>
              </button>
              {open === p.id ? (
                <div className="space-y-3 border-t border-slate-200 p-3">
                  <p className="text-sm text-slate-600">Ask the patient or family. 1 is poor, 5 is very good.</p>
                  {ITEMS.map(([key, label]) => (
                    <div key={key} role="radiogroup" aria-label={label}>
                      <p className="mb-1 text-sm font-medium">{label}</p>
                      <div className="grid grid-cols-5 gap-2">
                        {[1, 2, 3, 4, 5].map((n) => (
                          <button key={n} type="button" role="radio" aria-checked={ratings[key] === n} onClick={() => setRatings((r) => ({ ...r, [key]: n }))}
                            className={`h-12 rounded-lg border text-lg ${ratings[key] === n ? 'border-brand bg-teal-50 font-semibold' : 'border-slate-300 bg-white'}`}>{n}</button>
                        ))}
                      </div>
                    </div>
                  ))}
                  <label className="block">
                    <span className="mb-1 block text-sm font-medium">Comment (optional)</span>
                    <textarea value={comment} onChange={(e) => setComment(e.target.value)} maxLength={500} rows={2} className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-base" />
                  </label>
                  <button type="button" onClick={() => save(p)} disabled={!complete} className="h-12 w-full rounded-lg bg-brand px-4 text-base font-semibold text-brand-fg disabled:opacity-50">Save round</button>
                  {!complete ? <p className="text-xs text-slate-500">Give all five ratings to save.</p> : null}
                </div>
              ) : null}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
