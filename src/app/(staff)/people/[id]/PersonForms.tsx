'use client';

import { useFormState, useFormStatus } from 'react-dom';
import { savePersonDetails, setPersonMobile, undoMerge, type PersonEditState } from '../actions';

const control = 'w-full rounded-lg border border-slate-300 bg-white px-3 text-base outline-none focus:border-brand';

function Go({ label, tone = 'main' }: { label: string; tone?: 'main' | 'plain' }) {
  const { pending } = useFormStatus();
  return <button type="submit" disabled={pending} className={`h-12 w-full rounded-lg px-4 text-base font-semibold disabled:opacity-60 ${tone === 'main' ? 'bg-brand text-brand-fg' : 'border border-slate-400 bg-white'}`}>{pending ? '…' : label}</button>;
}
function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <label className="block"><span className="mb-1 block text-sm font-medium">{label}</span>{children}</label>;
}
function Result({ state }: { state: PersonEditState }) {
  return (
    <>
      {state.saved ? <p role="status" className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-900">{state.saved}</p> : null}
      {state.error ? <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{state.error}</p> : null}
    </>
  );
}

export function DetailsForm({ personId, current, today, estimated }: { personId: string; current: Record<string, string>; today: string; estimated?: string }) {
  const [state, action] = useFormState<PersonEditState, FormData>(savePersonDetails, {});
  const v = state.values ?? current;
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" hidden name="person" value={personId} />{estimated ? <input type="hidden" hidden name="estimated_dob" value={estimated} /> : null}
      <Field label="Name"><input name="full_name" required minLength={2} maxLength={120} defaultValue={v.full_name ?? ''} className={`${control} h-12`} /></Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Date of birth (optional)"><input type="date" name="date_of_birth" max={today} defaultValue={v.date_of_birth ?? ''} className={`${control} h-12`} /></Field>
        <Field label="Gender (optional)">
          <select name="gender" defaultValue={v.gender ?? ''} className={`${control} h-12`}><option value="">Not recorded</option><option value="female">Female</option><option value="male">Male</option><option value="other">Other</option></select>
        </Field>
      </div>
      {estimated ? <p className="text-base text-slate-600">Only the age was told. Pick the date of birth if you know it now.</p> : null}
      <div className="grid grid-cols-2 gap-3">
        <Field label="City (optional)"><input name="city" maxLength={80} defaultValue={v.city ?? ''} className={`${control} h-12`} /></Field>
        <Field label="Area (optional)"><input name="area" maxLength={80} defaultValue={v.area ?? ''} className={`${control} h-12`} /></Field>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Pincode (optional)"><input name="pincode" inputMode="numeric" maxLength={6} defaultValue={v.pincode ?? ''} className={`${control} h-12`} /></Field>
        <Field label="Speaks">
          <select name="preferred_language" defaultValue={v.preferred_language ?? 'en'} className={`${control} h-12`}><option value="en">English</option><option value="gu">Gujarati</option><option value="hi">Hindi</option></select>
        </Field>
      </div>
      <Go label="Save changes" />
      <Result state={state} />
    </form>
  );
}

export function MobileForm({ personId }: { personId: string }) {
  const [state, action] = useFormState<PersonEditState, FormData>(setPersonMobile, {});
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" hidden name="person" value={personId} />
      <Field label="New main mobile number"><input name="mobile" required inputMode="numeric" defaultValue={state.saved ? '' : state.values?.mobile ?? ''} key={state.saved ? 'done' : 'open'} className={`${control} h-12`} /></Field>
      <Go label="Change mobile number" tone="plain" />
      <Result state={state} />
    </form>
  );
}

export function UndoMergeForm({ logId, personId }: { logId: string; personId: string }) {
  const [state, action] = useFormState<PersonEditState, FormData>(undoMerge, {});
  if (state.saved) return <p role="status" className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-900">{state.saved}</p>;
  return (
    <details className="mt-2">
      <summary className="inline-flex h-11 cursor-pointer items-center rounded-lg border border-slate-300 px-4 text-sm font-medium">Undo this merge</summary>
      <form action={action} className="mt-2 space-y-2 rounded-lg bg-amber-50 p-3">
        <input type="hidden" hidden name="log" value={logId} /><input type="hidden" hidden name="person" value={personId} />
        <p className="text-sm text-amber-900">The other record comes back, with everything that was moved from it.</p>
        <Go label="Yes, undo the merge" tone="plain" />
        <Result state={state} />
      </form>
    </details>
  );
}
