'use client';

import { useFormState, useFormStatus } from 'react-dom';
import { setChecklistItem, type CaseState } from './actions';

function Go({ label, name, value, tone = 'main' }: { label: string; name?: string; value?: string; tone?: 'main' | 'quiet' }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" name={name} value={value} disabled={pending}
      className={`h-12 shrink-0 rounded-lg px-4 text-base font-semibold disabled:opacity-60 ${tone === 'main' ? 'bg-brand text-brand-fg' : 'border border-slate-400 bg-white'}`}>
      {pending ? '…' : label}
    </button>
  );
}

/** One checklist item: Done in one tap; "Not needed" and "Stuck" ask for a reason; a finished item can be put back. */
export function ItemActions({ itemId, caseId, status }: { itemId: string; caseId: string; status: string }) {
  const [state, action] = useFormState<CaseState, FormData>(setChecklistItem, {});
  const hidden = (<><input type="hidden" name="item_id" value={itemId} /><input type="hidden" name="case_id" value={caseId} /></>);
  if (status === 'done' || status === 'waived') {
    return (
      <form action={action} className="mt-2">
        {hidden}<input type="hidden" name="status" value="pending" />
        <button type="submit" className="text-sm font-medium text-brand underline">Put back as not done</button>
        {state.error ? <p role="alert" className="mt-1 text-sm text-red-800">{state.error}</p> : null}
      </form>
    );
  }
  return (
    <div className="mt-2">
      <form action={action}>
        {hidden}<input type="hidden" name="status" value="done" />
        <Go label="Done" />
      </form>
      <details className="mt-2">
        <summary className="cursor-pointer text-sm font-medium text-brand">Not needed, or stuck</summary>
        <form action={action} className="mt-2 space-y-2">
          {hidden}
          <input name="note" required maxLength={300} placeholder="Write the reason" autoComplete="off" aria-label="Reason"
            className="h-12 w-full rounded-lg border border-slate-300 bg-white px-3 text-base outline-none focus:border-brand" />
          <div className="flex flex-wrap gap-2">
            <Go name="status" value="waived" label="Not needed" tone="quiet" />
            <Go name="status" value="blocked" label="Stuck" tone="quiet" />
          </div>
        </form>
      </details>
      {state.error ? <p role="alert" className="mt-2 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{state.error}</p> : null}
    </div>
  );
}
