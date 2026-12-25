'use client';

import { useFormState, useFormStatus } from 'react-dom';
import { setPin, type SetPinState } from './actions';

function Submit() {
  const { pending } = useFormStatus();
  return (
    <button type="submit" disabled={pending}
      className="h-12 w-full rounded-lg bg-brand text-base font-semibold text-brand-fg disabled:opacity-60">
      {pending ? 'Saving…' : 'Save my PIN'}
    </button>
  );
}

const field = 'h-12 w-full rounded-lg border border-slate-300 px-3 text-lg tracking-widest outline-none focus:border-brand';

export function SetPinForm({ token }: { token: string }) {
  const [state, action] = useFormState<SetPinState, FormData>(setPin, {});
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" hidden name="token" value={token} />
      <label className="block">
        <span className="mb-1 block text-sm font-medium">New PIN</span>
        <input name="pin" type="password" inputMode="numeric" autoComplete="new-password" required autoFocus
          pattern="[0-9]{6}" maxLength={6} placeholder="6 digits" className={field} />
      </label>
      <label className="block">
        <span className="mb-1 block text-sm font-medium">Type it again</span>
        <input name="confirm" type="password" inputMode="numeric" autoComplete="new-password" required
          pattern="[0-9]{6}" maxLength={6} placeholder="6 digits" className={field} />
      </label>
      {state.error ? <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{state.error}</p> : null}
      <Submit />
    </form>
  );
}
