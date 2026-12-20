'use client';

import { useState } from 'react';
import { useFormState, useFormStatus } from 'react-dom';
import { logFollowup, type FollowupState } from './actions';

const control = 'w-full rounded-lg border border-slate-300 bg-white px-3 text-base outline-none focus:border-brand';

function Go() {
  const { pending } = useFormStatus();
  return <button type="submit" disabled={pending} className="h-12 w-full rounded-lg bg-brand px-4 text-base font-semibold text-brand-fg disabled:opacity-60">{pending ? '…' : 'Save'}</button>;
}

/** One tap for what happened, a note when the patient has a concern, a date when a visit is booked. */
export function FollowupForm({ followupId, kind, minDate }: { followupId: string; kind: string; minDate: string }) {
  const [state, action] = useFormState<FollowupState, FormData>(logFollowup, {});
  const [picked, setPicked] = useState('');
  const options: [string, string][] = kind === 'visit'
    ? [['booked', 'Visit date confirmed or booked'], ['declined', 'Patient will not come'], ['concern', 'Patient has a concern'], ['no_answer', 'No answer']]
    : [['fine', 'Patient is fine'], ['concern', 'Patient has a concern'], ['no_answer', 'No answer']];
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="followup_id" value={followupId} />
      <fieldset>
        <legend className="mb-2 text-sm font-medium">What happened?</legend>
        <div className="grid gap-2">
          {options.map(([value, label]) => (
            <label key={value} className="relative block cursor-pointer">
              <input type="radio" name="outcome" value={value} required checked={picked === value} onChange={() => setPicked(value)} className="peer sr-only" />
              <span className="flex min-h-12 items-center rounded-lg border border-slate-300 bg-white px-3 text-base peer-checked:border-brand peer-checked:bg-teal-50 peer-checked:font-semibold peer-focus-visible:ring-2 peer-focus-visible:ring-brand">{label}</span>
            </label>
          ))}
        </div>
      </fieldset>
      {picked === 'booked' ? (
        <label className="block sm:w-64">
          <span className="mb-1 block text-sm font-medium">Date of the visit</span>
          <input type="date" name="visit_on" required min={minDate} className={`${control} h-12`} />
        </label>
      ) : null}
      <label className="block">
        <span className="mb-1 block text-sm font-medium">{picked === 'concern' ? 'What did the patient say?' : 'Note (optional)'}</span>
        <textarea name="note" required={picked === 'concern'} maxLength={500} rows={2} className={`${control} py-2`} />
      </label>
      <Go />
      {state.error ? <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{state.error}</p> : null}
      {state.saved ? <p role="status" className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">Saved. Try again later; after three tries with no answer it is marked as missed.</p> : null}
    </form>
  );
}
