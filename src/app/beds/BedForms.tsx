'use client';

import { useState } from 'react';
import { useFormState, useFormStatus } from 'react-dom';
import { assignBed, directAdmission, markArrived, reserveBed, setBedStatus, transferBed, wardAccept, type BedState } from './actions';

type Option = { value: string; label: string };
const control = 'h-12 w-full rounded-lg border border-slate-300 bg-white px-3 text-base outline-none focus:border-brand';

function Go({ label, tone = 'main', wide }: { label: string; tone?: 'main' | 'quiet'; wide?: boolean }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" disabled={pending}
      className={`h-12 rounded-lg px-4 text-base font-semibold disabled:opacity-60 ${wide ? 'w-full' : ''} ${tone === 'main' ? 'bg-brand text-brand-fg' : 'border border-slate-400 bg-white'}`}>
      {pending ? '…' : label}
    </button>
  );
}

function Problem({ state }: { state: BedState }) {
  return state.error ? <p role="alert" className="mt-2 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{state.error}</p> : null;
}

/** One tap: bed is ready, or back in use, or the hold is released. */
export function BedReadyButton({ bedId, label, tone }: { bedId: string; label: string; tone?: 'main' | 'quiet' }) {
  const [state, action] = useFormState<BedState, FormData>(setBedStatus, {});
  return (
    <form action={action}>
      <input type="hidden" name="bed_id" value={bedId} />
      <input type="hidden" name="status" value="ready" />
      <Go label={label} tone={tone} wide />
      <Problem state={state} />
    </form>
  );
}

/** Take a bed out of use. A reason is needed. */
export function BedOutOfUseForm({ bedId }: { bedId: string }) {
  const [state, action] = useFormState<BedState, FormData>(setBedStatus, {});
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="bed_id" value={bedId} />
      <label className="block">
        <span className="mb-1 block text-sm font-medium">Why is the bed out of use?</span>
        <select name="status" defaultValue="blocked" className={control}>
          <option value="blocked">Blocked (kept empty)</option>
          <option value="maintenance">Under repair</option>
        </select>
      </label>
      <label className="block">
        <span className="mb-1 block text-sm font-medium">Reason</span>
        <input name="note" required maxLength={200} className={control} placeholder="For example: AC not working" />
      </label>
      <Go label="Take out of use" tone="quiet" wide />
      <Problem state={state} />
    </form>
  );
}

export function ReserveForm({ bedId, cases }: { bedId: string; cases: Option[] }) {
  const [state, action] = useFormState<BedState, FormData>(reserveBed, {});
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="bed_id" value={bedId} />
      <label className="block">
        <span className="mb-1 block text-sm font-medium">Hold this bed for</span>
        <select name="case_id" required defaultValue="" className={control}>
          <option value="" disabled>Pick the patient</option>
          {cases.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
        </select>
      </label>
      <Go label="Hold bed" wide />
      <Problem state={state} />
    </form>
  );
}

export function ArrivedButton({ caseId }: { caseId: string }) {
  const [state, action] = useFormState<BedState, FormData>(markArrived, {});
  return (
    <form action={action} className="sm:shrink-0">
      <input type="hidden" name="case_id" value={caseId} />
      <Go label="Patient arrived" wide />
      <Problem state={state} />
    </form>
  );
}

/** Pick a bed for an arrived patient, or a new bed for a patient who is moving. */
export function PickBedForm({ admissionId, beds, heldBed, move }: { admissionId: string; beds: Option[]; heldBed?: string; move?: boolean }) {
  const [state, action] = useFormState<BedState, FormData>(move ? transferBed : assignBed, {});
  return (
    <form action={action} className="flex flex-col gap-2 sm:flex-row sm:items-end">
      <input type="hidden" name="admission_id" value={admissionId} />
      <label className="block min-w-0 flex-1">
        <span className="mb-1 block text-sm font-medium">{move ? 'Move to bed' : 'Bed'}</span>
        <select name="bed_id" required defaultValue={heldBed ?? ''} className={control}>
          <option value="" disabled>Pick a ready bed</option>
          {beds.map((b) => <option key={b.value} value={b.value}>{b.label}</option>)}
        </select>
      </label>
      <Go label={move ? 'Move patient' : 'Admit to this bed'} tone={move ? 'quiet' : 'main'} />
      <div className="sm:basis-full"><Problem state={state} /></div>
    </form>
  );
}

