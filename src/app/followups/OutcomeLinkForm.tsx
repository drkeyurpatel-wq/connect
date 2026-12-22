'use client';

import { useFormState, useFormStatus } from 'react-dom';
import { makeOutcomeLink, type OutcomeLinkState } from './actions';

function Go() {
  const { pending } = useFormStatus();
  return <button type="submit" disabled={pending} className="h-12 w-full rounded-lg border border-slate-300 bg-white px-4 text-base font-semibold disabled:opacity-60">{pending ? '…' : 'Make the link'}</button>;
}

/** The patient's link to answer the outcome questions on their own phone. Shown once, with a QR code. */
export function OutcomeLinkForm({ followupId }: { followupId: string }) {
  const [state, action] = useFormState<OutcomeLinkState, FormData>(makeOutcomeLink, {});
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="followup_id" value={followupId} />
      <p className="text-sm text-slate-700">Send the link on WhatsApp. When the patient answers, this follow-up closes by itself; if they ask for a call back, the doctor&apos;s team gets a task. Making a new link stops the old one.</p>
      <Go />
      {state.error ? <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{state.error}</p> : null}
      {state.url && state.qr ? (
        <div role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-4">
          <p className="text-sm font-medium text-emerald-900">Ready. This is shown only now: send it to the patient before leaving this page.</p>
          <div className="mx-auto mt-3 w-64 max-w-full rounded-lg bg-white p-2" dangerouslySetInnerHTML={{ __html: state.qr }} />
          <p className="mt-3 break-all rounded-lg bg-white p-2 text-sm">{state.url}</p>
        </div>
      ) : null}
    </form>
  );
}
