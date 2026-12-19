'use client';

import { useFormState, useFormStatus } from 'react-dom';
import { uploadLeads, type ImportState } from './actions';

type Option = { value: string; label: string };
const control = 'h-12 w-full rounded-lg border border-slate-300 bg-white px-3 text-base outline-none focus:border-brand';

function Submit() {
  const { pending } = useFormStatus();
  return (
    <button type="submit" disabled={pending} className="h-12 w-full rounded-lg bg-brand px-5 text-base font-semibold text-brand-fg disabled:opacity-60 sm:w-auto">
      {pending ? 'Uploading… this can take a minute' : 'Upload leads'}
    </button>
  );
}

export function ImportForm({ centres, sources, defaultCentre }: { centres: Option[]; sources: Option[]; defaultCentre: string }) {
  const [state, action] = useFormState<ImportState, FormData>(uploadLeads, {});
  return (
    <form action={action} className="mt-4 space-y-4 rounded-xl border border-slate-200 bg-white p-4">
      <label className="block">
        <span className="mb-1 block text-sm font-medium">File (CSV)</span>
        <input type="file" name="file" accept=".csv,text/csv" required className="block w-full text-base file:mr-3 file:h-12 file:rounded-lg file:border file:border-slate-400 file:bg-white file:px-4 file:text-base file:font-semibold" />
      </label>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block">
          <span className="mb-1 block text-sm font-medium">Centre, when the file does not say</span>
          <select name="centre_id" defaultValue={defaultCentre} required className={control}>
            {centres.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
          </select>
        </label>
        <label className="block">
          <span className="mb-1 block text-sm font-medium">Where these leads came from</span>
          <select name="source_code" defaultValue="LEADSQUARED" required className={control}>
            {sources.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
          </select>
        </label>
      </div>
      <label className="flex items-start gap-3">
        <input type="checkbox" name="is_old_data" className="mt-1 h-6 w-6 rounded border-slate-400" />
        <span>
          <span className="block text-base font-medium">These are old leads</span>
          <span className="block text-xs text-slate-500">Keeps each lead&apos;s own date and does not start the 5-minute call clock. Leave unticked for fresh leads that must be called now.</span>
        </span>
      </label>
      <label className="flex items-start gap-3">
        <input type="checkbox" name="is_training" className="mt-1 h-6 w-6 rounded border-slate-400" />
        <span>
          <span className="block text-base font-medium">Practice file</span>
          <span className="block text-xs text-slate-500">Everything in it is marked Practice and kept out of reports.</span>
        </span>
      </label>
      {state.error ? <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{state.error}</p> : null}
      <Submit />
    </form>
  );
}
