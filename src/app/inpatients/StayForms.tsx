'use client';

import { useFormState, useFormStatus } from 'react-dom';
import { askOpinion, closeComplaint, closeOpinion, closeRequest, openComplaint, raiseRequest, recordRound, setFlag, setPlan, type StayState } from './actions';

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

export function RequestForm({ admissionId, types }: { admissionId: string; types: Option[] }) {
  const [state, action] = useFormState<StayState, FormData>(raiseRequest, {});
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="admission_id" value={admissionId} />
      <fieldset>
        <legend className="mb-2 text-sm font-medium">What is needed?</legend>
        <div className="grid grid-cols-2 gap-2">
          {types.map((t) => (
            <label key={t.value} className="relative block cursor-pointer">
              <input type="radio" name="type_code" value={t.value} required className="peer sr-only" />
              <span className="flex min-h-12 items-center rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm peer-checked:border-brand peer-checked:bg-teal-50 peer-checked:font-semibold peer-focus-visible:ring-2 peer-focus-visible:ring-brand">{t.label}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <label className="block">
        <span className="mb-1 block text-sm font-medium">Note (optional)</span>
        <input name="note" maxLength={300} className={`${control} h-12`} />
      </label>
      <Go label="Raise request" wide />
      <Problem state={state} />
    </form>
  );
}

export function CloseRequestButton({ admissionId, requestId }: { admissionId: string; requestId: string }) {
  const [state, action] = useFormState<StayState, FormData>(closeRequest, {});
  return (
    <form action={action} className="shrink-0">
      <input type="hidden" name="admission_id" value={admissionId} />
      <input type="hidden" name="request_id" value={requestId} />
      <Go label="Done" tone="quiet" />
      <Problem state={state} />
    </form>
  );
}

const ROUND_ITEMS: [string, string][] = [['doctor', 'Doctor'], ['nursing', 'Nursing'], ['room', 'Room'], ['food', 'Food'], ['billing', 'Billing clarity']];

/** Five ratings, each one tap from 1 (poor) to 5 (very good). */
export function RoundForm({ admissionId }: { admissionId: string }) {
  const [state, action] = useFormState<StayState, FormData>(recordRound, {});
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="admission_id" value={admissionId} />
      <p className="text-sm text-slate-600">Ask the patient or family. 1 is poor, 5 is very good.</p>
      {ROUND_ITEMS.map(([name, label]) => (
        <fieldset key={name}>
          <legend className="mb-1 text-sm font-medium">{label}</legend>
          <div className="grid grid-cols-5 gap-2">
            {[1, 2, 3, 4, 5].map((n) => (
              <label key={n} className="relative block cursor-pointer">
                <input type="radio" name={name} value={n} required className="peer sr-only" />
                <span className="flex h-12 items-center justify-center rounded-lg border border-slate-300 bg-white text-lg peer-checked:border-brand peer-checked:bg-teal-50 peer-checked:font-semibold peer-focus-visible:ring-2 peer-focus-visible:ring-brand">{n}</span>
              </label>
            ))}
          </div>
        </fieldset>
      ))}
      <label className="block">
        <span className="mb-1 block text-sm font-medium">Comment (optional)</span>
        <textarea name="comment" maxLength={500} rows={2} className={`${control} py-2`} />
      </label>
      <Go label="Save round" wide />
      <Problem state={state} />
    </form>
  );
}

export function ComplaintForm({ admissionId }: { admissionId: string }) {
  const [state, action] = useFormState<StayState, FormData>(openComplaint, {});
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="admission_id" value={admissionId} />
      <label className="block">
        <span className="mb-1 block text-sm font-medium">About</span>
        <select name="department" required defaultValue="" className={`${control} h-12`}>
          <option value="" disabled>Pick one</option>
          <option value="doctor">Doctor</option><option value="nursing">Nursing</option><option value="room">Room</option>
          <option value="food">Food</option><option value="billing">Billing</option><option value="other">Other</option>
        </select>
      </label>
      <label className="block">
        <span className="mb-1 block text-sm font-medium">What is the complaint?</span>
        <textarea name="detail" required minLength={2} maxLength={500} rows={2} className={`${control} py-2`} />
      </label>
      <Go label="Open complaint" tone="quiet" wide />
      <Problem state={state} />
    </form>
  );
}

export function CloseComplaintForm({ admissionId, complaintId }: { admissionId: string; complaintId: string }) {
  const [state, action] = useFormState<StayState, FormData>(closeComplaint, {});
  return (
    <form action={action} className="mt-2 space-y-2">
      <input type="hidden" name="admission_id" value={admissionId} />
      <input type="hidden" name="complaint_id" value={complaintId} />
      <label className="block">
        <span className="mb-1 block text-sm font-medium">What was done?</span>
        <input name="note" required minLength={2} maxLength={500} className={`${control} h-12`} />
      </label>
      <Go label="Close complaint" tone="quiet" wide />
      <Problem state={state} />
    </form>
  );
}

/** Ask a doctor of another speciality to see the patient. */
export function OpinionForm({ admissionId, specialities, doctors }: { admissionId: string; specialities: Option[]; doctors: (Option & { speciality: string })[] }) {
  const [state, action] = useFormState<StayState, FormData>(askOpinion, {});
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="admission_id" value={admissionId} />
      <label className="block">
        <span className="mb-1 block text-sm font-medium">Which speciality</span>
        <select name="speciality_id" required defaultValue="" className={`${control} h-12`}>
          <option value="" disabled>Pick one</option>
          {specialities.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
      </label>
      <label className="block">
        <span className="mb-1 block text-sm font-medium">A named doctor (optional)</span>
        <select name="consultant_id" defaultValue="" className={`${control} h-12`}>
          <option value="">Any doctor of that speciality</option>
          {doctors.map((o) => <option key={o.value} value={o.value}>{o.label} · {o.speciality}</option>)}
        </select>
      </label>
      <label className="block">
        <span className="mb-1 block text-sm font-medium">Why is the opinion needed?</span>
        <textarea name="reason" required minLength={3} maxLength={500} rows={2} className={`${control} py-2`} />
      </label>
      <Go label="Ask for the opinion" tone="quiet" wide />
      <Problem state={state} />
    </form>
  );
}

export function CloseOpinionForm({ admissionId, consultId }: { admissionId: string; consultId: string }) {
  const [state, action] = useFormState<StayState, FormData>(closeOpinion, {});
  return (
    <form action={action} className="mt-2 space-y-2">
      <input type="hidden" name="admission_id" value={admissionId} />
      <input type="hidden" name="consult_id" value={consultId} />
      <label className="block">
        <span className="mb-1 block text-sm font-medium">The opinion</span>
        <textarea name="note" required minLength={3} maxLength={1000} rows={2} className={`${control} py-2`} />
      </label>
      <Go label="Record the opinion" tone="quiet" wide />
      <label className="flex items-center gap-3 text-sm"><input type="checkbox" name="cancel" value="yes" className="h-6 w-6" /><span>No longer needed (the note above says why)</span></label>
      <Problem state={state} />
    </form>
  );
}
