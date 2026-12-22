'use client';

import { useFormState, useFormStatus } from 'react-dom';
import { makePatientLink, type LinkState } from '../../actions';

function Go({ label }: { label: string }) {
  const { pending } = useFormStatus();
  return <button type="submit" disabled={pending} className="h-12 w-full rounded-lg bg-brand px-4 text-base font-semibold text-brand-fg disabled:opacity-60">{pending ? '…' : label}</button>;
}

/** Makes a link and shows it once with its QR code. It cannot be shown again, only replaced. */
export function LinkForm({ admissionId, purpose, label, withMoment }: { admissionId: string; purpose: 'bedside' | 'survey'; label: string; withMoment?: boolean }) {
  const [state, action] = useFormState<LinkState, FormData>(makePatientLink, {});
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="admission_id" value={admissionId} /><input type="hidden" name="purpose" value={purpose} />
      {withMoment ? (
        <label className="block"><span className="mb-1 block text-sm font-medium">Feedback for</span>
          <select name="moment" defaultValue="discharge" className="h-12 w-full rounded-lg border border-slate-300 bg-white px-3 text-base"><option value="discharge">The day they go home</option><option value="day30">30 days after going home</option></select>
        </label>
      ) : null}
      <Go label={state.url ? `Make another (the one below stops working)` : label} />
      {state.error ? <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{state.error}</p> : null}
      {state.url && state.qr ? (
        <div role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-4">
          <p className="text-sm font-medium text-emerald-900">Ready. This is shown only now: print it or copy the link before leaving this page.</p>
          <div className="mx-auto mt-3 w-64 max-w-full rounded-lg bg-white p-2" dangerouslySetInnerHTML={{ __html: state.qr }} />
          <p className="mt-3 break-all rounded-lg bg-white p-2 text-sm">{state.url}</p>
        </div>
      ) : null}
    </form>
  );
}
