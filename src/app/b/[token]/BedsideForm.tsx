'use client';

import { useFormState, useFormStatus } from 'react-dom';
import { sendBedsideRequest, type BedsideState } from './actions';

function Choice({ code, name }: { code: string; name: string }) {
  const { pending } = useFormStatus();
  return <button type="submit" name="type" value={code} disabled={pending} className="min-h-16 w-full rounded-xl border-2 border-brand bg-white px-4 py-3 text-left text-lg font-semibold text-brand disabled:opacity-60">{name}</button>;
}

/** Big buttons, one per kind of request. Tapping one sends it. */
export function BedsideForm({ token, types, w }: { token: string; types: { code: string; name: string }[]; w: Record<string, string> }) {
  const [state, action] = useFormState<BedsideState, FormData>(sendBedsideRequest, {});
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" hidden name="token" value={token} />
      {state.done ? <p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-lg text-emerald-900">{state.done === 'already' ? w.already : w.sent}</p> : null}
      {state.error ? <p role="alert" className="rounded-xl bg-red-50 p-4 text-base text-red-800">{state.error}</p> : null}
      <label className="block"><span className="mb-1 block text-base font-medium">{w.note}</span><input name="note" maxLength={300} key={state.done ?? 'open'} className="h-14 w-full rounded-lg border border-slate-300 bg-white px-3 text-base" /></label>
      <div className="space-y-2">{types.map((t) => <Choice key={t.code} code={t.code} name={t.name} />)}</div>
    </form>
  );
}
