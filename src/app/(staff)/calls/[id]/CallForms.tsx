'use client';

import { useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useFormState } from 'react-dom';
import { Problem, Save } from '@/components/line/pick';
import { Field, field } from '@/components/hq/step-parts';
import { btn, cx, Meter } from '@/components/hq/ui';
import { LEVEL, pointsOf, scoreTone, type CardLine } from '@/lib/call-page';
import { createClient } from '@/lib/supabase/browser';
import { attachRecording, overrideScore, recordingSlot, scoreCall, type CallState } from '../actions';

const on: Record<string, string> = { yes: '!border-brand !bg-brand !text-white', partly: '!border-amber-600 !bg-amber-500 !text-slate-900', no: '!border-red-700 !bg-red-700 !text-white' };

/** Every line of the scorecard in one table: yes, partly or no, and what was said. The score counts along while listening. */
export function ScoreForm({ callId, criteria, critical, again, next }: { callId: string; criteria: CardLine[]; critical: CardLine[]; again: boolean; /** The next call worth listening to. */ next: string | null }) {
  const [state, action] = useFormState<CallState, FormData>(scoreCall, {}); const [marks, setMarks] = useState<Record<string, string>>({}); const [bad, setBad] = useState<string[]>([]);
  const all = criteria.reduce((n, c) => n + c.weight, 0); const got = criteria.reduce((n, c) => n + pointsOf(marks[c.code], c.weight), 0); const open = criteria.filter((c) => !marks[c.code]).length; const total = bad.length > 0 ? 0 : got;
  return (
    <form action={action}><input type="hidden" hidden name="call_id" value={callId} />{next ? <input type="hidden" hidden name="next_id" value={next} /> : null}
      <ul className="divide-y divide-line">{criteria.map((c) => (
        <li key={c.code} className="grid grid-cols-1 items-center gap-x-4 gap-y-1.5 px-3 py-2 md:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]">
          <p id={`q-${c.code}`} className="text-grid font-medium leading-snug">{c.label} <span className="font-normal text-slate-500" data-keep-words>{c.weight}</span></p>
          <div role="group" aria-labelledby={`q-${c.code}`} className="flex gap-1">{Object.entries(LEVEL).map(([k, l]) => <button key={k} type="button" aria-pressed={marks[c.code] === k} onClick={() => setMarks({ ...marks, [c.code]: k })} className={cx(btn(), 'max-lg:h-11 max-md:flex-1', marks[c.code] === k && on[k])}>{l}</button>)}</div>
          {marks[c.code] ? <input type="hidden" hidden name={`level:${c.code}`} value={marks[c.code]} /> : null}<input name={`line:${c.code}`} maxLength={500} aria-label={`What was said: ${c.label}`} placeholder="What was said" className={field} /></li>))}</ul>
      {critical.length > 0 ? <fieldset className="border-t border-line bg-red-50/60 px-3 py-2.5"><legend className="float-left w-full text-grid font-semibold text-red-900">One of these makes the score 0</legend><div className="clear-both flex flex-wrap gap-x-6 gap-y-1 pt-1">{critical.map((c) => <label key={c.code} className="flex min-h-9 items-center gap-2 text-grid"><input type="checkbox" name={`critical:${c.code}`} checked={bad.includes(c.code)} onChange={(e) => setBad(e.target.checked ? [...bad, c.code] : bad.filter((x) => x !== c.code))} className="h-4 w-4 accent-red-700" /><span>{c.label}</span></label>)}</div></fieldset> : null}
      <div className="border-t border-line p-3"><Field label="What should they do better? They read this."><textarea name="note" maxLength={1000} rows={2} className={cx(field, '!h-auto resize-y py-2 leading-snug')} /></Field></div>
      <div className="flex flex-wrap items-center gap-3 border-t border-line p-3"><Problem error={open === 0 && state.error?.startsWith('Mark every line') ? undefined : state.error} />
        <p className="min-w-[8rem] flex-1 text-grid" aria-live="polite"><span className={cx('text-num font-semibold tabular-nums', scoreTone(total) === 'bad' && open === 0 && 'text-red-700')} data-keep-words>{total}</span> <span className="text-slate-600"><span>of</span> <span data-keep-words>{all}</span></span>{open > 0 ? <span className="block text-xs text-slate-600"><span data-keep-words>{open}</span> <span>{open === 1 ? 'line still open' : 'lines still open'}</span></span> : null}</p>
        {next && !again ? <Save name="then" value="next">Save, next call</Save> : null}<Save name="then" value="stay" kind={next && !again ? 'plain' : 'main'}>{again ? 'Save the new score' : 'Save the score'}</Save></div>
    </form>
  );
}

