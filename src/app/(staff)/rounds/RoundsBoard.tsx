'use client';

import { useEffect, useMemo, useState } from 'react';
import { sendQueuedRound } from '@/app/(staff)/inpatients/actions';
import { Field } from '@/components/hq/step-parts';
import { btn, cx, field, Panel, PanelHead } from '@/components/hq/ui';
import { plain } from '@/lib/line';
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
  const [ward, setWard] = useState('');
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
  const left = patients.filter((p) => !done(p)).length;
  // Ward by ward, in the order of the walk; whoever was asked today comes last.
  const names = Array.from(new Set(patients.map((p) => p.ward ?? 'No ward'))); const wards = names.filter((n) => !ward || n === ward).map((n) => { const all = shown.filter((p) => (p.ward ?? 'No ward') === n); return { name: n, rows: [...all.filter((p) => !done(p)), ...all.filter(done)], left: all.filter((p) => !done(p)).length }; }).filter((w) => w.rows.length > 0);
  const chip = (on: boolean) => cx('inline-flex h-11 items-center gap-1.5 whitespace-nowrap rounded-md border px-3 text-grid font-medium', on ? 'border-teal-700 bg-teal-50 text-teal-900' : 'border-slate-300 bg-white hover:border-teal-700');

  return (
    <div className="mt-2 space-y-3">
      {!online || waiting.length > 0 || notice ? (
        <div role="status" className={cx('flex flex-wrap items-center justify-between gap-3 rounded-md border px-3 py-2 text-grid', online ? 'border-teal-200 bg-teal-50 text-teal-900' : 'border-amber-300 bg-amber-50 text-amber-950')}>
          <p className="font-medium">{online ? notice || 'Being saved.' : 'No network. Carry on: everything is kept on this phone.'}{waiting.length > 0 ? <span className="block font-normal"><span data-keep-words>{waiting.length}</span> <span>waiting to be sent</span></span> : null}</p>
          {waiting.length > 0 ? <button type="button" onClick={sendNow} className={cx(btn(), 'max-lg:h-11')}>Send now</button> : null}
        </div>) : null}
      {refused.length > 0 ? (
        <div role="alert" className="rounded-md border border-red-300 bg-red-50 px-3 py-2.5 text-grid text-red-900"><p className="font-semibold">These were not saved:</p>
          <ul className="mt-1 space-y-1.5">{refused.map((i) => <li key={i.client_ref} className="flex flex-wrap items-center gap-3"><span className="min-w-0 flex-1 break-words" data-keep-words>{i.label}: <span data-words>{i.refused}</span></span><button type="button" onClick={() => removeFromQueue(i.client_ref)} className={cx(btn(), 'max-lg:h-11')}>Remove</button></li>)}</ul></div>) : null}
      <div className="flex flex-wrap items-center gap-2">
        {names.length > 1 ? <div role="group" aria-label="Ward" className="-mx-3 flex max-w-[calc(100%+1.5rem)] gap-1.5 overflow-x-auto px-3 [scrollbar-width:none] lg:mx-0 lg:max-w-full lg:px-0">{['', ...names].map((n) => <button key={n || 'all'} type="button" aria-pressed={ward === n} onClick={() => setWard(n)} className={chip(ward === n)}><span data-keep-words={n ? true : undefined}>{n || 'All wards'}</span><span className="tabular-nums text-slate-600" data-keep-words>{patients.filter((p) => !done(p) && (!n || (p.ward ?? 'No ward') === n)).length}</span></button>)}</div> : null}
        {patients.length > 8 ? <label className="w-full sm:w-56"><span className="sr-only">Find by name or bed</span><input value={find} onChange={(e) => setFind(e.target.value)} placeholder="Name or bed" className={field} /></label> : null}
        <p className="text-grid text-slate-600">{left === 0 ? <span>Every patient has been asked today.</span> : <><span data-keep-words>{left}</span> <span>still to ask today</span></>}, <span>list of</span> <span data-keep-words>{loadedAt}</span></p>
      </div>
      {wards.length === 0 ? <Panel><p className="px-4 py-10 text-center text-head font-semibold">{patients.length === 0 ? 'Nobody is in bed right now.' : 'No patient with this name or bed.'}</p></Panel> : null}
      <div className="grid grid-cols-1 items-start gap-3 lg:grid-cols-2 2xl:grid-cols-3">{wards.map((w) => (
        <Panel key={w.name}><PanelHead title={w.name} note={w.left === 0 ? <span>all asked today</span> : <><span data-keep-words>{w.left}</span> <span>still to ask</span></>} />
          <ul className="divide-y divide-line">{w.rows.map((p) => { const on = open === p.id; const was = done(p); return (
            <li key={p.id} className={cx(on && 'bg-teal-50/40')}>
              <div className="flex min-h-14 items-center gap-3 px-3 py-1.5 lg:min-h-10"><span className={cx('w-[4.5rem] shrink-0 text-head font-semibold lg:text-grid', was ? 'text-slate-500' : 'text-teal-900')} data-keep-words>{p.bed ?? '–'}</span><span className="min-w-0 flex-1"><span className={cx('block break-words text-head lg:text-grid', was ? 'text-slate-600' : 'font-semibold')} data-keep-words>{plain(p.name)}</span>{was ? <span className="block text-xs text-emerald-800">Asked today</span> : null}</span>
                <button type="button" onClick={() => { setOpen(on ? null : p.id); setRatings({}); setComment(''); }} aria-expanded={on} className={cx(btn(was || on ? 'plain' : 'main'), 'max-lg:h-11 max-lg:px-5')}>{on ? 'Close' : was ? 'Ask again' : 'Ask'}</button></div>
              {on ? (
                <div className="space-y-3 border-t border-line px-3 py-3">
                  <p className="text-grid text-slate-700">Ask the patient or the family. 1 is poor, 5 is very good.</p>
                  {ITEMS.map(([key, label]) => (
                    <div key={key} role="radiogroup" aria-label={label} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1.5"><span className="text-head font-medium lg:text-grid">{label}</span>
                      <span className="flex gap-1.5">{[1, 2, 3, 4, 5].map((n) => { const is = ratings[key] === n; return <button key={n} type="button" role="radio" aria-checked={is} onClick={() => setRatings((r) => ({ ...r, [key]: n }))} className={cx('h-12 w-12 rounded-md border text-head font-semibold tabular-nums lg:!h-8 lg:!w-9 lg:text-grid', is ? cx('text-white', n <= 2 ? 'border-red-700 bg-red-700' : 'border-teal-700 bg-teal-700') : 'border-slate-300 bg-white hover:border-teal-700')}>{n}</button>; })}</span>
                    </div>))}
                  <Field label="What did they say?"><textarea value={comment} onChange={(e) => setComment(e.target.value)} maxLength={500} rows={2} className={cx(field, '!h-auto py-2')} /></Field>
                  <button type="button" onClick={() => void save(p)} disabled={!complete} className={cx(btn('main', 'md'), 'w-full max-lg:h-12')}>{complete ? 'Save the round' : 'Give all five marks'}</button>
                </div>) : null}
            </li>); })}</ul></Panel>))}</div>
    </div>
  );
}
