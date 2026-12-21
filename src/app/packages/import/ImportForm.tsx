'use client';

import { useFormState, useFormStatus } from 'react-dom';
import { uploadPrices, type PriceImportState } from './actions';

function Go() {
  const { pending } = useFormStatus();
  return <button type="submit" disabled={pending} className="h-12 rounded-lg bg-brand px-5 text-base font-semibold text-brand-fg disabled:opacity-60">{pending ? 'Loading…' : 'Load prices'}</button>;
}

export function ImportForm() {
  const [state, action] = useFormState<PriceImportState, FormData>(uploadPrices, {});
  return (
    <form action={action} className="space-y-4">
      <label className="block"><span className="mb-1 block text-sm font-medium">Price sheet (CSV)</span>
        <input type="file" name="file" accept=".csv,text/csv" required className="block w-full text-base" /></label>
      <Go />
      {state.error ? <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{state.error}</p> : null}
      {state.done ? (
        <div role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900">
          <p className="font-semibold">Done. {state.done.prices_added} prices added, {state.done.prices_updated} updated{state.done.procedures_added ? `, ${state.done.procedures_added} new procedures` : ''}.</p>
          {state.done.problems.length > 0 ? (
            <div className="mt-2 text-red-900">
              <p className="font-medium">{state.done.problems.length} {state.done.problems.length === 1 ? 'row was' : 'rows were'} not used:</p>
              <ul className="mt-1 list-disc pl-5">{state.done.problems.slice(0, 50).map((p) => <li key={p.row}>Row {p.row}: {p.why}</li>)}</ul>
            </div>
          ) : null}
        </div>
      ) : null}
    </form>
  );
}
