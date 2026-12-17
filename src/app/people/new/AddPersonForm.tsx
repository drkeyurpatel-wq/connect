'use client';

import Link from 'next/link';
import { useFormState, useFormStatus } from 'react-dom';
import { addPerson, type AddPersonState } from '../actions';

const field = 'h-12 w-full rounded-lg border border-slate-300 bg-white px-3 text-base outline-none focus:border-brand';

function Save({ label }: { label: string }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" disabled={pending}
      className="h-12 w-full rounded-lg bg-brand px-5 text-base font-semibold text-brand-fg disabled:opacity-60 sm:w-auto">
      {pending ? 'Saving…' : label}
    </button>
  );
}

export function AddPersonForm() {
  const [state, action] = useFormState<AddPersonState, FormData>(addPerson, {});
  const v = state.values ?? {};
  const matches = state.matches ?? [];
  return (
    <form action={action} className="mt-4 space-y-4 rounded-xl border border-slate-200 bg-white p-4" key={JSON.stringify(v)}>
      <label className="block">
        <span className="mb-1 block text-sm font-medium">Full name</span>
        <input name="full_name" required defaultValue={v.full_name} autoComplete="off" className={field} />
      </label>
      <label className="block">
        <span className="mb-1 block text-sm font-medium">Mobile number</span>
        <input name="mobile" type="tel" inputMode="numeric" required defaultValue={v.mobile} placeholder="10-digit mobile number" className={field} />
        <span className="mt-1 block text-xs text-slate-500">A family can share one number. Each person still gets their own record.</span>
      </label>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block">
          <span className="mb-1 block text-sm font-medium">Date of birth (if known)</span>
          <input name="date_of_birth" type="date" defaultValue={v.date_of_birth} className={field} />
        </label>
        <label className="block">
          <span className="mb-1 block text-sm font-medium">Gender</span>
          <select name="gender" defaultValue={v.gender ?? ''} className={field}>
            <option value="">Not recorded</option>
            <option value="female">Female</option>
            <option value="male">Male</option>
            <option value="other">Other</option>
          </select>
        </label>
        <label className="block">
          <span className="mb-1 block text-sm font-medium">City or town</span>
          <input name="city" defaultValue={v.city} className={field} />
        </label>
        <label className="block">
          <span className="mb-1 block text-sm font-medium">Speaks</span>
          <select name="preferred_language" defaultValue={v.preferred_language ?? 'en'} className={field}>
            <option value="en">English</option>
            <option value="gu">Gujarati</option>
            <option value="hi">Hindi</option>
          </select>
        </label>
      </div>

      <label className="flex items-start gap-3">
        <input type="checkbox" name="is_training" defaultChecked={v.is_training === 'on'} className="mt-1 h-6 w-6 rounded border-slate-400" />
        <span>
          <span className="block text-base font-medium">Practice record</span>
          <span className="block text-xs text-slate-500">Tick this only for a made-up patient used for training. Practice records are left out of all reports.</span>
        </span>
      </label>

      {state.error ? <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{state.error}</p> : null}

      {matches.length > 0 ? (
        <div role="alert" className="rounded-xl border border-amber-300 bg-amber-50 p-4">
          <p className="text-base font-semibold text-amber-900">This person may already be on record</p>
          <p className="mt-1 text-sm text-amber-900">Check before you add them again.</p>
          <ul className="mt-3 space-y-2">
            {matches.map((m) => (
              <li key={m.person_id} className="flex flex-wrap items-center gap-3 rounded-lg border border-amber-200 bg-white p-3">
                <div className="min-w-0 flex-1">
                  <div className="break-words font-medium">{m.full_name} <span className="font-normal text-slate-600">{m.health1_id}</span></div>
                  <div className="text-sm text-slate-600">{[m.mobile_masked, m.date_of_birth ? `Born ${m.date_of_birth}` : null].filter(Boolean).join(' · ')}</div>
                </div>
                <Link href={`/people/${m.person_id}`} className="flex h-11 items-center rounded-lg bg-brand px-4 text-sm font-semibold text-brand-fg">
                  Open this patient
                </Link>
              </li>
            ))}
          </ul>
          <button type="submit" name="confirm_new" value="yes"
            className="mt-3 h-11 rounded-lg border border-slate-400 bg-white px-4 text-sm font-medium">
            This is a different person. Add anyway
          </button>
        </div>
      ) : (
        <Save label="Save patient" />
      )}
    </form>
  );
}
