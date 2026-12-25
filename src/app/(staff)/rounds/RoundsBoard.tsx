'use client';

import { useEffect, useMemo, useState } from 'react';
import { sendQueuedRound } from '@/app/(staff)/inpatients/actions';
import { fieldClass } from '@/components/line/pick';
import { buttonClass } from '@/components/line/Slip';
import { addToQueue, onQueueChange, readQueue, removeFromQueue, sendQueue, type QueuedRound } from '@/lib/round-queue';

export type RoundPatient = { id: string; name: string; bed: string | null; ward: string | null; doneToday: boolean };
const ITEMS: [keyof Ratings, string][] = [['doctor', 'Doctor'], ['nursing', 'Nursing'], ['room', 'Room'], ['food', 'Food'], ['billing', 'Bill explained']];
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
    setNotice(sent > 0 && left === 0 ? 'Saved.' : sent > 0 ? 'A part was sent. The rest goes when the network is steady.' : left > 0 ? 'Still no network. Everything is kept on this phone.' : '');
  }
  async function save(p: RoundPatient) {
    if (!complete) return;
    const item: QueuedRound = {
      client_ref: crypto.randomUUID(), staff_id: staffId, admission_id: p.id, label: [p.bed, p.name].filter(Boolean).join(', '), done_at: new Date().toISOString(),
      ...(ratings as Ratings), comment: comment.trim().slice(0, 500),
    };
    addToQueue(item);
    setDoneHere((d) => [...d, p.id]); setOpen(null); setRatings({}); setComment('');
    setNotice('Kept on this phone.');
    await sendNow();
  }

  const done = (p: RoundPatient) => p.doneToday || doneHere.includes(p.id);
  const rows = [...shown.filter((p) => !done(p)), ...shown.filter(done)]; const left = patients.filter((p) => !done(p)).length;

  return (
    <div className="mt-4 max-w-3xl">
      {!online || waiting.length > 0 || notice ? (
        <div role="status" className={`mb-4 flex flex-wrap items-center justify-between gap-3 rounded-lg px-4 py-3 text-base ${online ? 'bg-teal-50 text-teal-900' : 'bg-amber-50 text-amber-950'}`}>
          <p className="font-medium">{online ? notice || 'The network is back.' : 'No network. Carry on: everything is kept on this phone.'}{waiting.length > 0 ? <span className="block font-normal">{waiting.length} <span>waiting to be sent</span></span> : null}</p>
          {waiting.length > 0 ? <button type="button" onClick={sendNow} className={buttonClass('plain')}>Send now</button> : null}
        </div>) : null}
      {refused.length > 0 ? (
        <div role="alert" className="mb-4 rounded-lg bg-red-50 px-4 py-3 text-base text-red-900">
          <p className="font-semibold">These were not saved:</p>
          <ul className="mt-1 space-y-2">{refused.map((i) => <li key={i.client_ref} className="flex flex-wrap items-center gap-3" data-keep-words><span className="min-w-0 flex-1 break-words">{i.label}: {i.refused}</span><button type="button" onClick={() => removeFromQueue(i.client_ref)} className={buttonClass('plain')}>Remove</button></li>)}</ul>
        </div>) : null}
      <p className="text-base text-slate-600">{left === 0 ? <span>Every patient has been asked today.</span> : <>{left} <span>still to ask today</span></>}, <span>list of</span> <span data-keep-words>{loadedAt}</span></p>
      {patients.length > 8 ? <label className="mt-3 block"><span className="sr-only">Find by name or bed</span><input value={find} onChange={(e) => setFind(e.target.value)} placeholder="Name or bed" className={fieldClass} /></label> : null}
      {shown.length === 0 ? <p className="mt-4 rounded-lg border border-dashed border-slate-300 p-6 text-base text-slate-600">{patients.length === 0 ? 'Nobody is in bed right now.' : 'No patient with this name or bed.'}</p> : null}
      <ul className="mt-3 space-y-2.5">
        {rows.map((p) => {
          const on = open === p.id;
          return (
            <li key={p.id} className={`rounded-lg border bg-white ${on ? 'border-2 border-teal-700' : 'border-slate-200'}`}>
              <div className="flex min-h-16 items-center gap-3 p-3">
                <span className={`grid h-12 w-16 shrink-0 place-items-center rounded-md text-base font-bold ${done(p) ? 'bg-slate-100 text-slate-600' : 'bg-teal-50 text-teal-900'}`} data-keep-words>{p.bed ?? '-'}</span>
                <span className="min-w-0 flex-1"><span className="block break-words text-lg font-semibold" data-keep-words>{p.name}</span><span className="block text-base text-slate-600" data-keep-words>{p.ward ?? ''}</span></span>
                <button type="button" onClick={() => { setOpen(on ? null : p.id); setRatings({}); setComment(''); }} aria-expanded={on} className={buttonClass(done(p) || on ? 'plain' : 'main')}>{on ? 'Close' : done(p) ? 'Ask again' : 'Ask'}</button>
              </div>
              {on ? (
                <div className="space-y-4 border-t border-slate-200 p-4">
                  <p className="text-base text-slate-600">Ask the patient or family. 1 is poor, 5 is very good.</p>
                  {ITEMS.map(([key, label]) => (
                    <div key={key} role="radiogroup" aria-label={label} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1.5"><span className="text-base font-semibold">{label}</span>
                      <span className="flex gap-1.5">{[1, 2, 3, 4, 5].map((n) => <button key={n} type="button" role="radio" aria-checked={ratings[key] === n} onClick={() => setRatings((r) => ({ ...r, [key]: n }))} className={`h-12 w-12 rounded-lg border text-lg ${ratings[key] === n ? 'border-teal-700 bg-teal-700 font-semibold text-white' : 'border-slate-300 bg-white hover:border-teal-700'}`}>{n}</button>)}</span>
                    </div>))}
                  <label className="block"><span className="mb-1 block text-base font-semibold">What did they say?</span><textarea value={comment} onChange={(e) => setComment(e.target.value)} maxLength={500} rows={2} className={`${fieldClass} py-2.5`} /></label>
                  <button type="button" onClick={() => save(p)} disabled={!complete} className={`${buttonClass('main')} w-full sm:w-auto`}>{complete ? 'Save the round' : 'Give all five marks'}</button>
                </div>) : null}
            </li>);
        })}
      </ul>
    </div>
  );
}
