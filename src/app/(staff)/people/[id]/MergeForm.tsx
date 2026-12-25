'use client';

import { useFormState, useFormStatus } from 'react-dom';
import { mergePerson, startPracticeJourney, type MergeState, type StartState } from '../actions';

function Go() {
  const { pending } = useFormStatus();
  return (
    <button type="submit" disabled={pending}
      className="h-11 shrink-0 rounded-lg border border-slate-400 bg-white px-4 text-sm font-semibold disabled:opacity-60">
      {pending ? 'Merging…' : 'Merge into this record'}
    </button>
  );
}

/** One possible duplicate, with the action to fold it into the record on screen. */
export function MergeForm({ keepId, other }: {
  keepId: string;
  other: { person_id: string; health1_id: string; full_name: string; mobile_masked: string | null; date_of_birth: string | null };
}) {
  const [state, action] = useFormState<MergeState, FormData>(mergePerson, {});
  return (
    <li className="rounded-lg border border-amber-200 bg-white p-3">
      <a href={`/people/${other.person_id}`} className="break-words font-medium text-brand">
        {other.full_name} <span className="font-normal text-slate-600">{other.health1_id}</span>
      </a>
      <div className="text-sm text-slate-600">
        {[other.mobile_masked, other.date_of_birth ? `Born ${other.date_of_birth}` : null].filter(Boolean).join(' · ')}
      </div>
      <form action={action} className="mt-2 flex flex-wrap items-end gap-2">
        <input type="hidden" hidden name="keep" value={keepId} />
        <input type="hidden" hidden name="merge" value={other.person_id} />
        <label className="min-w-0 flex-1">
          <span className="mb-1 block text-xs font-medium text-slate-600">Why are these the same person?</span>
          <input name="reason" required minLength={3} maxLength={300} placeholder="For example: same patient entered twice"
            className="h-11 w-full rounded-lg border border-slate-300 px-3 text-sm outline-none focus:border-brand" />
        </label>
        <Go />
      </form>
      {state.error ? <p role="alert" className="mt-2 text-sm text-red-800">{state.error}</p> : null}
    </li>
  );
}

function Start({ name }: { name: string }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" disabled={pending}
      className="h-11 w-full rounded-lg border border-slate-400 bg-white px-4 text-sm font-semibold disabled:opacity-60">
      {pending ? 'Starting…' : `Start: ${name}`}
    </button>
  );
}

/** Starts a practice journey on a practice record. */
export function StartJourneyForm({ personId, journey }: { personId: string; journey: { id: string; name: string } }) {
  const [state, action] = useFormState<StartState, FormData>(startPracticeJourney, {});
  return (
    <form action={action}>
      <input type="hidden" hidden name="person_id" value={personId} />
      <input type="hidden" hidden name="journey_id" value={journey.id} />
      <Start name={journey.name} />
      {state.error ? <p role="alert" className="mt-2 text-sm text-red-800">{state.error}</p> : null}
    </form>
  );
}

