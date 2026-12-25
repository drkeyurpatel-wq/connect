'use client';

import { useFormState, useFormStatus } from 'react-dom';
import { issueCertificates, type IssueState } from '../../actions';

function Go({ due }: { due: number }) {
  const { pending } = useFormStatus();
  return <button type="submit" disabled={pending || due === 0} className="h-12 w-full rounded-lg bg-brand px-4 text-base font-semibold text-brand-fg disabled:opacity-60 sm:w-auto">{pending ? 'Issuing…' : `Issue ${due} ${due === 1 ? 'certificate' : 'certificates'}`}</button>;
}

export function IssueForm({ eventId, due }: { eventId: string; due: number }) {
  const [state, action] = useFormState<IssueState, FormData>(issueCertificates, {});
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" hidden name="event_id" value={eventId} />
      <label className="block">
        <span className="mb-1 block text-sm font-medium">CME hours to print (leave empty if none)</span>
        <input name="cme_hours" type="number" inputMode="decimal" min={0} max={100} step="0.5" className="h-12 w-32 rounded-lg border border-slate-300 bg-white px-3 text-base" />
      </label>
      <Go due={due} />
      {state.error ? <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{state.error}</p> : null}
      {state.issued !== undefined ? <p role="status" className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800">{state.issued} {state.issued === 1 ? 'certificate' : 'certificates'} issued.</p> : null}
    </form>
  );
}
