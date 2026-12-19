'use client';

import { useFormState, useFormStatus } from 'react-dom';
import { createApiKey, type ApiKeyState } from '../actions';

const control = 'h-12 w-full rounded-lg border border-slate-300 bg-white px-3 text-base outline-none focus:border-brand';

function Make() {
  const { pending } = useFormStatus();
  return (
    <button type="submit" disabled={pending} className="h-12 w-full rounded-lg bg-brand px-5 text-base font-semibold text-brand-fg disabled:opacity-60 sm:w-auto">
      {pending ? 'Making…' : 'Make key'}
    </button>
  );
}

export function KeyForm({ centres }: { centres: { value: string; label: string }[] }) {
  const [state, action] = useFormState<ApiKeyState, FormData>(createApiKey, {});
  return (
    <section className="mt-4 rounded-xl border border-slate-200 bg-white p-4">
      <h2 className="text-base font-semibold">Make a new key</h2>
      <form action={action} className="mt-3 space-y-4">
        <label className="block">
          <span className="mb-1 block text-sm font-medium">Which system is it for?</span>
          <input name="name" required maxLength={40} placeholder="for example website" autoComplete="off" className={control} />
        </label>
        <fieldset>
          <legend className="mb-1 text-sm font-medium">What may it do?</legend>
          {[['leads:write', 'Send enquiries in'], ['leads:read', 'Read leads'], ['events:read', 'Read events']].map(([value, label]) => (
            <label key={value} className="flex items-center gap-3 py-1">
              <input type="checkbox" name={value} defaultChecked={value === 'leads:write'} className="h-6 w-6 rounded border-slate-400" />
              <span className="text-base">{label}</span>
            </label>
          ))}
        </fieldset>
        <label className="block">
          <span className="mb-1 block text-sm font-medium">Limit to one centre (optional)</span>
          <select name="centre_id" defaultValue="" className={control}>
            <option value="">All centres</option>
            {centres.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
          </select>
        </label>
        {state.error ? <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{state.error}</p> : null}
        <Make />
      </form>
      {state.key ? (
        <div className="mt-4 rounded-lg bg-teal-50 p-3">
          <p className="text-sm font-medium text-teal-900">Key for “{state.name}”. Copy it now and give it to the person setting up that system. It will not be shown again.</p>
          <p className="mt-1 select-all break-all rounded bg-white p-2 font-mono text-sm" data-testid="new-key">{state.key}</p>
        </div>
      ) : null}
    </section>
  );
}
