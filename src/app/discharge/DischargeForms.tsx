'use client';

import { useFormState, useFormStatus } from 'react-dom';
import { markFit, patientLeft, planDischarge, setStep, type DischargeState } from './actions';

const control = 'h-12 w-full rounded-lg border border-slate-300 bg-white px-3 text-base outline-none focus:border-brand';

function Go({ label, tone = 'main', wide }: { label: string; tone?: 'main' | 'quiet'; wide?: boolean }) {
  const { pending } = useFormStatus();
  return <button type="submit" disabled={pending} className={`min-h-12 rounded-lg px-4 py-2 text-base font-semibold disabled:opacity-60 ${wide ? 'w-full' : ''} ${tone === 'main' ? 'bg-brand text-brand-fg' : 'border border-slate-400 bg-white'}`}>{pending ? '…' : label}</button>;
}
function Problem({ state }: { state: DischargeState }) {
  return state.error ? <p role="alert" className="mt-2 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{state.error}</p> : null;
}

export function PlanDischargeForm({ admissionId, tomorrow, today, current }: { admissionId: string; tomorrow: string; today: string; current: string }) {
  const [state, action] = useFormState<DischargeState, FormData>(planDischarge, {});
  return (
    <form action={action} className="flex flex-col gap-2 sm:flex-row sm:items-end">
      <input type="hidden" name="admission_id" value={admissionId} />
      <label className="block sm:w-56">
        <span className="mb-1 block text-sm font-medium">Plan discharge for</span>
        <input type="date" name="planned_on" required min={today} defaultValue={current || tomorrow} className={control} />
      </label>
      <Go label={current ? 'Change the day' : 'Plan discharge'} tone="quiet" />
      <div className="sm:basis-full"><Problem state={state} />{state.saved ? <p role="status" className="mt-2 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-900">Discharge planned.</p> : null}</div>
    </form>
  );
}

export function FitForm({ admissionId }: { admissionId: string }) {
  const [state, action] = useFormState<DischargeState, FormData>(markFit, {});
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="admission_id" value={admissionId} />
      <label className="block">
        <span className="mb-1 block text-sm font-medium">Kind of discharge</span>
        <select name="discharge_type" defaultValue="routine" className={control}>
          <option value="routine">Routine</option><option value="against_advice">Against medical advice</option>
          <option value="referred_out">Referred to another hospital</option><option value="death">Death</option>
        </select>
      </label>
      <Go label="Fit for discharge: start the clock" wide />
      <Problem state={state} />
    </form>
  );
}

export function StepDoneButton({ stepId }: { stepId: string }) {
  const [state, action] = useFormState<DischargeState, FormData>(setStep, {});
  return (
    <form action={action}>
      <input type="hidden" name="step_id" value={stepId} />
      <input type="hidden" name="status" value="done" />
      <Go label="Done" wide />
      <Problem state={state} />
    </form>
  );
}

export function StepSkipForm({ stepId }: { stepId: string }) {
  const [state, action] = useFormState<DischargeState, FormData>(setStep, {});
  return (
    <form action={action} className="space-y-2">
      <input type="hidden" name="step_id" value={stepId} />
      <input type="hidden" name="status" value="skipped" />
      <label className="block">
        <span className="mb-1 block text-sm font-medium">Why is it not needed?</span>
        <input name="note" required maxLength={300} className={control} />
      </label>
      <Go label="Not needed" tone="quiet" wide />
      <Problem state={state} />
    </form>
  );
}

export function LeftButton({ caseId }: { caseId: string }) {
  const [state, action] = useFormState<DischargeState, FormData>(patientLeft, {});
  return (
    <form action={action}>
      <input type="hidden" name="case_id" value={caseId} />
      <Go label="Patient has left" wide />
      <Problem state={state} />
    </form>
  );
}
