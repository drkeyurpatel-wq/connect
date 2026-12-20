'use client';

import { useFormState, useFormStatus } from 'react-dom';
import { setFlag, setPlan, type StayState } from './actions';

type Option = { value: string; label: string };
const control = 'w-full rounded-lg border border-slate-300 bg-white px-3 text-base outline-none focus:border-brand';

function Go({ label, tone = 'main', wide }: { label: string; tone?: 'main' | 'quiet'; wide?: boolean }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" disabled={pending}
      className={`h-12 rounded-lg px-4 text-base font-semibold disabled:opacity-60 ${wide ? 'w-full' : ''} ${tone === 'main' ? 'bg-brand text-brand-fg' : 'border border-slate-400 bg-white'}`}>
      {pending ? '…' : label}
    </button>
  );
}

function Problem({ state }: { state: StayState }) {
  return state.error ? <p role="alert" className="mt-2 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{state.error}</p> : null;
}

export function PlanForm({ admissionId, plan, expectedOn, minDate }: { admissionId: string; plan: string; expectedOn: string; minDate: string }) {
  const [state, action] = useFormState<StayState, FormData>(setPlan, {});
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="admission_id" value={admissionId} />
      <label className="block">
        <span className="mb-1 block text-sm font-medium">Plan for today</span>
        <textarea name="plan" required minLength={2} maxLength={1000} rows={3} defaultValue={plan} className={`${control} py-2`} placeholder="Tests, procedures, what the patient is waiting for" />
      </label>
      <label className="block sm:w-64">
        <span className="mb-1 block text-sm font-medium">Expected discharge date</span>
        <input type="date" name="expected_discharge_on" required min={minDate} defaultValue={expectedOn} className={`${control} h-12`} />
      </label>
      <Go label="Save today’s plan" wide />
      <Problem state={state} />
      {state.saved ? <p role="status" className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-900">Plan saved.</p> : null}
    </form>
  );
}

export function RaiseFlagForm({ admissionId, flags }: { admissionId: string; flags: Option[] }) {
  const [state, action] = useFormState<StayState, FormData>(setFlag, {});
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="admission_id" value={admissionId} />
      <input type="hidden" name="raise" value="yes" />
      <label className="block">
        <span className="mb-1 block text-sm font-medium">Flag</span>
        <select name="flag_code" required defaultValue="" className={`${control} h-12`}>
          <option value="" disabled>Pick a flag</option>
          {flags.map((f) => <option key={f.value} value={f.value}>{f.label}</option>)}
        </select>
      </label>
      <label className="block">
        <span className="mb-1 block text-sm font-medium">Note (optional)</span>
        <input name="note" maxLength={300} className={`${control} h-12`} />
      </label>
      <Go label="Raise flag" tone="quiet" wide />
      <Problem state={state} />
    </form>
  );
}

export function ClearFlagButton({ admissionId, code }: { admissionId: string; code: string }) {
  const [state, action] = useFormState<StayState, FormData>(setFlag, {});
  return (
    <form action={action} className="shrink-0">
      <input type="hidden" name="admission_id" value={admissionId} />
      <input type="hidden" name="flag_code" value={code} />
      <input type="hidden" name="raise" value="no" />
      <Go label="Clear" tone="quiet" />
      <Problem state={state} />
    </form>
  );
}
