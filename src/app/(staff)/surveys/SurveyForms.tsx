'use client';

import { useState } from 'react';
import { useFormState } from 'react-dom';
import { fieldClass, Problem, Save, Score } from '@/components/line/pick';
import { closeRecovery, recordSurvey, type SurveyState } from './actions';

type Option = { value: string; label: string };

/** One mark from 0 to 10, what it is about, and the patient's own words. */
export function SurveyForm({ admissionId, followupId, tags }: { admissionId: string; followupId: string; tags: Option[] }) {
  const [state, action] = useFormState<SurveyState, FormData>(recordSurvey, {}); const [on, setOn] = useState<string[]>([]);
  return (
    <form action={action} className="mt-5 space-y-6">
      <input type="hidden" hidden name="admission_id" value={admissionId} /><input type="hidden" hidden name="followup_id" value={followupId} />
      <Score name="score" label="Would you tell family and friends to come to Health1?" hint="0 is never, 10 is certainly." />
      <fieldset><legend className="mb-2 text-base font-semibold">What is it about? <span className="font-normal text-slate-600">(tick all that fit)</span></legend>
        {on.map((t) => <input key={t} type="hidden" name="tags" value={t} />)}
        <div className="flex flex-wrap gap-2">{tags.map((t) => <button key={t.value} type="button" aria-pressed={on.includes(t.value)} onClick={() => setOn((o) => (o.includes(t.value) ? o.filter((x) => x !== t.value) : [...o, t.value]))} className={`inline-flex min-h-12 items-center rounded-lg border px-4 text-base ${on.includes(t.value) ? 'border-teal-700 bg-teal-700 font-semibold text-white' : 'border-slate-300 bg-white hover:border-teal-700'}`}>{t.label}</button>)}</div></fieldset>
      <label className="block"><span className="mb-1 block text-base font-semibold">In the patient’s own words <span className="font-normal text-slate-600">(only if said)</span></span><textarea name="comment" maxLength={1000} rows={3} className={`${fieldClass} py-2.5`} /></label>
      <Problem error={state.error} />
      <Save wide>Save the feedback</Save>
    </form>
  );
}

/** The unit head called an unhappy patient. */
export function RecoveryCloseForm({ recoveryId }: { recoveryId: string }) {
  const [state, action] = useFormState<SurveyState, FormData>(closeRecovery, {});
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" hidden name="recovery_id" value={recoveryId} />
      <label className="block"><span className="mb-1 block text-base font-semibold">What did the patient say, and what was done?</span><textarea name="note" required minLength={5} maxLength={1000} rows={3} className={`${fieldClass} py-2.5`} /></label>
      <Problem error={state.error} />
      <Save>Close it</Save>
    </form>
  );
}