/** The head of the call centre changes a score, and writes why. The first one stays beside it. */
export function OverrideForm({ callId, scoreId }: { callId: string; scoreId: string }) {
  const [state, action] = useFormState<CallState, FormData>(overrideScore, {});
  return (
    <form action={action} className="space-y-3 px-3 pb-3"><input type="hidden" hidden name="call_id" value={callId} /><input type="hidden" hidden name="score_id" value={scoreId} />
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-[8rem_minmax(0,1fr)]"><Field label="New score, 0 to 100"><input name="total" type="number" inputMode="numeric" min={0} max={100} required className={field} /></Field><Field label="Why is it changed?"><input name="note" required minLength={3} maxLength={1000} autoComplete="off" className={field} /></Field></div>
      <Problem error={state.error} /><Save kind="plain">Change the score</Save></form>
  );
}

/** The recording, with the speed people like for listening again. */
export function Player({ src }: { src: string }) {
  const a = useRef<HTMLAudioElement>(null); const [rate, setRate] = useState(1);
  return <div className="flex flex-wrap items-center gap-2"><audio ref={a} controls preload="none" src={src} onPlay={() => { if (a.current) a.current.playbackRate = rate; }} className="h-10 min-w-0 flex-1 basis-64" /><div role="group" aria-label="Speed" className="flex gap-1">{[1, 1.25, 1.5, 2].map((r) => <button key={r} type="button" aria-pressed={rate === r} onClick={() => { setRate(r); if (a.current) a.current.playbackRate = r; }} className={cx(btn(), 'px-2 tabular-nums', rate === r && '!border-brand !bg-teal-50 !text-teal-900')} data-keep-words>{r}×</button>)}</div></div>;
}

/** Sends one audio file straight from this phone or computer to the private store, then ties it to the call. */
export function RecordingUpload({ callId, centreId }: { callId: string; centreId: string }) {
  const input = useRef<HTMLInputElement>(null); const router = useRouter(); const [busy, setBusy] = useState(false); const [error, setError] = useState<string | null>(null); const [name, setName] = useState<string | null>(null);
  async function send() {
    const file = input.current?.files?.[0]; if (!file) return;
    if (file.size > 50 * 1024 * 1024) { setError('The file is bigger than 50 MB.'); return; }
    setBusy(true); setError(null); const slot = await recordingSlot(callId, centreId, file.name); if (!slot.ok) { setBusy(false); setError(slot.error); return; }
    const sent = await createClient().storage.from('call-recordings').uploadToSignedUrl(slot.path, slot.token, file, { contentType: file.type || 'audio/mpeg' });
    if (sent.error) { setBusy(false); setError('The file could not be sent. Check that it is an audio file and try again.'); return; }
    const done = await attachRecording(callId, slot.path); setBusy(false); if (done.error) { setError(done.error); return; } router.refresh();
  }
  return (
    <div className="space-y-2"><div className="flex flex-wrap items-center gap-2"><label className={cx(btn('plain', 'md'), 'cursor-pointer focus-within:ring-2 focus-within:ring-brand')}><input ref={input} type="file" accept="audio/*,.mp3,.wav,.m4a,.ogg,.gsm" onChange={(e) => { setName(e.target.files?.[0]?.name ?? null); setError(null); }} className="sr-only" /><span>{name ? 'Another file' : 'Choose the recording'}</span></label>
      {name ? <><span className="min-w-0 truncate text-grid" data-keep-words>{name}</span><button type="button" onClick={() => void send()} disabled={busy} className={btn('main', 'md')}>{busy ? 'Sending' : 'Add it to the call'}</button></> : <span className="text-xs text-slate-600">An audio file, up to 50 MB.</span>}</div><Problem error={error ?? undefined} /></div>
  );
}

/** A score as a number with its bar. */
export const ScoreBig = ({ n }: { n: number }) => <div className="flex items-center gap-3"><span className="text-2xl font-semibold tabular-nums" data-keep-words>{n}</span><Meter v={n} tone={scoreTone(n)} className="w-48" /></div>;
