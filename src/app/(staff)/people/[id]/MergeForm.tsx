'use client';

import Link from '@/components/shared/Link';
import { Act, Field, Go } from '@/components/hq/step-parts';
import { field } from '@/components/hq/ui';
import { mergePerson, startPracticeJourney, type MergeState, type StartState } from '../actions';

/** One possible duplicate, with the step that joins it to the record on screen. */
export function MergeForm({ keepId, other }: { keepId: string; other: { person_id: string; health1_id: string; full_name: string; mobile_masked: string | null; date_of_birth: string | null } }) {
  return (
    <li className="px-3 py-2.5 text-grid">
      <p><Link href={`/people/${other.person_id}`} className="break-words font-semibold text-teal-800 underline-offset-4 hover:underline" data-keep-words>{other.full_name}</Link> <span className="text-slate-600" data-keep-words>{[other.health1_id, other.mobile_masked].filter(Boolean).join(', ')}</span>{other.date_of_birth ? <span className="text-slate-600">, <span>born</span> <span data-keep-words>{other.date_of_birth.split('-').reverse().join('/')}</span></span> : null}</p>
      <Act<MergeState> action={mergePerson} fields={{ keep: keepId, merge: other.person_id }} className="mt-2 grid items-end gap-2 sm:grid-cols-[minmax(0,1fr)_auto]">
        <Field label="Why are these the same person?"><input name="reason" required minLength={3} maxLength={300} placeholder="For example: the same patient was added twice" className={field} /></Field><Go kind="plain">Join it to this record</Go>
      </Act>
    </li>
  );
}

/** Starts a practice journey on a practice record. */
export const StartJourneyForm = ({ personId, journey }: { personId: string; journey: { id: string; name: string } }) => <Act<StartState> action={startPracticeJourney} fields={{ person_id: personId, journey_id: journey.id }}><Go kind="plain"><span>Start:</span> <span>{journey.name}</span></Go></Act>;
