'use client';

import { useState } from 'react';
import { useFormState, useFormStatus } from 'react-dom';
import { recordOutcome, type FollowupState } from './actions';

export type OutcomeQuestion = { code: string; label: string; kind: 'scale' | 'yes_no' };
const control = 'w-full rounded-lg border border-slate-300 bg-white px-3 text-base outline-none focus:border-brand';
const pick = 'flex h-12 cursor-pointer items-center justify-center rounded-lg border border-slate-300 bg-white text-base has-[:checked]:border-brand has-[:checked]:bg-teal-50 has-[:checked]:font-semibold';

function Go() {
  const { pending } = useFormStatus();
  return <button type="submit" disabled={pending} className="h-12 w-full rounded-lg bg-brand px-4 text-base font-semibold text-brand-fg disabled:opacity-60">{pending ? '…' : 'Save the answers'}</button>;
}

/** The outcome questions for this patient, asked on the call. Every question needs an answer. */
export function OutcomeForm({ followupId, questions }: { followupId: string; questions: OutcomeQuestion[] }) {
  const [state, action] = useFormState<FollowupState, FormData>(recordOutcome, {});
  const [concern, setConcern] = useState(false);
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="followup_id" value={followupId} />
      {questions.map((q) => (
        <fieldset key={q.code}>
          <legend className="mb-1 text-sm font-medium">{q.label}</legend>
          {q.kind === 'yes_no' ? (
            <div className="grid grid-cols-2 gap-2">
              {[['yes', 'Yes'], ['no', 'No']].map(([v, l]) => <label key={v} className={pick}><input type="radio" name={`q:${q.code}`} value={v} required className="sr-only" />{l}</label>)}
            </div>
          ) : (
            <div className="grid grid-cols-6 gap-1 sm:grid-cols-11">
              {Array.from({ length: 11 }, (_, n) => <label key={n} className={pick}><input type="radio" name={`q:${q.code}`} value={n} required className="sr-only" />{n}</label>)}
            </div>
          )}
        </fieldset>
      ))}
      <label className="flex min-h-11 items-center gap-3 text-base">
        <input type="checkbox" name="concern" checked={concern} onChange={(e) => setConcern(e.target.checked)} className="h-5 w-5" />
        The patient has a concern the doctor&apos;s team should know
      </label>
      <label className="block">
        <span className="mb-1 block text-sm font-medium">{concern ? 'What did the patient say?' : 'Note (optional)'}</span>
        <textarea name="note" required={concern} maxLength={500} rows={2} className={`${control} py-2`} />
      </label>
      <Go />
      {state.error ? <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{state.error}</p> : null}
    </form>
  );
}
