'use client';

import { useState } from 'react';
import { useFormState } from 'react-dom';
import { DayPick, fieldClass, OneOf, Problem, Save } from '@/components/line/pick';
import { markFit, planDischarge, setStep, type DischargeState } from './actions';

const KINDS = [{ value: 'routine', label: 'Going home well' }, { value: 'against_advice', label: 'Against the doctor’s advice' }, { value: 'referred_out', label: 'To another hospital' }, { value: 'death', label: 'Death' }];

export function DayForm({ admission, current }: { admission: string; current: string }) {
  const [state, action] = useFormState<DischargeState, FormData>(planDischarge, {});
  return <form action={action} className="space-y-4"><input type="hidden" hidden name="admission_id" value={admission} /><DayPick name="planned_on" label="Which day?" value={current} /><Problem error={state.error} /><Save>Save the day</Save></form>;
}

/** The doctor says the patient may go: the clock starts, and every desk gets its step. */
export function FitForm({ admission }: { admission: string }) {
  const [state, action] = useFormState<DischargeState, FormData>(markFit, {}); const [kind, setKind] = useState('routine');
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" hidden name="admission_id" value={admission} />
      <OneOf name="discharge_type" label="How does the patient leave?" options={KINDS} value={kind} onPick={setKind} />
      <Problem error={state.error} />
      <Save>Start going home</Save>
      <p className="text-base text-slate-600">Every desk gets its step at once, with a time limit.</p>
    </form>
  );
}

export function NotNeeded({ step }: { step: string }) {
  const [state, action] = useFormState<DischargeState, FormData>(setStep, {});
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" hidden name="step_id" value={step} /><input type="hidden" hidden name="status" value="skipped" />
      <label className="block"><span className="mb-1 block text-base font-semibold">Why is it not needed?</span><input name="note" required maxLength={300} autoComplete="off" className={fieldClass} /></label>
      <Problem error={state.error} /><Save kind="plain">Not needed</Save>
    </form>
  );
}
