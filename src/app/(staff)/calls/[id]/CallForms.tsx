'use client';

import { useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useFormState, useFormStatus } from 'react-dom';
import { createClient } from '@/lib/supabase/browser';
import { attachRecording, overrideScore, recordingSlot, scoreCall, type CallState } from '../actions';

const control = 'w-full rounded-lg border border-slate-300 bg-white px-3 text-base outline-none focus:border-brand';
export type Line = { code: string; label: string; weight: number };

function Go({ label, quiet }: { label: string; quiet?: boolean }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" disabled={pending}
      className={`h-12 w-full rounded-lg px-4 text-base font-semibold disabled:opacity-60 ${quiet ? 'border border-slate-400 bg-white' : 'bg-brand text-brand-fg'}`}>
      {pending ? '…' : label}
    </button>
  );
}
function Problem({ state, done }: { state: CallState; done: string }) {
  if (state.error) return <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{state.error}</p>;
  if (state.saved) return <p role="status" className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800">{done}</p>;
  return null;
}

const LEVELS = [{ value: 'yes', label: 'Yes' }, { value: 'partly', label: 'Partly' }, { value: 'no', label: 'No' }] as const;

/** One row per line of the scorecard, each marked Yes, Partly or No. */
export function ScoreForm({ callId, criteria, critical, again }: { callId: string; criteria: Line[]; critical: Line[]; again: boolean }) {
  const [state, action] = useFormState<CallState, FormData>(scoreCall, {});
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" hidden name="call_id" value={callId} />
      {criteria.map((c) => (
        <fieldset key={c.code} className="rounded-lg border border-slate-200 p-3">
          <legend className="px-1 text-sm font-medium">{c.label} <span className="font-normal text-slate-500">({c.weight})</span></legend>
          <div className="mt-1 grid grid-cols-3 gap-2">
            {LEVELS.map((l) => (
              <label key={l.value} className="flex h-12 cursor-pointer items-center justify-center rounded-lg border border-slate-300 text-base font-medium has-[:checked]:border-brand has-[:checked]:bg-brand has-[:checked]:text-brand-fg">
                <input type="radio" name={`level:${c.code}`} value={l.value} required className="sr-only" />{l.label}
              </label>
            ))}
          </div>
          <input name={`line:${c.code}`} maxLength={500} placeholder="What was said (optional)" className={`${control} mt-2 h-11 text-sm`} />
        </fieldset>
      ))}
      {critical.length > 0 ? (
        <fieldset className="rounded-lg border border-red-200 bg-red-50 p-3">
          <legend className="px-1 text-sm font-medium text-red-900">Any of these makes the score 0</legend>
          {critical.map((c) => (
            <label key={c.code} className="flex min-h-11 items-center gap-3 text-base">
              <input type="checkbox" name={`critical:${c.code}`} className="h-5 w-5" />{c.label}
            </label>
          ))}
        </fieldset>
      ) : null}
      <label className="block">
        <span className="mb-1 block text-sm font-medium">Note for the agent (optional)</span>
        <textarea name="note" maxLength={1000} rows={2} className={`${control} py-2`} />
      </label>
      <Go label={again ? 'Score again' : 'Save the score'} />
      <Problem state={state} done="Score saved." />
    </form>
  );
}

export function OverrideForm({ callId, scoreId }: { callId: string; scoreId: string }) {
  const [state, action] = useFormState<CallState, FormData>(overrideScore, {});
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" hidden name="call_id" value={callId} />
      <input type="hidden" hidden name="score_id" value={scoreId} />
      <label className="block">
        <span className="mb-1 block text-sm font-medium">New score (0 to 100)</span>
        <input name="total" type="number" inputMode="numeric" min={0} max={100} required className={`${control} h-12`} />
      </label>
      <label className="block">
        <span className="mb-1 block text-sm font-medium">Why is it changed?</span>
        <textarea name="note" required minLength={3} maxLength={1000} rows={2} className={`${control} py-2`} />
      </label>
      <Go label="Change the score" quiet />
      <Problem state={state} done="Score changed. The first score is kept beside it." />
    </form>
  );
}

/** Sends one audio file straight from this phone or computer to the private store, then ties it to the call. */
export function RecordingUpload({ callId, centreId }: { callId: string; centreId: string }) {
  const input = useRef<HTMLInputElement>(null);
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ bad: boolean; text: string } | null>(null);
  async function send() {
    const file = input.current?.files?.[0];
    if (!file) { setMessage({ bad: true, text: 'Choose the recording file.' }); return; }
    if (file.size > 50 * 1024 * 1024) { setMessage({ bad: true, text: 'The file is bigger than 50 MB.' }); return; }
    setBusy(true); setMessage(null);
    const slot = await recordingSlot(callId, centreId, file.name);
    if (!slot.ok) { setBusy(false); setMessage({ bad: true, text: slot.error }); return; }
    const { error } = await createClient().storage.from('call-recordings').uploadToSignedUrl(slot.path, slot.token, file, { contentType: file.type || 'audio/mpeg' });
    if (error) { setBusy(false); setMessage({ bad: true, text: 'The file could not be sent. Check that it is an audio file and try again.' }); return; }
    const done = await attachRecording(callId, slot.path);
    setBusy(false);
    if (done.error) { setMessage({ bad: true, text: done.error }); return; }
    setMessage({ bad: false, text: 'Recording added.' });
    router.refresh();
  }
  return (
    <div className="space-y-3">
      <input ref={input} type="file" accept="audio/*,.mp3,.wav,.m4a,.ogg,.gsm" className="block w-full text-sm" />
      <button type="button" onClick={send} disabled={busy} className="h-12 w-full rounded-lg border border-slate-400 bg-white px-4 text-base font-semibold disabled:opacity-60">
        {busy ? 'Sending…' : 'Add the recording'}
      </button>
      {message ? <p role={message.bad ? 'alert' : 'status'} className={`rounded-lg px-3 py-2 text-sm ${message.bad ? 'bg-red-50 text-red-800' : 'bg-emerald-50 text-emerald-800'}`}>{message.text}</p> : null}
    </div>
  );
}
