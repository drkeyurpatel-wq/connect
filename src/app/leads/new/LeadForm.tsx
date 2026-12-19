'use client';

import { useFormState, useFormStatus } from 'react-dom';
import { addLead, type LeadState } from '../actions';

type Option = { value: string; label: string };
const field = 'h-12 w-full rounded-lg border border-slate-300 bg-white px-3 text-base outline-none focus:border-brand';

function Save() {
  const { pending } = useFormStatus();
  return (
    <button type="submit" disabled={pending} className="h-12 w-full rounded-lg bg-brand px-5 text-base font-semibold text-brand-fg disabled:opacity-60 sm:w-auto">
      {pending ? 'Saving…' : 'Save lead'}
    </button>
  );
}

export function LeadForm({ centres, sources, specialities, defaultCentre }: {
  centres: Option[]; sources: Option[]; specialities: Option[]; defaultCentre: string;
}) {
  const [state, action] = useFormState<LeadState, FormData>(addLead, {});
  const v = state.values ?? {};
  return (
    <form action={action} className="mt-4 space-y-4 rounded-xl border border-slate-200 bg-white p-4" key={JSON.stringify(v)}>
      <label className="block">
        <span className="mb-1 block text-sm font-medium">Full name</span>
        <input name="full_name" required defaultValue={v.full_name} autoComplete="off" className={field} />
      </label>
      <label className="block">
        <span className="mb-1 block text-sm font-medium">Mobile number</span>
        <input name="mobile" type="tel" inputMode="numeric" required defaultValue={v.mobile} placeholder="10-digit mobile number" className={field} />
      </label>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block">
          <span className="mb-1 block text-sm font-medium">Where did the enquiry come from?</span>
          <select name="source_code" required defaultValue={v.source_code ?? 'INBOUND_CALL'} className={field}>
            {sources.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
        </label>
        <label className="block">
          <span className="mb-1 block text-sm font-medium">Centre they want</span>
          <select name="centre_id" required defaultValue={v.centre_id ?? defaultCentre} className={field}>
            {centres.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
        </label>
        <label className="block">
          <span className="mb-1 block text-sm font-medium">Speciality (optional)</span>
          <select name="speciality_id" defaultValue={v.speciality_id ?? ''} className={field}>
            <option value="">Not sure yet</option>
            {specialities.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
        </label>
        <label className="block">
          <span className="mb-1 block text-sm font-medium">What do they need? (optional)</span>
          <select name="concern_type" defaultValue={v.concern_type ?? ''} className={field}>
            <option value="">Not sure yet</option>
            <option value="surgical">Surgery or procedure</option>
            <option value="medical">Medical treatment</option>
            <option value="health_check">Health check</option>
            <option value="other">Something else</option>
          </select>
        </label>
      </div>
      <label className="block">
        <span className="mb-1 block text-sm font-medium">Their concern, in a few words (optional)</span>
        <input name="concern" defaultValue={v.concern} maxLength={300} className={field} />
      </label>
      <div className="grid gap-4 sm:grid-cols-3">
        <label className="block">
          <span className="mb-1 block text-sm font-medium">How will they pay? (optional)</span>
          <select name="payer_type" defaultValue={v.payer_type ?? ''} className={field}>
            <option value="">Not known</option>
            <option value="cash">Self-pay</option>
            <option value="insurance">Insurance</option>
            <option value="corporate">Corporate</option>
            <option value="pmjay">PMJAY</option>
            <option value="other_scheme">Other scheme</option>
          </select>
        </label>
        <label className="block">
          <span className="mb-1 block text-sm font-medium">Speaks (optional)</span>
          <select name="language" defaultValue={v.language ?? ''} className={field}>
            <option value="">Not known</option>
            <option value="gu">Gujarati</option>
            <option value="hi">Hindi</option>
            <option value="en">English</option>
          </select>
        </label>
        <label className="block">
          <span className="mb-1 block text-sm font-medium">City or town (optional)</span>
          <input name="city" defaultValue={v.city} className={field} />
        </label>
      </div>
      {state.error ? <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{state.error}</p> : null}
      <Save />
      <p className="text-xs text-slate-500">If this person already has an open lead, the enquiry is added to that lead.</p>
    </form>
  );
}
