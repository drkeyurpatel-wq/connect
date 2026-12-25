'use client';

import { useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { useFormState } from 'react-dom';
import { MobileField } from '@/components/line/KnownNumber';
import { fieldClass, OneOf, Problem, Save } from '@/components/line/pick';
import type { Doctor } from '@/lib/answers';
import { checkIn, finishVisit, visitStep, walkIn, type OpdState } from './actions';

/** The patient with an appointment has come: gives the token. */
export function CheckInButton({ appointmentId }: { appointmentId: string }) {
  const [state, action] = useFormState<OpdState, FormData>(checkIn, {});
  return (
    <form action={action}><input type="hidden" name="appointment_id" value={appointmentId} /><Save>Check in</Save>
      {state.error ? <p role="alert" className="mt-1 max-w-[14rem] text-base text-red-800">{state.error}</p> : null}</form>
  );
}

/** One tap for the next step of an OPD visit. */
export function VisitButton({ visit, step, children, kind = 'main', then, wide }: { visit: string; step: 'vitals_done' | 'called_in' | 'cancelled' | 'undo'; children: React.ReactNode; kind?: 'main' | 'plain'; then?: 'open' | 'list'; wide?: boolean }) {
  const [state, action] = useFormState<OpdState, FormData>(visitStep, {});
  return (
    <form action={action}>
      <input type="hidden" name="visit_id" value={visit} /><input type="hidden" name="step" value={step} />{then ? <input type="hidden" name="then" value={then} /> : null}
      <Save kind={kind} wide={wide}>{children}</Save>
      {state.error ? <p role="alert" className="mt-1 max-w-[18rem] text-base text-red-800">{state.error}</p> : null}
    </form>
  );
}

/** Every test and visit has a plan: the patient can go. */
export function FinishButton({ visit, wide }: { visit: string; wide?: boolean }) {
  const [state, action] = useFormState<OpdState, FormData>(finishVisit, {});
  return (
    <form action={action}><input type="hidden" name="visit_id" value={visit} /><Save wide={wide}>Patient can go</Save>
      {state.error ? <p role="alert" className="mt-1 max-w-[18rem] text-base text-red-800">{state.error}</p> : null}</form>
  );
}

/** Shows one doctor's patients, or everyone. */
export function DoctorFilter({ doctors, current }: { doctors: { id: string; name: string; n?: number }[]; current: string }) {
  const router = useRouter(); const path = usePathname() ?? '/opd';
  return (
    <label className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-1 text-base"><span className="font-medium">Doctor</span>
      <select value={current} onChange={(e) => router.push(e.target.value ? `${path}?doctor=${e.target.value}` : path)} className="min-h-12 min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-3 text-base sm:max-w-xs">
        <option value="">All doctors</option>{doctors.map((d) => <option key={d.id} value={d.id} data-keep-words>{d.name}{d.n === undefined ? '' : ` (${d.n})`}</option>)}
      </select></label>
  );
}

type Known = { id: string; name: string; h1: string };

/** A patient who came without an appointment. The mobile number comes first: whoever is on record with it is shown, and only needs the doctor. */
export function WalkInForm({ centre, doctors, reasons, known, start }: { centre: string; doctors: Doctor[]; reasons: { value: string; label: string }[]; known: Known | null; start: { name: string; mobile: string } }) {
  const [state, action] = useFormState<OpdState, FormData>(walkIn, {});
  const [reason, setReason] = useState(''); const [sex, setSex] = useState('');
  const areas = Array.from(new Set(doctors.map((d) => d.speciality ?? 'Other'))).sort();
  return (
    <form action={action} className="mt-6 max-w-2xl space-y-5">
      <input type="hidden" name="centre_id" value={centre} />{known ? <input type="hidden" name="person_id" value={known.id} /> : null}
      {known ? null : (
        <>
          <MobileField start={start.mobile} use="/opd/walk-in?person={id}" verb="Yes, check in" />
          <label className="block"><span className="mb-1 block text-base font-semibold">Full name</span><input name="full_name" required maxLength={120} defaultValue={start.name} autoComplete="off" className={fieldClass} /></label>
          <div className="flex flex-wrap items-end gap-x-6 gap-y-5">
            <label className="block"><span className="mb-1 block text-base font-semibold">Age</span><input name="age" type="number" inputMode="numeric" min={0} max={120} autoComplete="off" className={`${fieldClass} !w-28`} /></label>
            <OneOf name="gender" label="Man or woman" options={[{ value: 'male', label: 'Man' }, { value: 'female', label: 'Woman' }, { value: 'other', label: 'Other' }]} value={sex} onPick={setSex} />
          </div>
        </>
      )}
      <label className="block"><span className="mb-1 block text-base font-semibold">Which doctor?</span>
        <select name="consultant_id" required defaultValue={doctors.length === 1 ? doctors[0].id : ''} className={fieldClass}><option value="" disabled>Pick the doctor</option>
          {areas.map((a) => <optgroup key={a} label={a}>{doctors.filter((d) => (d.speciality ?? 'Other') === a).map((d) => <option key={d.id} value={d.id} data-keep-words>{d.name}</option>)}</optgroup>)}</select></label>
      {known ? null : (
        <>
          <OneOf name="choice_reason_code" label="Ask: why did you choose Health1?" options={reasons} value={reason} onPick={setReason} />
          <details className="text-base"><summary className="inline-flex min-h-11 cursor-pointer items-center font-medium text-teal-800">City, or practice record</summary>
            <div className="mt-2 space-y-4"><label className="block sm:max-w-md"><span className="mb-1 block font-semibold">City or area</span><input name="city" maxLength={80} autoComplete="off" className={fieldClass} /></label>
              <label className="flex min-h-12 items-center gap-3"><input type="checkbox" name="is_training" className="h-6 w-6 accent-teal-700" /><span>This is only for practice. It stays out of the reports.</span></label></div></details>
        </>
      )}
      <Problem error={state.error} />
      <Save wide>Check in and give a token</Save>
    </form>
  );
}
