'use client';

import { useFormState, useFormStatus } from 'react-dom';
import { signIn, type SignInState } from './actions';

function Submit() {
  const { pending } = useFormStatus();
  return (
    <button type="submit" disabled={pending}
      className="h-12 w-full rounded-lg bg-brand text-base font-semibold text-brand-fg disabled:opacity-60">
      {pending ? 'Signing in…' : 'Sign in'}
    </button>
  );
}

export function LoginForm({ next }: { next?: string }) {
  const [state, action] = useFormState<SignInState, FormData>(signIn, {});
  return (
    <form action={action} className="space-y-4">
      {next ? <input type="hidden" hidden name="next" value={next} /> : null}
      <label className="block">
        <span className="mb-1 block text-sm font-medium">Mobile number</span>
        <input name="mobile" type="tel" inputMode="numeric" autoComplete="tel" required autoFocus
          placeholder="10-digit mobile number"
          className="h-12 w-full rounded-lg border border-slate-300 px-3 text-lg outline-none focus:border-brand" />
      </label>
      <label className="block">
        <span className="mb-1 block text-sm font-medium">PIN</span>
        <input name="pin" type="password" inputMode="numeric" autoComplete="current-password" required
          pattern="[0-9]{6}" maxLength={6} placeholder="6 digits"
          className="h-12 w-full rounded-lg border border-slate-300 px-3 text-lg tracking-widest outline-none focus:border-brand" />
      </label>
      {state.error ? <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{state.error}</p> : null}
      <Submit />
    </form>
  );
}
