'use client';

import { useFormState, useFormStatus } from 'react-dom';
import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { sendPatient, type SendState } from './actions';

function Go() {
  const { pending } = useFormStatus();
  return <button type="submit" disabled={pending} className="h-14 w-full rounded-lg bg-brand px-4 text-lg font-semibold text-brand-fg disabled:opacity-60">{pending ? 'Sending…' : 'Send the patient'}</button>;
}

const field = 'h-12 w-full rounded-lg border border-slate-300 bg-white px-3 text-base';

export function SendForm({ token }: { token: string }) {
  const [state, action] = useFormState<SendState, FormData>(sendPatient, {});
  const router = useRouter();
  useEffect(() => { if (state.done) router.refresh(); }, [state.done, router]);
  const v = state.values ?? {};
  return (
    <form action={action} key={state.done ? 'sent' : 'form'} className="space-y-4">
      <input type="hidden" hidden name="token" value={token} />
      {state.done ? <p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-base text-emerald-900">{state.already ? 'We already have this patient from you today. Our team will call them.' : 'Thank you. Our team will call the patient shortly.'}</p> : null}
      <label className="block"><span className="mb-1 block text-base font-medium">Patient’s name</span><input name="full_name" required minLength={2} maxLength={120} defaultValue={state.done ? '' : v.full_name} className={field} /></label>
      <label className="block"><span className="mb-1 block text-base font-medium">Patient’s mobile</span><input name="mobile" required inputMode="numeric" maxLength={14} placeholder="10 digits" defaultValue={state.done ? '' : v.mobile} className={field} /></label>
      <label className="block"><span className="mb-1 block text-base font-medium">A short note for our doctor (optional)</span><textarea name="note" rows={3} maxLength={500} defaultValue={state.done ? '' : v.note} className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-base" /></label>
      <label className="flex items-start gap-3 rounded-lg border border-slate-200 bg-white p-3">
        <input type="checkbox" name="share" className="mt-1 h-6 w-6 shrink-0" />
        <span className="text-base">The patient agreed that Health1 may tell me how they are doing.</span>
      </label>
      <Go />
      {state.error ? <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-base text-red-800">{state.error}</p> : null}
    </form>
  );
}
