'use client';

import { useState } from 'react';
import { useFormState } from 'react-dom';
import { fieldClass, Note, Problem, Save, Score } from '@/components/line/pick';
import { recordOutcome, type FollowupState } from './actions';

export type OutcomeQuestion = { code: string; label: string; kind: 'scale' | 'yes_no' };

/** The questions on how the patient is doing, asked on the call. Every question needs an answer. */
export function OutcomeForm({ followup, questions }: { followup: string; questions: OutcomeQuestion[] }) {
  const [state, action] = useFormState<FollowupState, FormData>(recordOutcome, {}); const [concern, setConcern] = useState(false);
  return (
    <form action={action} className="space-y-4 rounded-lg border-2 border-teal-700 p-3">
      <h2 className="text-head font-semibold">Ask these on the call</h2>
      <input type="hidden" hidden name="followup_id" value={followup} />
      {questions.map((q) => <Score key={q.code} name={`q:${q.code}`} label={q.label} yesNo={q.kind === 'yes_no'} />)}
      <label className="flex min-h-11 items-center gap-2.5 text-head xl:min-h-8 xl:text-grid"><input type="checkbox" name="concern" checked={concern} onChange={(e) => setConcern(e.target.checked)} className="h-5 w-5 accent-teal-700 xl:h-4 xl:w-4" /><span>The patient has a problem the doctor should know</span></label>
      {concern ? <label className="block"><span className="mb-1 block text-head font-semibold xl:text-grid">What is the problem?</span><textarea name="note" required maxLength={500} rows={2} className={`${fieldClass} py-2.5`} /></label> : <Note />}
      <Problem error={state.error} /><Save wide>Save the answers</Save>
    </form>
  );
}
