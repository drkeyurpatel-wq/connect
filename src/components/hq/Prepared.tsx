'use client';

import { useState } from 'react';
import { BrainCircuit, Check, Languages, MessageCircle, Pencil, X } from 'lucide-react';
import { approveSteps, dismissSteps, sentByHand } from '@/app/(staff)/ai-actions';
import { LANGUAGE, verbOf, waLink, WHY_NOT, type Step } from '@/lib/ai';
import { Polish } from './Polish';
import { btn, cx, Why } from './ui';

/**
 * A step the AI has prepared for this patient, with the one button that carries it out. A message can be read in English and changed first.
 * While the app cannot send WhatsApp by itself, the button opens WhatsApp with the message typed in, and the app writes down that it was sent.
 */
export function PreparedStep({ s, person, phone, onDone, plainBox }: { s: Step; person?: string | null; phone: string | null; onDone: () => void; plainBox?: boolean }) {
  const [text, setText] = useState(s.body ?? ''); const [edit, setEdit] = useState(false); const [en, setEn] = useState(false); const [no, setNo] = useState(false); const [busy, setBusy] = useState(false); const [error, setError] = useState<string | null>(null); const { verb, fact } = verbOf(s); const msg = s.kind === 'message';
  const go = async (byHand: boolean) => { setBusy(true); setError(null); const r = await approveSteps([s.id], msg && text !== s.body ? text : undefined); const bad = r.error ?? r.failed[0]?.error; if (bad || r.done === 0) { setBusy(false); setError(bad ?? 'This step is no longer open.'); return; } if (byHand) await sentByHand(s.id); setBusy(false); onDone(); };
  const drop = async (why: string) => { setBusy(true); const r = await dismissSteps([s.id], why); setBusy(false); if (r.error) setError(r.error); else onDone(); };
  return (
    <div className={plainBox ? '' : 'rounded-md border border-ai-200 bg-white p-2.5'}>
      <p className="flex items-start gap-1.5 text-grid"><BrainCircuit className="mt-px h-4 w-4 shrink-0 text-ai-700" aria-hidden /><span className="min-w-0 flex-1"><span className="font-semibold">{s.name}</span><span className="block text-xs text-slate-600"><Why>{s.why}</Why></span></span></p>
      {s.body ? (
        <div className="mt-2">
          {edit ? <textarea value={text} onChange={(e) => setText(e.target.value)} rows={6} maxLength={1000} aria-label="Message" className="w-full rounded-md border border-slate-300 px-2 py-1.5 text-grid leading-relaxed" /> : <p className={cx('whitespace-pre-line rounded-md px-2.5 py-2 text-grid leading-relaxed text-slate-900', msg ? 'rounded-bl-none bg-emerald-50' : 'border border-line bg-slate-50')} data-keep-words lang={en || !s.lang ? 'en' : s.lang}>{en && s.en ? s.en : text}</p>}
          {edit ? <Polish person={person} text={text} onText={setText} /> : null}
          {msg ? <p className="mt-1 flex items-center gap-1 text-xs text-slate-600"><span>{en ? 'English, only to read' : LANGUAGE[s.lang ?? 'en']}</span>
            {s.en ? <button type="button" onClick={() => { setEn((v) => !v); setEdit(false); }} className="ml-auto flex h-8 items-center gap-1 rounded px-1.5 font-medium text-teal-800 hover:bg-teal-50"><Languages className="h-3.5 w-3.5" aria-hidden /><span>{en ? 'Show the message' : 'Read in English'}</span></button> : <span className="ml-auto" />}
            {s.edit ? <button type="button" onClick={() => { setEdit((v) => !v); setEn(false); }} className="flex h-8 items-center gap-1 rounded px-1.5 font-medium text-teal-800 hover:bg-teal-50"><Pencil className="h-3 w-3" aria-hidden /><span>{edit ? 'Done' : 'Change'}</span></button> : null}</p> : null}
        </div>) : null}
      {s.through ? <p className="mt-1.5 text-xs text-slate-600"><span>This doctor does not use the app yet. The question goes to</span>: <span>{s.through}</span>.</p> : null}
      {error ? <p role="alert" className="mt-2 rounded bg-red-50 px-2 py-1.5 text-grid text-red-800">{error}</p> : null}
      {no ? <div className="mt-2 grid grid-cols-3 gap-1.5">{WHY_NOT.map(([k, l]) => <button key={k} type="button" disabled={busy} onClick={() => void drop(k)} className={btn()}>{l}</button>)}</div> : (
        <div className="mt-2 flex gap-1.5">
          {msg && phone ? <a href={waLink(phone, text)} target="_blank" rel="noreferrer" onClick={(e) => { if (busy) { e.preventDefault(); return; } void go(true); }} className={cx(btn('main', 'md'), 'flex-1', busy && 'opacity-60')}><MessageCircle className="h-4 w-4" aria-hidden /><span>{verb}</span></a>
            : <button type="button" disabled={busy || msg} onClick={() => void go(false)} className={cx(btn('main', 'md'), 'min-w-0 flex-1')}>{msg ? <span>No mobile number</span> : <><Check className="h-4 w-4 shrink-0" aria-hidden /><span className="truncate"><span>{busy ? 'Saving' : verb}</span> <span data-keep-words>{fact}</span></span></>}</button>}
          <button type="button" disabled={busy} onClick={() => setNo(true)} className={cx(btn('plain', 'md'), 'px-2.5')}><X className="h-4 w-4" aria-hidden /><span>No</span></button>
        </div>)}
    </div>
  );
}
