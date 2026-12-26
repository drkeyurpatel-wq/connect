'use client';

import { useState } from 'react';
import { useFormState } from 'react-dom';
import { Note, OneOf, Problem, Save } from '@/components/line/pick';
import { logFollowup, type FollowupState } from './actions';

/** The patient told us before the day of the call. */
export function FollowupForm({ followup }: { followup: string }) {
  const [state, action] = useFormState<FollowupState, FormData>(logFollowup, {}); const [what, setWhat] = useState('');
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" hidden name="followup_id" value={followup} />
      <OneOf name="outcome" label="What did the patient say?" options={[{ value: 'fine', label: 'All fine' }, { value: 'concern', label: 'Has a problem' }]} value={what} onPick={setWhat} />
      <Note key={what} label={what === 'concern' ? 'What is the problem?' : undefined} />
      <Problem error={state.error} /><Save>Save</Save>
    </form>
  );
}
