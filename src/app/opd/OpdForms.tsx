'use client';

import { useState } from 'react';
import { useFormState, useFormStatus } from 'react-dom';
import { checkIn, setOutcome, visitStep, walkIn, type OpdState } from './actions';

type Option = { value: string; label: string };
const control = 'h-12 w-full rounded-lg border border-slate-300 bg-white px-3 text-base outline-none focus:border-brand';

function Go({ label, busy, tone = 'main', wide }: { label: string; busy?: string; tone?: 'main' | 'quiet'; wide?: boolean }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" disabled={pending}
      className={`h-12 rounded-lg px-4 text-base font-semibold disabled:opacity-60 ${wide ? 'w-full' : ''} ${tone === 'main' ? 'bg-brand text-brand-fg' : 'border border-slate-400 bg-white'}`}>
      {pending ? busy ?? '…' : label}
    </button>
  );
}

function Problem({ state }: { state: OpdState }) {
  return state.error ? <p role="alert" className="mt-2 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{state.error}</p> : null;
}

export function CheckInButton({ appointmentId }: { appointmentId: string }) {
  const [state, action] = useFormState<OpdState, FormData>(checkIn, {});
  return (
    <form action={action} className="shrink-0">
      <input type="hidden" name="appointment_id" value={appointmentId} />
      <Go label="Check in" busy="…" />
      <Problem state={state} />
    </form>
  );
}

/** The one next step for a patient in OPD. */
export function StepButton({ visitId, step, label, tone, wide }: { visitId: string; step: string; label: string; tone?: 'main' | 'quiet'; wide?: boolean }) {
  const [state, action] = useFormState<OpdState, FormData>(visitStep, {});
  return (
    <form action={action} className={wide ? '' : 'shrink-0'}>
      <input type="hidden" name="visit_id" value={visitId} />
      <input type="hidden" name="step" value={step} />
      <Go label={label} busy="…" tone={tone} wide={wide} />
      <Problem state={state} />
    </form>
  );
}

export function OutcomeForm({ visitId, outcomes, current, note, followup, minDate }: {
  visitId: string; outcomes: (Option & { needsDate: boolean })[]; current: string; note: string; followup: string; minDate: string;
}) {
  const [state, action] = useFormState<OpdState, FormData>(setOutcome, {});
  const [picked, setPicked] = useState(current);
  const needsDate = outcomes.find((o) => o.value === picked)?.needsDate ?? false;
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="visit_id" value={visitId} />
      <fieldset>
        <legend className="mb-2 text-sm font-medium">What did the visit end with?</legend>
        <div className="grid gap-2 sm:grid-cols-2">
          {outcomes.map((o) => (
            <label key={o.value} className="relative block cursor-pointer">
              <input type="radio" name="outcome_code" value={o.value} required checked={picked === o.value} onChange={() => setPicked(o.value)} className="peer sr-only" />
              <span className="flex min-h-12 items-center rounded-lg border border-slate-300 bg-white px-3 py-2 text-base peer-checked:border-brand peer-checked:bg-teal-50 peer-checked:font-semibold peer-focus-visible:ring-2 peer-focus-visible:ring-brand">{o.label}</span>
            </label>
          ))}
        </div>
      </fieldset>
      {needsDate ? (
        <label className="block sm:w-64">
          <span className="mb-1 block text-sm font-medium">Come back on</span>
          <input type="date" name="followup_on" required min={minDate} defaultValue={followup} className={control} />
        </label>
      ) : null}
      <label className="block">
        <span className="mb-1 block text-sm font-medium">Note (optional)</span>
        <input name="note" maxLength={500} defaultValue={note} autoComplete="off" className={control} />
      </label>
      <Problem state={state} />
      <Go label={current ? 'Change outcome' : 'Save outcome'} busy="Saving…" tone={current ? 'quiet' : 'main'} />
    </form>
  );
}

export function WalkInForm({ centres, doctors, reasons, centreId }: { centres: Option[]; doctors: Option[]; reasons: Option[]; centreId: string }) {
  const [state, action] = useFormState<OpdState, FormData>(walkIn, {});
  const v = state.values ?? {};
  return (
    <form action={action} className="mt-4 space-y-4 rounded-xl border border-slate-200 bg-white p-4" key={JSON.stringify(v)}>
      <input type="hidden" name="centre_id" value={centreId} />
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block">
          <span className="mb-1 block text-sm font-medium">Patient&apos;s full name</span>
          <input name="full_name" required maxLength={120} defaultValue={v.full_name ?? ''} autoComplete="off" className={control} />
        </label>
        <label className="block">
          <span className="mb-1 block text-sm font-medium">Mobile number</span>
          <input name="mobile" required type="tel" inputMode="numeric" defaultValue={v.mobile ?? ''} autoComplete="off" className={control} />
        </label>
        <label className="block">
          <span className="mb-1 block text-sm font-medium">City or area (optional)</span>
          <input name="city" maxLength={80} defaultValue={v.city ?? ''} autoComplete="off" className={control} />
        </label>
        <label className="block">
          <span className="mb-1 block text-sm font-medium">Doctor</span>
          <select name="consultant_id" required defaultValue={v.consultant_id ?? (doctors.length === 1 ? doctors[0].value : '')} className={control}>
            <option value="" disabled>Choose…</option>
            {doctors.map((d) => <option key={d.value} value={d.value}>{d.label}</option>)}
          </select>
        </label>
      </div>
      <label className="block sm:w-96">
        <span className="mb-1 block text-sm font-medium">Why did they choose Health1? (ask once)</span>
        <select name="choice_reason_code" required defaultValue={v.choice_reason_code ?? ''} className={control}>
          <option value="" disabled>Choose…</option>
          {reasons.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
        </select>
      </label>
      <label className="flex items-start gap-3">
        <input type="checkbox" name="is_training" className="mt-1 h-6 w-6 rounded border-slate-400" />
        <span className="text-base">Practice record <span className="block text-xs text-slate-500">For training. Kept out of reports.</span></span>
      </label>
      <p className="text-xs text-slate-500">Centre: {centres.find((c) => c.value === centreId)?.label ?? ''}. If this person is already on record with the same name and mobile, no second record is made.</p>
      <Problem state={state} />
      <Go label="Check in and give token" busy="Checking in…" />
    </form>
  );
}