export function WardAcceptButton({ admissionId }: { admissionId: string }) {
  const [state, action] = useFormState<BedState, FormData>(wardAccept, {});
  return (
    <form action={action} className="sm:shrink-0">
      <input type="hidden" name="admission_id" value={admissionId} />
      <Go label="Patient received in ward" wide />
      <Problem state={state} />
    </form>
  );
}

export function DirectAdmissionForm({ centreId, doctors, beds, person }: { centreId: string; doctors: Option[]; beds: Option[]; person: { id: string; label: string } | null }) {
  const [state, action] = useFormState<BedState, FormData>(directAdmission, {});
  const [type, setType] = useState(state.values?.admission_type ?? 'emergency');
  const v = state.values ?? {};
  return (
    <form action={action} className="mt-4 space-y-4 rounded-xl border border-slate-200 bg-white p-4">
      <input type="hidden" name="centre_id" value={centreId} />
      <fieldset>
        <legend className="mb-2 text-sm font-medium">What kind of admission?</legend>
        <div className="grid grid-cols-2 gap-2">
          {[['emergency', 'Emergency'], ['direct', 'Direct (not an emergency)']].map(([value, label]) => (
            <label key={value} className="relative block cursor-pointer">
              <input type="radio" name="admission_type" value={value} checked={type === value} onChange={() => setType(value)} className="peer sr-only" />
              <span className="flex min-h-12 items-center rounded-lg border border-slate-300 bg-white px-3 py-2 text-base peer-checked:border-brand peer-checked:bg-teal-50 peer-checked:font-semibold peer-focus-visible:ring-2 peer-focus-visible:ring-brand">{label}</span>
            </label>
          ))}
        </div>
      </fieldset>
      {person ? (
        <>
          <input type="hidden" name="person_id" value={person.id} />
          <p className="rounded-lg bg-slate-100 px-3 py-3 text-base"><span className="text-sm text-slate-600">Patient</span><br /><span className="font-medium">{person.label}</span></p>
        </>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block">
            <span className="mb-1 block text-sm font-medium">Patient’s name</span>
            <input name="full_name" required minLength={2} maxLength={120} defaultValue={v.full_name ?? ''} autoComplete="off" className={control} />
          </label>
          <label className="block">
            <span className="mb-1 block text-sm font-medium">Mobile number (patient or family)</span>
            <input name="mobile" required inputMode="numeric" defaultValue={v.mobile ?? ''} autoComplete="off" className={control} />
          </label>
        </div>
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block">
          <span className="mb-1 block text-sm font-medium">Doctor</span>
          <select name="consultant_id" required defaultValue={v.consultant_id ?? ''} className={control}>
            <option value="" disabled>Pick the doctor</option>
            {doctors.map((d) => <option key={d.value} value={d.value}>{d.label}</option>)}
          </select>
        </label>
        <label className="block">
          <span className="mb-1 block text-sm font-medium">Bed</span>
          <select name="bed_id" required defaultValue={v.bed_id ?? ''} className={control}>
            <option value="" disabled>Pick a ready bed</option>
            {beds.map((b) => <option key={b.value} value={b.value}>{b.label}</option>)}
          </select>
        </label>
      </div>
      {!person ? (
        <label className="flex min-h-11 items-center gap-3 text-sm">
          <input type="checkbox" name="is_training" className="h-5 w-5" /> Practice record (for training, not a real patient)
        </label>
      ) : null}
      <Go label="Admit now" wide />
      <Problem state={state} />
      <p className="text-sm text-slate-600">The patient goes straight to the bed. The short paperwork list opens next and can be finished after the patient is settled.</p>
    </form>
  );
}
